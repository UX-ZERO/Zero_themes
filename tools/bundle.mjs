// Writes the files that assets.ultracord.dev serves: each theme's `.theme.css` as written, and
// themes/index.json, a catalog with each palette so the site can draw previews without fetching
// every file.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFile, mkdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { inspectTheme, listThemes, root } from './themes.mjs';

const ASSETS = 'https://assets.ultracord.dev/';
// The deploy workflow uploads each theme version here, where GitHub counts the downloads.
const RELEASE = 'https://github.com/acasamit/ultracord/releases/download/themes/';
const dist = join(root, 'dist');
// Released Sunbird does not draw theme shaders yet. Until a release does, a theme with one is
// listed as coming soon: the site shows its preview, without a download.
const SHADERS_RELEASED = false;

await rm(dist, { recursive: true, force: true });

/**
 * When a file was first and last committed, for the site's Added and Updated dates. Needs the
 * whole history, which the deploy workflow checks out. Left out when git cannot tell.
 */
function commitDates(file) {
  try {
    const dates = execFileSync('git', ['log', '--follow', '--format=%cI', '--', file], { cwd: root, encoding: 'utf8' })
      .split('\n')
      .filter(Boolean);
    return dates.length ? { added: dates.at(-1), updated: dates[0] } : {};
  } catch {
    return {};
  }
}

/** What the catalog says of a theme's background shader. */
function shaderEntry({ code, entry, state, backdrop, resolution, reads }) {
  return { code, entry, ...(state ? { state } : {}), ...(backdrop ? { backdrop } : {}), ...(resolution ? { resolution } : {}), reads };
}

const themesOut = join(dist, 'themes');
await mkdir(themesOut, { recursive: true });
const themeIndex = [];
for (const name of await listThemes()) {
  const theme = await inspectTheme(name);
  if (theme.errors.length) {
    console.error(`theme ${name}: run "npm run check" first\n  ${theme.errors.join('\n  ')}`);
    process.exit(1);
  }
  const bytes = Buffer.from(theme.css, 'utf8');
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
    // The broad colors and the other tokens it sets, in its dark look (its light one with
    // `@mode light`). A theme that follows Discord's mode has its light look too.
    ...(theme.mode ? { mode: theme.mode } : {}),
    colors: theme.colors,
    ...(Object.keys(theme.tokens).length ? { tokens: theme.tokens } : {}),
    ...(theme.lightColors ? { light: { colors: theme.lightColors, tokens: theme.lightTokens } } : {}),
    ...(typeof theme.radiusScale === 'number' ? { radiusScale: theme.radiusScale } : {}),
    // The background shader's WGSL, which the site runs for the preview, and what it reads.
    ...(theme.shader ? { shader: shaderEntry(theme.shader) } : {}),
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
