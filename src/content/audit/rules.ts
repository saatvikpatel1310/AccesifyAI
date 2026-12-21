import { composite, contrastRatio, parseColor, toHex, type RGBA } from '../../shared/color';
import { accessibleName, attrEscape } from './name';
import type { Finding, Impact, RuleMeta } from './types';

/**
 * WCAG 2.2 checks. Each rule inspects the document and reports findings.
 * Rules get their DOM access through `Ctx` so the layout-dependent parts can
 * be stubbed in unit tests (jsdom has no layout).
 */

export interface Ctx {
  doc: Document;
  /** Is the element rendered and visible to a sighted user? */
  visible(el: Element): boolean;
  /** Is it rendered at all (even at zero size)? Keyboard and screen readers still reach it. */
  rendered(el: Element): boolean;
  /** Give the element an id that `locate` can find later. */
  track(el: Element): string;
  /** Skip elements Accesify itself added. */
  ours(el: Element): boolean;
}

export interface Rule {
  meta: RuleMeta;
  run(ctx: Ctx): { findings: Omit<Finding, 'rule'>[]; checked: number };
}

const snippet = (el: Element, max = 70): string => {
  const tag = el.tagName.toLowerCase();
  const attrs = ['id', 'src', 'href', 'type', 'name', 'role']
    .map((a) => {
      const v = el.getAttribute(a);
      if (!v) return '';
      const short = a === 'src' || a === 'href' ? (v.split('/').pop() || v).split('?')[0]! : v;
      return ` ${a}="${short.length > 28 ? short.slice(0, 27) + '…' : short}"`;
    })
    .join('');
  const text = (el.textContent ?? '').replace(/\s+/g, ' ').trim();
  const s = `<${tag}${attrs}>${text ? ' ' + text : ''}`;
  return s.length > max ? s.slice(0, max - 1) + '…' : s;
};

function finding(ctx: Ctx, el: Element, impact: Impact, message: string, detail?: string): Omit<Finding, 'rule'> {
  return { id: ctx.track(el), impact, message, target: snippet(el), ...(detail ? { detail } : {}) };
}

const isHiddenFromAT = (el: Element) => !!el.closest('[aria-hidden="true"], [hidden], [inert]');
const isPresentational = (el: Element) => ['presentation', 'none'].includes(el.getAttribute('role') ?? '');

// ── 1.1.1 Non-text content ────────────────────────────────────────────────

const imageAlt: Rule = {
  meta: {
    id: 'image-alt',
    title: 'Images have text alternatives',
    wcag: '1.1.1',
    level: 'A',
    why: 'Screen readers announce an image with no alt as its file name, or skip it, and its meaning is lost.',
    fix: 'Add alt text that says what the image shows, or alt="" if it is purely decorative.',
  },
  run(ctx) {
    const findings: Omit<Finding, 'rule'>[] = [];
    let checked = 0;
    for (const el of ctx.doc.querySelectorAll('img, [role="img"], input[type="image"], area[href]')) {
      if (ctx.ours(el) || isHiddenFromAT(el) || isPresentational(el) || !ctx.visible(el)) continue;
      checked++;
      if (el.tagName === 'IMG' && !el.hasAttribute('alt') && !accessibleName(el)) {
        findings.push(finding(ctx, el, 'critical', 'Image has no alt attribute'));
      } else if (el.tagName !== 'IMG' && !accessibleName(el)) {
        findings.push(finding(ctx, el, 'critical', 'Graphic has no accessible name'));
      }
    }
    return { findings, checked };
  },
};

// ── 1.4.3 Contrast (minimum) ──────────────────────────────────────────────

const WHITE: RGBA = { r: 255, g: 255, b: 255, a: 1 };

/** Background behind `el`, compositing translucent layers. Null if an image is involved. */
export function effectiveBackground(el: Element, view: Window): RGBA | null {
  const layers: RGBA[] = [];
  for (let node: Element | null = el; node; node = node.parentElement) {
    const style = view.getComputedStyle(node);
    if (style.backgroundImage && style.backgroundImage !== 'none') return null;
    const bg = parseColor(style.backgroundColor);
    if (bg && bg.a > 0) {
      layers.push(bg);
      if (bg.a >= 1) break;
    }
  }
  return layers.reduceRight<RGBA>((under, layer) => composite(layer, under), WHITE);
}

export function isLargeText(px: number, weight: number): boolean {
  return px >= 24 || (px >= 18.66 && weight >= 700);
}

