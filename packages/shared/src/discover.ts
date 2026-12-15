import type { SourceRef } from './sources.js';

/** Limits of GET /discover/search?q=. */
export const DISCOVER_QUERY_LIMITS = { minLength: 2, maxLength: 120 } as const;

/** A site that can be searched by name. */
export interface DiscoverSite extends SourceRef {
  /** Its chapters are machine translations (WTR Lab, for example). */
  machineTranslated: boolean;
  /** Searching it loads pages in the app's web view, which is slower. */
  needsWebView: boolean;
  /** False when this device can't search it (a web view site in the browser build). */
  available: boolean;
}

/** Response of GET /discover/sites: searchable sites, in the order the app lists them. */
export interface DiscoverSitesResponse {
  sites: DiscoverSite[];
}

/** A novel found on a site by its name. */
export interface DiscoverHit {
  /** The novel's address on the site: what POST /import/url takes. */
  url: string;
  title: string;
  author: string | null;
  coverUrl: string | null;
  /** Chapters on the site, when its search says. */
  chapters: number | null;
  /** 0 to 1: how well the title matches what was searched. */
  match: number;
  /** The novel is in the catalog already (imported from this address). */
  novelId: string | null;
  inLibrary: boolean;
}

/** Response of GET /discover/search?site=&q=: one site's matches, best first. */
export interface DiscoverSearchResponse {
  site: SourceRef;
  hits: DiscoverHit[];
}

/**
 * How a candidate's first chapter compares with the original's:
 * - `same`: one translation (nearly all of the text matches);
 * - `similar`: much of the text matches, perhaps the same translation edited;
 * - `different`: another translation, or another novel;
 * - `unchecked`: the chapter couldn't be read, see `problem`.
 */
export type AlternativeVerdict = 'same' | 'similar' | 'different' | 'unchecked';

/** Another site's copy of a novel, as GET /discover/alternatives found it. */
export interface Alternative extends DiscoverHit {
  site: SourceRef;
  verdict: AlternativeVerdict;
  /** 0 to 1: how much of the first chapter's text matches; null when unchecked. */
  similarity: number | null;
  /** The candidate's first chapter, as its site names it. */
  firstChapter: string | null;
  /** Why the chapter couldn't be compared, worded for the reader. */
  problem: string | null;
}

/** A site searched for alternatives, and why it couldn't be, if it couldn't. */
export interface AlternativeSearch {
  site: SourceRef;
  problem: string | null;
}

/**
 * Response of GET /discover/alternatives?url=: other sites holding the same translation of
 * the novel at `url`, so it can be imported from a faster one. Candidates come best first:
 * `same` ones, then by similarity.
 */
export interface AlternativesResponse {
  original: {
    site: SourceRef;
    url: string;
    title: string;
    firstChapter: string | null;
    /** Why the original's first chapter couldn't be read; nothing is compared then. */
    problem: string | null;
  };
  alternatives: Alternative[];
  searched: AlternativeSearch[];
}
