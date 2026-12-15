// How alike two titles, or two chapters, are. Titles are compared word by word, so
// "Shadow Slave" finds "Shadow Slave (Web Novel)". Chapters are compared by runs of words:
// two copies of one translation share nearly all of them, even with a site's notes and
// ads around the text, while two translations of the same chapter share almost none.

/** Lower-case words, without punctuation or accents. */
export function words(text: string): string[] {
  return text
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
}

/** Words too common in titles to tell two novels apart. */
const TITLE_FILLER = new Set([
  'the',
  'a',
  'an',
  'of',
  'in',
  'to',
  'and',
  'novel',
  'web',
  'wn',
  'ln',
]);

const titleWords = (title: string) => {
  const all = words(title);
  const kept = all.filter((word) => !TITLE_FILLER.has(word));
  return kept.length > 0 ? kept : all;
};

/**
 * 0 to 1: how well `title` answers `query`. 1 when every word of the query is in the
 * title and nothing else is; lower as either has words the other lacks.
 */
export function titleSimilarity(query: string, title: string): number {
  const asked = titleWords(query);
  const found = titleWords(title);
  if (asked.length === 0 || found.length === 0) return 0;
  const pool = new Map<string, number>();
  for (const word of found) pool.set(word, (pool.get(word) ?? 0) + 1);
  let shared = 0;
  for (const word of asked) {
    const left = pool.get(word) ?? 0;
    if (left > 0) {
      shared += 1;
      pool.set(word, left - 1);
    }
  }
  // Dice coefficient, weighted toward the query: a long subtitle costs less than a
  // missing word.
  const recall = shared / asked.length;
  const precision = shared / found.length;
  return recall === 0 ? 0 : (2 * recall * precision + recall) / (recall + precision + 1);
}

const SHINGLE = 4;

function shingles(text: string): Set<string> {
  const list = words(text);
  const set = new Set<string>();
  for (let index = 0; index + SHINGLE <= list.length; index += 1) {
    set.add(list.slice(index, index + SHINGLE).join(' '));
  }
  return set;
}

/**
 * 0 to 1: how much of the shorter chapter appears, in runs of four words, in the other.
 * Copies of one translation score near 1; different translations near 0.
 */
export function textSimilarity(first: string, second: string): number {
  const a = shingles(first);
  const b = shingles(second);
  const smaller = a.size <= b.size ? a : b;
  const larger = smaller === a ? b : a;
  if (smaller.size === 0) return 0;
  let shared = 0;
  for (const shingle of smaller) if (larger.has(shingle)) shared += 1;
  return shared / smaller.size;
}

/** Above this, two chapters are one translation. */
export const SAME_TRANSLATION = 0.6;
/** Above this, they share much of their text: probably one translation, edited. */
export const SIMILAR_TRANSLATION = 0.3;
