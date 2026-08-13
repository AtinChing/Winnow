import { rm } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
for (const relative of [
  'dist', 'dist-firefox', 'chrome-artifacts', 'web-ext-artifacts',
  'coverage', 'playwright-report', 'test-results'
]) {
  await rm(resolve(root, relative), { recursive: true, force: true });
}
