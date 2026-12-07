# Themes for the released Shader Background

The Shader Background plugin people can install today reads a single picture, has no theme settings
and can't tell your own typing apart from others'. [sunbird-tools/plugins#2](https://github.com/sunbird-tools/plugins/pull/2)
adds all three. Until a release has it, the files the store gives out are made to run on the current
one, while the themes in `themes/` stay as they are:

- settings are written into the shader as their defaults (`bakeParams` in `tools/theme-check.mjs`);
- a theme with several pictures gets them packed into `compat/<theme>.png`, each read through its
  place in it (`tools/compat.mjs`);
- `compat/<theme>.json` says where each picture went, plus edits for what the release can't do:
  in Skyrim's, the snow falls while someone else types, instead of while you do.

After changing a theme's pictures, pack them again (needs Pillow):

```
python compat/atlas.py <theme>
```

The build stops if a packed picture is out of date.

## Once #2 is released

1. Set `SETTINGS_RELEASED` to `true` in `tools/bundle.mjs`.
2. Delete this folder, `tools/compat.mjs` and the line of `tools/bundle.mjs` that imports it.
3. Bump the `@version` of every theme with a shader, so people get the full version again.
