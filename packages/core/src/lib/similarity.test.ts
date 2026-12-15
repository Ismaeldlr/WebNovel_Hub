import { describe, expect, it } from 'vitest';
import {
  SAME_TRANSLATION,
  SIMILAR_TRANSLATION,
  textSimilarity,
  titleSimilarity,
} from './similarity.js';

const CHAPTER = `Sunny woke up to the sound of chains. The slave caravan was moving through the
mountains, and the cold bit through his thin clothes. He remembered the Spell, and the
Nightmare that waited for him, and he knew that he had very little time left to prepare.
The other slaves were silent. Only the old scholar kept murmuring to himself about the
Forgotten Shore and the gods who had died there long ago.`;

describe('titleSimilarity', () => {
  it('scores an exact title 1, ignoring case, punctuation and accents', () => {
    expect(titleSimilarity('shadow slave', 'Shadow Slave')).toBe(1);
    expect(titleSimilarity('Pokémon: the Origin', 'pokemon origin')).toBe(1);
  });

  it('scores a title with a subtitle lower than an exact one, but well above unrelated ones', () => {
    const subtitled = titleSimilarity('martial peak', 'Martial Peak - Rise of the Human Emperor');
    expect(subtitled).toBeLessThan(1);
    expect(subtitled).toBeGreaterThan(0.6);
    expect(titleSimilarity('martial peak', 'Forced to Date a Big Shot')).toBe(0);
  });

  it('cares more about a missing word of the query than an extra word of the title', () => {
    const extra = titleSimilarity('lord of mysteries', 'Lord of the Mysteries (Web Novel)');
    const missing = titleSimilarity('lord of mysteries', 'Lord');
    expect(extra).toBeGreaterThan(missing);
  });
});

describe('textSimilarity', () => {
  it('scores two copies of one translation near 1, even with a site note around the text', () => {
    const copy = `Translator: Someone. Read on our site!\n${CHAPTER}\nPlease support us on Patreon.`;
    expect(textSimilarity(CHAPTER, copy)).toBeGreaterThan(SAME_TRANSLATION);
  });

  it('scores another translation of the same chapter low', () => {
    const other = `The sound of rattling chains woke Sunny. Through the mountain pass the slaves'
caravan crawled, and his worn garments did nothing against the biting cold. The Nightmare
Spell was coming, he recalled, and there was hardly any time to get ready. Nobody spoke,
except the elderly scholar, who whispered about the Forgotten Shore and its dead gods.`;
    expect(textSimilarity(CHAPTER, other)).toBeLessThan(SIMILAR_TRANSLATION);
  });

  it('scores nothing for an empty chapter', () => {
    expect(textSimilarity(CHAPTER, '')).toBe(0);
  });
});
