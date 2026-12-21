/**
 * Natural-language voice command parser. Pure and synchronous so it can be
 * unit tested without a microphone. Accepts loose phrasing ("could you
 * scroll down a bit please") and the number homophones speech recognisers
 * love to produce ("click for" → click 4).
 */

export type Command =
  | { kind: 'scroll'; dir: 'up' | 'down'; big: boolean }
  | { kind: 'edge'; where: 'top' | 'bottom' }
  | { kind: 'hints'; on: boolean }
  | { kind: 'pick'; n: number }
  | { kind: 'click'; text: string }
  | { kind: 'nav'; to: 'back' | 'forward' | 'reload' }
  | { kind: 'read'; action: 'start' | 'pause' | 'resume' | 'stop' | 'next' | 'prev' }
  | { kind: 'reader'; open: boolean }
  | { kind: 'text'; dir: 'bigger' | 'smaller' | 'reset' }
  | { kind: 'heading'; dir: 'next' | 'prev' }
  | { kind: 'find'; query: string }
  | { kind: 'stop-listening' }
  | { kind: 'help' };

const UNITS: Record<string, number> = {
  zero: 0, one: 1, won: 1, two: 2, to: 2, too: 2, three: 3, tree: 3, four: 4, for: 4, fore: 4,
  five: 5, six: 6, sex: 6, seven: 7, eight: 8, ate: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
  thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
};
const TENS: Record<string, number> = {
  twenty: 20, thirty: 30, forty: 40, fourty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
};

/** "12", "twelve", "twenty one", "number 7" → number; otherwise null. */
export function parseNumber(input: string): number | null {
  const s = input.trim().replace(/^(number|no\.?|hint)\s+/, '');
  if (/^\d{1,3}$/.test(s)) return Number(s);
  const words = s.split(/[\s-]+/);
  if (words.length === 1) {
    const w = words[0]!;
    return UNITS[w] ?? TENS[w] ?? null;
  }
  if (words.length === 2 && TENS[words[0]!] !== undefined && UNITS[words[1]!] !== undefined && UNITS[words[1]!]! < 10) {
    return TENS[words[0]!]! + UNITS[words[1]!]!;
  }
  return null;
}

export function normalizeSpeech(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[.,!?;:"“”]/g, ' ')
    .replace(/\b(please|could you|can you|would you|hey accesify|okay|ok|now|the page|a bit|a little)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseCommand(raw: string): Command | null {
  const s = normalizeSpeech(raw);
  if (!s) return null;

  if (/^(stop|quit|end) (listening|voice( control)?)$|^go to sleep$/.test(s)) return { kind: 'stop-listening' };
  if (/^(help|what can i say|show commands)$/.test(s)) return { kind: 'help' };

  // Bare numbers pick a hint: "12", "twelve".
  const bare = parseNumber(s);
  if (bare !== null && bare > 0) return { kind: 'pick', n: bare };

  // Before the generic click verbs, which include "open".
  if (/^(open |enter |start )?reader( view| mode)?$/.test(s)) return { kind: 'reader', open: true };
  if (/^(close|exit|leave) reader( view| mode)?$/.test(s)) return { kind: 'reader', open: false };

  let m: RegExpExecArray | null;
  if ((m = /^(?:click|press|tap|select|choose|open|pick)\s+(.+)$/.exec(s))) {
    const n = parseNumber(m[1]!);
    if (n !== null && n > 0) return { kind: 'pick', n };
    if (m[1] === 'numbers' || m[1] === 'hints') return { kind: 'hints', on: true };
    return { kind: 'click', text: m[1]!.replace(/^(?:(?:on|the)\s+)+/, '').trim() };
  }

  if (/^(show|display) (numbers|hints|links|labels)$|^numbers$/.test(s)) return { kind: 'hints', on: true };
  if (/^(hide|close|clear) (numbers|hints|labels)$/.test(s)) return { kind: 'hints', on: false };

  if ((m = /^(?:scroll|go|move|page)\s+(up|down)(?:\s+(more|lots|a lot|page|fast))?$/.exec(s))) {
    return { kind: 'scroll', dir: m[1] as 'up' | 'down', big: !!m[2] || s.startsWith('page') };
  }
  if (/^(page|screen) (up|down)$/.test(s)) return { kind: 'scroll', dir: s.endsWith('up') ? 'up' : 'down', big: true };
  if (/^(up|down)$/.test(s)) return { kind: 'scroll', dir: s as 'up' | 'down', big: false };
  if (/^(go to|scroll to|jump to)?\s*(the )?(top|beginning|start)$/.test(s)) return { kind: 'edge', where: 'top' };
  if (/^(go to|scroll to|jump to)?\s*(the )?(bottom|end)$/.test(s)) return { kind: 'edge', where: 'bottom' };

  if (/^(go )?back$/.test(s)) return { kind: 'nav', to: 'back' };
  if (/^(go )?forward$/.test(s)) return { kind: 'nav', to: 'forward' };
  if (/^(reload|refresh)$/.test(s)) return { kind: 'nav', to: 'reload' };

  if (/^(read|start reading|read (this|aloud|out loud|it|to me))$/.test(s)) return { kind: 'read', action: 'start' };
  if (/^(pause|hold on|wait)( reading)?$/.test(s)) return { kind: 'read', action: 'pause' };
  if (/^(resume|continue|keep reading|carry on)$/.test(s)) return { kind: 'read', action: 'resume' };
  if (/^(stop|stop reading|be quiet|quiet|silence|shut up)$/.test(s)) return { kind: 'read', action: 'stop' };
  if (/^(next|skip)( paragraph)?$/.test(s)) return { kind: 'read', action: 'next' };
  if (/^(previous|back up|go back a)( paragraph)?$/.test(s)) return { kind: 'read', action: 'prev' };

  if (/^(bigger|larger|zoom in|increase)( text)?$|^(make )?(the )?text (bigger|larger)$/.test(s)) return { kind: 'text', dir: 'bigger' };
  if (/^(smaller|zoom out|decrease)( text)?$|^(make )?(the )?text smaller$/.test(s)) return { kind: 'text', dir: 'smaller' };
  if (/^(reset|normal) (text|zoom|size)$/.test(s)) return { kind: 'text', dir: 'reset' };

  if (/^next (heading|section|title)$/.test(s)) return { kind: 'heading', dir: 'next' };
  if (/^(previous|last) (heading|section|title)$/.test(s)) return { kind: 'heading', dir: 'prev' };

  if ((m = /^(?:find|search for|search|look for)\s+(.+)$/.exec(s))) return { kind: 'find', query: m[1]! };

  return null;
}

/** Shown in the panel and spoken by "help". */
export const COMMAND_HELP: [phrase: string, effect: string][] = [
  ['show numbers', 'Number everything clickable'],
  ['click 12  ·  12', 'Activate a numbered item'],
  ['click sign in', 'Click a link or button by its words'],
  ['scroll down  ·  page down', 'Scroll a little or a screen'],
  ['go to top  ·  bottom', 'Jump to either end'],
  ['next heading', 'Move between sections'],
  ['read  ·  pause  ·  stop', 'Control read aloud'],
  ['open reader', 'Distraction-free reader view'],
  ['bigger text  ·  smaller', 'Change text size'],
  ['find pricing', 'Find words on the page'],
  ['go back', 'Browser history'],
  ['stop listening', 'Turn voice control off'],
];
