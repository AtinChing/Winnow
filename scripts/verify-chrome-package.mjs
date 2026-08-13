import { execFile } from 'node:child_process';
import { readFile, readdir } from 'node:fs/promises';
import { dirname, relative, resolve } from 'node:path';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

const execFileAsync = promisify(execFile);
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const unpacked = resolve(root, 'dist');
const packageJson = JSON.parse(await readFile(resolve(root, 'package.json'), 'utf8'));
const archive = resolve(root, 'chrome-artifacts', `winnow-${packageJson.version}-chrome.zip`);

async function files(directory, base = directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const nested = await Promise.all(entries.map(async (entry) => {
    const path = resolve(directory, entry.name);
    return entry.isDirectory() ? files(path, base) : [relative(base, path).replaceAll('\\', '/')];
  }));
  return nested.flat().sort();
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

const required = [
  'manifest.json', 'popup.html', 'options.html',
  'background/service-worker.js', 'content/content.js',
  'popup/popup.js', 'options/options.js',
  'icons/icon16.png', 'icons/icon48.png', 'icons/icon128.png'
];
const unpackedFiles = await files(unpacked);
for (const path of required) assert(unpackedFiles.includes(path), `Chrome unpacked build is missing ${path}`);
assert(!unpackedFiles.some((path) => path.endsWith('.map')), 'Chrome unpacked build contains source maps');

const manifest = JSON.parse(await readFile(resolve(unpacked, 'manifest.json'), 'utf8'));
assert(manifest.manifest_version === 3, 'Chrome unpacked manifest must use MV3');
assert(manifest.version === packageJson.version, 'Chrome unpacked manifest version differs from package.json');
assert(manifest.background?.service_worker === 'background/service-worker.js', 'Chrome service worker path differs');
assert(manifest.action?.default_popup === 'popup.html', 'Chrome popup path differs');

await execFileAsync('unzip', ['-t', archive], { maxBuffer: 5_000_000 });
const { stdout } = await execFileAsync('unzip', ['-Z1', archive], { maxBuffer: 5_000_000 });
const archivedFiles = stdout.trim().split('\n').filter(Boolean).sort();
assert(archivedFiles.length > 0, 'Chrome archive is empty');
assert(archivedFiles.every((path) => !path.startsWith('/') && !path.split('/').includes('..')),
  'Chrome archive contains an unsafe path');
assert(JSON.stringify(archivedFiles) === JSON.stringify(unpackedFiles),
  'Chrome archive entries differ from the Load unpacked directory');

for (const path of archivedFiles) {
  const { stdout: contents } = await execFileAsync('unzip', ['-p', archive, path], {
    encoding: null,
    maxBuffer: 5_000_000
  });
  assert(Buffer.from(contents).equals(await readFile(resolve(unpacked, path))),
    `Chrome archive differs from the Load unpacked directory: ${path}`);
}

console.log(`Verified Chrome Load unpacked directory and ${archivedFiles.length}-file distributable archive.`);
