// The checks a `.theme.css` has to pass, without Node: `check.mjs` runs them on the store's themes,
// and ultracord.dev on a file someone is about to propose, from assets.ultracord.dev/theme-check.js.
// Sunbird 0.3 themes Discord through its own table of named colors (Mana tokens): a theme sets
// custom properties in `:root`, and optionally in `.theme-dark` and `.theme-light` for each of
// Discord's modes. A few broad ones (the backgrounds, the accent, the text) fan out to every token
// of their family; any other `--<token>` sets that one color. A theme can also hold a background
// shader, in WGSL, which the builds of Sunbird that draw theme shaders run behind the window.

export const NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const SEMVER = /^\d+\.\d+\.\d+$/;
const REQUIRED = ['name', 'description', 'version', 'author'];
const VARIABLE = /^[a-z][a-z0-9-]*$/;

/**
 * The broad colors, with the other names Sunbird takes for each (Vencord's and BetterDiscord's
 * among them), first one first, as `crates/themes/src/aliases.rs` picks them.
 */
export const BASE = {
  'bg-tertiary': ['bg-tertiary', 'background-tertiary', 'bg-base-tertiary', 'bg-1'],
  'bg-secondary': ['bg-secondary', 'background-secondary', 'bg-base-secondary', 'bg-2'],
  'bg-primary': ['bg-primary', 'background-primary', 'bg-base-primary', 'bg-3'],
  'bg-elevated': ['bg-elevated', 'background-floating', 'background-modifier-hover', 'bg-4'],
  'accent-color': ['accent-color', 'accent', 'brand-experiment', 'brand-500', 'accent-1', 'accent-2'],
  'text-normal': ['text-normal', 'text-primary', 'text-1', 'text-2'],
  'text-muted': ['text-muted', 'text-secondary', 'text-3', 'text-4'],
  'ui-border-color': ['ui-border-color', 'background-modifier-accent', 'border-subtle'],
};

/**
 * Discord's tokens that Sunbird itself writes, so they exist in every build it themes. A theme can
 * set others, which apply when Discord has a color by that name: the check only warns about those.
 */
export const TOKENS = new Set([
  'background-base-lowest', 'background-base-lower', 'background-base-low', 'background-secondary-alt',
  'chat-background-default', 'home-background', 'background-surface-high', 'background-surface-higher',
  'background-surface-highest', 'bg-surface-overlay', 'bg-surface-raised', 'card-background-default',
  'card-primary-bg', 'card-secondary-bg', 'modal-background', 'modal-footer-background',
  'input-background-default', 'background-mod-subtle', 'background-mod-normal', 'background-mod-strong',
  'background-modifier-active', 'background-modifier-selected', 'chat-input-container-background',
  'channeltextarea-background', 'background-brand', 'brand-560', 'brand-600',
  'button-filled-brand-background', 'button-filled-brand-background-hover',
  'button-filled-brand-background-active', 'button-filled-brand-text', 'control-primary-background-default',
  'control-primary-background-hover', 'control-primary-background-active', 'control-primary-text-default',
  'text-brand', 'icon-brand', 'text-link', 'mention-foreground', 'mention-background', 'focus-primary',
  'text-default', 'text-strong', 'header-primary', 'interactive-text-default', 'interactive-text-active',
  'icon-default', 'icon-strong', 'control-secondary-text-default', 'control-secondary-text-hover',
  'control-secondary-text-active', 'control-secondary-icon-default', 'control-secondary-icon-hover',
  'control-secondary-icon-active', 'button-outline-primary-text', 'control-icon-only-icon-hover',
  'control-icon-only-icon-active', 'interactive-text-hover', 'interactive-icon-hover', 'interactive-icon-active',
  'tab-label-text-focused', 'redesign-channel-name-text', 'badge-secondary-text', 'badge-common-text',
  'text-subtle', 'header-secondary', 'channels-default', 'interactive-text-muted', 'icon-muted', 'icon-subtle',
  'input-placeholder-text-default', 'border-normal', 'border-faint', 'border-strong', 'app-border-frame',
  'input-border-default',
  ...Object.values(BASE).flat(),
]);

/** What a theme sets that is not a color. */
const CONTROLS = { 'radius-scale': [0, 2.5] };

// WCAG contrast, so a theme stays readable: body text needs 4.5:1, secondary text 3:1.
const CONTRAST = [
  ['text-normal', 'bg-primary', 4.5],
  ['text-normal', 'bg-secondary', 4.5],
  ['text-muted', 'bg-primary', 3],
];

