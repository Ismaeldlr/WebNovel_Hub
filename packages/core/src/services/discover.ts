// Finding novels on the supported sites by name, and finding faster copies of a novel.
//
// Both ask the sites directly, as the reader waits, rather than through the job queue:
// a search is one page per site, and the alternatives check a handful. Every request still
// waits its turn in the shared per-host throttle, so a search never asks a site faster
// than an import would.
//
// Alternatives: some sites (Ranobes above all) are slow to import from, while other sites
// carry the same translation. The original's first chapter is compared with each
// candidate's: copies of one translation share nearly all their runs of words, while two
// translations of one chapter share almost none (see lib/similarity).
import type {
  Alternative,
  AlternativeSearch,
  AlternativesResponse,
  DiscoverHit,
  DiscoverSearchResponse,
  DiscoverSitesResponse,
  SourceRef,
} from '@webnovel-hub/shared';
import type { Queryable } from '../db/database.js';
import { htmlToText } from '../epub/normalize.js';
import { AppError } from '../errors.js';
import {
  SAME_TRANSLATION,
  SIMILAR_TRANSLATION,
  textSimilarity,
  titleSimilarity,
  words,
} from '../lib/similarity.js';
import type { Logger } from '../logger.js';
import { findNovelBySourceUrl } from '../repositories/novels.js';
import type { Adapter, ChapterRef, SearchHit } from '../scraper/adapters/base.js';
import type { Registry } from '../scraper/adapters/registry.js';
import { classify } from '../scraper/errors.js';
import { type Fetcher, SourceSession } from '../scraper/session.js';

export const DISCOVER_MESSAGES = {
  unknownSite: "That site can't be searched by name.",
  noFetching: "This device can't reach the sites, so it can't search them.",
  needsWebView: 'This site can only be searched in the Windows and Android apps.',
  noAlternatives: 'Only novels from a site can be compared with other sites.',
} as const;

/** One site's search, at most. */
const SEARCH_TIMEOUT = 90_000;
/** The whole alternatives check, at most: Ranobes alone takes four pages at 8 s each. */
const ALTERNATIVES_TIMEOUT = 300_000;
/** Hits whose title matches the query less than this are other novels the page linked. */
const SEARCH_MIN_MATCH = 0.3;
/** A candidate's title must match the original's this well to be compared. */
const CANDIDATE_MIN_MATCH = 0.75;
/** Candidates compared per site. */
const CANDIDATES_PER_SITE = 2;
const SEARCH_LIMIT = 12;
/**
 * The shorter chapter must hold at least this share of the longer one's words for a
 * `same` verdict, so a stub or a preview isn't taken for the whole chapter.
 */
const MIN_LENGTH_RATIO = 0.5;

export interface DiscoverService {
  sites(): DiscoverSitesResponse;
  /** One site's novels matching `query`, best match first. */
  search(site: string, query: string): Promise<DiscoverSearchResponse>;
  /** Other sites with the same translation as the novel at `url`. */
  alternatives(url: string): Promise<AlternativesResponse>;
}

const ref = (adapter: Adapter): SourceRef => ({ key: adapter.source, name: adapter.name });

