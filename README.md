<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/assets/ultracord-lockup-on-dark.png">
    <img alt="Ultracord" src=".github/assets/ultracord-lockup-on-light.png" width="520">
  </picture>
</p>

<p align="center">Community themes for <a href="https://github.com/sunbird-tools/sunbird">Sunbird</a>, checked before they ship.</p>

Sunbird unlocks Phoenix, Discord's native client, and can recolor it on desktop. Ultracord collects
themes for it: palettes from the community, checked for readable text before they are listed, and
applied from inside Discord in one click.

## Install

1. Get Sunbird from [sunbird.tools](https://sunbird.tools/) with the plugin runtime turned on.
2. In Discord's settings, open **Sunbird**, choose **+ URL** and paste:
   ```
   https://assets.ultracord.dev/plugins/ultracord-themes.js
   ```
3. In the plugin's settings, pick a theme under **Theme**.

The plugin's code is in [`plugins/ultracord-themes`](plugins/ultracord-themes). The file you
install is built from it by [GitHub Actions](.github/workflows/deploy.yml) and is not minified, so
you can check it. You can also browse the themes on [ultracord.dev](https://ultracord.dev/).

## Make a theme

Use the [theme maker](https://ultracord.dev/create.html), or see [`themes/`](themes) to write one
by hand. Plugins go straight to [Sunbird](https://github.com/sunbird-tools/sunbird) now, see
[CONTRIBUTING.md](CONTRIBUTING.md).

## License

[GPL-3.0-or-later](LICENSE). Not affiliated with Discord or the Sunbird project.