const colorContrast: Rule = {
  meta: {
    id: 'color-contrast',
    title: 'Text has enough contrast',
    wcag: '1.4.3',
    level: 'AA',
    why: 'Low-contrast text is hard or impossible to read with low vision, glare, or an old screen.',
    fix: 'Darken the text or lighten the background until the ratio reaches 4.5:1 (3:1 for large text).',
  },
  run(ctx) {
    const view = ctx.doc.defaultView!;
    const findings: Omit<Finding, 'rule'>[] = [];
    const seen = new Set<Element>();
    const walker = ctx.doc.createTreeWalker(ctx.doc.body, NodeFilter.SHOW_TEXT);
    let checked = 0;
    for (let n = walker.nextNode(); n && checked < 2500; n = walker.nextNode()) {
      const el = n.parentElement;
      if (!el || seen.has(el) || !n.nodeValue?.trim()) continue;
      seen.add(el);
      if (ctx.ours(el) || el.closest('script, style, noscript, [aria-hidden="true"]') || !ctx.visible(el)) continue;
      if ((el as HTMLInputElement).disabled || el.closest('[disabled], [aria-disabled="true"]')) continue;
      const style = view.getComputedStyle(el);
      const fgRaw = parseColor(style.color);
      const bg = effectiveBackground(el, view);
      if (!fgRaw || !bg) continue;
      checked++;
      const fg = composite({ ...fgRaw, a: fgRaw.a * (parseFloat(style.opacity) || 1) }, bg);
      const ratio = contrastRatio(fg, bg);
      const large = isLargeText(parseFloat(style.fontSize), parseInt(style.fontWeight, 10) || 400);
      const needed = large ? 3 : 4.5;
      if (ratio + 0.005 < needed) {
        findings.push(
          finding(
            ctx,
            el,
            ratio < needed - 1.5 ? 'serious' : 'moderate',
            `Contrast ${ratio.toFixed(2)}:1, needs ${needed}:1`,
            `${toHex(fg)} on ${toHex(bg)}${large ? ' · large text' : ''}`,
          ),
        );
      }
    }
    return { findings, checked };
  },
};

// ── 2.4.4 / 4.1.2 Names for links, buttons, fields, frames ─────────────────

const linkName: Rule = {
  meta: {
    id: 'link-name',
    title: 'Links say where they go',
    wcag: '2.4.4',
    level: 'A',
    why: 'A link with no text is announced as just “link”, so there is no way to know what it does.',
    fix: 'Put visible text in the link, or an aria-label, or alt text on the image inside it.',
  },
  run(ctx) {
    const findings: Omit<Finding, 'rule'>[] = [];
    let checked = 0;
    for (const el of ctx.doc.querySelectorAll('a[href], [role="link"]')) {
      if (ctx.ours(el) || isHiddenFromAT(el) || !ctx.rendered(el)) continue;
      checked++;
      if (!accessibleName(el)) findings.push(finding(ctx, el, 'serious', 'Link has no accessible name'));
    }
    return { findings, checked };
  },
};

const buttonName: Rule = {
  meta: {
    id: 'button-name',
    title: 'Buttons have names',
    wcag: '4.1.2',
    level: 'A',
    why: 'Icon-only buttons with no label are announced as “button” and cannot be operated with confidence.',
    fix: 'Add visible text or an aria-label describing the action, e.g. aria-label="Close".',
  },
  run(ctx) {
    const findings: Omit<Finding, 'rule'>[] = [];
    let checked = 0;
    for (const el of ctx.doc.querySelectorAll('button, [role="button"], input[type="button"]')) {
      if (ctx.ours(el) || isHiddenFromAT(el) || !ctx.rendered(el)) continue;
      checked++;
      if (!accessibleName(el)) findings.push(finding(ctx, el, 'critical', 'Button has no accessible name'));
    }
    return { findings, checked };
  },
};

const formLabel: Rule = {
  meta: {
    id: 'label',
    title: 'Form fields are labelled',
    wcag: '1.3.1',
    level: 'A',
    why: 'Without a label, people using screen readers or voice control don’t know what to type, or can’t target the field.',
    fix: 'Associate a <label for="…"> with the field. Placeholder text alone disappears as soon as you type.',
  },
  run(ctx) {
    const findings: Omit<Finding, 'rule'>[] = [];
    let checked = 0;
    const fields = ctx.doc.querySelectorAll(
      'input:not([type="hidden"]):not([type="submit"]):not([type="reset"]):not([type="button"]):not([type="image"]), select, textarea',
    );
    for (const el of fields) {
      if (ctx.ours(el) || isHiddenFromAT(el) || !ctx.visible(el)) continue;
      checked++;
      if (accessibleName(el)) continue;
      if (el.getAttribute('placeholder')?.trim()) {
        findings.push(finding(ctx, el, 'serious', 'Field is labelled only by its placeholder'));
      } else {
        findings.push(finding(ctx, el, 'critical', 'Form field has no label'));
      }
    }
    return { findings, checked };
  },
};

