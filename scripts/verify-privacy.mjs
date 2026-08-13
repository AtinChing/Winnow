import ts from 'typescript';
import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { dirname, extname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const artifactBytes = await readFile(resolve(root, 'src/ml/generated/model-artifact.json'));
const artifact = JSON.parse(artifactBytes);
const modelIntegrity = JSON.parse(await readFile(resolve(root, 'src/ml/generated/model-integrity.json'), 'utf8'));
const artifactDigest = createHash('sha256').update(artifactBytes).digest('hex');
if (
  artifact.modelVersion === 'pending-training' ||
  modelIntegrity.modelVersion !== artifact.modelVersion ||
  modelIntegrity.bytes !== artifactBytes.byteLength ||
  modelIntegrity.sha256 !== artifactDigest
) throw new Error('Privacy verification found a stale or invalid local model artifact');

async function files(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const nested = await Promise.all(entries.map(async (entry) => {
    const path = resolve(directory, entry.name);
    return entry.isDirectory() ? files(path) : [path];
  }));
  return nested.flat();
}

const forbiddenCalls = new Set(['fetch', 'importScripts']);
const forbiddenConstructors = new Set(['XMLHttpRequest', 'WebSocket', 'EventSource']);
const violations = [];
for (const path of (await files(resolve(root, 'src'))).filter((path) => extname(path) === '.ts')) {
  const source = ts.createSourceFile(path, await readFile(path, 'utf8'), ts.ScriptTarget.Latest, true);
  const visit = (node) => {
    if (ts.isCallExpression(node)) {
      const name = ts.isIdentifier(node.expression)
        ? node.expression.text
        : ts.isPropertyAccessExpression(node.expression) ? node.expression.name.text : undefined;
      if (name && (forbiddenCalls.has(name) || name === 'sendBeacon')) violations.push([path, name]);
    }
    if (ts.isNewExpression(node) && ts.isIdentifier(node.expression) && forbiddenConstructors.has(node.expression.text)) {
      violations.push([path, node.expression.text]);
    }
    if (ts.isStringLiteralLike(node) && /^https?:\/\//i.test(node.text)) violations.push([path, 'remote URL']);
    ts.forEachChild(node, visit);
  };
  visit(source);
}

const packagedFiles = await files(resolve(root, 'dist'));
const bundleFiles = packagedFiles.filter((path) => extname(path) === '.js');
for (const path of packagedFiles.filter((path) => extname(path) === '.map')) {
  violations.push([path, 'release source map']);
}
const networkToken = /\b(fetch|importScripts|XMLHttpRequest|WebSocket|EventSource|sendBeacon)\b/;
const remoteUrl = /https?:\/\/[^\s'"`]+/i;
for (const path of bundleFiles) {
  const code = await readFile(path, 'utf8');
  if (networkToken.test(code)) violations.push([path, 'network primitive in bundle']);
  if (remoteUrl.test(code)) violations.push([path, 'remote URL in bundle']);
}

const modelExtensions = new Set(['.onnx', '.tflite', '.wasm', '.bin', '.safetensors', '.pt']);
for (const path of await files(resolve(root, 'dist'))) {
  if (modelExtensions.has(extname(path))) violations.push([path, 'unexpected model/data payload']);
}

const weightMarker = artifact.quantization.weightsBase64.slice(0, 96);
const backgroundPath = resolve(root, 'dist/background/service-worker.js');
const backgroundCode = await readFile(backgroundPath, 'utf8');
if (!backgroundCode.includes(weightMarker)) violations.push([backgroundPath, 'expected verified local model payload is absent']);
for (const path of packagedFiles.filter((path) => path !== backgroundPath)) {
  if ((await readFile(path)).includes(Buffer.from(weightMarker))) {
    violations.push([path, 'local model payload duplicated outside shared background']);
  }
}

if (violations.length) {
  for (const [path, reason] of violations) console.error(`${relative(root, path)}: ${reason}`);
  throw new Error('Privacy verification found unexpected runtime network/model behavior');
}
console.log(`Verified ${bundleFiles.length} runtime bundles: no outbound network primitives, remote URLs, or model downloads.`);
