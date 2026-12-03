// Theme discovery for check.mjs and bundle.mjs. The checks themselves are in theme-check.mjs,
// which the site runs too.
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkTheme } from './theme-check.mjs';

export { BASE, TOKENS, contrast, parseColor, toHex } from './theme-check.mjs';
export const root = fileURLToPath(new URL('../', import.meta.url));
export const themesDir = join(root, 'themes');

/** Theme folders that hold a `<name>.theme.css`. */
export async function listThemes() {
  const names = [];
  let entries = [];
  try {
    entries = await readdir(themesDir, { withFileTypes: true });
  } catch {
    return names;
  }
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    if (!entry.isDirectory()) continue;
    const files = await readdir(join(themesDir, entry.name));
    if (files.some((file) => file.endsWith('.theme.css'))) names.push(entry.name);
  }
  return names;
}

/** Reads and checks one theme. `errors` block the merge, `warnings` are for the reviewer. */
export async function inspectTheme(name) {
  const file = `${name}.theme.css`;
  let css;
  try {
    css = await readFile(join(themesDir, name, file), 'utf8');
  } catch {
    return { name, file, css: '', fields: {}, values: {}, colors: {}, errors: [`missing themes/${name}/${file}`], warnings: [] };
  }
  return checkTheme(name, css);
}
