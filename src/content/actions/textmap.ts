/**
 * A TextMap flattens a run of DOM text nodes into one speakable string with
 * collapsed whitespace, while remembering where every character came from.
 * Speech engines report progress as character offsets into the string they
 * were given; the map turns those offsets back into DOM Ranges for
 * highlighting.
 */

export interface TextMap {
  text: string;
  /** For each character of `text`: index into `nodes`. */
  node: Uint32Array;
  /** For each character of `text`: offset inside that node. */
  offset: Uint32Array;
  nodes: Text[];
}

export function buildMap(nodes: Text[]): TextMap {
  let text = '';
  const nodeIdx: number[] = [];
  const offs: number[] = [];

  nodes.forEach((n, i) => {
    const value = n.nodeValue ?? '';
    for (let j = 0; j < value.length; j++) {
      const ch = value[j]!;
      if (/\s/.test(ch)) {
        if (text.length === 0 || text.endsWith(' ')) continue;
        text += ' ';
      } else {
        text += ch;
      }
      nodeIdx.push(i);
      offs.push(j);
    }
  });

  // Drop a trailing collapsed space.
  if (text.endsWith(' ')) {
    text = text.slice(0, -1);
    nodeIdx.pop();
    offs.pop();
  }
  return { text, node: Uint32Array.from(nodeIdx), offset: Uint32Array.from(offs), nodes };
}

/** A DOM Range covering text[start, end) of the map. */
export function rangeOf(map: TextMap, start: number, end: number, doc: Document = document): Range | null {
  if (start < 0 || end <= start || start >= map.text.length) return null;
  const last = Math.min(end, map.text.length) - 1;
  const range = doc.createRange();
  range.setStart(map.nodes[map.node[start]!]!, map.offset[start]!);
  range.setEnd(map.nodes[map.node[last]!]!, map.offset[last]! + 1);
  return range;
}

/** Length of the word starting at `index`, for engines that don't report it. */
export function wordLength(text: string, index: number): number {
  const m = /^[\p{L}\p{N}\p{M}'’-]+/u.exec(text.slice(index));
  return m ? m[0].length : Math.max(1, text.slice(index).search(/\s|$/));
}

/** Sentence boundaries as [start, end) pairs, using the platform segmenter. */
export function sentences(text: string, lang?: string): [number, number][] {
  const out: [number, number][] = [];
  if (typeof Intl !== 'undefined' && 'Segmenter' in Intl) {
    const seg = new Intl.Segmenter(lang || undefined, { granularity: 'sentence' });
    for (const s of seg.segment(text)) {
      const trimmed = s.segment.trimEnd();
      if (trimmed.trim()) out.push([s.index, s.index + trimmed.length]);
    }
    return out;
  }
  const re = /[^.!?]+[.!?]*["')\]]*\s*/g;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    const trimmed = m[0].trimEnd();
    if (trimmed.trim()) out.push([m.index, m.index + trimmed.length]);
  }
  return out;
}
