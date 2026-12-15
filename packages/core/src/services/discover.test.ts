import { describe, expect, it } from 'vitest';
import { FakeSite, jsonResponse } from '../../test/sites.js';
import type { Queryable } from '../db/database.js';
import { AppError } from '../errors.js';
import { silentLogger } from '../logger.js';
import {
  Adapter,
  type ChapterHtml,
  type ChapterRef,
  type NovelMeta,
  type SearchHit,
} from '../scraper/adapters/base.js';
import { Registry } from '../scraper/adapters/registry.js';
import { WtrLabAdapter } from '../scraper/adapters/wtr-lab/index.js';
import { StructureChanged } from '../scraper/errors.js';
import { HostThrottle, type SourceSession } from '../scraper/session.js';
import { chapterNumber, createDiscoverService, pickChapter } from './discover.js';

const CHAPTER_ONE = `Sunny woke up to the sound of chains. The slave caravan was moving through
the mountains, and the cold bit through his thin clothes. He remembered the Spell and the
Nightmare that waited for him, and he knew he had very little time left to prepare. The other
slaves were silent; only the old scholar murmured about the Forgotten Shore.`;
const OTHER_TRANSLATION = `The rattling of chains woke Sunny. Through the mountain pass the
caravan of slaves crawled on, and his worn garments were no match for the biting cold. The
Nightmare Spell was coming, he recalled, with hardly any time to get ready. Nobody spoke,
except the elderly scholar, who whispered of the Forgotten Shore.`;

/** A site held in memory: its novels by URL, each with a title and a first chapter. */
class MemorySite extends Adapter {
  readonly source: string;
  readonly name: string;
  readonly homeUrl: string;
  readonly hosts: ReadonlySet<string>;
  override readonly machineTranslated: boolean;
  readonly novels = new Map<string, { title: string; chapter: string | Error }>();
  searches = 0;
  failSearch: Error | null = null;

  constructor(source: string, name: string, options: { machineTranslated?: boolean } = {}) {
    super();
    this.source = source;
    this.name = name;
    this.homeUrl = `https://${source}.test`;
    this.hosts = new Set([`${source}.test`]);
    this.machineTranslated = options.machineTranslated ?? false;
  }

  add(slug: string, title: string, chapter: string | Error): string {
    const url = `${this.homeUrl}/novel/${slug}`;
    this.novels.set(url, { title, chapter });
    return url;
  }

  canonicalize(url: string): string {
    return url.replace(/\/chapter-\d+$/, '');
  }

  protected override searchUrl(): string {
    return `${this.homeUrl}/search`;
  }

  override search(_session: SourceSession, query: string): Promise<SearchHit[]> {
    this.searches += 1;
    if (this.failSearch) return Promise.reject(this.failSearch);
    const words = query.toLowerCase().split(' ');
    return Promise.resolve(
      [...this.novels]
        .filter(([, novel]) => words.some((word) => novel.title.toLowerCase().includes(word)))
        .map(([url, novel]) => ({
          url,
          title: novel.title,
          author: null,
          coverUrl: null,
          chapters: 10,
        })),
    );
  }

  fetchNovel(_session: SourceSession, url: string): Promise<NovelMeta> {
    const novel = this.novels.get(url);
    if (!novel) return Promise.reject(new StructureChanged(`no novel at ${url}`));
    return Promise.resolve({
      title: novel.title,
      author: null,
      description: null,
      tags: [],
      coverUrl: null,
    });
  }

  fetchChapterList(_session: SourceSession, url: string): Promise<ChapterRef[]> {
    return Promise.resolve([{ url: `${url}/chapter-1`, title: 'Chapter 1', publishedAt: null }]);
  }

  fetchChapter(_session: SourceSession, ref: ChapterRef): Promise<ChapterHtml> {
    const novel = this.novels.get(this.canonicalize(ref.url));
    if (!novel) return Promise.reject(new StructureChanged(`no chapter at ${ref.url}`));
    if (novel.chapter instanceof Error) return Promise.reject(novel.chapter);
    return Promise.resolve({ url: ref.url, html: `<p>${novel.chapter}</p>`, title: 'Chapter 1' });
  }
}

