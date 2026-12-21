// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { buildMap, rangeOf, sentences, wordLength } from '../../src/content/actions/textmap';

function textNodesOf(html: string): Text[] {
  const div = document.createElement('div');
  div.innerHTML = html;
  const walker = document.createTreeWalker(div, NodeFilter.SHOW_TEXT);
  const out: Text[] = [];
  for (let n = walker.nextNode(); n; n = walker.nextNode()) out.push(n as Text);
  return out;
}

describe('buildMap', () => {
  it('collapses whitespace across nodes', () => {
    const map = buildMap(textNodesOf('<p>  Hello,\n   <b>brave</b>   new\tworld  </p>'));
    expect(map.text).toBe('Hello, brave new world');
    expect(map.node.length).toBe(map.text.length);
  });

  it('maps an offset range back to the exact DOM text', () => {
    const map = buildMap(textNodesOf('Read <em>this</em> carefully'));
    const start = map.text.indexOf('this');
    expect(rangeOf(map, start, start + 4)!.toString()).toBe('this');
  });

  it('builds ranges that span element boundaries', () => {
    const map = buildMap(textNodesOf('un<b>break</b>able'));
    expect(map.text).toBe('unbreakable');
    expect(rangeOf(map, 0, 11)!.toString()).toBe('unbreakable');
  });

  it('rejects out-of-bounds ranges', () => {
    const map = buildMap(textNodesOf('abc'));
    expect(rangeOf(map, 5, 6)).toBeNull();
    expect(rangeOf(map, 2, 2)).toBeNull();
  });

  it('handles empty input', () => {
    expect(buildMap([]).text).toBe('');
  });
});

describe('wordLength', () => {
  it('measures words including apostrophes and hyphens', () => {
    expect(wordLength("it's well-known", 0)).toBe(4);
    expect(wordLength("it's well-known", 5)).toBe(10);
  });
});

describe('sentences', () => {
  it('splits prose into sentences', () => {
    const text = 'Dr. Smith arrived. She was late! Was it the rain? Probably.';
    const parts = sentences(text, 'en').map(([a, b]) => text.slice(a, b));
    expect(parts.at(-1)).toBe('Probably.');
    expect(parts).toContain('She was late!');
    expect(parts.join(' ')).toContain('Was it the rain?');
  });

  it('returns nothing for blank text', () => {
    expect(sentences('   ', 'en')).toEqual([]);
  });
});
