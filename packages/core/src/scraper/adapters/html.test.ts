import { describe, expect, it } from 'vitest';
import { labelledStatus, parse, publicationStatus } from './html.js';

describe('publicationStatus', () => {
  it("reads the sites' words for a novel still being written, and for one that has ended", () => {
    expect(publicationStatus('OnGoing')).toBe('ongoing');
    expect(publicationStatus('Active')).toBe('ongoing');
    expect(publicationStatus('HIATUS')).toBe('ongoing');
    expect(publicationStatus('Completed')).toBe('complete');
    expect(publicationStatus('COMPLETED')).toBe('complete');
    expect(publicationStatus('Finished')).toBe('complete');
  });

  it('says nothing about other words, or nothing', () => {
    expect(publicationStatus('STUB')).toBeNull();
    expect(publicationStatus('Dropped')).toBeNull();
    expect(publicationStatus('')).toBeNull();
    expect(publicationStatus(3)).toBeNull();
  });
});

describe('labelledStatus', () => {
  // Each one as a site writes it (seen on the live sites).
  it.each([
    [
      'a heading and a link (ReadNovelFull, NovelPing)',
      '<ul class="info"><li><h3>Author:</h3><a>Pig Sanbu</a></li><li><h3>Status:</h3><a href="/novel-list/ongoing-novel">Ongoing</a></li></ul>',
      'ongoing',
    ],
    [
      'an icon titled "Status" (Novgo)',
      '<div class="item"><span class="glyphicon glyphicon-time" title="Status"></span><div class="right"><a title="Completed">Completed</a></div></div>',
      'complete',
    ],
    [
      'the word over a small label (Novel Fire, FanMTL, WuxiaBox)',
      '<div class="header-stats"><span><strong>1,234</strong><small>Chapters</small></span><span><strong class="ongoing">Ongoing</strong><small>Status</small></span></div>',
      'ongoing',
    ],
    [
      'a heading row and a value row (Madara sites)',
      '<div class="post-content_item"><div class="summary-heading"><h5>Status</h5></div><div class="summary-content">OnGoing</div></div>',
      'ongoing',
    ],
    [
      'a label and a value side by side (WTR Lab)',
      '<div class="flex"><span class="uppercase">Status</span><div><span></span><span><span>Completed</span></span></div></div>',
      'complete',
    ],
  ])('finds the status beside %s', (_site, page, status) => {
    expect(labelledStatus(parse(page))).toBe(status);
  });

  it('ignores the site\'s "Completed novels" menu and other words far from the label', () => {
    const page = `
      <nav><a href="/completed-novel">Completed Novels</a></nav>
      <section><h3>Status</h3><p>${'A long synopsis that happens to say the story is completed. '.repeat(3)}</p></section>`;
    expect(labelledStatus(parse(page))).toBeNull();
  });

  it('takes another label when the site names it differently (LNMTL)', () => {
    const page = '<dl><dt>Current status</dt><dd>Finished</dd></dl>';
    expect(labelledStatus(parse(page))).toBeNull();
    expect(labelledStatus(parse(page), /^current status\s*:?$/i)).toBe('complete');
  });
});