const frameTitle: Rule = {
  meta: {
    id: 'frame-title',
    title: 'Frames have titles',
    wcag: '4.1.2',
    level: 'A',
    why: 'Untitled frames are announced as “frame”, hiding what embedded content they contain.',
    fix: 'Add a title attribute describing the embedded content, e.g. title="Store locator map".',
  },
  run(ctx) {
    const findings: Omit<Finding, 'rule'>[] = [];
    let checked = 0;
    for (const el of ctx.doc.querySelectorAll('iframe')) {
      if (ctx.ours(el) || isHiddenFromAT(el) || !ctx.visible(el)) continue;
      checked++;
      if (!accessibleName(el)) findings.push(finding(ctx, el, 'serious', 'Frame has no title'));
    }
    return { findings, checked };
  },
};

// ── Document-level ────────────────────────────────────────────────────────

const docTitle: Rule = {
  meta: {
    id: 'document-title',
    title: 'Page has a title',
    wcag: '2.4.2',
    level: 'A',
    why: 'The title is the first thing a screen reader announces and how you tell tabs apart.',
    fix: 'Give the page a <title> that names this page, then the site.',
  },
  run(ctx) {
    const ok = !!ctx.doc.title.trim();
    return {
      checked: 1,
      findings: ok ? [] : [finding(ctx, ctx.doc.documentElement, 'serious', 'Page has no <title>')],
    };
  },
};

const htmlLang: Rule = {
  meta: {
    id: 'html-lang',
    title: 'Page declares its language',
    wcag: '3.1.1',
    level: 'A',
    why: 'Screen readers pick pronunciation rules from the language; without it, text may be read in the wrong accent or language.',
    fix: 'Add lang to the <html> element, e.g. <html lang="en">.',
  },
  run(ctx) {
    const lang = ctx.doc.documentElement.getAttribute('lang')?.trim() ?? '';
    const valid = /^[a-z]{2,3}(-[a-z0-9]{2,8})*$/i.test(lang);
    return {
      checked: 1,
      findings: valid
        ? []
        : [finding(ctx, ctx.doc.documentElement, 'serious', lang ? `“${lang}” is not a valid language tag` : 'No lang attribute on <html>')],
    };
  },
};

const viewportZoom: Rule = {
  meta: {
    id: 'meta-viewport',
    title: 'Zooming is allowed',
    wcag: '1.4.4',
    level: 'AA',
    why: 'Blocking pinch-zoom on phones locks out anyone who needs to enlarge text.',
    fix: 'Remove user-scalable=no and any maximum-scale below 2 from the viewport meta tag.',
  },
  run(ctx) {
    const meta = ctx.doc.querySelector('meta[name="viewport" i]');
    if (!meta) return { checked: 0, findings: [] };
    const content = (meta.getAttribute('content') ?? '').toLowerCase().replace(/\s/g, '');
    const noScale = /user-scalable=(no|0)/.test(content);
    const max = /maximum-scale=([\d.]+)/.exec(content);
    const tooLow = max ? parseFloat(max[1]!) < 2 : false;
    return {
      checked: 1,
      findings: noScale || tooLow ? [finding(ctx, meta, 'critical', noScale ? 'Pinch-zoom is disabled' : `Zoom capped at ${max![1]}×`)] : [],
    };
  },
};

const headingOrder: Rule = {
  meta: {
    id: 'heading-order',
    title: 'Headings form an outline',
    wcag: '1.3.1',
    level: 'A',
    why: 'Many screen reader users navigate by headings; skipped or empty levels make the structure confusing.',
    fix: 'Use one h1, then h2 for sections, h3 inside those, without skipping levels.',
  },
  run(ctx) {
    const findings: Omit<Finding, 'rule'>[] = [];
    const heads = [...ctx.doc.querySelectorAll('h1, h2, h3, h4, h5, h6, [role="heading"][aria-level]')].filter(
      (h) => !ctx.ours(h) && !isHiddenFromAT(h) && ctx.visible(h),
    );
    let prev = 0;
    for (const h of heads) {
      const level = h.getAttribute('aria-level') ? Number(h.getAttribute('aria-level')) : Number(h.tagName[1]);
      if (!accessibleName(h)) findings.push(finding(ctx, h, 'moderate', 'Heading is empty'));
      else if (prev && level > prev + 1) findings.push(finding(ctx, h, 'moderate', `Jumps from h${prev} to h${level}`));
      prev = level;
    }
    if (heads.length && !heads.some((h) => h.tagName === 'H1' || h.getAttribute('aria-level') === '1')) {
      findings.push(finding(ctx, heads[0]!, 'minor', 'Page has no h1'));
    }
    return { findings, checked: heads.length };
  },
};

