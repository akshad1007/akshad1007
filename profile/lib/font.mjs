import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import subsetFont from 'subset-font';

const require = createRequire(import.meta.url);
const fontDir = path.join(
  path.dirname(require.resolve('@fontsource/jetbrains-mono/package.json')),
  'files'
);

let cachedRegular = null;
let cachedBold = null;

async function loadFonts() {
  if (!cachedRegular) {
    cachedRegular = await fs.readFile(path.join(fontDir, 'jetbrains-mono-latin-400-normal.woff2'));
  }
  if (!cachedBold) {
    cachedBold = await fs.readFile(path.join(fontDir, 'jetbrains-mono-latin-700-normal.woff2'));
  }
  return { regular: cachedRegular, bold: cachedBold };
}

/**
 * Generates @font-face CSS rules with JetBrains Mono subsetted strictly to the characters used in a card.
 */
export async function buildEmbeddedFontCss(textContent) {
  const { regular, bold } = await loadFonts();
  const uniqueChars = Array.from(new Set((textContent + ' ').split(''))).join('');

  const [subRegular, subBold] = await Promise.all([
    subsetFont(regular, uniqueChars, { targetFormat: 'woff2' }),
    subsetFont(bold, uniqueChars, { targetFormat: 'woff2' }),
  ]);

  return `
@font-face {
  font-family: 'JetBrains Mono';
  font-style: normal;
  font-weight: 400;
  src: url('data:font/woff2;base64,${subRegular.toString('base64')}') format('woff2');
}
@font-face {
  font-family: 'JetBrains Mono';
  font-style: normal;
  font-weight: 700;
  src: url('data:font/woff2;base64,${subBold.toString('base64')}') format('woff2');
}`.trim();
}
