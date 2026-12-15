import type {
  Alternative,
  AlternativesResponse,
  DiscoverHit,
  FullFetch,
} from '@webnovel-hub/shared';
import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { addNovel, type FakeApi, fakeApi } from '../../test/fakeApi';
import { renderApp } from '../../test/renderApp';

const SLOW = { timeout: 6_000 };
const RANOBES_URL = 'https://ranobes.net/chapters/1234/';
const NOVEL_FIRE_URL = 'https://novelfire.net/book/shadow-slave';

function hit(change: Partial<DiscoverHit> = {}): DiscoverHit {
  return {
    url: RANOBES_URL,
    title: 'Shadow Slave',
    author: 'Guiltythree',
    coverUrl: null,
    chapters: 2_500,
    match: 1,
    novelId: null,
    inLibrary: false,
    ...change,
  };
}

function alternatives(found: Partial<Alternative>[]): AlternativesResponse {
  return {
    original: {
      site: { key: 'ranobes', name: 'Ranobes' },
      url: RANOBES_URL,
      title: 'Shadow Slave',
      firstChapter: 'Chapter 1: Nightmare Begins',
      problem: null,
    },
    alternatives: found.map((change) => ({
      ...hit({ url: NOVEL_FIRE_URL }),
      site: { key: 'novel_fire', name: 'Novel Fire' },
      verdict: 'same',
      similarity: 0.97,
      firstChapter: 'Chapter 1: Nightmare Begins',
      problem: null,
      ...change,
    })),
    searched: [{ site: { key: 'novel_fire', name: 'Novel Fire' }, problem: null }],
  };
}

function fetchAll(api: FakeApi, novelId: string, change: Partial<FullFetch>) {
  api.fullFetches.set(novelId, {
    id: `fetch-all-${novelId}`,
    status: 'running',
    progressMessage: 'Fetched 2 of 4 chapters',
    progressPercent: 50,
    queuedBehind: 0,
    error: null,
    canCancel: true,
    result: null,
    createdAt: new Date().toISOString(),
    startedAt: new Date().toISOString(),
    finishedAt: null,
    ...change,
  });
}

describe('Add Novels → Search by name', () => {
  it('searches each chosen site and imports a match', async () => {
    const api = fakeApi();
    api.discoverHits = {
      wtr_lab: [
        hit({
          url: 'https://wtr-lab.com/en/novel/2/shadow-slave',
          title: 'Shadow Slave',
          chapters: 2_400,
        }),
      ],
      ranobes: [hit()],
      novel_fire: { status: 502, error: "We couldn't reach Novel Fire." },
    };
    const { user } = renderApp('/add');
    await user.click(await screen.findByRole('tab', { name: 'Search by name' }));
    await user.type(await screen.findByRole('searchbox', { name: 'Novel name' }), 'shadow slave');
    await user.click(screen.getByRole('button', { name: 'Search' }));

    const results = await screen.findByRole('region', { name: 'Results for “shadow slave”' });
    expect(await within(results).findByRole('heading', { name: /WTR Lab/ })).toBeVisible();
    expect(
      await within(results).findByText("We couldn't reach Novel Fire.", {}, SLOW),
    ).toBeVisible();
    expect(within(results).getByText('Machine translation')).toBeVisible();
    expect(api.discoverSearches).toEqual(
      expect.arrayContaining(['wtr_lab:shadow slave', 'ranobes:shadow slave']),
    );

    const wtrLab = within(results).getAllByRole('listitem')[0]!;
    expect(within(wtrLab).getByText('Guiltythree · 2,400 chapters')).toBeVisible();
    await user.click(within(wtrLab).getByRole('button', { name: 'Import' }));
    expect(
      await screen.findByRole('heading', { name: 'Importing from WTR Lab' }, SLOW),
    ).toBeVisible();
  }, 20_000);

  it('remembers which sites to search', async () => {
    const api = fakeApi();
    const { user } = renderApp('/add?from=search');
    const ranobes = await screen.findByRole('button', { name: 'Ranobes' });
    expect(ranobes).toHaveAttribute('aria-pressed', 'true');
    await user.click(ranobes);
    expect(ranobes).toHaveAttribute('aria-pressed', 'false');

    await user.type(screen.getByRole('searchbox', { name: 'Novel name' }), 'lord');
    await user.click(screen.getByRole('button', { name: 'Search' }));
    await waitFor(() => expect(api.discoverSearches).toContain('wtr_lab:lord'));
    expect(api.discoverSearches).not.toContain('ranobes:lord');
  });
});

