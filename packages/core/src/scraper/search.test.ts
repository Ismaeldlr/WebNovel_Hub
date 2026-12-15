import { describe, expect, it } from 'vitest';
import { NovgoAdapter } from './adapters/novelfull/index.js';
import { RoyalRoadAdapter } from './adapters/royal-road/index.js';
import { searchHits } from './search.js';

describe('reading a search page', () => {
  it('groups the links to each novel, taking the heading as its title and its count of chapters', () => {
    const page = `
      <nav><a href="/login">Sign in</a><a href="/genre/fantasy">Fantasy</a></nav>
      <div class="li-row">
        <div class="pic"><a href="/martial-peak.html"><img data-src="/covers/mp.jpg" alt="Martial Peak"></a></div>
        <div class="txt">
          <h3 class="tit"><a href="/martial-peak.html">Martial Peak</a></h3>
          <a class="chapter" href="/martial-peak/chapter-6137-the-exiled.html">6,140 Chapters</a>
          <a href="/martial-peak/chapter-6137-the-exiled.html">Chapter 6137: The Exiled</a>
        </div>
      </div>
      <div class="li-row">
        <div class="pic"><img src="/covers/wd.jpg"></div>
        <div class="txt"><h3><a href="/world-defying-dan-god.html">World Defying Dan God</a></h3></div>
      </div>`;
    expect(
      searchHits(new NovgoAdapter(), page, 'https://novgo.net/search?keyword=martial'),
    ).toEqual([
      {
        url: 'https://novgo.net/martial-peak.html',
        title: 'Martial Peak',
        author: null,
        coverUrl: 'https://novgo.net/covers/mp.jpg',
        chapters: 6140,
      },
      {
        url: 'https://novgo.net/world-defying-dan-god.html',
        title: 'World Defying Dan God',
        author: null,
        coverUrl: 'https://novgo.net/covers/wd.jpg',
        chapters: null,
      },
    ]);
  });

  it('reads the title from a heading inside a link that wraps a whole card', () => {
    const page = `
      <a href="/fiction/21220/mother-of-learning">
        <span class="status">Completed</span><h2 class="fiction-title">Mother of Learning</h2>
        <span>nobody103</span><span>4.8</span>
      </a>`;
    const [hit] = searchHits(
      new RoyalRoadAdapter(),
      page,
      'https://www.royalroad.com/fictions/search',
    );
    expect(hit?.title).toBe('Mother of Learning');
    expect(hit?.url).toBe('https://www.royalroad.com/fiction/21220');
  });

  it('ignores links to other sites and to pages of the site that are not novels', () => {
    const page = `
      <a href="https://example.com/fiction/1/elsewhere">Elsewhere</a>
      <a href="/fictions/search?tagsAdd=loop">Time Loop</a>
      <a href="#top">Top</a>`;
    expect(
      searchHits(new RoyalRoadAdapter(), page, 'https://www.royalroad.com/fictions/search'),
    ).toEqual([]);
  });
});
