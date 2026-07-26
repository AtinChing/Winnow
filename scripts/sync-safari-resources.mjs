import { cp, mkdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const dist = join(root, 'dist');
const resources = join(root, 'safari', 'Winnow Extension', 'Resources');

await rm(resources, { recursive: true, force: true });
await mkdir(resources, { recursive: true });
await cp(dist, resources, { recursive: true });

// Keep the directory trackable in git before/without a full sync.
await writeFile(join(resources, '.gitkeep'), '', 'utf8');

// Keep a stamp so Xcode/users can tell the bundle was synced from the web build.
await writeFile(
  join(resources, '.winnow-sync'),
  `synced from dist at ${new Date().toISOString()}\n`,
  'utf8'
);

console.log(`Synced ${dist} → ${resources}`);