export function createDiscoverService(options: {
  db: Queryable;
  registry: Registry;
  fetcher: Fetcher | null;
  logger: Logger;
}): DiscoverService {
  const { db, registry, fetcher, logger } = options;

  const available = (adapter: Adapter) =>
    fetcher !== null && (!adapter.searchNeedsWebView || fetcher.renderer !== undefined);

  function requireFetcher(): Fetcher {
    if (!fetcher) throw new AppError(503, DISCOVER_MESSAGES.noFetching);
    return fetcher;
  }

  /** `hits` ranked against `query`, the unrelated ones dropped, with what the catalog knows. */
  async function rank(
    adapter: Adapter,
    query: string,
    hits: SearchHit[],
    minimum: number,
  ): Promise<DiscoverHit[]> {
    const scored = hits
      .map((hit, order) => ({ hit, order, match: titleSimilarity(query, hit.title) }))
      // A site whose search is an API answers only matches, under titles that can differ
      // from the one searched (another translation of the name): those are all kept.
      .filter((entry) => adapter.searchMatchesOnly || entry.match >= minimum)
      .sort((a, b) => b.match - a.match || a.order - b.order)
      .slice(0, SEARCH_LIMIT);
    return Promise.all(
      scored.map(async ({ hit, match }) => {
        const stored = await findNovelBySourceUrl(db, hit.url);
        return {
          ...hit,
          match: Math.round(match * 100) / 100,
          novelId: stored?.novelId ?? null,
          inLibrary: stored?.inLibrary ?? false,
        };
      }),
    );
  }

  /** The chapter `pickChapter` chooses among the novel's first chapters, or a 404. */
  function pickedChapter(adapter: Adapter, refs: ChapterRef[], number: number | null) {
    const chapter = pickChapter(refs, number);
    if (!chapter) throw new AppError(404, `${adapter.name} lists no chapters for this novel.`);
    return chapter;
  }

  /** A chapter's title and text. */
  async function readChapter(adapter: Adapter, session: SourceSession, chapter: ChapterRef) {
    const page = await adapter.fetchChapter(session, chapter);
    return { title: chapter.title || page.title || '', text: htmlToText(page.html) };
  }

  const problemOf = (adapter: Adapter, error: unknown) =>
    error instanceof AppError ? error.message : classify(error).userMessage(adapter.name, true);

  return {
    sites() {
      return {
        sites: registry.adapters
          .filter((adapter) => adapter.searchable)
          .map((adapter) => ({
            ...ref(adapter),
            machineTranslated: adapter.machineTranslated,
            needsWebView: adapter.searchNeedsWebView,
            available: available(adapter),
          })),
      };
    },

    async search(key, query) {
      const adapter = registry.adapters.find((site) => site.source === key && site.searchable);
      if (!adapter) throw new AppError(404, DISCOVER_MESSAGES.unknownSite);
      const reach = requireFetcher();
      if (!available(adapter)) throw new AppError(409, DISCOVER_MESSAGES.needsWebView);
      const session = new SourceSession(reach, AbortSignal.timeout(SEARCH_TIMEOUT));
      let hits: SearchHit[];
      try {
        hits = await adapter.search(session, query);
      } catch (error) {
        logger.warn({ err: error, site: key }, 'site search failed');
        throw new AppError(502, problemOf(adapter, error));
      }
      return { site: ref(adapter), hits: await rank(adapter, query, hits, SEARCH_MIN_MATCH) };
    },

    async alternatives(url) {
      const reach = requireFetcher();
      let original: Adapter;
      let canonical: string;
      try {
        original = registry.forUrl(url);
        canonical = original.canonicalize(url);
      } catch (error) {
        throw new AppError(400, classify(error).userMessage('the site', true));
      }
      const session = new SourceSession(reach, AbortSignal.timeout(ALTERNATIVES_TIMEOUT));

      let title: string;
      try {
        title = (await original.fetchNovel(session, canonical)).title.trim();
      } catch (error) {
        logger.warn({ err: error, url }, 'alternatives: could not read the original');
        throw new AppError(502, problemOf(original, error));
      }

      // The original's chapter and the other sites' searches go side by side: each site
      // has its own place in the throttle. Sites number their first chapters differently
      // (a prologue, a "chapter 0" of notes), so the chapter compared is the original's
      // first one numbered 1 or more, and each candidate's chapter of the same number.
      const originalPick = original
        .fetchFirstChapters(session, canonical)
        .then((refs) => pickedChapter(original, refs, null));
      const originalChapter = originalPick
        .then((chapter) => readChapter(original, session, chapter))
        .then(
          (chapter) => ({ chapter, problem: null }),
          (error: unknown) => ({ chapter: null, problem: problemOf(original, error) }),
        );
      const sites = registry.adapters.filter(
        (adapter) =>
          adapter !== original &&
          adapter.searchable &&
          !adapter.machineTranslated &&
          available(adapter),
      );
      const searched: AlternativeSearch[] = [];
      const compared = await Promise.all(
        sites.map(async (site): Promise<Alternative[]> => {
          let hits: DiscoverHit[];
          try {
            hits = await rank(site, title, await site.search(session, title), CANDIDATE_MIN_MATCH);
            searched.push({ site: ref(site), problem: null });
          } catch (error) {
            searched.push({ site: ref(site), problem: problemOf(site, error) });
            return [];
          }
          const candidates = hits
            .filter((hit) => hit.match >= CANDIDATE_MIN_MATCH)
            .slice(0, CANDIDATES_PER_SITE);
          return Promise.all(
            candidates.map(async (hit) => {
              const base = { ...hit, site: ref(site) };
              let chapter: { title: string; text: string };
              try {
                const [refs, theirPick] = await Promise.all([
                  site.fetchFirstChapters(session, hit.url),
                  originalPick.catch(() => null),
                ]);
                const number = theirPick ? chapterNumber(theirPick.title) : null;
                chapter = await readChapter(site, session, pickedChapter(site, refs, number));
              } catch (error) {
                return unchecked(base, problemOf(site, error));
              }
              const theirs = await originalChapter;
              if (!theirs.chapter) return unchecked(base, null, chapter.title);
              return judge(base, theirs.chapter.text, chapter);
            }),
          );
        }),
      );
      const mine = await originalChapter;
      const order = { same: 0, similar: 1, different: 3, unchecked: 2 } as const;
      return {
        original: {
          site: ref(original),
          url: canonical,
          title,
          firstChapter: mine.chapter?.title ?? null,
          problem: mine.problem,
        },
        alternatives: compared
          .flat()
          .sort(
            (a, b) =>
              order[a.verdict] - order[b.verdict] ||
              (b.similarity ?? 0) - (a.similarity ?? 0) ||
              b.match - a.match,
          ),
        searched: searched.sort((a, b) => a.site.name.localeCompare(b.site.name)),
      };
    },
  };
}