const noCatalog: Queryable = { query: () => Promise.resolve({ rows: [] }) } as never;

function setup(adapters: Adapter[], options: { fake?: FakeSite } = {}) {
  const fake = options.fake ?? new FakeSite();
  return createDiscoverService({
    db: noCatalog,
    registry: new Registry(adapters),
    fetcher: { http: fake, throttle: new HostThrottle(0), renderer: fake },
    logger: silentLogger,
  });
}

describe('finding a faster copy of a novel', () => {
  it('offers a site whose first chapter is the same translation, and not one with another', async () => {
    const ranobes = new MemorySite('ranobes', 'Ranobes');
    const fire = new MemorySite('fire', 'Novel Fire');
    const other = new MemorySite('other', 'Other Site');
    const mtl = new MemorySite('mtl', 'MTL Site', { machineTranslated: true });
    const url = ranobes.add('shadow-slave', 'Shadow Slave', CHAPTER_ONE);
    const copy = fire.add('shadow-slave', 'Shadow Slave', `Read at fire.test! ${CHAPTER_ONE}`);
    other.add('shadow-slave', 'Shadow Slave', OTHER_TRANSLATION);
    fire.add('slave-of-shadows', 'Slave of Shadows (Fan Translation)', CHAPTER_ONE);
    mtl.add('shadow-slave', 'Shadow Slave', CHAPTER_ONE);

    const result = await setup([ranobes, fire, other, mtl]).alternatives(`${url}/chapter-9`);

    expect(result.original).toMatchObject({ title: 'Shadow Slave', url, problem: null });
    expect(result.alternatives.map((found) => [found.site.name, found.verdict])).toEqual([
      ['Novel Fire', 'same'],
      ['Other Site', 'different'],
    ]);
    expect(result.alternatives[0]).toMatchObject({ url: copy, firstChapter: 'Chapter 1' });
    expect(result.alternatives[0]!.similarity).toBeGreaterThan(0.9);
    // A machine-translation site is never searched for a human translation.
    expect(mtl.searches).toBe(0);
    expect(result.searched.map((entry) => entry.site.name)).toEqual(['Novel Fire', 'Other Site']);
  });

  it('says why a site could not be searched or a chapter could not be read', async () => {
    const ranobes = new MemorySite('ranobes', 'Ranobes');
    const fire = new MemorySite('fire', 'Novel Fire');
    const down = new MemorySite('down', 'Down Site');
    const url = ranobes.add('shadow-slave', 'Shadow Slave', CHAPTER_ONE);
    fire.add('shadow-slave', 'Shadow Slave', new StructureChanged('no chapter text'));
    down.failSearch = new StructureChanged('no results list');

    const result = await setup([ranobes, fire, down]).alternatives(url);
    expect(result.alternatives).toMatchObject([
      { site: { name: 'Novel Fire' }, verdict: 'unchecked', similarity: null },
    ]);
    expect(result.alternatives[0]!.problem).toMatch(/Novel Fire/);
    expect(result.searched.find((entry) => entry.site.name === 'Down Site')?.problem).toMatch(
      /Down Site/,
    );
  });

  it('refuses an address no site knows', async () => {
    const error = await setup([new MemorySite('ranobes', 'Ranobes')])
      .alternatives('https://unknown.test/novel/1')
      .catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(AppError);
    expect((error as AppError).status).toBe(400);
  });
});

