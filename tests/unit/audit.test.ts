// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { RULES, effectiveBackground, isLargeText, type Ctx } from '../../src/content/audit/rules';
import { accessibleName } from '../../src/content/audit/name';
import { score } from '../../src/content/audit/index';

// jsdom has no layout engine, so "visible" is stubbed and target-size /
// contrast are covered by the end-to-end suite in a real browser.
function ctx(): Ctx {
  let n = 0;
  return { doc: document, visible: () => true, rendered: () => true, ours: () => false, track: () => `t${++n}` };
}

const rule = (id: string) => RULES.find((r) => r.meta.id === id)!;
const run = (id: string) => rule(id).run(ctx());

beforeEach(() => {
  document.documentElement.lang = 'en';
  document.title = 'Test page';
  document.head.innerHTML = '';
  document.body.innerHTML = '';
});

describe('accessibleName', () => {
  it.each([
    ['<button id="x">Save</button>', 'Save'],
    ['<button id="x" aria-label="Close dialog">×</button>', 'Close dialog'],
    ['<span id="l">Email</span><input id="x" aria-labelledby="l">', 'Email'],
    ['<label for="x">Name</label><input id="x">', 'Name'],
    ['<label>Phone <input id="x"></label>', 'Phone'],
    ['<a id="x" href="/"><img src="logo.png" alt="Home"></a>', 'Home'],
    ['<a id="x" href="/"><svg><title>Search</title></svg></a>', 'Search'],
    ['<button id="x"><span aria-hidden="true">★</span></button>', ''],
    ['<a id="x" href="/" title="Profile"></a>', 'Profile'],
    ['<input id="x" type="submit">', 'submit'],
  ])('%s → "%s"', (html, expected) => {
    document.body.innerHTML = html;
    expect(accessibleName(document.getElementById('x')!)).toBe(expected);
  });
});

describe('rules', () => {
  it('image-alt flags missing alt but accepts alt=""', () => {
    document.body.innerHTML = '<img src="a.png"><img src="b.png" alt=""><img src="c.png" alt="A cat"><img src="d.png" role="presentation">';
    const r = run('image-alt');
    expect(r.findings).toHaveLength(1);
    expect(r.findings[0]!.target).toContain('a.png');
  });

  it('button-name flags icon-only buttons', () => {
    document.body.innerHTML = '<button><svg></svg></button><button>OK</button><div role="button" aria-label="Menu"></div>';
    expect(run('button-name').findings).toHaveLength(1);
  });

  it('label distinguishes missing labels from placeholder-only labels', () => {
    document.body.innerHTML = '<input><input placeholder="Search"><label>Email <input type="email"></label><input type="submit">';
    const impacts = run('label').findings.map((f) => f.impact).sort();
    expect(impacts).toEqual(['critical', 'serious']);
  });

  it('link-name flags empty links', () => {
    document.body.innerHTML = '<a href="/a"></a><a href="/b">About</a>';
    expect(run('link-name').findings).toHaveLength(1);
  });

  it('heading-order catches skipped levels, empty headings and a missing h1', () => {
    document.body.innerHTML = '<h2>Intro</h2><h4>Detail</h4><h3></h3>';
    const messages = run('heading-order').findings.map((f) => f.message);
    expect(messages).toEqual(['Jumps from h2 to h4', 'Heading is empty', 'Page has no h1']);
  });

  it('html-lang validates the tag', () => {
    expect(run('html-lang').findings).toHaveLength(0);
    document.documentElement.lang = 'english please';
    expect(run('html-lang').findings).toHaveLength(1);
    document.documentElement.removeAttribute('lang');
    expect(run('html-lang').findings[0]!.message).toMatch(/No lang/);
  });

  it('document-title requires a title', () => {
    document.title = '  ';
    expect(run('document-title').findings).toHaveLength(1);
  });

  it('meta-viewport catches blocked zoom', () => {
    document.head.innerHTML = '<meta name="viewport" content="width=device-width, user-scalable=no">';
    expect(run('meta-viewport').findings[0]!.message).toBe('Pinch-zoom is disabled');
    document.head.innerHTML = '<meta name="viewport" content="width=device-width, maximum-scale=1.0">';
    expect(run('meta-viewport').findings[0]!.message).toBe('Zoom capped at 1.0×');
    document.head.innerHTML = '<meta name="viewport" content="width=device-width, initial-scale=1">';
    expect(run('meta-viewport').findings).toHaveLength(0);
  });

  it('tabindex flags positive values only', () => {
    document.body.innerHTML = '<div tabindex="0"></div><div tabindex="-1"></div><div tabindex="3"></div>';
    expect(run('tabindex').findings).toHaveLength(1);
  });

  it('aria-valid-ref catches dangling and duplicated ids', () => {
    document.body.innerHTML = '<input aria-labelledby="nope"><span id="d"></span><span id="d"></span><input aria-describedby="d">';
    expect(run('aria-valid-ref').findings.map((f) => f.message)).toEqual([
      'aria-labelledby points to missing id “nope”',
      'aria-describedby id “d” is used 2 times',
    ]);
  });

  it('landmark-main wants a <main>', () => {
    expect(run('landmark-main').findings).toHaveLength(1);
    document.body.innerHTML = '<main></main>';
    expect(run('landmark-main').findings).toHaveLength(0);
  });

  it('every rule has complete metadata', () => {
    for (const r of RULES) {
      expect(r.meta.title && r.meta.why && r.meta.fix && r.meta.wcag).toBeTruthy();
    }
    expect(new Set(RULES.map((r) => r.meta.id)).size).toBe(RULES.length);
  });
});

describe('contrast helpers', () => {
  it('composites translucent backgrounds up the tree', () => {
    document.body.innerHTML = '<div style="background-color: rgb(0, 0, 0)"><p id="p" style="background-color: rgba(255, 255, 255, 0.5)">x</p></div>';
    const bg = effectiveBackground(document.getElementById('p')!, window)!;
    expect(Math.round(bg.r)).toBe(128);
  });

  it('gives up when a background image is involved', () => {
    document.body.innerHTML = '<div style="background-image: url(a.png)"><p id="p">x</p></div>';
    expect(effectiveBackground(document.getElementById('p')!, window)).toBeNull();
  });

  it('classifies large text per WCAG', () => {
    expect(isLargeText(24, 400)).toBe(true);
    expect(isLargeText(19, 700)).toBe(true);
    expect(isLargeText(19, 400)).toBe(false);
  });
});

describe('score', () => {
  const f = (impact: 'critical' | 'serious' | 'moderate' | 'minor', n = 1) => ({
    findings: Array.from({ length: n }, () => ({ impact, id: '', rule: '', message: '', target: '' })),
  });

  it('is 100 for a clean page', () => {
    expect(score([f('minor', 0)])).toBe(100);
  });

  it('weights by impact', () => {
    expect(score([f('critical')])).toBeLessThan(score([f('minor')]));
  });

  it('grows sub-linearly with repeats and caps per rule', () => {
    expect(score([f('critical', 2)])).toBe(80);
    expect(score([f('critical', 1000)])).toBe(70);
  });

  it('never drops below zero', () => {
    expect(score(Array.from({ length: 20 }, () => f('critical', 50)))).toBe(0);
  });
});