/** `[r, g, b, a]` in 0..1 from a CSS color Sunbird reads (hex, rgb(), hsl()), or null. */
export function parseColor(raw) {
  const value = raw.trim().toLowerCase();
  if (value === 'transparent') return [0, 0, 0, 0];
  const hex = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/.exec(value);
  if (hex) {
    let digits = hex[1];
    if (digits.length <= 4) digits = [...digits].map((c) => c + c).join('');
    if (digits.length === 6) digits += 'ff';
    return [0, 2, 4, 6].map((i) => parseInt(digits.slice(i, i + 2), 16) / 255);
  }
  const fn = /^(rgba?|hsla?)\(([^)]*)\)$/.exec(value);
  if (!fn) return null;
  const args = fn[2].split(/[\s,/]+/).filter(Boolean);
  if (args.length < 3 || args.length > 4) return null;
  const num = (arg) => {
    const match = /^(-?[\d.]+)(%|deg|turn)?$/.exec(arg);
    return match ? [Number(match[1]), match[2] ?? ''] : null;
  };
  const parts = args.map(num);
  if (parts.some((part) => part === null || Number.isNaN(part[0]))) return null;
  const alpha = parts[3] ? (parts[3][1] === '%' ? parts[3][0] / 100 : parts[3][0]) : 1;
  if (fn[1].startsWith('rgb')) {
    const channel = ([v, unit]) => (unit === '%' ? v / 100 : v / 255);
    return [channel(parts[0]), channel(parts[1]), channel(parts[2]), alpha].map(clamp);
  }
  const hue = parts[0][1] === 'turn' ? parts[0][0] : parts[0][0] / 360;
  return [...hslToRgb(((hue % 1) + 1) % 1, clamp(parts[1][0] / 100), clamp(parts[2][0] / 100)), clamp(alpha)];
}

const clamp = (v) => Math.min(1, Math.max(0, v));

function hslToRgb(h, s, l) {
  const k = (n) => (n + h * 12) % 12;
  const a = s * Math.min(l, 1 - l);
  return [0, 8, 4].map((n) => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1)));
}

function rgbToHsl([r, g, b]) {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h / 6, s, l];
}

/** The color with its lightness moved by `delta`, as Sunbird derives the levels a theme leaves out. */
function shiftLightness(rgba, delta) {
  const [h, s, l] = rgbToHsl(rgba);
  return [...hslToRgb(h, s, clamp(l + delta)), rgba[3]];
}

/** `#rrggbb`, or `#rrggbbaa` when not opaque, for previews and the catalog. */
export function toHex(rgba) {
  const hex = rgba.map((v) => Math.round(v * 255).toString(16).padStart(2, '0'));
  return `#${hex.slice(0, 3).join('')}${rgba[3] < 1 ? hex[3] : ''}`;
}

