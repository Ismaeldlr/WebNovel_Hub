// Ranobes' page structure: when the site changes its layout, this is the file to update.

/** On every real page, never on DDoS-Guard's check page: rendering waits for it. */
export const PAGE_LOADED = '#dle-content';

// Novel page (https://ranobes.net/novels/<id>-<slug>.html)
/** Structured metadata: {"@type": "Product", "name", "image", "author": {"name"}}. */
export const LD_JSON = 'script[type="application/ld+json"]';
export const TITLE = 'h1.title';
/**
 * The novel's details list ("Status in COO: Ongoing", "Translation: …"), whose status links
 * go to tag pages: the translation's status, when it has one, then the original's. Only
 * inside the list: the site's menus link "Completed novels" too.
 */
export const TRANSLATION_STATUS = '.r-fullstory-spec a[href*="/status-trs/"]';
export const ORIGINAL_STATUS = '.r-fullstory-spec a[href*="/status-end/"]';
export const DESCRIPTION = '.moreless__full';
/** The "Collapse" link inside the full description. */
export const DESCRIPTION_TOGGLE = '.moreless__toggle';
export const DESCRIPTION_FALLBACK = 'meta[name="description"]';
export const GENRES = '#mc-fs-genre a';
export const COVER_META = 'meta[property="og:image"]';
export const COVER = '.poster img';

/**
 * The chapter index (https://ranobes.net/chapters/<id>/ and …/page/<n>/) as JSON:
 * `{"book_title", "book_link", "chapters": [{"id", "title", "date", "link"}], "pages_count",
 * "count_all", …}`. Each page lists 25 chapters, newest first. Since December 2026 it is
 * the text of this script element, which `window.__DATA__` is then parsed from.
 */
export const INDEX_DATA = 'script#chapters-data';
/** The index data as it was before: `window.__DATA__ = {…}` inline in a script. */
export const INDEX_DATA_MARKER = /window\.__DATA__\s*=\s*(?=\{)/;

// Chapter page (https://ranobes.net/<slug>-<id>/<chapter id>.html)
export const CHAPTER_TITLE = 'h1';
export const CHAPTER_CONTENT = '#arrticle';
/** Ad slots inside the chapter text. */
export const CHAPTER_JUNK = ".free-support-top, [id^='bg-ssp']";
