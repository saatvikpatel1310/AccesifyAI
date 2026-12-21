// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { contextFor, guessAlt, wordsFromSrc } from '../../src/content/actions/images';

describe('wordsFromSrc', () => {
  it.each([
    ['https://cdn.site.com/media/red-mountain-bike_2x.jpg?w=800', 'red mountain bike'],
    ['/img/TeamPhotoSummer.png', 'team photo summer'],
    ['/uploads/2024/05/IMG_20240512_101500.jpg', ''],
    ['/a/9f86d081884c7d659a2feaa0c55ad015.webp', ''],
    ['/hero-image-scaled.jpg', ''],
    ['data:image/png;base64,iVBORw0KGgo=', ''],
  ])('%s → "%s"', (src, words) => {
    expect(wordsFromSrc(src)).toBe(words);
  });
});

describe('contextFor', () => {
  it('prefers a figure caption', () => {
    document.body.innerHTML = '<figure><img id="i"><figcaption>The harbour at dawn</figcaption></figure>';
    expect(contextFor(document.getElementById('i') as HTMLImageElement)).toBe('The harbour at dawn');
  });

  it('uses link text for linked images', () => {
    document.body.innerHTML = '<a href="/cart"><img id="i"> View cart</a>';
    expect(contextFor(document.getElementById('i') as HTMLImageElement)).toBe('Link: View cart');
  });

  it('falls back to the card heading', () => {
    document.body.innerHTML = '<article><h3>Wool scarf</h3><img id="i"></article>';
    expect(contextFor(document.getElementById('i') as HTMLImageElement)).toContain('Heading: Wool scarf');
  });
});

describe('guessAlt', () => {
  const img = (src: string, className = '', title = '') => ({ src, className, title });

  it('names logos', () => {
    expect(guessAlt(img('/assets/acme-logo.svg'), 'Link: Acme')).toBe('Acme logo');
  });

  it('describes a linked image by its destination', () => {
    expect(guessAlt(img('/x/9f86d081884c7d659a2f.png'), 'Link: Pricing')).toBe('Pricing');
  });

  it('uses file-name words as a last resort', () => {
    expect(guessAlt(img('/media/golden-retriever-puppy.jpg'), '')).toBe('Golden retriever puppy');
  });

  it('admits defeat rather than inventing something', () => {
    expect(guessAlt(img('/media/IMG_4411.jpg'), '')).toBe('');
  });
});
