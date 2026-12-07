// Theme files for the released Shader Background, which reads a single picture and not your own
// typing: sunbird-tools/plugins#2 adds named pictures and `sunbird.typed`. A theme that needs them
// can have compat/<theme>.png, its pictures packed into one by compat/atlas.py, and
// compat/<theme>.json, where each one went and edits for the rest. bundle.mjs gives people the
// theme made this way until SETTINGS_RELEASED.
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { root } from './themes.mjs';

const NEWER_SIGNAL = /\bsunbird\s*\.\s*(?:typed|began_typing)\b/;

/** compat/<name>.json, or null without one. */
async function manifest(name) {
  try {
    return JSON.parse(await readFile(join(root, 'compat', `${name}.json`), 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

const float = (n) => `${n}.0`;

/** WGSL reading each packed picture as sunbird-tools/plugins#2 reads a picture of its own. */
function readers(pictures) {
  let out = `
// Released Shader Background reads one picture: this theme's are packed into it, each read through
// its place there, never past its edge.
fn atlas_rect_image(rect: vec4f, uv: vec2f) -> vec4f {
   let q = clamp(uv * rect.zw - vec2f(0.5), vec2f(0.0), rect.zw - vec2f(1.0));
   let i = vec2i(rect.xy + floor(q));
   let f = q - floor(q);
   return mix(
      mix(sunbird_image_texel(i), sunbird_image_texel(i + vec2i(1, 0)), f.x),
      mix(sunbird_image_texel(i + vec2i(0, 1)), sunbird_image_texel(i + vec2i(1, 1)), f.x),
      f.y,
   );
}
fn atlas_rect_cover(size: vec2f, p: vec2f) -> vec2f {
   let scale = max(sunbird.resolution.x / size.x, sunbird.resolution.y / size.y);
   return (p - 0.5 * sunbird.resolution) / (size * scale) + vec2f(0.5);
}
`;
  for (const { name, rect: [x, y, w, h] } of pictures) {
    const own = name ? `_${name}` : '';
    out += `fn atlas_image${own}_size() -> vec2f { return vec2f(${float(w)}, ${float(h)}); }
fn atlas_image${own}(uv: vec2f) -> vec4f {
   return atlas_rect_image(vec4f(${float(x)}, ${float(y)}, ${float(w)}, ${float(h)}), uv);
}
fn atlas_cover${own}(p: vec2f) -> vec2f { return atlas_rect_cover(atlas_image${own}_size(), p); }
`;
  }
  return out;
}

/**
 * The theme `css` (with its pictures still named by file) as the released Shader Background can
 * draw it, or null when compat/ has nothing for it. Throws when compat/ is out of date.
 */
export async function releasedTheme(name, css, images) {
  const packed = await manifest(name);
  if (!packed) return null;
  const stale = `compat/${name}.json is out of date: run "python compat/atlas.py ${name}"`;
  const pictures = packed.pictures ?? [];
  if (pictures.length !== images.length) throw new Error(stale);
  for (const { name: picture, file } of images) {
    const known = pictures.find((p) => p.name === picture && p.file === file);
    const bytes = await readFile(join(root, 'themes', name, file));
    if (!known || known.sha256 !== createHash('sha256').update(bytes).digest('hex')) throw new Error(stale);
  }

  let out = css.replace(/\r\n/g, '\n');
  for (const { find, replace } of packed.edits ?? []) {
    if (out.split(find).length !== 2) throw new Error(`compat/${name}.json: an edit's "find" is not in the theme once`);
    out = out.replace(find, () => replace);
  }
  if (NEWER_SIGNAL.test(out)) throw new Error(`compat/${name}.json: the theme still reads sunbird.typed or began_typing`);

  const names = new Set(pictures.map((p) => p.name));
  // sunbird_image, sunbird_image_size and sunbird_cover, and the same with _<name>, read the
  // picture's place in the packed one. sunbird_image_texel and the texture stay as they are.
  out = out.replace(/\bsunbird_(image|cover)(?:_([A-Za-z0-9_]+))?\b/g, (whole, kind, rest = '') => {
    const sized = kind === 'image' && (rest === 'size' || rest.endsWith('_size'));
    const picture = sized ? rest.replace(/_?size$/, '') : rest;
    if (!names.has(picture)) return whole;
    const own = picture ? `_${picture}` : '';
    return `atlas_${kind}${own}${sized ? '_size' : ''}`;
  });
  const block = /@shader\s+background\s*\{/g;
  if ((out.match(block) ?? []).length !== 1) throw new Error(`theme ${name}: one @shader background block expected`);
  out = out.replace(block, (open) => `${open}${readers(pictures)}`);

  // One `@image`, the packed picture, where the first one was.
  const atlas = await readFile(join(root, 'compat', packed.file));
  const url = `data:image/png;base64,${atlas.toString('base64')}`;
  let first = true;
  out = out.replace(/^([ \t]*\*?[ \t]*@image[ \t]).*(?:\n|$)/gm, (line, before) => {
    if (!first) return '';
    first = false;
    return `${before}${url}\n`;
  });
  return out;
}
