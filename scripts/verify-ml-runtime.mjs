import { createHash } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';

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
const forbidden = [
  /\bfetch\s*\(/u, /XMLHttpRequest/u, /WebSocket/u, /EventSource/u, /sendBeacon/u,
  /https?:\/\/(?!schemas\.microsoft\.com)/u, /huggingface\.co/u, /telemetry/u
];
for (const path of runtimeFiles) {
  const text = await readFile(path, 'utf8');
  for (const pattern of forbidden) if (pattern.test(text)) throw new Error(`forbidden network/runtime token ${pattern} in ${path}`);
}
const content = await readFile('dist/content/content.js', 'utf8');
if (content.includes(artifact.quantization.weightsBase64.slice(0, 96))) {
  throw new Error('learned weights were duplicated into a per-frame content bundle');
}
console.log(`Verified local-only ML runtime ${integrity.modelVersion} (${integrity.bytes} artifact bytes)`);
