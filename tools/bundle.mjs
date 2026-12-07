// Writes the files that assets.ultracord.dev serves: each theme's `.theme.css` as written, and
// themes/index.json, a catalog with each palette so the site can draw previews without fetching
// every file.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFile, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { bakeParams, withoutTags } from './theme-check.mjs';
import { inspectTheme, listThemes, readFeatured, root } from './themes.mjs';

const ASSETS = 'https://assets.ultracord.dev/';
// The deploy workflow uploads each theme version here, where GitHub counts the downloads.
const RELEASE = 'https://github.com/acasamit/ultracord/releases/download/themes/';
const dist = join(root, 'dist');
// Sunbird's catalog has the Shader Background plugin, which draws them. Set to false, a theme with
// a shader would be listed as coming soon: the site shows its preview, without a download.
const SHADERS_RELEASED = true;
// Released Shader Background has no theme settings, named pictures or `sunbird.typed` yet:
// sunbird-tools/plugins#2 adds them. Until a release has them, a theme's settings are written into
// its file as their defaults, its pictures are packed into one when compat/ has them (compat.mjs),
// and one that still needs the rest says so (`needsUpdate`). Set to true once released, then
// compat/ and compat.mjs can go.
const SETTINGS_RELEASED = false;
const { releasedTheme } = SETTINGS_RELEASED ? {} : await import('./compat.mjs');
const NEWER_SIGNALS = ['typed', 'began_typing'];
const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg' };

await rm(dist, { recursive: true, force: true });

/**
 * When a file was first and last committed, for the site's Added and Updated dates. Needs the
 * whole history, which the deploy workflow checks out. Left out when git cannot tell. A commit
 * that only changed the `@tags` line does not count: the file people download stayed the same.
 */
