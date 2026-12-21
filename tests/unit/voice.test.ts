import { describe, expect, it } from 'vitest';
import { normalizeSpeech, parseCommand, parseNumber } from '../../src/shared/voice-commands';

describe('parseNumber', () => {
  it.each([
    ['7', 7],
    ['42', 42],
    ['seven', 7],
    ['twelve', 12],
    ['twenty', 20],
    ['twenty one', 21],
    ['ninety-nine', 99],
    ['number 5', 5],
    ['for', 4],
    ['to', 2],
  ])('%s → %i', (input, n) => {
    expect(parseNumber(input)).toBe(n);
  });

  it.each(['', 'sign in', 'twenty twelve', '1234'])('rejects %s', (input) => {
    expect(parseNumber(input)).toBeNull();
  });
});

describe('normalizeSpeech', () => {
  it('strips politeness and punctuation', () => {
    expect(normalizeSpeech('Could you scroll down a bit, please?')).toBe('scroll down');
  });
});

describe('parseCommand', () => {
  it.each([
    ['scroll down', { kind: 'scroll', dir: 'down', big: false }],
    ['Scroll up a lot', { kind: 'scroll', dir: 'up', big: true }],
    ['page down', { kind: 'scroll', dir: 'down', big: true }],
    ['down', { kind: 'scroll', dir: 'down', big: false }],
    ['go to top', { kind: 'edge', where: 'top' }],
    ['bottom', { kind: 'edge', where: 'bottom' }],
    ['show numbers', { kind: 'hints', on: true }],
    ['hide numbers', { kind: 'hints', on: false }],
    ['click 12', { kind: 'pick', n: 12 }],
    ['click twenty three', { kind: 'pick', n: 23 }],
    ['press for', { kind: 'pick', n: 4 }],
    ['seven', { kind: 'pick', n: 7 }],
    ['click sign in', { kind: 'click', text: 'sign in' }],
    ['click on the pricing link', { kind: 'click', text: 'pricing link' }],
    ['go back', { kind: 'nav', to: 'back' }],
    ['refresh', { kind: 'nav', to: 'reload' }],
    ['read this', { kind: 'read', action: 'start' }],
    ['pause', { kind: 'read', action: 'pause' }],
    ['continue', { kind: 'read', action: 'resume' }],
    ['stop', { kind: 'read', action: 'stop' }],
    ['next paragraph', { kind: 'read', action: 'next' }],
    ['open reader view', { kind: 'reader', open: true }],
    ['exit reader mode', { kind: 'reader', open: false }],
    ['make the text bigger', { kind: 'text', dir: 'bigger' }],
    ['zoom out', { kind: 'text', dir: 'smaller' }],
    ['reset text', { kind: 'text', dir: 'reset' }],
    ['next heading', { kind: 'heading', dir: 'next' }],
    ['previous section', { kind: 'heading', dir: 'prev' }],
    ['find shipping costs', { kind: 'find', query: 'shipping costs' }],
    ['stop listening', { kind: 'stop-listening' }],
    ['what can I say', { kind: 'help' }],
  ])('"%s"', (phrase, expected) => {
    expect(parseCommand(phrase)).toEqual(expected);
  });

  it('ignores chatter', () => {
    expect(parseCommand('I wonder what is for dinner')).toBeNull();
    expect(parseCommand('')).toBeNull();
  });
});
