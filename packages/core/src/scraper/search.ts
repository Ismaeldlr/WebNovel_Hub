// Reading a site's search page without knowing its layout: every link on it that the
// site's adapter recognizes as one of its novels (or a chapter of one) is grouped by the
// novel it names. A group's title is the link text shown as a heading, its cover the
// image inside one of its links, and a link such as "1,234 Chapters" gives the count.
// Pages also link novels outside the results (sidebars, "popular this week"), so the
// caller ranks hits against what was searched and drops those that don't match.
import type { Adapter, SearchHit } from './adapters/base.js';
import * as html from './adapters/html.js';
import { resolveUrl } from './urls.js';

/** Link texts that name a chapter, not the novel. */
const CHAPTER_TEXT = /^(?:ch(?:apter|\.)?|ep(?:isode)?|vol(?:ume)?|part|prologue|epilogue)\b/i;
const CHAPTER_COUNT = /^([\d,.]+)\s*(?:chapters?|chs?\.?)$/i;
const HEADING = /^H[1-6]$/;
const TITLE_INSIDE = 'h1, h2, h3, h4, h5, h6, [class*="title"]';
/** How far up from a result's link its cover is looked for. */
const COVER_DEPTH = 4;

interface Group {
  url: string;
  headed: string | null;
  titled: string | null;
  texts: string[];
  coverUrl: string | null;
  chapters: number | null;
  links: html.HTMLElement[];
}

/** Whether `node` is a heading or sits inside one (within a few levels). */
function inHeading(node: html.HTMLElement): boolean {
  let current: html.HTMLElement | null = node;
  for (let depth = 0; current && depth < 3; depth += 1) {
    if (HEADING.test(current.tagName ?? '')) return true;
    const classes = current.getAttribute?.('class') ?? '';
    if (/(?:^|[\s_-])(?:title|name|tit)(?:$|[\s_-])/i.test(classes)) return true;
    current = current.parentNode;
  }
  return node.querySelector('h1, h2, h3, h4, h5, h6') !== null;
}

/** The novels a search page links to, in the order they first appear. */
export function searchHits(adapter: Adapter, page: string, base: string): SearchHit[] {
  const root = html.parse(page);
  const groups = new Map<string, Group>();
  for (const link of root.querySelectorAll('a[href]')) {
    const href = link.getAttribute('href') ?? '';
    if (!href || href.startsWith('#') || href.startsWith('javascript:')) continue;
    let canonical: string;
    try {
      const absolute = resolveUrl(href, base);
      if (absolute === null || !adapter.matches(absolute)) continue;
      canonical = adapter.canonicalize(absolute);
    } catch {
      continue; // a page of the site that isn't a novel: a tag, a filter, a sign-in link
    }
    let group = groups.get(canonical);
    if (!group) {
      group = {
        url: canonical,
        headed: null,
        titled: null,
        texts: [],
        coverUrl: null,
        chapters: null,
        links: [],
      };
      groups.set(canonical, group);
    }
    // A link around a whole result card holds the title as a heading among other text.
    const inner = link.querySelector(TITLE_INSIDE);
    const text = html.text(inner) || html.text(link);
    const titleAttribute = html.clean(link.getAttribute('title'));
    const count = CHAPTER_COUNT.exec(text);
    if (count) {
      group.chapters ??= Number(count[1]!.replace(/[,.]/g, ''));
    } else if (text && !CHAPTER_TEXT.test(text)) {
      if (inner || inHeading(link)) group.headed ??= text;
      group.links.push(link);
      group.texts.push(text);
    }
    if (titleAttribute && !CHAPTER_TEXT.test(titleAttribute)) group.titled ??= titleAttribute;
    const image = link.querySelector('img');
    if (image) {
      group.titled ??= html.clean(image.getAttribute('alt'));
      group.coverUrl ??= html.imageUrl(image, base);
    }
  }

  const hits: SearchHit[] = [];
  for (const group of groups.values()) {
    group.coverUrl ??= nearbyCover(adapter, group, base);
    const longest = group.texts.reduce<string | null>(
      (best, text) => (best === null || text.length > best.length ? text : best),
      null,
    );
    const title = group.headed ?? group.titled ?? longest;
    if (!title) continue;
    hits.push({
      url: group.url,
      title,
      author: null,
      coverUrl: group.coverUrl,
      chapters: group.chapters,
    });
  }
  return hits;
}

/**
 * A cover beside a result's link rather than inside it: the first image in the closest
 * element around the link that links no other novel.
 */
function nearbyCover(adapter: Adapter, group: Group, base: string): string | null {
  for (const link of group.links) {
    let current = link.parentNode;
    for (let depth = 0; current && depth < COVER_DEPTH; depth += 1) {
      const others = current.querySelectorAll('a[href]').some((other) => {
        const absolute = resolveUrl(other.getAttribute('href') ?? '', base);
        if (absolute === null || !adapter.matches(absolute)) return false;
        try {
          return adapter.canonicalize(absolute) !== group.url;
        } catch {
          return false;
        }
      });
      if (others) break;
      const image = current.querySelector('img');
      if (image) return html.imageUrl(image, base);
      current = current.parentNode;
    }
  }
  return null;
}
