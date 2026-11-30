export const normalizationRulesVersion = '5' as const;

// Reviewed SRD font maps: Questa tabular digits and Wingdings right arrow.
const reviewedGlyphs: Readonly<Record<string, string>> = {
  '\uE53F': '0', '\uE541': '1', '\uE542': '2', '\uE543': '3',
  '\uE544': '4', '\uE545': '5', '\uE546': '6', '\uE547': '7',
  '\uE548': '8', '\uE549': '9', '\uF0E0': '→',
};

const namedTokens: Readonly<Record<string, string>> = {
  '/period.tab': '.', '/comma.tab': ',', '/colon.tab': ':',
  '/semicolon.tab': ';', '/exclam.tab': '!', '/question.tab': '?',
  '/slash.tab': '/', '/hyphen.tab': '-', '/apostrophe.tab': "'",
  '/ampersand.tab': '&', '/parenleft.tab': '(', '/parenright.tab': ')',
  '/zero.tnum': '0', '/one.tnum': '1', '/two.tnum': '2',
  '/three.tnum': '3', '/four.tnum': '4', '/five.tnum': '5',
  '/six.tnum': '6', '/seven.tnum': '7', '/eight.tnum': '8',
  '/nine.tnum': '9',
};

const reviewedCorrections: readonly (readonly [string, string])[] = [
  ['T o transform', 'To transform'],
  ['T o do so', 'To do so'],
  ['rough terain', 'rough terrain'],
];

export function repairText(original: string): string {
  let text = original.normalize('NFKC')
    .replace(/[\uE53F\uE541-\uE549\uF0E0]/gu, (glyph) => reviewedGlyphs[glyph] ?? glyph)
    .replace(/[‘’]/gu, "'")
    .replace(/[“”]/gu, '"')
    .replace(/[–—−]/gu, '-')
    .replace(/…/gu, '...')
    .replace(/\u0000/gu, '');
  text = text.replace(/\/[A-Za-z]+\.(?:tab|tnum)/gu, (token) => namedTokens[token] ?? token);
  for (const [before, after] of reviewedCorrections) text = text.replaceAll(before, after);
  return text.replace(/\s+([,.;:!?])/gu, '$1')
    .replace(/\(\s+/gu, '(')
    .replace(/\s+\)/gu, ')')
    .replace(/[ \t]{2,}/gu, ' ')
    .trim();
}
