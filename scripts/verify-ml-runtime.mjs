import { createHash } from 'node:crypto';
import { readFile, readdir, stat } from 'node:fs/promises';
import { extname, resolve } from 'node:path';

async function files(directory) {
  const entries = await readdir(directory, { withFileTypes:true });
  return (await Promise.all(entries.map((entry) => {
    const path = resolve(directory, entry.name);
    return entry.isDirectory() ? files(path) : [path];
  }))).flat();
}

const artifactPath = 'src/ml/generated/model-artifact.json';
const integrity = JSON.parse(await readFile('src/ml/generated/model-integrity.json', 'utf8'));
const artifactBytes = await readFile(artifactPath);
const artifact = JSON.parse(artifactBytes);
const metadata = JSON.parse(await readFile('src/ml/generated/model-runtime.json', 'utf8'));
const digest = createHash('sha256').update(artifactBytes).digest('hex');
if (
  artifact.modelVersion === 'pending-training' || digest !== integrity.sha256 || artifactBytes.byteLength !== integrity.bytes ||
  metadata.modelVersion !== artifact.modelVersion || metadata.maxCharacters !== artifact.maxCharacters ||
  JSON.stringify(metadata.thresholds) !== JSON.stringify(artifact.thresholds)
) {
  throw new Error('stale or invalid ML model artifact');
}
const backgroundBytes = await readFile('dist/background/service-worker.js');
const runtimeIntegrity = JSON.parse(await readFile('dist/ml/runtime-integrity.json', 'utf8'));
const backgroundDigest = createHash('sha256').update(backgroundBytes).digest('hex');
if (
  runtimeIntegrity.modelVersion !== artifact.modelVersion ||
  runtimeIntegrity.host !== 'shared-background-context' ||
  runtimeIntegrity.bytes !== backgroundBytes.byteLength ||
  runtimeIntegrity.sha256 !== backgroundDigest
) throw new Error('stale or invalid compiled ML runtime integrity metadata');
if ((await stat('dist/background/service-worker.js')).size > 1_572_864) throw new Error('ML background runtime exceeds 1.5 MiB budget');
const runtimeFiles = [
  'dist/content/content.js', 'dist/background/service-worker.js',
  'dist/popup/popup.js', 'dist/options/options.js'
];
const packagedFiles = await files('dist');
if (packagedFiles.some((path) => extname(path) === '.map')) throw new Error('release package contains source maps');
const forbidden = [
  /\bfetch\s*\(/u, /XMLHttpRequest/u, /WebSocket/u, /EventSource/u, /sendBeacon/u,
  /https?:\/\/(?!schemas\.microsoft\.com)/u, /huggingface\.co/u, /telemetry/u
];
for (const path of runtimeFiles) {
  const text = await readFile(path, 'utf8');
  for (const pattern of forbidden) if (pattern.test(text)) throw new Error(`forbidden network/runtime token ${pattern} in ${path}`);
}
const weightMarker = Buffer.from(artifact.quantization.weightsBase64.slice(0, 96));
const payloadFiles = [];
for (const path of packagedFiles) {
  if ((await readFile(path)).includes(weightMarker)) payloadFiles.push(path);
}
if (payloadFiles.length !== 1 || !payloadFiles[0].endsWith('dist/background/service-worker.js')) {
  throw new Error(`learned weights must exist only in the shared background bundle: ${payloadFiles.join(', ')}`);
}
console.log(`Verified local-only ML runtime ${integrity.modelVersion} (${integrity.bytes} artifact bytes)`);