const landmarks: Rule = {
  meta: {
    id: 'landmark-main',
    title: 'Main content is marked up',
    wcag: 'best practice',
    level: 'BP',
    why: 'A <main> landmark lets keyboard and screen reader users skip straight past navigation.',
    fix: 'Wrap the primary content in a <main> element.',
  },
  run(ctx) {
    const has = !!ctx.doc.querySelector('main, [role="main"]');
    return { checked: 1, findings: has ? [] : [finding(ctx, ctx.doc.body, 'minor', 'No <main> landmark')] };
  },
};

const tabindex: Rule = {
  meta: {
    id: 'tabindex',
    title: 'Natural focus order',
    wcag: '2.4.3',
    level: 'A',
    why: 'Positive tabindex values make keyboard focus jump around the page out of visual order.',
    fix: 'Use tabindex="0" or reorder the DOM instead of positive tabindex values.',
  },
  run(ctx) {
    const findings: Omit<Finding, 'rule'>[] = [];
    const all = [...ctx.doc.querySelectorAll('[tabindex]')].filter((el) => !ctx.ours(el));
    for (const el of all) {
      if (Number(el.getAttribute('tabindex')) > 0) findings.push(finding(ctx, el, 'serious', `tabindex="${el.getAttribute('tabindex')}"`));
    }
    return { findings, checked: all.length };
  },
};

const ariaRefs: Rule = {
  meta: {
    id: 'aria-valid-ref',
    title: 'ARIA references resolve',
    wcag: '4.1.2',
    level: 'A',
    why: 'aria-labelledby or aria-describedby pointing at a missing id silently removes the label or description.',
    fix: 'Make sure every id referenced by ARIA attributes or label[for] exists exactly once.',
  },
  run(ctx) {
    const findings: Omit<Finding, 'rule'>[] = [];
    let checked = 0;
    for (const el of ctx.doc.querySelectorAll('[aria-labelledby], [aria-describedby], [aria-controls], label[for]')) {
      if (ctx.ours(el)) continue;
      for (const attr of ['aria-labelledby', 'aria-describedby', 'aria-controls', 'for']) {
        const ids = el.getAttribute(attr);
        if (!ids || (attr === 'for' && el.tagName !== 'LABEL')) continue;
        checked++;
        for (const id of ids.split(/\s+/).filter(Boolean)) {
          const matches = ctx.doc.querySelectorAll(`[id="${attrEscape(id)}"]`).length;
          if (matches === 0) findings.push(finding(ctx, el, 'moderate', `${attr} points to missing id “${id}”`));
          else if (matches > 1) findings.push(finding(ctx, el, 'moderate', `${attr} id “${id}” is used ${matches} times`));
        }
      }
    }
    return { findings, checked };
  },
};

// ── 2.5.8 Target size (minimum) ───────────────────────────────────────────

const targetSize: Rule = {
  meta: {
    id: 'target-size',
    title: 'Targets are big enough to hit',
    wcag: '2.5.8',
    level: 'AA',
    why: 'Tiny buttons are hard to hit with a tremor, a stylus, a big finger, or on a bumpy bus.',
    fix: 'Make controls at least 24×24 CSS pixels, or leave space around them.',
  },
  run(ctx) {
    const findings: Omit<Finding, 'rule'>[] = [];
    let checked = 0;
    const controls = ctx.doc.querySelectorAll(
      'button, a[href], input:not([type="hidden"]), select, [role="button"], [role="link"], [role="checkbox"], [role="radio"], [role="switch"], [role="tab"]',
    );
    for (const el of controls) {
      if (ctx.ours(el) || isHiddenFromAT(el) || !ctx.visible(el)) continue;
      // Inline links in a sentence are exempt in WCAG 2.5.8.
      if (el.tagName === 'A' && el.closest('p, li, td, dd, blockquote, figcaption')) continue;
      checked++;
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0 && (r.width < 24 || r.height < 24)) {
        // Exception: undersized targets with enough clear space around them.
        const pad = (24 - Math.min(r.width, r.height)) / 2;
        const probes = [
          [r.left - pad - 1, r.top + r.height / 2],
          [r.right + pad + 1, r.top + r.height / 2],
          [r.left + r.width / 2, r.top - pad - 1],
          [r.left + r.width / 2, r.bottom + pad + 1],
        ] as const;
        const crowded = probes.some(([x, y]) => {
          const hit = ctx.doc.elementFromPoint(x, y);
          return !!hit && hit !== el && !el.contains(hit) && !!hit.closest('button, a[href], input, select, [role="button"], [role="link"]');
        });
        if (crowded) findings.push(finding(ctx, el, 'moderate', `Target is ${Math.round(r.width)}×${Math.round(r.height)}px`));
      }
    }
    return { findings, checked };
  },
};

export const RULES: Rule[] = [
  imageAlt,
  buttonName,
  formLabel,
  viewportZoom,
  colorContrast,
  linkName,
  frameTitle,
  docTitle,
  htmlLang,
  headingOrder,
  ariaRefs,
  tabindex,
  targetSize,
  landmarks,
];
