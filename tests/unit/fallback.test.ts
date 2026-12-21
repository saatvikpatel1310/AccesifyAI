import { describe, expect, it } from 'vitest';
import { extractiveSummary, gradeLabel, gradeLevel, splitSentences, syllables } from '../../src/ai/fallback';

const ARTICLE = `
Coral reefs cover less than one percent of the ocean floor, yet they support about a quarter of all marine species.
Reefs are built by tiny animals called coral polyps, which live in partnership with algae that give them food and colour.
When ocean water gets too warm, the polyps expel their algae and the reef turns white, a process known as coral bleaching.
Bleached coral is not dead, but it is starving, and repeated bleaching events can kill entire reefs within a few years.
Scientists recorded the fourth global coral bleaching event in 2024, affecting reefs in more than fifty countries.
Some researchers are breeding heat-tolerant coral in nurseries and replanting it on damaged reefs.
Local action also helps: reducing pollution and overfishing gives reefs a better chance to recover from bleaching.
My cousin once visited an aquarium and liked the gift shop.
`;

describe('splitSentences', () => {
  it('splits and trims', () => {
    expect(splitSentences('One here.  Two there!\nThree?')).toEqual(['One here.', 'Two there!', 'Three?']);
  });
});

describe('extractiveSummary', () => {
  const summary = extractiveSummary(ARTICLE, 3);

  it('returns the requested number of sentences in document order', () => {
    expect(summary).toHaveLength(3);
    const positions = summary.map((s) => ARTICLE.indexOf(s.slice(0, 30)));
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
  });

  it('keeps on-topic sentences and drops the aside', () => {
    expect(summary.join(' ')).toMatch(/coral|reef|bleach/i);
    expect(summary.join(' ')).not.toMatch(/gift shop/);
  });

  it('returns short texts unchanged', () => {
    expect(extractiveSummary('Only one sentence that is long enough to count here.', 3)).toHaveLength(1);
  });
});

describe('readability', () => {
  it.each([
    ['cat', 1],
    ['water', 2],
    ['reading', 2],
    ['understanding', 4],
    ['the', 1],
    ['education', 4],
  ])('syllables(%s) = %i', (word, n) => {
    expect(syllables(word)).toBe(n);
  });

  it('rates simple text lower than complex text', () => {
    const simple = 'The cat sat on the mat. It was warm. The sun was out. The cat was happy. It went to sleep. A dog came by. The dog sat too.';
    const complex =
      'Notwithstanding considerable methodological heterogeneity, the investigators characterised the intervention’s effectiveness as substantially contingent upon socioeconomic determinants and institutional infrastructure.';
    expect(gradeLevel(simple)!).toBeLessThan(3);
    expect(gradeLevel(complex + ' ' + complex)!).toBeGreaterThan(16);
  });

  it('declines to rate very short text', () => {
    expect(gradeLevel('Too short.')).toBeNull();
  });

  it('labels grades', () => {
    expect(gradeLabel(4)).toBe('Easy');
    expect(gradeLabel(8)).toBe('Plain');
    expect(gradeLabel(20)).toBe('Very hard');
  });
});
