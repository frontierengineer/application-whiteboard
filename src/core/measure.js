// Deterministic text measurement (no DOM / canvas), so a board has
// the same sizes wherever it is laid out. Widths are Arial/Helvetica advance widths
// in 1/1000 em; the rendered font stack is metric-compatible.

export const FONT = 'Arial, Helvetica, "Liberation Sans", sans-serif';

const W = {
  ' ': 278, '!': 278, '"': 355, '#': 556, '$': 556, '%': 889, '&': 667, "'": 191,
  '(': 333, ')': 333, '*': 389, '+': 584, ',': 278, '-': 333, '.': 278, '/': 278,
  ':': 278, ';': 278, '<': 584, '=': 584, '>': 584, '?': 556, '@': 1015,
  '[': 278, '\\': 278, ']': 278, '^': 469, '_': 556, '`': 333,
  '{': 334, '|': 260, '}': 334, '~': 584,
  A: 667, B: 667, C: 722, D: 722, E: 667, F: 611, G: 778, H: 722, I: 278, J: 500,
  K: 667, L: 556, M: 833, N: 722, O: 778, P: 667, Q: 778, R: 722, S: 667, T: 611,
  U: 722, V: 667, W: 944, X: 667, Y: 667, Z: 611,
  a: 556, b: 556, c: 500, d: 556, e: 556, f: 278, g: 556, h: 556, i: 222, j: 222,
  k: 500, l: 222, m: 833, n: 556, o: 556, p: 556, q: 556, r: 333, s: 500, t: 278,
  u: 556, v: 500, w: 722, x: 500, y: 500, z: 500,
};
const DIGIT = 556;
const BOLD_FACTOR = 1.07;

export function textWidth(str, size = 14, bold = false) {
  let units = 0;
  for (const ch of str) {
    if (ch >= '0' && ch <= '9') units += DIGIT;
    else if (W[ch] != null) units += W[ch];
    else if (ch.codePointAt(0) > 0x2e80) units += 1000; // CJK / emoji: full width
    else units += 600;
  }
  return (units / 1000) * size * (bold ? BOLD_FACTOR : 1);
}

/** Greedy word wrap to maxWidth. Honors explicit "\n". Breaks over-long words. */
export function wrap(text, maxWidth, size = 14, bold = false) {
  const out = [];
  for (const para of String(text).split('\n')) {
    const words = para.split(/\s+/).filter(Boolean);
    if (!words.length) { out.push(''); continue; }
    let line = '';
    for (let word of words) {
      const candidate = line ? `${line} ${word}` : word;
      if (textWidth(candidate, size, bold) <= maxWidth) { line = candidate; continue; }
      if (line) out.push(line);
      // Break a single word that is too long on its own.
      while (textWidth(word, size, bold) > maxWidth && word.length > 1) {
        let n = word.length - 1;
        while (n > 1 && textWidth(word.slice(0, n), size, bold) > maxWidth) n--;
        out.push(word.slice(0, n));
        word = word.slice(n);
      }
      line = word;
    }
    out.push(line);
  }
  return out;
}

export function maxLineWidth(lines, size, bold) {
  return lines.reduce((m, l) => Math.max(m, textWidth(l, size, bold)), 0);
}