function commitDates(file) {
  try {
    const log = execFileSync('git', ['log', '--follow', '--format=%x00%cI', '-p', '--unified=0', '--', file],
      { cwd: root, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
    const dates = log.split('\0').filter(Boolean).flatMap((commit) => {
      const [date, ...lines] = commit.split('\n');
      const changed = lines.filter((line) => /^[+-]/.test(line) && !/^(?:\+\+\+|---) /.test(line));
      return changed.length && changed.every((line) => /@tags\b/.test(line)) ? [] : [date.trim()];
    });
    return dates.length ? { added: dates.at(-1), updated: dates[0] } : {};
  } catch {
    return {};
  }
}

// A shader theme can come with `<name>.webp`, a still of its shader that the site shows where the
// browser cannot run it, like most phones. 960x600, as Discord's window at 1120x700 scaled down.
const MAX_STILL_BYTES = 300 * 1024;

/** The theme's still, copied next to it, or null without one. */
async function still(name) {
  const file = join(root, 'themes', name, `${name}.webp`);
  const size = await stat(file).then((info) => info.size, () => null);
  if (size === null) return null;
  if (size > MAX_STILL_BYTES) {
    console.error(`theme ${name}: ${name}.webp is ${size} bytes, over ${MAX_STILL_BYTES}`);
    process.exit(1);
  }
  await copyFile(file, join(themesOut, `${name}.webp`));
  return `${ASSETS}themes/${name}.webp`;
}

/** What the catalog says of a theme's background shader. */
function shaderEntry({ code, entry, state, backdrop, resolution, reads, params }, picture, images, baked) {
  return {
    code,
    entry,
    ...(state ? { state } : {}),
    ...(backdrop ? { backdrop } : {}),
    ...(resolution ? { resolution } : {}),
    reads,
    ...(params ? { params } : {}),
    // The file has the settings' defaults written in, so they cannot be changed in Discord yet.
    ...(baked ? { settingsBaked: true } : {}),
    ...(images.length ? { images } : {}),
    ...(picture ? { still: picture } : {}),
  };
}

/**
 * The theme's pictures, copied next to it for the site's preview, and its file with each one in
 * its `@image` tag as a `data:` URL, which Shader Background reads like a file.
 */
async function pictures(name, theme) {
  let css = theme.css;
  const images = [];
  for (const { name: picture, file } of theme.shader?.images ?? []) {
    const bytes = await readFile(join(root, 'themes', name, file));
    await mkdir(join(themesOut, name), { recursive: true });
    await writeFile(join(themesOut, name, file), bytes);
    images.push({ name: picture, url: `${ASSETS}themes/${name}/${file}` });
    const url = `data:${MIME[file.split('.').pop()]};base64,${bytes.toString('base64')}`;
    const tag = new RegExp(`(@image[ \\t]+${picture ? `${picture}[ \\t]+` : ''})${file.replace(/[.]/g, '\\.')}[ \\t]*$`, 'm');
    if (!tag.test(css)) throw new Error(`theme ${name}: no @image tag for ${file}`);
    css = css.replace(tag, (whole, before) => `${before}${url}`);
  }
  return { css, images };
}

const themesOut = join(dist, 'themes');
await mkdir(themesOut, { recursive: true });
const themeIndex = [];
const names = await listThemes();
const featured = await readFeatured(names);
if (featured.errors.length) {
  console.error(`${featured.errors.join('\n')}\nrun "npm run check" first`);
  process.exit(1);
}
for (const name of names) {
  const theme = await inspectTheme(name);
  if (theme.errors.length) {
    console.error(`theme ${name}: run "npm run check" first\n  ${theme.errors.join('\n  ')}`);
    process.exit(1);
  }
  // The tags go in the catalog, not in the file people download.
  const { css: withPictures, images } = await pictures(name, { ...theme, css: withoutTags(theme.css) });
  const newer = Boolean(theme.shader) && !SETTINGS_RELEASED &&
    (images.some((image) => image.name) || theme.shader.reads.some((signal) => NEWER_SIGNALS.includes(signal)));
  // Its pictures packed into one and the edits compat/ gives, for released Shader Background.
  const released = newer ? await releasedTheme(name, withoutTags(theme.css), theme.shader.images) : null;
  const needsUpdate = newer && !released;
  // Without settings in released Shader Background, a theme that runs there gets its defaults.
  const baked = Boolean(theme.shader?.params) && !SETTINGS_RELEASED && !needsUpdate;
  const runs = released ?? withPictures;
  const file = baked ? bakeParams(runs, theme.shader.params) : runs;
  const bytes = Buffer.from(file, 'utf8');
  await writeFile(join(themesOut, theme.file), bytes);
  const { name: title, description, version, author, source, license } = theme.fields;
  const soon = Boolean(theme.shader) && !SHADERS_RELEASED;
  themeIndex.push({
    name,
    ...commitDates(`themes/${name}/${theme.file}`),
    title,
    description,
    version,
    author,
    ...(source ? { source, license } : {}),
    url: `${ASSETS}themes/${theme.file}`,
    ...(soon ? { comingSoon: true } : { download: `${RELEASE}${name}-${version}.theme.css` }),
    ...(needsUpdate ? { needsUpdate: true } : {}),
    // The theme's own tags (theme-check.mjs's TAGS), then the ones its shader gives it (AUTO_TAGS).
    tags: [...theme.tags, ...theme.autoTags],
    // Its place in the site's Featured order, 1 first, when featured.json pins it.
    ...(featured.names.includes(name) ? { featured: featured.names.indexOf(name) + 1 } : {}),
    // The broad colors and the other tokens it sets, in its dark look (its light one with
    // `@mode light`). A theme that follows Discord's mode has its light look too.
    ...(theme.mode ? { mode: theme.mode } : {}),
    colors: theme.colors,
    ...(Object.keys(theme.tokens).length ? { tokens: theme.tokens } : {}),
    ...(theme.lightColors ? { light: { colors: theme.lightColors, tokens: theme.lightTokens } } : {}),
    ...(typeof theme.radiusScale === 'number' ? { radiusScale: theme.radiusScale } : {}),
    // The background shader's WGSL, which the site runs for the preview, and what it reads.
    ...(theme.shader ? { shader: shaderEntry(theme.shader, await still(name), images, baked) } : {}),
    size: bytes.length,
    sha256: createHash('sha256').update(bytes).digest('hex'),
  });
}
await writeFile(join(themesOut, 'index.json'), JSON.stringify(themeIndex, null, 2) + '\n');
// The checks, for the site's upload page. As .js, which every host serves as JavaScript.
await copyFile(join(root, 'tools', 'theme-check.mjs'), join(dist, 'theme-check.js'));
await writeFile(join(dist, '.nojekyll'), '');
await writeFile(join(dist, 'index.html'),
  '<!doctype html><meta charset="utf-8"><title>Ultracord assets</title>' +
  '<meta http-equiv="refresh" content="0; url=https://ultracord.dev/">' +
  '<p>Theme files for <a href="https://ultracord.dev/">Ultracord</a>.</p>\n');

console.log(`themes ${themeIndex.map((t) => `${t.name}@${t.version}`).join(', ') || 'none'}`);
