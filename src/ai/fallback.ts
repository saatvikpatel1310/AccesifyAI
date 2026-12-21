/**
 * Model-free text tools. Used when Chrome's on-device model isn't available
 * (older Chrome, unsupported hardware, model not downloaded), and to measure
 * the effect of the model's rewrites.
 */

const STOP = new Set(
  (
    'a about above after again against all am an and any are as at be because been before being below between both but by ' +
    'can could did do does doing down during each few for from further had has have having he her here hers him his how i if ' +
    'in into is it its itself just me more most my no nor not now of off on once only or other our ours out over own same she ' +
    'should so some such than that the their theirs them then there these they this those through to too under until up very ' +
    'was we were what when where which while who whom why will with would you your yours also may might must one said says'
  ).split(' '),
);

export function splitSentences(text: string): string[] {
  const seg = typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter('en', { granularity: 'sentence' }) : null;
  const raw = seg ? [...seg.segment(text)].map((s) => s.segment) : text.match(/[^.!?]+[.!?]+["')\]]*|\S[^.!?]*$/g) ?? [];
  return raw.map((s) => s.replace(/\s+/g, ' ').trim()).filter((s) => s.length > 0);
}

const tokens = (s: string) => s.toLowerCase().match(/[\p{L}\p{N}']+/gu) ?? [];

/**
 * Extractive summary: score sentences by the frequency of their content
 * words across the document (a light TF approach), add a small bonus for
 * early sentences, and return the top `count` in their original order.
 */
export function extractiveSummary(text: string, count = 5): string[] {
  const sentences = splitSentences(text).filter((s) => {
    const n = tokens(s).length;
    return n >= 6 && n <= 60;
  });
  if (sentences.length <= count) return sentences;

  const freq = new Map<string, number>();
  for (const s of sentences) for (const w of tokens(s)) if (!STOP.has(w) && w.length > 2) freq.set(w, (freq.get(w) ?? 0) + 1);
  const max = Math.max(1, ...freq.values());

  const scored = sentences.map((s, i) => {
    const words = tokens(s).filter((w) => !STOP.has(w) && w.length > 2);
    const tf = words.reduce((sum, w) => sum + (freq.get(w) ?? 0) / max, 0) / Math.max(4, Math.sqrt(words.length) * 2);
    const position = i < 3 ? 0.15 * (3 - i) : 0;
    return { s, i, score: tf + position };
  });

  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, count)
    .sort((a, b) => a.i - b.i)
    .map((x) => x.s);
}

/** English syllable estimate (good to roughly ±1 per word, which is what readability formulas assume). */
export function syllables(word: string): number {
  let w = word.toLowerCase().replace(/[^a-z]/g, '');
  if (!w) return 0;
  if (w.length <= 3) return 1;
  w = w.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, '').replace(/^y/, '');
  const groups = w.match(/[aeiouy]{1,2}/g);
  return Math.max(1, groups?.length ?? 1);
}

/**
 * Flesch–Kincaid grade level: roughly the US school grade needed to follow
 * the text. Plain-language guidance targets grade 8 or below.
 */
export function gradeLevel(text: string): number | null {
  const sentences = splitSentences(text).filter((s) => /[a-z]/i.test(s));
  const words = sentences.flatMap((s) => s.match(/[A-Za-z][A-Za-z'’-]*/g) ?? []);
  if (sentences.length === 0 || words.length < 20) return null;
  const syl = words.reduce((n, w) => n + syllables(w), 0);
  const grade = 0.39 * (words.length / sentences.length) + 11.8 * (syl / words.length) - 15.59;
  return Math.max(0, Math.round(grade * 10) / 10);
}

export function gradeLabel(grade: number): string {
  if (grade <= 6) return 'Easy';
  if (grade <= 9) return 'Plain';
  if (grade <= 12) return 'Fairly hard';
  if (grade <= 16) return 'Hard';
  return 'Very hard';
}