describe('searching a site by name', () => {
  it('ranks matches first and drops novels the page linked that are not matches', async () => {
    const fire = new MemorySite('fire', 'Novel Fire');
    fire.add('slave-of-shadows', 'Slave of the Shadows', CHAPTER_ONE);
    fire.add('shadow-slave', 'Shadow Slave', CHAPTER_ONE);
    fire.add('slave-trader', 'The Slave Trader', CHAPTER_ONE);
    fire.add('shadowless', 'Shadowless Night', CHAPTER_ONE);
    const { hits } = await setup([fire]).search('fire', 'shadow slave');
    expect(hits.map((hit) => [hit.title, hit.match])).toEqual([
      ['Shadow Slave', 1],
      ['Slave of the Shadows', 0.5],
      ['The Slave Trader', 0.5],
    ]);
  });

  it("keeps every hit of a site whose search answers only matches (WTR Lab's API)", async () => {
    const fake = new FakeSite().add(
      'https://wtr-lab.com/api/search',
      jsonResponse({
        success: true,
        data: [
          {
            raw_id: 30487,
            slug: 'the-shadowed-servant',
            chapter_count: 1004,
            data: {
              title: 'The Shadowed Servant',
              author: 'Xiao',
              image: 'https://img.test/c.png',
            },
          },
          { raw_id: 'x', slug: 'broken', data: { title: 'No id' } },
        ],
      }),
    );
    const { site, hits } = await setup([new WtrLabAdapter()], { fake }).search(
      'wtr_lab',
      'shadow slave',
    );
    expect(site).toEqual({ key: 'wtr_lab', name: 'WTR Lab' });
    expect(hits).toEqual([
      {
        url: 'https://wtr-lab.com/en/novel/30487/the-shadowed-servant',
        title: 'The Shadowed Servant',
        author: 'Xiao',
        coverUrl: 'https://img.test/c.png',
        chapters: 1004,
        match: 0,
        novelId: null,
        inLibrary: false,
      },
    ]);
    expect(fake.log[0]).toMatchObject({ method: 'POST', body: '{"text":"shadow slave"}' });
  });

  it('turns a site failure into a message for the reader', async () => {
    const fire = new MemorySite('fire', 'Novel Fire');
    fire.failSearch = new StructureChanged('no results list');
    const error = await setup([fire])
      .search('fire', 'shadow')
      .catch((caught: unknown) => caught);
    expect(error).toMatchObject({ status: 502 });
    expect((error as AppError).message).toMatch(/Novel Fire/);
  });

  it('lists the searchable sites, and says which need the web view', () => {
    const fire = new MemorySite('fire', 'Novel Fire');
    expect(setup([fire, new WtrLabAdapter()]).sites().sites).toEqual([
      {
        key: 'fire',
        name: 'Novel Fire',
        machineTranslated: false,
        needsWebView: false,
        available: true,
      },
      {
        key: 'wtr_lab',
        name: 'WTR Lab',
        machineTranslated: true,
        needsWebView: false,
        available: true,
      },
    ]);
  });
});

describe('choosing the chapter to compare', () => {
  const chapters = (...titles: string[]): ChapterRef[] =>
    titles.map((title, index) => ({ url: `https://a.test/${index}`, title, publishedAt: null }));

  it('reads the number from the usual ways of titling a chapter', () => {
    expect(chapterNumber('Chapter 12: The Exiled')).toBe(12);
    expect(chapterNumber('Ch. 3 - Dawn')).toBe(3);
    expect(chapterNumber('7 - Seven')).toBe(7);
    expect(chapterNumber('Prologue')).toBeNull();
  });

  it("skips a chapter 0 and a prologue, so they aren't compared with another site's chapter 1", () => {
    const ranobes = chapters('Chapter 0: The Nightmare Spell', 'Chapter 1: Nightmare Begins');
    expect(pickChapter(ranobes, null)?.title).toBe('Chapter 1: Nightmare Begins');
    expect(pickChapter(chapters('Prologue', 'Chapter 1'), null)?.title).toBe('Chapter 1');
  });

  it("takes the candidate's chapter of the original's number, or its first numbered one", () => {
    const candidate = chapters('Chapter 1: Nightmare Begins', 'Chapter 2: Sunny');
    expect(pickChapter(candidate, 2)?.title).toBe('Chapter 2: Sunny');
    expect(pickChapter(candidate, 40)?.title).toBe('Chapter 1: Nightmare Begins');
    expect(pickChapter(chapters('Foreword'), null)?.title).toBe('Foreword');
    expect(pickChapter([], null)).toBeNull();
  });
});
