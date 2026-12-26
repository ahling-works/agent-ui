import { describe, expect, it } from 'vitest';
import { IMAGE_URL_LIMIT, imageSource } from './image-source.js';

describe('imageSource', () => {
  it('draws a same-origin path or an object URL directly, and marks HTTPS as remote', () => {
    expect(imageSource(' ./a.png ')).toEqual({ url: './a.png', remote: false });
    expect(imageSource('/a/b.png?c=1')?.remote).toBe(false);
    expect(imageSource('blob:https://app.example/1b-2c')?.remote).toBe(false);
    expect(imageSource('https://pictures.example/a.png')?.remote).toBe(true);
  });

  it.each([
    '', 'http://a.example/a.png', 'data:image/png;base64,AAAA', 'javascript:alert(1)', '//a.example/a.png', '/\\\\a.example/a.png',
    'https://user:pw@a.example/a.png', 'https:user:pw@a.example/a.png', 'https:', `https://a.example/${'a'.repeat(IMAGE_URL_LIMIT)}`,
  ])('refuses %j', (url) => {
    expect(imageSource(url)).toBeUndefined();
  });
});
