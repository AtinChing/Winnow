import { cp, mkdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const dist = join(root, 'dist');
const out = join(root, 'dist-firefox');

await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
await cp(dist, out, { recursive: true });

await writeFile(
  join(out, '.winnow-firefox'),
  [
    'Firefox package of the shared Winnow web extension.',
    `synced from dist at ${new Date().toISOString()}`,
    'Load this folder via about:debugging → This Firefox → Load Temporary Add-on',
    'or run: npx web-ext run -s dist-firefox',
    ''
  ].join('\n'),
  'utf8'
);

console.log(`Packaged Firefox build at ${out}`);
