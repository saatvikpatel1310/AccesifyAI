import { Readability } from '@mozilla/readability';
import type { PageArticle } from '../../shared/messages';

/**
 * Article extraction with Mozilla Readability (the engine behind Firefox's
 * Reader View), run on a clone so the live page is never touched.
 */

export interface Extracted extends PageArticle {
  html: string;
  site: string;
}

const MAX_TEXT = 40_000;

export function extract(): Extracted {
  const clone = document.cloneNode(true) as Document;
  // Readability resolves relative URLs against the clone's base.
  const parsed = new Readability(clone, { charThreshold: 300, keepClasses: false }).parse();

  const fallbackRoot = document.querySelector('article, main, [role="main"]') ?? document.body;
  const html = parsed?.content ?? sanitize(fallbackRoot.innerHTML);
  const text = (parsed?.textContent ?? (fallbackRoot as HTMLElement).innerText ?? '').replace(/\s+\n/g, '\n').trim();

  return {
    title: cleanTitle(parsed?.title?.trim() || document.title || location.hostname),
    byline: parsed?.byline?.trim() || null,
    site: parsed?.siteName?.trim() || location.hostname.replace(/^www\./, ''),
    lang: document.documentElement.lang || navigator.language,
    html: sanitize(html),
    text: text.slice(0, MAX_TEXT),
    words: countWords(text),
  };
}

/**
 * Titles often carry the site name ("Story · Site", "Story | Site").
 * Readability strips some separators but not all; when the page's own h1
 * is a prefix of the title, the h1 is the real headline.
 */
export function cleanTitle(title: string, h1 = document.querySelector('h1')?.textContent?.replace(/\s+/g, ' ').trim()): string {
  if (h1 && h1.length > 8 && title !== h1 && title.startsWith(h1) && /^\s*[·|•–—:-]/.test(title.slice(h1.length))) return h1;
  return title;
}

export function countWords(text: string): number {
  return text.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
}

/**
 * Strip anything executable. Readability already removes scripts, but the
 * reader view renders this HTML inside the page, so defence in depth.
 */
export function sanitize(html: string): string {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  doc.querySelectorAll('script, style, link, meta, iframe, object, embed, form, input, button, noscript, template').forEach((el) => el.remove());
  doc.querySelectorAll('*').forEach((el) => {
    for (const attr of [...el.attributes]) {
      const name = attr.name.toLowerCase();
      const value = attr.value.trim().toLowerCase();
      if (name.startsWith('on') || name === 'style' || name === 'srcdoc') el.removeAttribute(attr.name);
      else if ((name === 'href' || name === 'src' || name === 'xlink:href') && /^(javascript|vbscript|data:text)/.test(value)) {
        el.removeAttribute(attr.name);
      }
    }
  });
  return doc.body.innerHTML;
}
