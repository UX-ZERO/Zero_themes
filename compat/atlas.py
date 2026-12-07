"""Packs a theme's pictures into one, for the released Shader Background.

Released Shader Background reads a single `@image`. Until sunbird-tools/plugins#2 is released,
tools/bundle.mjs gives it themes whose pictures are packed into compat/<theme>.png, each read
through its place in it. This writes that picture and compat/<theme>.json, which says where each
one went. Edits a person wrote in the JSON are kept.

Usage, from the repository's root (needs Pillow): python compat/atlas.py <theme> [<theme>...]
"""
import hashlib
import json
import re
import sys
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
# Released Shader Background shrinks a picture past 4096 pixels on a side.
MAX_SIDE = 4096


def header_images(css):
    """Each `@image [name] file` of the header comment, as (name, file)."""
    comment = re.search(r'/\*([\s\S]*?)\*/', css)
    out = []
    for line in (comment.group(1) if comment else '').splitlines():
        match = re.search(r'@image\s+(.*)$', line)
        if match:
            words = match.group(1).split()
            out.append(('', words[0]) if len(words) == 1 else (words[0], words[1]))
    return out


def shelves(sizes):
    """Places (w, h) boxes in rows, tallest first, in a picture MAX_SIDE wide."""
    order = sorted(range(len(sizes)), key=lambda i: (-sizes[i][1], -sizes[i][0]))
    places = [None] * len(sizes)
    x = y = row = width = 0
    for i in order:
        w, h = sizes[i]
        if x + w > MAX_SIDE:
            x, y, row = 0, y + row, 0
        places[i] = (x, y)
        x += w
        row = max(row, h)
        width = max(width, x)
    return places, width, y + row


def pack(name):
    folder = ROOT / 'themes' / name
    css = (folder / f'{name}.theme.css').read_text(encoding='utf-8')
    images = header_images(css)
    if not images:
        sys.exit(f'{name}: no @image in the header')
    pictures = []
    for picture, file in images:
        data = (folder / file).read_bytes()
        # As Shader Background decodes it: 8-bit RGBA, grey and RGB with full alpha.
        image = Image.open(folder / file)
        image.load()
        pictures.append((picture, file, hashlib.sha256(data).hexdigest(), image.convert('RGBA')))
    places, width, height = shelves([p[3].size for p in pictures])
    if width > MAX_SIDE or height > MAX_SIDE:
        sys.exit(f'{name}: the pictures take {width}x{height}, over {MAX_SIDE} on a side')
    atlas = Image.new('RGBA', (width, height), (0, 0, 0, 0))
    for (_, _, _, image), place in zip(pictures, places):
        # Without a mask, paste copies each pixel as it is, alpha included.
        atlas.paste(image, place)
    out = ROOT / 'compat'
    atlas.save(out / f'{name}.png', optimize=True)
    manifest = out / f'{name}.json'
    edits = json.loads(manifest.read_text(encoding='utf-8')).get('edits', []) if manifest.exists() else []
    manifest.write_text(json.dumps({
        'file': f'{name}.png',
        'size': [width, height],
        'pictures': [
            {'name': picture, 'file': file, 'sha256': digest, 'rect': [x, y, *image.size]}
            for (picture, file, digest, image), (x, y) in zip(pictures, places)
        ],
        'edits': edits,
    }, indent=2) + '\n', encoding='utf-8')
    size = (out / f'{name}.png').stat().st_size
    print(f'{name}: {len(pictures)} pictures in {width}x{height}, {size} bytes')


for theme in sys.argv[1:]:
    pack(theme)
