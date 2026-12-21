// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { anchorFragment, anchorLength } from '../../src/content/features/fixation';
import { classify } from '../../src/content/features/clutter';

const render = (text: string) => {
  const div = document.createElement('div');
  div.append(anchorFragment(text));
  return div.innerHTML;
};

describe('fixation anchors', () => {
  it.each([
    ['a', 1],
    ['an', 1],
    ['the', 1],
    ['word', 2],
    ['simple', 2],
    ['reading', 3],
    ['accessibility', 6],
  ])('anchors %s with %i letters', (word, n) => {
    expect(anchorLength(word)).toBe(n);
  });

  it('emboldens the start of each word and keeps punctuation and spacing', () => {
    expect(render('Read this, slowly.')).toBe('<b>Re</b>ad <b>th</b>is, <b>sl</b>owly.');
  });

  it('never changes the text content', () => {
    const text = '  Ünïcödé façade — naïve “quotes” and it’s 42 times!  ';
    const div = document.createElement('div');
    div.append(anchorFragment(text));
    expect(div.textContent).toBe(text);
  });

  it('leaves digits and symbols alone', () => {
    expect(render('2026 → 100%')).toBe('2026 → 100%');
  });

  it('handles non-Latin scripts', () => {
    expect(render('Привет')).toBe('<b>Пр</b>ивет');
  });
});

describe('sticky bar classification', () => {
  const vw = 1280;
  const vh = 800;

  it('unsticks a full-width header', () => {
    expect(classify({ top: 0, bottom: 64, width: 1280, height: 64 }, vw, vh)).toBe('unstick');
  });

  it('hides a bottom app banner', () => {
    expect(classify({ top: 720, bottom: 800, width: 1280, height: 80 }, vw, vh)).toBe('hide');
  });

  it('hides a small floating chat bubble in the corner', () => {
    expect(classify({ top: 724, bottom: 800, width: 76, height: 76 }, vw, vh)).toBe('hide');
  });

  it('leaves tall overlays (likely modals) alone', () => {
    expect(classify({ top: 0, bottom: 800, width: 1280, height: 800 }, vw, vh)).toBeNull();
  });

  it('leaves a mid-page sticky element alone', () => {
    expect(classify({ top: 300, bottom: 360, width: 300, height: 60 }, vw, vh)).toBeNull();
  });
});
