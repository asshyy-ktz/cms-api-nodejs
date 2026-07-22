import { toSlug } from './slug.util';

describe('toSlug', () => {
  it('lowercases and hyphenates', () => {
    expect(toSlug('Hello World')).toBe('hello-world');
  });

  it('strips special characters', () => {
    expect(toSlug('C++ & Rust: A Guide!')).toBe('c-rust-a-guide');
  });

  it('collapses whitespace', () => {
    expect(toSlug('  multiple   spaces  ')).toBe('multiple-spaces');
  });

  it('handles accented characters', () => {
    expect(toSlug('Café Crème')).toBe('cafe-creme');
  });
});