/** A chapter's number from its title ("Chapter 12: …", "Ch. 12", "12 - …"); null without one. */
export function chapterNumber(title: string): number | null {
  const match =
    /\b(?:chapter|ch\.?|episode|ep\.?)\s*(\d+)/i.exec(title) ?? /^\s*(\d+)\b/.exec(title);
  return match ? Number(match[1]) : null;
}

/**
 * The chapter to compare among a novel's first chapters: the one numbered `number` when
 * there is one, otherwise the first numbered 1 or more, otherwise the first.
 */
export function pickChapter(refs: ChapterRef[], number: number | null): ChapterRef | null {
  if (number !== null) {
    const same = refs.find((chapter) => chapterNumber(chapter.title) === number);
    if (same) return same;
  }
  return refs.find((chapter) => (chapterNumber(chapter.title) ?? 0) >= 1) ?? refs[0] ?? null;
}

function unchecked(
  base: DiscoverHit & { site: SourceRef },
  problem: string | null,
  firstChapter: string | null = null,
): Alternative {
  return { ...base, verdict: 'unchecked', similarity: null, firstChapter, problem };
}

/** The verdict on a candidate whose first chapter could be read. */
function judge(
  base: DiscoverHit & { site: SourceRef },
  originalText: string,
  chapter: { title: string; text: string },
): Alternative {
  const similarity = textSimilarity(originalText, chapter.text);
  const lengths = [words(originalText).length, words(chapter.text).length];
  const ratio = Math.min(...lengths) / Math.max(1, ...lengths);
  const verdict =
    similarity >= SAME_TRANSLATION && ratio >= MIN_LENGTH_RATIO
      ? 'same'
      : similarity >= SIMILAR_TRANSLATION
        ? 'similar'
        : 'different';
  return {
    ...base,
    verdict,
    similarity: Math.round(similarity * 100) / 100,
    firstChapter: chapter.title,
    problem: null,
  };
}
