// `npm run featured`: a page on this computer to set the site's Featured order by hand. Drag the
// themes into place, or pin and unpin them: the pinned ones come first, in their order, then the
// rest by name. Save writes featured.json; Publish also commits it alone and pushes, and the deploy
// puts the new order on ultracord.dev a minute or two later.
// Options: --port <n> (default 4317), --no-open to skip opening the browser.
import { execFile, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { featuredFile, inspectTheme, listThemes, readFeatured, root } from './themes.mjs';

const args = process.argv.slice(2);
const portArg = args.indexOf('--port');
const PORT = portArg >= 0 ? Number(args[portArg + 1]) : 4317;
const HOST = '127.0.0.1';
// Only this page can save: other sites cannot read it, so they cannot send it back.
const TOKEN = randomBytes(18).toString('hex');
const MESSAGE = 'Update Featured Order';

/** Every theme, for the page: its name, title, palette and what kind it is. */
async function themes() {
  const out = [];
  for (const name of await listThemes()) {
    const theme = await inspectTheme(name);
    const colors = theme.colors ?? {};
    out.push({
      name,
      title: theme.fields.name ?? name,
      animated: Boolean(theme.shader),
      port: Boolean(theme.fields.source),
      swatches: ['bg-tertiary', 'bg-primary', 'bg-elevated', 'accent-color', 'text-normal']
        .map((key) => colors[key])
        .filter(Boolean)
        .map((color) => color.slice(0, 7)),
    });
  }
  return out;
}

/** Writes the order, after the same checks as `npm run check`. */
async function save(list) {
  const known = await listThemes();
  if (!Array.isArray(list) || list.some((name) => typeof name !== 'string')) throw new Error('not a list of theme names');
  const unknown = list.filter((name) => !known.includes(name));
  if (unknown.length) throw new Error(`no theme named ${unknown.join(', ')}`);
  if (new Set(list).size !== list.length) throw new Error('a theme is there twice');
  await writeFile(featuredFile, JSON.stringify(list, null, 2) + '\n');
  return (await readFeatured(known)).names;
}

function git(...command) {
  return new Promise((resolve, reject) => {
    execFile('git', command, { cwd: root, encoding: 'utf8' }, (err, stdout, stderr) => {
      if (err) reject(new Error((stderr || stdout || err.message).trim()));
      else resolve(`${stdout}${stderr}`.trim());
    });
  });
}

/** Commits featured.json alone, whatever else is changed or staged, and pushes. */
async function publish() {
  const changed = await git('status', '--porcelain', '--', 'featured.json');
  if (changed) {
    await git('add', '--', 'featured.json');
    await git('commit', '-m', MESSAGE, '--only', '--', 'featured.json');
  }
  const pushed = await git('push');
  return changed ? `Committed "${MESSAGE}" and pushed.` : `Nothing new to commit. ${pushed.includes('Everything up-to-date') ? 'Already pushed.' : 'Pushed.'}`;
}

function send(res, status, type, body) {
  res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
  res.end(body);
}

function json(res, status, value) {
  send(res, status, 'application/json; charset=utf-8', JSON.stringify(value));
}

async function body(req) {
  let text = '';
  for await (const chunk of req) {
    text += chunk;
    if (text.length > 64 * 1024) throw new Error('too big');
  }
  return JSON.parse(text || '{}');
}

const server = createServer(async (req, res) => {
  // A page from another site that points a name at this computer still sends its own name.
  if (req.headers.host !== `${HOST}:${PORT}` && req.headers.host !== `localhost:${PORT}`) return send(res, 403, 'text/plain', 'wrong host');
  const path = new URL(req.url, `http://${HOST}`).pathname;
  try {
    if (req.method === 'GET' && path === '/') return send(res, 200, 'text/html; charset=utf-8', PAGE.replace('__TOKEN__', TOKEN));
    if (req.method === 'GET' && path === '/api/themes') {
      const list = await themes();
      const featured = await readFeatured(list.map((theme) => theme.name));
      return json(res, 200, { themes: list, featured: featured.names, errors: featured.errors });
    }
    if (req.method === 'POST' && (path === '/api/save' || path === '/api/publish')) {
      if (req.headers['x-token'] !== TOKEN) return json(res, 403, { error: 'reload the page' });
      const featured = await save((await body(req)).featured);
      const note = path === '/api/publish' ? await publish() : 'Saved featured.json.';
      return json(res, 200, { featured, note });
    }
    send(res, 404, 'text/plain', 'not found');
  } catch (err) {
    json(res, 400, { error: err.message });
  }
});

server.on('error', (err) => {
  console.error(err.code === 'EADDRINUSE' ? `port ${PORT} is taken: try --port ${PORT + 1}` : err.message);
  process.exit(1);
});

server.listen(PORT, HOST, () => {
  const url = `http://${HOST}:${PORT}/`;
  console.log(`Featured order: ${url}\nCtrl+C to stop.`);
  if (args.includes('--no-open')) return;
  const [command, ...rest] = process.platform === 'win32' ? ['cmd', '/c', 'start', '""', url]
    : process.platform === 'darwin' ? ['open', url] : ['xdg-open', url];
  spawn(command, rest, { detached: true, stdio: 'ignore', windowsVerbatimArguments: process.platform === 'win32' })
    .on('error', () => {})
    .unref();
});

const PAGE = String.raw`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Featured order - Ultracord</title>
<style>
  :root {
    --ink: #0b0b0d; --panel: #141317; --line: #2a282f; --line-strong: #6e6870;
    --bone: #f1ede6; --muted: #b8b1a7; --red: #e3121b; --red-button: #c20d15; --red-text: #ff5a5f;
    --display: "Anton", Impact, "Arial Narrow", sans-serif;
    --body: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
    --mono: ui-monospace, "Cascadia Code", Consolas, monospace;
    color-scheme: dark;
  }
  * { box-sizing: border-box; }
  body { margin: 0; background: var(--ink); color: var(--bone); font: 15px/1.45 var(--body); }
  main { max-width: 46rem; margin: 0 auto; padding: 2.5rem 1.25rem 7rem; }
  h1 { font: 400 clamp(2.4rem, 6vw, 3.6rem)/0.95 var(--display); text-transform: uppercase; letter-spacing: 0.01em; margin: 0 0 0.6rem; }
  h1 span { color: var(--red); }
  .lede { color: var(--muted); margin: 0 0 1.75rem; max-width: 36rem; }
  .lede code { font: 0.9em var(--mono); color: var(--bone); }
  h2 { font: 400 1.35rem/1 var(--display); text-transform: uppercase; letter-spacing: 0.02em; margin: 2rem 0 0.35rem; display: flex; gap: 0.6rem; align-items: baseline; }
  h2 small { font: 0.8rem var(--body); color: var(--muted); text-transform: none; letter-spacing: 0; }
  ol { list-style: none; margin: 0; padding: 0; min-height: 3.2rem; border-radius: 10px; }
  ol.drop { outline: 2px dashed var(--line-strong); outline-offset: 4px; }
  #pinned:empty::before { content: "Drag a theme here, or press Pin."; display: block; padding: 1rem; color: var(--muted); border: 1px dashed var(--line); border-radius: 10px; }
  li { display: grid; grid-template-columns: 2.4rem auto 1fr auto; gap: 0.8rem; align-items: center; padding: 0.55rem 0.7rem; margin: 0 0 0.4rem; background: var(--panel); border: 1px solid var(--line); border-radius: 10px; }
  #pinned li { cursor: grab; }
  #pinned li:hover { border-color: var(--line-strong); }
  li.dragging { opacity: 0.35; }
  li.flash { animation: flash 0.7s ease-out; }
  @keyframes flash { from { border-color: var(--red); box-shadow: 0 0 0 3px #e3121b44; } }
  .place { font: 400 1.45rem/1 var(--display); color: var(--red-text); text-align: right; }
  #rest .place { color: var(--line-strong); }
  .swatches { display: flex; width: 4.6rem; height: 1.9rem; border-radius: 6px; overflow: hidden; border: 1px solid var(--line); }
  .swatches i { flex: 1; }
  .who { min-width: 0; }
  .title { font-weight: 650; }
  .name { font: 0.78rem var(--mono); color: var(--muted); margin-left: 0.4rem; }
  .tag { display: inline-block; font-size: 0.7rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; padding: 0.05rem 0.4rem; border-radius: 4px; margin-left: 0.4rem; vertical-align: 0.1em; }
  .tag.animated { background: #e3121b22; color: var(--red-text); }
  .tag.port { background: #f1ede614; color: var(--muted); }
  .tools { display: flex; gap: 0.3rem; }
  button { font: 600 0.85rem var(--body); color: var(--bone); background: transparent; border: 1px solid var(--line-strong); border-radius: 7px; padding: 0.35rem 0.6rem; cursor: pointer; }
  button:hover:not(:disabled) { border-color: var(--bone); }
  button:disabled { opacity: 0.3; cursor: default; }
  button.icon { width: 2rem; padding: 0.35rem 0; }
  button.primary { background: var(--red-button); border-color: var(--red-button); }
  button.primary:hover:not(:disabled) { background: var(--red); border-color: var(--red); }
  .bar { position: fixed; inset: auto 0 0; background: #0b0b0de6; backdrop-filter: blur(8px); border-top: 1px solid var(--line); }
  .bar div { max-width: 46rem; margin: 0 auto; padding: 0.8rem 1.25rem; display: flex; gap: 0.6rem; align-items: center; }
  #status { flex: 1; color: var(--muted); font-size: 0.9rem; }
  #status.dirty { color: var(--bone); }
  #status.error { color: var(--red-text); }
  @media (max-width: 560px) { .swatches { display: none; } li { grid-template-columns: 2rem 1fr auto; } }
</style>
</head>
<body>
<main>
  <h1>Featured <span>order</span></h1>
  <p class="lede">What <b>Sort by Featured</b> shows on ultracord.dev. Pinned themes come first, in this order: drag them, or use the arrows. Every other theme follows by name. Saved in <code>featured.json</code>.</p>
  <h2>Pinned <small id="pinned-count"></small></h2>
  <ol id="pinned"></ol>
  <h2>The rest <small>by name, after the pinned ones</small></h2>
  <ol id="rest"></ol>
</main>
<div class="bar"><div>
  <span id="status">Loading...</span>
  <button id="undo" disabled>Undo changes</button>
  <button id="save" disabled>Save</button>
  <button id="publish" class="primary">Save and publish</button>
</div></div>
<script>
const TOKEN = '__TOKEN__';
const $ = (id) => document.getElementById(id);
let themes = new Map();
let saved = [];
let order = [];
let dragged = null;

const titleOf = (name) => themes.get(name).title;
const rest = () => [...themes.keys()].filter((name) => !order.includes(name)).sort((a, b) => titleOf(a).localeCompare(titleOf(b)));
const dirty = () => order.join() !== saved.join();

function row(name, place, pinned) {
  const t = themes.get(name);
  const li = document.createElement('li');
  li.dataset.name = name;
  li.draggable = true;
  const swatches = document.createElement('span');
  swatches.className = 'swatches';
  for (const color of t.swatches) {
    const i = document.createElement('i');
    i.style.background = color;
    swatches.append(i);
  }
  const who = document.createElement('span');
  who.className = 'who';
  who.innerHTML = '<span class="title"></span><span class="name"></span>' +
    (t.animated ? '<span class="tag animated">Animated</span>' : '') + (t.port ? '<span class="tag port">Port</span>' : '');
  who.querySelector('.title').textContent = t.title;
  who.querySelector('.name').textContent = name;
  const tools = document.createElement('span');
  tools.className = 'tools';
  const button = (label, title, action, disabled = false) => {
    const b = document.createElement('button');
    b.textContent = label;
    b.title = title;
    b.disabled = disabled;
    if (label.length === 1) b.className = 'icon';
    b.addEventListener('click', action);
    tools.append(b);
  };
  if (pinned) {
    const at = place - 1;
    button('↑', 'Move up', () => move(name, at - 1), at === 0);
    button('↓', 'Move down', () => move(name, at + 1), at === order.length - 1);
    button('Unpin', 'Back to the alphabetical rest', () => unpin(name));
  } else {
    button('Pin', 'Add at the end of the pinned ones', () => move(name, order.length));
  }
  const number = document.createElement('span');
  number.className = 'place';
  number.textContent = place;
  li.append(number, swatches, who, tools);
  li.addEventListener('dragstart', (e) => { dragged = name; li.classList.add('dragging'); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', name); });
  li.addEventListener('dragend', () => { dragged = null; li.classList.remove('dragging'); document.querySelectorAll('ol').forEach((ol) => ol.classList.remove('drop')); });
  return li;
}

function render(flash) {
  const pinned = $('pinned');
  pinned.replaceChildren(...order.map((name, i) => row(name, i + 1, true)));
  $('rest').replaceChildren(...rest().map((name, i) => row(name, order.length + i + 1, false)));
  $('pinned-count').textContent = order.length ? order.length + ' in this order' : '';
  if (flash) document.querySelector('li[data-name="' + CSS.escape(flash) + '"]')?.classList.add('flash');
  const changed = dirty();
  $('save').disabled = !changed;
  $('undo').disabled = !changed;
  status(changed ? 'Not saved yet.' : 'Saved. Same as featured.json.', changed ? 'dirty' : '');
}

function status(text, kind = '') {
  $('status').textContent = text;
  $('status').className = kind;
}

function move(name, at) {
  const next = order.filter((n) => n !== name);
  next.splice(Math.max(0, Math.min(at, next.length)), 0, name);
  order = next;
  render(name);
}

function unpin(name) {
  order = order.filter((n) => n !== name);
  render(name);
}

// Where in the pinned list a drop at this height lands.
function dropIndex(y) {
  const rows = [...$('pinned').children].filter((li) => li.dataset.name !== dragged);
  const index = rows.findIndex((li) => { const box = li.getBoundingClientRect(); return y < box.top + box.height / 2; });
  return index === -1 ? rows.length : index;
}

for (const id of ['pinned', 'rest']) {
  const ol = $(id);
  ol.addEventListener('dragover', (e) => { if (!dragged) return; e.preventDefault(); ol.classList.add('drop'); });
  ol.addEventListener('dragleave', (e) => { if (!ol.contains(e.relatedTarget)) ol.classList.remove('drop'); });
  ol.addEventListener('drop', (e) => {
    e.preventDefault();
    ol.classList.remove('drop');
    if (!dragged) return;
    if (id === 'pinned') move(dragged, dropIndex(e.clientY));
    else unpin(dragged);
  });
}

async function send(path) {
  const buttons = ['save', 'publish', 'undo'].map($);
  buttons.forEach((b) => { b.disabled = true; });
  status(path === 'publish' ? 'Saving and pushing...' : 'Saving...');
  try {
    const res = await fetch('/api/' + path, { method: 'POST', headers: { 'content-type': 'application/json', 'x-token': TOKEN }, body: JSON.stringify({ featured: order }) });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error);
    saved = data.featured;
    order = [...saved];
    render();
    status(data.note + (path === 'publish' ? ' Live on ultracord.dev in a minute or two.' : ''), '');
  } catch (err) {
    status(err.message, 'error');
  } finally {
    $('publish').disabled = false;
    $('save').disabled = !dirty();
    $('undo').disabled = !dirty();
  }
}

$('save').addEventListener('click', () => send('save'));
$('publish').addEventListener('click', () => send('publish'));
$('undo').addEventListener('click', () => { order = [...saved]; render(); });
addEventListener('beforeunload', (e) => { if (dirty()) e.preventDefault(); });

fetch('/api/themes').then((res) => res.json()).then((data) => {
  themes = new Map(data.themes.map((t) => [t.name, t]));
  saved = data.featured;
  order = [...saved];
  render();
  if (data.errors.length) status('featured.json: ' + data.errors.join(', '), 'error');
}, (err) => status(err.message, 'error'));
</script>
</body>
</html>
`;