describe('a faster copy of a Ranobes novel', () => {
  it('finds the same translation on another site and imports it from there', async () => {
    const api = fakeApi();
    let open!: () => void;
    api.alternativesGate = new Promise((resolve) => (open = resolve));
    api.alternatives = alternatives([{}]);
    const { user } = renderApp('/add');
    await screen.findByRole('heading', { name: 'Supported sites' });
    await user.type(screen.getByRole('textbox', { name: 'Novel address' }), RANOBES_URL);
    await user.click(screen.getByRole('button', { name: 'Import' }));

    expect(await screen.findByRole('heading', { name: 'Looking for a faster copy' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Skip and import from Ranobes' })).toBeVisible();
    open();

    expect(
      await screen.findByRole('heading', { name: 'Same translation on Novel Fire' }, SLOW),
    ).toBeVisible();
    expect(screen.getByText(/Chapter 1 matches 97%/)).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Import from Novel Fire' }));
    await waitFor(() => expect(api.calls).toContain('POST /import/url'));
    expect([...api.jobs.values()].at(-1)?.url).toBe(NOVEL_FIRE_URL);
  }, 20_000);

  it('imports from Ranobes when no other site has the same translation', async () => {
    const api = fakeApi();
    api.alternatives = alternatives([{ verdict: 'different', similarity: 0.04 }]);
    const { user } = renderApp(`/add?check=${encodeURIComponent(RANOBES_URL)}`);

    expect(
      await screen.findByRole('heading', { name: 'No faster copy found' }, SLOW),
    ).toBeVisible();
    expect(screen.getByText(/their chapter 1 is another translation/)).toBeVisible();
    await user.click(screen.getByText('Other copies checked (1)'));
    expect(screen.getByText(/another translation \(chapter 1 matches 4%\)/)).toBeVisible();

    await user.click(screen.getByRole('button', { name: 'Import from Ranobes' }));
    expect(
      await screen.findByRole('heading', { name: 'Importing from Ranobes' }, SLOW),
    ).toBeVisible();
    expect([...api.jobs.values()].at(-1)?.url).toBe(RANOBES_URL);
  }, 20_000);
});

describe('Downloads on Add Novels', () => {
  it('shows how many chapters of each novel have arrived, and counts them in the sidebar', async () => {
    const api = fakeApi();
    const id = addNovel(api, { title: 'The Long Road', chapters: 4, fetched: [1, 2] });
    fetchAll(api, id, {
      progressMessage:
        'Novgo asked us to slow down, so fetching pauses for about 1 minute. Fetched 2 of 4 chapters so far.',
    });
    const done = addNovel(api, { title: 'Short Story', chapters: 2, fetched: [1, 2] });
    fetchAll(api, done, {
      status: 'completed',
      finishedAt: new Date().toISOString(),
      result: { fetched: 2, failed: 0 },
    });
    renderApp('/add');

    const downloads = await screen.findByRole('region', { name: 'Downloads' });
    const bar = await within(downloads).findByRole('progressbar', {
      name: 'Chapters of The Long Road',
    });
    expect(bar).toHaveAttribute('aria-valuetext', '2 of 4 chapters stored');
    expect(within(downloads).getByText('2 of 4 chapters · 50%')).toBeVisible();
    expect(within(downloads).getByText('1 running · 2 chapters to go')).toBeVisible();
    // The count shows once: the job's own "Fetched 2 of 4" is left out of its news.
    expect(
      within(downloads).getByText(
        'Novgo asked us to slow down, so fetching pauses for about 1 minute.',
      ),
    ).toBeVisible();
    expect(within(downloads).getByText('Every chapter is stored')).toBeVisible();
    expect(within(downloads).getByRole('button', { name: 'Stop' })).toBeVisible();

    const nav = screen.getByRole('navigation', { name: 'Main' });
    expect(
      await within(nav).findByRole('link', { name: /Add Novels.*1 download running/ }),
    ).toBeVisible();
  }, 15_000);
});
