// Theme discovery for check.mjs and bundle.mjs. The checks themselves are in theme-check.mjs,
// which the site runs too.
import { readdir, readFile, stat } from 'node:fs/promises';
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

// The site's Featured order: theme names, the first shown first. `npm run featured` edits it.
export const featuredFile = join(root, 'featured.json');

/**
 * The Featured order, keeping the names of themes in `known`, and what is wrong with the file. A
 * theme left out comes after these, by name. Without the file, no theme is pinned.
 */
export async function readFeatured(known) {
  let text;
  try {
    text = await readFile(featuredFile, 'utf8');
  } catch {
    return { names: [], errors: [] };
  }
  let list;
  try {
    list = JSON.parse(text);
  } catch (err) {
    return { names: [], errors: [`featured.json: ${err.message}`] };
  }
  if (!Array.isArray(list) || list.some((name) => typeof name !== 'string')) {
    return { names: [], errors: ['featured.json: a list of theme names, like ["power", "ultracord"]'] };
  }
  const errors = [];
  const seen = new Set();
  for (const name of list) {
    if (seen.has(name)) errors.push(`featured.json: ${name} is there twice`);
    else if (!known.includes(name)) errors.push(`featured.json: there is no theme named ${name}`);
    seen.add(name);
  }
  return { names: [...seen].filter((name) => known.includes(name)), errors };
}

// The store puts a theme's pictures in its file, so each one and all of them stay small.
const MAX_IMAGE_BYTES = 1024 * 1024;
const MAX_IMAGES_BYTES = 2 * 1024 * 1024;

/** Reads and checks one theme. `errors` block the merge, `warnings` are for the reviewer. */
export async function inspectTheme(name) {
  const file = `${name}.theme.css`;
  let css;
  try {
    css = await readFile(join(themesDir, name, file), 'utf8');
  } catch {
    return { name, file, css: '', fields: {}, values: {}, colors: {}, errors: [`missing themes/${name}/${file}`], warnings: [] };
  }
  const theme = checkTheme(name, css);
  let total = 0;
  for (const image of theme.shader?.images ?? []) {
    const size = await stat(join(themesDir, name, image.file)).then((info) => info.size, () => null);
    if (size === null) theme.errors.push(`@image ${image.file}: missing themes/${name}/${image.file}`);
    else if (size > MAX_IMAGE_BYTES) theme.errors.push(`@image ${image.file} is ${size} bytes, over ${MAX_IMAGE_BYTES}: shrink it or use a JPEG`);
    total += size ?? 0;
  }
  if (total > MAX_IMAGES_BYTES) theme.errors.push(`the pictures take ${total} bytes, over ${MAX_IMAGES_BYTES}`);
  return theme;
}
