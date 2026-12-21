import type { PageImage } from '../../shared/messages';
import { isOurs } from '../dom';

/**
 * Finds meaningful images that have no text alternative and gathers the
 * context a describer needs. The side panel describes them (on-device model
 * when available, `guessAlt` otherwise) and writes the result back.
 */

const tracked = new Map<string, WeakRef<HTMLImageElement>>();
let counter = 0;

const clip = (s: string, n: number) => {
  const t = s.replace(/\s+/g, ' ').trim();
  return t.length > n ? t.slice(0, n - 1).trimEnd() + '…' : t;
};

/** Human words hidden in a file name: "red-bike_2x.jpg" → "red bike". */
export function wordsFromSrc(src: string): string {
  if (/^(data|blob):/i.test(src)) return '';
  let file = '';
  try {
    file = decodeURIComponent(new URL(src, 'https://x.invalid').pathname.split('/').pop() ?? '');
  } catch {
    file = src.split('/').pop() ?? '';
  }
  const words = file
    .replace(/\.(png|jpe?g|gif|webp|svg|avif|bmp|ico)$/i, '')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/[-_+.]+/g, ' ')
    .replace(/\b(\d+x|\d{2,}|x?\d+w|img|image|pic|copy|final|thumb|large|small|med|hero|scaled|min)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  // A run of hex or base64 noise is a hash, not words.
  if (!words || /^[0-9a-f\s]{6,}$/i.test(words) || !/[a-z]{3}/i.test(words) || /[a-z0-9]{20,}/i.test(words)) return '';
  return words.toLowerCase();
}

/** Text near an image that likely describes it, best source first. */
export function contextFor(img: HTMLImageElement): string {
  const figure = img.closest('figure')?.querySelector('figcaption')?.textContent;
  if (figure?.trim()) return clip(figure, 220);

  const link = img.closest('a');
  if (link) {
    const text = link.textContent?.trim() || link.getAttribute('aria-label') || link.title;
    if (text) return clip(`Link: ${text}`, 220);
  }

  const parts: string[] = [];
  if (img.title) parts.push(img.title);
  const card = img.closest('li, article, section, [class*="card" i]');
  const heading = card?.querySelector('h1, h2, h3, h4, h5, h6')?.textContent;
  if (heading?.trim()) parts.push(`Heading: ${heading}`);
  const sibling = img.parentElement?.textContent?.trim();
  if (sibling && sibling.length > 4) parts.push(sibling);
  return clip(parts.join(' · '), 220);
}

/**
 * The no-model fallback. Deliberately modest: it prefers saying less over
 * inventing detail, because a wrong alt is worse than a vague one.
 */
export function guessAlt(img: Pick<HTMLImageElement, 'src' | 'title' | 'className'> & { closest?: Element['closest'] }, context: string): string {
  const src = img.src.toLowerCase();
  const cls = String(img.className).toLowerCase();
  const words = wordsFromSrc(img.src);
  const caption = context.replace(/^(Link|Heading): /, '').split(' · ')[0] ?? '';

  if (/logo/.test(src + cls)) return caption ? `${caption.replace(/\s*logo$/i, '')} logo` : words ? `${words} logo` : 'Logo';
  if (/avatar|profile|gravatar|headshot/.test(src + cls)) return caption ? `Photo of ${caption}` : 'Profile photo';
  if (/chart|graph|diagram|plot/.test(src + cls)) return caption ? `Chart: ${caption}` : 'Chart';
  if (context.startsWith('Link: ')) return caption;
  if (caption && caption.length <= 140) return caption;
  if (words) return words.charAt(0).toUpperCase() + words.slice(1);
  return '';
}

function needsAlt(img: HTMLImageElement): boolean {
  if (isOurs(img) || img.hasAttribute('alt') || img.closest('[aria-hidden="true"]')) return false;
  if (['presentation', 'none'].includes(img.getAttribute('role') ?? '')) return false;
  if (img.getAttribute('aria-label') || img.getAttribute('aria-labelledby')) return false;
  const r = img.getBoundingClientRect();
  return r.width >= 24 && r.height >= 24;
}

export function findImages(): PageImage[] {
  const out: PageImage[] = [];
  for (const img of document.images) {
    if (!needsAlt(img)) continue;
    let id = img.dataset.aimg;
    if (!id) {
      id = `img${++counter}`;
      img.dataset.aimg = id;
    }
    tracked.set(id, new WeakRef(img));
    const r = img.getBoundingClientRect();
    const context = contextFor(img);
    out.push({
      id,
      src: img.currentSrc || img.src,
      width: Math.round(r.width),
      height: Math.round(r.height),
      context,
      guess: guessAlt(img, context),
    });
    if (out.length >= 60) break;
  }
  return out;
}

export function setAlt(id: string, alt: string): boolean {
  const img = tracked.get(id)?.deref();
  if (!img?.isConnected) return false;
  img.alt = alt.trim();
  img.dataset.aaltBy = 'accesify';
  return true;
}
