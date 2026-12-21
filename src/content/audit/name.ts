/**
 * A pragmatic subset of the W3C Accessible Name computation (accname 1.2):
 * the parts that decide whether a screen reader announces *something* for a
 * control. It doesn't try to be a full implementation; it only needs to
 * agree with real browsers on "empty vs not empty".
 */

const byId = (doc: Document, ids: string) =>
  ids
    .split(/\s+/)
    .map((id) => doc.getElementById(id))
    .filter((el): el is HTMLElement => !!el);

function textOf(node: Node, depth = 0): string {
  if (depth > 20) return '';
  if (node.nodeType === Node.TEXT_NODE) return node.nodeValue ?? '';
  if (!(node instanceof Element)) return '';
  if (node.getAttribute('aria-hidden') === 'true' || node.hasAttribute('hidden')) return '';
  const tag = node.tagName.toLowerCase();
  if (tag === 'script' || tag === 'style' || tag === 'template') return '';
  const aria = node.getAttribute('aria-label')?.trim();
  if (aria) return aria;
  if (tag === 'img' || (tag === 'input' && (node as HTMLInputElement).type === 'image')) return node.getAttribute('alt') ?? '';
  if (tag === 'svg') {
    return node.querySelector(':scope > title')?.textContent ?? '';
  }
  let out = '';
  node.childNodes.forEach((c) => (out += ' ' + textOf(c, depth + 1)));
  return out;
}

const clean = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();

export function accessibleName(el: Element): string {
  const doc = el.ownerDocument;

  const labelledby = el.getAttribute('aria-labelledby');
  if (labelledby) {
    const name = clean(byId(doc, labelledby).map((n) => textOf(n)).join(' '));
    if (name) return name;
  }

  const aria = clean(el.getAttribute('aria-label'));
  if (aria) return aria;

  const tag = el.tagName.toLowerCase();

  if (tag === 'img' || tag === 'area') return clean(el.getAttribute('alt')) || clean(el.getAttribute('title'));

  if (tag === 'input' || tag === 'select' || tag === 'textarea') {
    const input = el as HTMLInputElement;
    if (tag === 'input' && input.type === 'image') return clean(input.alt) || clean(input.title);
    if (tag === 'input' && ['submit', 'reset'].includes(input.type)) return clean(input.value) || input.type;
    if (tag === 'input' && input.type === 'button') return clean(input.value) || clean(input.title);
    const labels = el.id ? [...doc.querySelectorAll(`label[for="${attrEscape(el.id)}"]`)] : [];
    const wrapping = el.closest('label');
    if (wrapping) labels.push(wrapping);
    const fromLabels = clean(labels.map((l) => textOf(l)).join(' '));
    if (fromLabels) return fromLabels;
    return clean(el.getAttribute('title'));
  }

  if (tag === 'iframe' || tag === 'frame') return clean(el.getAttribute('title'));

  const fromContent = clean(textOf(el));
  if (fromContent) return fromContent;
  return clean(el.getAttribute('title'));
}

/** Escape a value for use inside a double-quoted CSS attribute selector. */
export function attrEscape(value: string): string {
  return value.replace(/["\\]/g, '\\$&');
}