function luminance([r, g, b]) {
  const lin = (c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

export function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/*
 * Shaders: an `@shader background { ... }` block holds WGSL that Sunbird draws behind Discord's
 * whole window, on the builds that draw theme shaders. It is cut out before the stylesheet is
 * read, as Sunbird does (`crates/themes/src/shader.rs`): WGSL comments may hold quotes or braces.
 */

const MAX_SHADER_BYTES = 64 * 1024;
/** What Discord drives in `sunbird`, past the time and the window's size. */
export const SIGNALS = ['mouse', 'mouse_down', 'focused', 'message', 'mention', 'dm', 'sent', 'typing',
  'typed', 'began_typing', 'voice_changed', 'in_voice', 'messages', 'date', 'audio'];

/*
 * Settings a theme gives its shader, as Shader Background reads them (its params.rs):
 *   @param speed number 1 0.25..4 Speed
 *   @param glow color #ff7a3c Glow
 *   @param trails switch on Trails
 *   @param mood select calm|wild Mood
 * The shader reads `sunbird.param.<name>`: a number as f32, a color as vec3f (0 to 1), a switch as
 * f32 (1 on, 0 off) and a select as the u32 index of the picked option, the first by default.
 */
export const MAX_PARAMS = 16;
const MAX_OPTIONS = 16;
const MAX_NAME = 32;
/** The bytes after the fields every shader gets that hold the settings. */
const PARAM_BYTES = 256;
/** Pictures a theme can name, each read with `sunbird_image_<name>(uv)`. */
export const MAX_IMAGES = 8;
/** A picture in the theme's folder: PNG or JPEG. */
export const IMAGE_FILE = /^[a-z0-9]+(?:[-_.][a-z0-9]+)*\.(?:png|jpe?g)$/;

/** A name WGSL can use that clashes with nothing the prelude declares. */
function identifier(name) {
  return name.length <= MAX_NAME && !name.startsWith('__') && name !== '_' && /^[A-Za-z_][A-Za-z0-9_]*$/.test(name);
}

const finite = (word) => (/^[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?$/i.test(word) ? Number(word) : null);

/** One `@param` tag's value as Shader Background reads it, or null where it would skip it. */
export function parseParam(value) {
  const words = value.trim().split(/\s+/);
  const [name, rawKind, first] = words;
  if (!name || !identifier(name) || !rawKind || first === undefined) return null;
  const rest = words.slice(3);
  const kind = rawKind.toLowerCase();
  let param;
  if (kind === 'number') {
    let fallback = finite(first);
    if (fallback === null) return null;
    let min;
    let max;
    const range = /^(.+)\.\.(.+)$/.exec(rest[0] ?? '');
    if (range && finite(range[1]) !== null && finite(range[2]) !== null && finite(range[1]) < finite(range[2])) {
      [min, max] = [finite(range[1]), finite(range[2])];
      rest.shift();
      fallback = Math.min(max, Math.max(min, fallback));
    }
    param = { kind, default: fallback, ...(min !== undefined ? { min, max } : {}) };
  } else if (kind === 'color') {
    const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(first)?.[1];
    if (!hex) return null;
    const full = hex.length === 3 ? [...hex].map((c) => c + c).join('') : hex;
    param = { kind, default: `#${full.toLowerCase()}` };
  } else if (kind === 'switch') {
    const on = { on: true, true: true, off: false, false: false }[first.toLowerCase()];
    if (on === undefined) return null;
    param = { kind, default: on };
  } else if (kind === 'select') {
    const options = first.split('|').filter(Boolean);
    if (!options.length || options.length > MAX_OPTIONS) return null;
    param = { kind, default: options[0], options };
  } else {
    return null;
  }
  return { name, label: rest.join(' ') || name, ...param };
}

/** Each setting's WGSL type, and where it starts in the settings' bytes, for those that fit. */
export function paramLayout(params) {
  const out = [];
  let end = 0;
  for (const param of params) {
    const type = param.kind === 'color' ? 'vec3f' : param.kind === 'select' ? 'u32' : 'f32';
    const [align, size] = type === 'vec3f' ? [16, 12] : [4, 4];
    const at = Math.ceil(end / align) * align;
    if (at + size > PARAM_BYTES) break;
    out.push({ ...param, type, offset: at });
    end = at + size;
  }
  return out;
}

/** WGSL for a setting's value, as the shader would read it. */
export function paramLiteral(param, value = param.default) {
  if (param.kind === 'color') {
    const hex = /^#([0-9a-f]{6})$/i.exec(String(value))?.[1] ?? param.default.slice(1);
    const [r, g, b] = [0, 2, 4].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255);
    return `vec3f(${[r, g, b].map((v) => Number(v.toFixed(6))).join(', ')})`;
  }
  if (param.kind === 'select') return `${Math.max(0, param.options.indexOf(value))}u`;
  if (param.kind === 'switch') return `f32(${value ? 1 : 0})`;
  const number = Number.isFinite(Number(value)) ? Number(value) : param.default;
  return `f32(${number})`;
}

/**
 * The theme with its settings written into the shader as their defaults and its `@param` tags
 * taken out, for builds of Shader Background that do not read settings yet.
 */
export function bakeParams(css, params) {
  const byName = new Map(params.map((param) => [param.name, param]));
  return css
    .replace(/^[ \t]*\*?[ \t]*@param[ \t].*(?:\r?\n|$)/gm, '')
    .replace(/\bsunbird\s*\.\s*param\s*\.\s*([A-Za-z_][A-Za-z0-9_]*)/g, (whole, name) =>
      byName.has(name) ? `(${paramLiteral(byName.get(name))})` : whole);
}

/** Every `@key value` line of the header comment, for tags a theme can give more than once. */
export function headerTags(css, key) {
  const comment = /\/\*([\s\S]*?)\*\//.exec(css)?.[1] ?? '';
  const out = [];
  for (const line of comment.split(/\r?\n/)) {
    const match = /@(\w+)\s+(.*)$/.exec(line);
    if (match && match[1] === key) out.push(match[2].trim());
  }
  return out;
}

/** A name for a picture: one `sunbird_image_<name>` can use without clashing with the others. */
function imageName(name) {
  return identifier(name) && !['size', 'texel', 'texture'].includes(name) && !name.endsWith('_size');
}

/** How many characters of space and `/* *\/` comments `text` starts with. */
function cssSpace(text) {
  let at = 0;
  for (;;) {
    while (at < text.length && /\s/.test(text[at])) at++;
    if (!text.startsWith('/*', at)) return at;
    const end = text.indexOf('*/', at + 2);
    if (end < 0) return text.length;
    at = end + 2;
  }
}

/** `@shader <name> {` at `at`: the name and where `{` is, or null. */
function shaderHeader(css, at) {
  if (css.slice(at, at + 7).toLowerCase() !== '@shader') return null;
  const after = css.slice(at + 7);
  const start = cssSpace(after);
  if (!start) return null;
  const name = /^[A-Za-z0-9_-]+/.exec(after.slice(start))?.[0];
  if (!name) return null;
  const brace = start + name.length + cssSpace(after.slice(start + name.length));
  return after[brace] === '{' ? { name, open: at + 7 + brace } : null;
}

/** Where the `}` closing a WGSL block opened before `from` is, past `//` and nested `/* *\/` comments, or -1. */
function wgslBlockEnd(css, from) {
  let depth = 1;
  for (let at = from; at < css.length; at++) {
    if (css.startsWith('//', at)) {
      while (at < css.length && !/[\n\r\v\f\u0085\u2028\u2029]/.test(css[at])) at++;
    } else if (css.startsWith('/*', at)) {
      let nested = 1;
      at += 2;
      while (at < css.length && nested) {
        if (css.startsWith('/*', at)) {
          nested++;
          at += 2;
        } else if (css.startsWith('*/', at)) {
          nested--;
          at += 2;
        } else {
          at++;
        }
      }
      at--;
    } else if (css[at] === '{') {
      depth++;
    } else if (css[at] === '}' && --depth === 0) {
      return at;
    }
  }
  return -1;
}

/**
 * Splits the top-level `@shader` blocks off `css`: `rest` is the stylesheet without them, and
 * each block gives its name, its code and the line of the file its code starts on.
 */
export function extractShaders(css) {
  const shaders = [];
  let rest = '';
  let copied = 0;
  let depth = 0;
  // Whether a rule can start here, the only place `@shader` is one.
  let starts = true;
  let at = css.startsWith('﻿') ? 1 : 0;
  while (at < css.length) {
    const c = css[at];
    if (css.startsWith('/*', at)) {
      const end = css.indexOf('*/', at + 2);
      at = end < 0 ? css.length : end + 2;
    } else if (c === '"' || c === "'") {
      starts = false;
      at++;
      while (at < css.length && css[at] !== c) at += css[at] === '\\' ? 2 : 1;
      at++;
    } else if (c === '\\') {
      starts = false;
      at += 2;
    } else if (c === '{' || c === '}' || c === ';') {
      if (c === '{') depth++;
      if (c === '}') depth = Math.max(0, depth - 1);
      starts = true;
      at++;
    } else if (c === '@' && depth === 0 && starts) {
      const header = shaderHeader(css, at);
      if (!header) {
        starts = false;
        at++;
        continue;
      }
      const close = wgslBlockEnd(css, header.open + 1);
      const end = close < 0 ? css.length : close;
      shaders.push({
        name: header.name,
        code: css.slice(header.open + 1, end),
        line: css.slice(0, header.open).split('\n').length,
        closed: close >= 0,
      });
      rest += css.slice(copied, at);
      at = Math.min(end + 1, css.length);
      copied = at;
    } else {
      starts &&= /\s/.test(c);
      at++;
    }
  }
  return { rest: rest + css.slice(copied), shaders };
}

/** WGSL without its comments, for looking at the names it uses. */
function uncommented(code) {
  let out = '';
  for (let at = 0; at < code.length; at++) {
    if (code.startsWith('//', at)) {
      while (at < code.length && !/[\n\r\v\f\u0085\u2028\u2029]/.test(code[at])) at++;
      out += '\n';
    } else if (code.startsWith('/*', at)) {
      let nested = 1;
      at += 2;
      while (at < code.length && nested) {
        if (code.startsWith('/*', at)) {
          nested++;
          at += 2;
        } else if (code.startsWith('*/', at)) {
          nested--;
          at += 2;
        } else {
          at++;
        }
      }
      at--;
      out += ' ';
    } else {
      out += code[at];
    }
  }
  return out;
}

/**
 * Checks the theme's shaders and its `@backdrop` and `@resolution`, as Sunbird reads them, and
 * returns what the catalog says of its background shader, or null without one. The code itself
 * is compiled where it runs: Sunbird reports its errors, and so does the site's preview.
 */
function checkShaders(shaders, fields, errors, warnings, css) {
  for (const shader of shaders) {
    if (!shader.closed) errors.push(`@shader ${shader.name}: the block is not closed`);
    if (shader.name.toLowerCase() !== 'background') errors.push(`@shader ${shader.name}: Sunbird only draws "@shader background"`);
  }
  const backgrounds = shaders.filter((shader) => shader.name.toLowerCase() === 'background');
  if (backgrounds.length > 1) errors.push('the theme has more than one @shader background: Sunbird draws the last one only, keep one');
  const background = backgrounds.at(-1);

  const backdrop = fields.backdrop?.toLowerCase();
  if (backdrop && !['blur', 'clear'].includes(backdrop)) errors.push(`@backdrop must be blur or clear (got "${fields.backdrop}")`);
  let resolution;
  if (fields.resolution) {
    resolution = Number(fields.resolution.replace(/\s*%$/, ''));
    if (!Number.isInteger(resolution) || resolution < 25 || resolution > 100) {
      errors.push(`@resolution must be a percent from 25 to 100, like 50% (got "${fields.resolution}")`);
    }
  }
  // Pictures: `@image <file>`, read with `sunbird_image(uv)`, and `@image <name> <file>`, read with
  // `sunbird_image_<name>(uv)`. Each file sits next to the theme, and the store puts it in the file.
  const images = [];
  for (const value of headerTags(css, 'image')) {
    const words = value.split(/\s+/);
    const [name, file] = words.length === 1 ? ['', words[0]] : words;
    if (words.length > 2) {
      errors.push(`@image ${value}: give a file, or a name then a file`);
    } else if (name && !imageName(name)) {
      errors.push(`@image ${name}: a picture's name is a WGSL name (letters, digits, _), not "size", "texel" or "texture" and not ending in _size`);
    } else if (!IMAGE_FILE.test(file)) {
      errors.push(`@image ${value}: the picture is a .png or .jpg file next to the theme, named in lowercase`);
    } else if (images.some((image) => image.name === name)) {
      errors.push(name ? `@image ${name} is given twice` : 'the theme has two unnamed @image: name all but one');
    } else {
      images.push({ name, file });
    }
  }
  if (images.length > MAX_IMAGES) errors.push(`the theme names ${images.length} pictures, over Shader Background's ${MAX_IMAGES}`);

  const params = [];
  for (const value of headerTags(css, 'param')) {
    const param = parseParam(value);
    if (!param) errors.push(`@param ${value}: not a setting Shader Background reads (see its kinds: number, color, switch, select)`);
    else if (params.some((known) => known.name === param.name)) errors.push(`@param ${param.name} is given twice`);
    else params.push(param);
  }
  if (params.length > MAX_PARAMS) errors.push(`the theme has ${params.length} @param, over Shader Background's ${MAX_PARAMS}`);
  else if (paramLayout(params).length < params.length) errors.push(`the settings take more than ${PARAM_BYTES} bytes: use fewer colors`);

  if (!background) {
    for (const key of ['backdrop', 'resolution']) if (fields[key]) warnings.push(`@${key} only applies to a theme with a @shader background`);
    if (images.length || params.length) warnings.push('@image and @param only apply to a theme with a @shader background');
    return null;
  }

  const bytes = new TextEncoder().encode(background.code).length;
  if (bytes > MAX_SHADER_BYTES) errors.push(`the shader is ${bytes} bytes, over Sunbird's limit of ${MAX_SHADER_BYTES}`);
  const code = uncommented(background.code);
  const entries = [...code.matchAll(/@fragment\s+fn\s+([A-Za-z_][A-Za-z0-9_]*)/g)].map((match) => match[1]);
  const state = entries.includes('state');
  const mains = entries.filter((entry) => entry !== 'state');
  if (!mains.length) errors.push('the shader has no @fragment function: it needs one returning @location(0) vec4f');
  if (mains.length > 1) errors.push('the shader has more than one @fragment function: keep one, plus `state` for a buffer');
  if (/\bsunbird_(?:buffer|texel)\b/.test(code) && !state) {
    errors.push('sunbird_buffer reads what `state` draws: add a @fragment fn state returning @location(0) vec4f');
  }
  // The pictures it reads are the ones the header names.
  for (const match of code.matchAll(/\bsunbird_(image|cover)(?:_([A-Za-z0-9_]+))?\s*\(/g)) {
    let name = match[2] ?? '';
    if (match[1] === 'image' && ['size', 'texel'].includes(name)) name = '';
    else if (match[1] === 'image' && name.endsWith('_size')) name = name.slice(0, -'_size'.length);
    const named = images.some((image) => image.name === name) || (!name && images.length);
    if (!named) errors.push(name ? `the shader reads the picture "${name}": add "@image ${name} <file>"` : 'the shader reads a picture: add "@image <file>" to the header');
  }
  // And the settings it reads are the ones it declares, each by its name.
  for (const match of code.matchAll(/\bsunbird\s*\.\s*param\b(\s*\.\s*([A-Za-z_][A-Za-z0-9_]*))?/g)) {
    if (!match[2]) errors.push('read each setting as sunbird.param.<name>, not sunbird.param as a whole');
    else if (!params.some((param) => param.name === match[2])) errors.push(`the shader reads sunbird.param.${match[2]}: add "@param ${match[2]} ..." to the header`);
  }
  for (const param of params) {
    if (!new RegExp(`\\bparam\\s*\\.\\s*${param.name}\\b`).test(code)) warnings.push(`@param ${param.name} is never read by the shader`);
  }

  const reads = new Set();
  for (const match of code.matchAll(/\.\s*([a-z_]+)\b/g)) if (SIGNALS.includes(match[1])) reads.add(match[1]);
  return {
    code: background.code,
    line: background.line,
    entry: mains[0] ?? null,
    state,
    ...(backdrop ? { backdrop } : {}),
    ...(resolution ? { resolution } : {}),
    reads: SIGNALS.filter((signal) => reads.has(signal)),
    ...(params.length ? { params } : {}),
    ...(images.length ? { images } : {}),
  };
}

/*
 * Tags sort the site's catalog. A theme gives its own in the header, `@tags games, nature`, from
 * TAGS. The store adds AUTO_TAGS itself, from what the shader does.
 */
export const TAGS = {
  games: 'Video games',
  anime: 'Anime',
  nature: 'Nature',
  space: 'Space',
  abstract: 'Abstract',
  retro: 'Retro',
  minimal: 'Minimal',
  pastel: 'Pastel',
  'see-through': 'See-through',
  editor: 'Code editor',
  fractal: 'Fractal',
  psychedelic: 'Psychedelic',
  horror: 'Horror',
  liminal: 'Liminal',
};
export const AUTO_TAGS = {
  animated: 'Animated',
  interactive: 'Interactive',
  audio: 'Audio visualizer',
};
export const MAX_TAGS = 4;
/** What happens in Discord: a shader that reads one of these reacts to it. */
const EVENTS = ['message', 'mention', 'dm', 'sent', 'typing', 'typed', 'began_typing', 'voice_changed', 'in_voice', 'messages'];

/** The tags of one `@tags` line, split on commas and spaces. */
export function parseTags(value) {
  return value.toLowerCase().split(/[\s,]+/).filter(Boolean);
}

/** The tags the store adds from what the theme's shader (see checkShaders) does. */
export function autoTags(shader) {
  if (!shader) return [];
  return [
    'animated',
    ...(shader.reads.some((signal) => EVENTS.includes(signal)) ? ['interactive'] : []),
    ...(shader.reads.includes('audio') ? ['audio'] : []),
  ];
}

/**
 * The theme without the `@tags` lines of its header, which only the store reads: the file people
 * download stays the same when its tags change, so they need no new version.
 */
export function withoutTags(css) {
  const header = /\/\*[\s\S]*?\*\//.exec(css);
  if (!header) return css;
  const kept = header[0].replace(/^[ \t]*\*?[ \t]*@tags\b.*(?:\r?\n|$)/gm, '');
  return css.slice(0, header.index) + kept + css.slice(header.index + header[0].length);
}

/** The theme's own tags, from its `@tags` line. */
function checkTags(css, errors) {
  const lines = headerTags(css, 'tags');
  if (lines.length > 1) errors.push('give @tags once, with the tags separated by commas');
  const tags = [];
  for (const tag of parseTags(lines.join(','))) {
    if (Object.hasOwn(AUTO_TAGS, tag)) errors.push(`@tags: the store adds "${tag}" itself, from the shader, so leave it out`);
    else if (!Object.hasOwn(TAGS, tag)) errors.push(`@tags: "${tag}" is not one of the store's tags (${Object.keys(TAGS).join(', ')})`);
    else if (tags.includes(tag)) errors.push(`@tags: "${tag}" is given twice`);
    else tags.push(tag);
  }
  if (tags.length > MAX_TAGS) errors.push(`@tags: keep up to ${MAX_TAGS} tags, the ones that fit best (got ${tags.length})`);
  return tags;
}

/** The `@key value` lines of the first block comment. */
function parseHeader(css) {
  const comment = /\/\*([\s\S]*?)\*\//.exec(css)?.[1] ?? '';
  const fields = {};
  for (const line of comment.split(/\r?\n/)) {
    const match = /@(\w+)\s+(.*)$/.exec(line);
    if (match && !(match[1] in fields)) fields[match[1]] = match[2].trim();
  }
  return fields;
}

/* The stylesheet: `selector { --name: value; }` blocks, and `@media (prefers-color-scheme)` around them. */

const SCOPES = { ':root': 'root', '.theme-dark': 'dark', '.theme-light': 'light' };

/** The `{ ... }` blocks of `text` as `[selector, body]`, or an error for anything else. */
function blocks(text, errors) {
  const out = [];
  let rest = text.trim();
  while (rest) {
    const open = rest.indexOf('{');
    if (open < 0) {
      errors.push(`unexpected "${rest.slice(0, 40)}" outside a block`);
      break;
    }
    let depth = 0;
    let end = open;
    for (; end < rest.length; end++) {
      if (rest[end] === '{') depth++;
      else if (rest[end] === '}' && --depth === 0) break;
    }
    if (depth) {
      errors.push('a block is not closed');
      break;
    }
    out.push([rest.slice(0, open).trim(), rest.slice(open + 1, end)]);
    rest = rest.slice(end + 1).trim();
  }
  return out;
}

/**
 * The custom properties of each scope: `{ root, dark, light }`, each `{ name: value }`. `order`
 * gets the scope of each block, in the file's order.
 */
function parseScopes(body, errors, order) {
  const scopes = { root: {}, dark: {}, light: {} };
  const read = (selector, inner, forced) => {
    const scope = SCOPES[selector];
    if (!scope) {
      errors.push(`"${selector}" is not a block Sunbird reads (use :root, .theme-dark or .theme-light, one per block)`);
      return;
    }
    // Under `@media (prefers-color-scheme: light)`, `:root` is the light mode's.
    const into = forced && scope === 'root' ? forced : scope;
    if (forced && into !== forced) {
      errors.push(`${selector} inside a ${forced} @media block never applies`);
      return;
    }
    order.push(into);
    for (const declaration of inner.split(';')) {
      if (!declaration.trim()) continue;
      const match = /^\s*--([^:\s]+)\s*:\s*(.+?)\s*$/s.exec(declaration);
      if (!match) {
        errors.push(`not a custom property: "${declaration.trim()}"`);
        continue;
      }
      const [, key, value] = match;
      if (!VARIABLE.test(key)) errors.push(`--${key}: names are lowercase letters, digits and dashes`);
      else if (key in scopes[into]) errors.push(`--${key} is set twice in ${selector}`);
      else scopes[into][key] = value.replace(/\s+/g, ' ');
    }
  };
  for (const [selector, inner] of blocks(body, errors)) {
    const media = /^@media\s*\(\s*prefers-color-scheme\s*:\s*(dark|light)\s*\)$/i.exec(selector);
    if (media) {
      for (const [nested, nestedBody] of blocks(inner, errors)) read(nested, nestedBody, media[1].toLowerCase());
    } else if (selector.startsWith('@')) {
      errors.push(`"${selector}" is not allowed: only @media (prefers-color-scheme: dark|light)`);
    } else {
      read(selector, inner, null);
    }
  }
  return scopes;
}

/** `value` with every `var(--name, fallback)` replaced from `vars`, or null when one is missing. */
function resolve(value, vars, seen = []) {
  let out = '';
  let rest = value;
  for (;;) {
    const at = rest.search(/var\(/i);
    if (at < 0) return out + rest;
    out += rest.slice(0, at);
    let depth = 0;
    let end = at + 3;
    for (; end < rest.length; end++) {
      if (rest[end] === '(') depth++;
      else if (rest[end] === ')' && --depth === 0) break;
    }
    if (depth) return null;
    const inner = rest.slice(at + 4, end);
    const comma = inner.indexOf(',');
    const name = (comma < 0 ? inner : inner.slice(0, comma)).trim().replace(/^--/, '');
    const fallback = comma < 0 ? null : inner.slice(comma + 1).trim();
    let replaced = null;
    if (name in vars && !seen.includes(name) && seen.length < 16) replaced = resolve(vars[name], vars, [...seen, name]);
    if (replaced === null && fallback !== null) replaced = resolve(fallback, vars, seen);
    if (replaced === null) return null;
    out += replaced;
    rest = rest.slice(end + 1);
  }
}

/** The names `var()` refers to anywhere in the theme: palette variables rather than Discord colors. */
function referenced(scopes) {
  const names = new Set();
  for (const vars of Object.values(scopes)) {
    for (const value of Object.values(vars)) {
      for (const match of value.matchAll(/var\(\s*--([a-z0-9-]+)/gi)) names.add(match[1].toLowerCase());
    }
  }
  return names;
}

/** What Discord shows in `mode`: the broad colors (derived like Sunbird when left out), the other tokens, the rounding. */
function look(scopes, mode, errors, label) {
  const vars = { ...scopes.root, ...scopes[mode] };
  const resolved = {};
  for (const [key, value] of Object.entries(vars)) {
    const out = resolve(value, vars);
    if (out === null) errors.push(`${label}--${key}: "${value}" refers to a variable the theme does not set`);
    else resolved[key] = out;
  }
  const helpers = referenced(scopes);
  const rgba = {};
  for (const [key, value] of Object.entries(resolved)) {
    if (key in CONTROLS || key === 'override-nitro') continue;
    const color = parseColor(value);
    if (color) rgba[key] = color;
    // A palette variable can hold a part of a color, which only the colors using it need to make sense.
    else if (!helpers.has(key)) errors.push(`${label}--${key}: "${value}" is not a color Sunbird reads (hex, rgb() or hsl())`);
  }

  const base = {};
  for (const [key, names] of Object.entries(BASE)) {
    const name = names.find((n) => rgba[n]);
    if (name) base[key] = rgba[name];
  }
  // As Sunbird does: the levels left out follow the chat's, one step darker each (lighter in light mode).
  const chat = base['bg-primary'] ?? base['bg-secondary'] ?? base['bg-tertiary'] ?? base['bg-elevated'];
  if (chat) {
    const step = mode === 'light' ? -1 : 1;
    base['bg-primary'] ??= chat;
    base['bg-secondary'] ??= shiftLightness(base['bg-primary'], -0.03);
    base['bg-tertiary'] ??= shiftLightness(base['bg-secondary'], -0.03);
    base['bg-elevated'] ??= shiftLightness(base['bg-primary'], 0.05 * step);
  }

  const aliases = new Set(Object.values(BASE).flat());
  const tokens = Object.fromEntries(Object.entries(rgba).filter(([key]) => !aliases.has(key) && !helpers.has(key)));
  let radiusScale;
  if ('radius-scale' in resolved) {
    const scale = Number(resolved['radius-scale']);
    const [min, max] = CONTROLS['radius-scale'];
    if (resolved['radius-scale'].trim() === '' || !(scale >= min && scale <= max)) {
      errors.push(`${label}--radius-scale must be a number from ${min} to ${max} (got "${resolved['radius-scale']}")`);
    } else {
      radiusScale = scale;
    }
  }

  for (const [text, bg, min] of CONTRAST) {
    if (!base[text] || !base[bg]) continue;
    const ratio = contrast(base[text], base[bg]);
    if (ratio < min) errors.push(`${label}--${text} on --${bg} is ${ratio.toFixed(2)}:1, under ${min}:1, so text is hard to read`);
  }
  const hex = (map) => Object.fromEntries(Object.entries(map).map(([key, value]) => [key, toHex(value)]));
  return { colors: hex(base), tokens: hex(tokens), radiusScale, light: chat ? luminance(base['bg-primary']) > 0.4 : null };
}

/**
 * Checks the theme `css` that lives in `themes/<name>/<name>.theme.css`. `errors` block the merge,
 * `warnings` are for the reviewer.
 */
export function checkTheme(name, css) {
  const file = `${name}.theme.css`;
  const errors = [];
  const warnings = [];
  const fields = parseHeader(css);

  if (!NAME.test(name)) errors.push(`folder name must be lowercase words joined by dashes (got "${name}")`);
  for (const key of REQUIRED) if (!fields[key]) errors.push(`missing "@${key}" in the header comment`);
  if (fields.version && !SEMVER.test(fields.version)) errors.push(`@version must look like 1.2.3 (got "${fields.version}")`);
  // A theme made from someone else's palette links to it and says under which license it is shared.
  if (fields.source && !/^https:\/\/\S+$/.test(fields.source)) errors.push(`@source must be an https link (got "${fields.source}")`);
  if (fields.source && !fields.license) errors.push('"@source" needs "@license": the original palette\'s license and copyright line');
  const mode = fields.mode?.toLowerCase();
  if (mode && !['dark', 'light'].includes(mode)) errors.push(`@mode must be dark or light (got "${fields.mode}")`);

  const { rest, shaders } = extractShaders(css);
  const shader = checkShaders(shaders, fields, errors, warnings, css);
  const tags = checkTags(css, errors);

  // Blocks of custom properties and comments, nothing else: no imports, URLs or component rules,
  // which Sunbird would ignore anyway.
  const body = rest.replace(/\/\*[\s\S]*?\*\//g, '').trim();
  if (/url\(|@import|expression\(/i.test(body)) errors.push('a theme holds colors only: no url(), @import or scripts');
  const order = [];
  const scopes = parseScopes(body, errors, order);
  // Sunbird 0.3.1 and older read every block and keep the last value: with the light colors last,
  // they would show them in dark mode too.
  if (order.lastIndexOf('light') > Math.min(...['root', 'dark'].map((s) => order.indexOf(s)).filter((i) => i >= 0))) {
    errors.push('put the light colors first, before :root and .theme-dark: Sunbird 0.3.1 and older keep the last value of each variable, whatever its block');
  }

  const values = { ...scopes.root, ...scopes.dark, ...scopes.light };
  if (!Object.keys(values).length) errors.push('the theme sets no variable');
  const helpers = referenced(scopes);
  for (const [key, names] of Object.entries(BASE)) {
    const name = names.find((n) => n in values);
    if (name && /var\(/i.test(values[name])) {
      warnings.push(`--${name} uses var(), which Sunbird 0.3.1 and older skip: there ${key === name ? 'it' : `--${key}`} keeps Discord's color`);
    }
  }
  for (const key of Object.keys(values)) {
    if (key === 'override-nitro') {
      errors.push('--override-nitro is gone since Sunbird 0.3: remove it');
    } else if (!(key in CONTROLS) && !TOKENS.has(key) && !helpers.has(key)) {
      warnings.push(`--${key} is not a color Sunbird writes itself: it only applies if Discord has a color by that name`);
    }
  }

  // `@mode` pins one mode. Otherwise `.theme-light` makes it follow Discord's mode.
  const adapts = !mode && Object.keys(scopes.light).length > 0;
  if (mode && Object.keys(scopes[mode === 'dark' ? 'light' : 'dark']).length) {
    warnings.push(`@mode ${mode} pins the theme, so its .theme-${mode === 'dark' ? 'light' : 'dark'} block never applies`);
  }
  const primary = mode ?? 'dark';
  const main = look(scopes, primary, errors, adapts ? 'dark mode: ' : '');
  const light = adapts ? look(scopes, 'light', errors, 'light mode: ') : null;
  if (!mode && !adapts && main.light) {
    warnings.push('the chat is light: add "@mode light" to the header, so Sunbird shades it as a light theme');
  }
  // See-through backgrounds let the shader show, so the contrast above only holds where it is dark.
  if (shader) {
    const clear = ['bg-primary', 'bg-secondary'].filter((key) => main.colors[key]?.length === 9);
    if (clear.length) {
      warnings.push(`${clear.map((key) => `--${key}`).join(' and ')} ${clear.length > 1 ? 'are' : 'is'} see-through: text also sits on the shader, so check it stays readable over its brightest parts`);
    }
  }

  return {
    name,
    file,
    css,
    fields,
    mode,
    adapts,
    values,
    colors: main.colors,
    tokens: main.tokens,
    radiusScale: main.radiusScale,
    ...(light ? { lightColors: light.colors, lightTokens: light.tokens } : {}),
    shader,
    // The theme's own tags, then the ones the store adds.
    tags,
    autoTags: autoTags(shader),
    errors: [...new Set(errors)],
    warnings,
  };
}
