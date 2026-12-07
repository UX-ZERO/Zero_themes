// Validates every theme (header, variables, readability). In GitHub Actions the report also lands
// in the job summary, so a reviewer sees it on the PR.
// These checks are a first filter: a human still reads every line before a merge.
import { appendFile } from 'node:fs/promises';
import { inspectTheme, listThemes, readFeatured } from './themes.mjs';

const themes = await Promise.all((await listThemes()).map((name) => inspectTheme(name)));
let failed = false;
const rows = [];

const featured = await readFeatured(themes.map((theme) => theme.name));
console.log(`${featured.errors.length ? 'FAIL' : 'ok  '} featured ${featured.names.length} pinned, the others by name`);
for (const error of featured.errors) console.log(`     - ${error}`);
failed ||= featured.errors.length > 0;

for (const theme of themes) {
  const status = theme.errors.length ? 'FAIL' : 'ok';
  failed ||= theme.errors.length > 0;
  console.log(`${status.padEnd(4)} theme ${theme.name} ${theme.fields.version ?? ''}`);
  for (const error of theme.errors) console.log(`     - ${error}`);
  for (const warning of theme.warnings) console.log(`     ! ${warning}`);
  rows.push(`| ${theme.name} | ${theme.fields.version ?? ''} | ${status} | ${Object.keys(theme.values).map((v) => `\`--${v}\``).join(' ') || 'none'} |`);
}

if (process.env.GITHUB_STEP_SUMMARY) {
  const errors = themes.flatMap((t) => t.errors.map((e) => `- \`${t.name}\`: ${e}`));
  const warnings = themes.flatMap((t) => t.warnings.map((w) => `- \`${t.name}\`: ${w}`));
  await appendFile(process.env.GITHUB_STEP_SUMMARY, [
    '## Theme review report',
    '',
    '| Theme | Version | Checks | Sets |',
    '|---|---|---|---|',
    ...rows,
    '',
    ...(errors.length ? ['### Errors', '', ...errors, ''] : []),
    ...(warnings.length ? ['### Warnings', '', ...warnings, ''] : []),
  ].join('\n') + '\n');
}

if (!themes.length) console.log('no themes found');
process.exit(failed ? 1 : 0);
