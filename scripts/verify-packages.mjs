import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { access, readFile, readdir } from 'node:fs/promises';
import { dirname, extname, relative, resolve } from 'node:path';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

const execFileAsync = promisify(execFile);
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dist = resolve(root, 'dist');
const firefox = resolve(root, 'dist-firefox');
const safari = resolve(root, 'safari/Winnow Extension/Resources');
const manifestSource = JSON.parse(await readFile(resolve(root, 'src/manifest.json'), 'utf8'));
const packageJson = JSON.parse(await readFile(resolve(root, 'package.json'), 'utf8'));
const modelIntegrity = JSON.parse(await readFile(resolve(root, 'src/ml/generated/model-integrity.json'), 'utf8'));

async function files(directory, base = directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const nested = await Promise.all(entries.map(async (entry) => {
    const path = resolve(directory, entry.name);
    return entry.isDirectory() ? files(path, base) : [relative(base, path)];
  }));
  return nested.flat().sort();
}

async function digest(path) {
  return createHash('sha256').update(await readFile(path)).digest('hex');
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

const required = [
  'manifest.json', 'popup.html', 'options.html',
  'background/service-worker.js', 'content/content.js',
  'popup/popup.js', 'options/options.js',
  'ml/runtime-integrity.json',
  'icons/icon16.png', 'icons/icon48.png', 'icons/icon128.png'
];
const distFiles = await files(dist);
for (const file of required) assert(distFiles.includes(file), `Chromium build is missing ${file}`);
const builtManifest = JSON.parse(await readFile(resolve(dist, 'manifest.json'), 'utf8'));
assert(JSON.stringify(builtManifest) === JSON.stringify(manifestSource), 'Built manifest differs from source');
assert(builtManifest.version === packageJson.version, 'Manifest and package versions differ');
assert(builtManifest.manifest_version === 3, 'Manifest must remain MV3');
assert(builtManifest.background.service_worker === 'background/service-worker.js', 'Chromium worker path differs');
assert(builtManifest.background.scripts?.[0] === builtManifest.background.service_worker, 'Firefox background path differs');
const runtimeIntegrity = JSON.parse(await readFile(resolve(dist, 'ml/runtime-integrity.json'), 'utf8'));
assert(runtimeIntegrity.modelVersion === modelIntegrity.modelVersion, 'Packaged ML model version differs');
assert(runtimeIntegrity.host === 'shared-background-context', 'Packaged ML host is not shared');
assert(runtimeIntegrity.bytes === (await readFile(resolve(dist, 'background/service-worker.js'))).byteLength,
  'Packaged ML background size differs');
assert(runtimeIntegrity.sha256 === await digest(resolve(dist, 'background/service-worker.js')),
  'Packaged ML background digest differs');

const infoPlist = await readFile(resolve(root, 'safari/Winnow/Info.plist'), 'utf8');
const extensionInfo = await readFile(resolve(root, 'safari/Winnow Extension/Info.plist'), 'utf8');
for (const plist of [infoPlist, extensionInfo]) {
  assert(plist.includes(`<string>${packageJson.version}</string>`), 'Safari Info.plist version differs');
}

const derived = [
  { name: 'Firefox', directory: firefox, ignored: new Set(['.winnow-firefox']) },
  { name: 'Safari', directory: safari, ignored: new Set(['.gitkeep', '.winnow-sync']) }
];
for (const output of derived) {
  const outputFiles = (await files(output.directory)).filter((file) => !output.ignored.has(file));
  assert(JSON.stringify(outputFiles) === JSON.stringify(distFiles), `${output.name} resource list differs from Chromium`);
  for (const file of distFiles) {
    assert(await digest(resolve(output.directory, file)) === await digest(resolve(dist, file)),
      `${output.name} resource differs: ${file}`);
  }
}

const artifactDirectory = resolve(root, 'web-ext-artifacts');
try {
  await access(artifactDirectory);
  const archives = (await files(artifactDirectory)).filter((file) => extname(file) === '.zip');
  assert(archives.length === 1, `Expected one Firefox archive, found ${archives.length}`);
  const { stdout } = await execFileAsync('unzip', ['-Z1', resolve(artifactDirectory, archives[0])]);
  const archived = stdout.trim().split('\n').filter(Boolean);
  assert(!archived.some((file) => file.endsWith('.map')), 'Firefox archive contains source maps');
  assert(!archived.some((file) => file.includes('.winnow-')), 'Firefox archive contains build stamps');
  for (const file of required) assert(archived.includes(file), `Firefox archive is missing ${file}`);
} catch (error) {
  if (error?.code !== 'ENOENT') throw error;
}

console.log(`Verified ${distFiles.length} Chromium files and matching Firefox/Safari resources.`);
