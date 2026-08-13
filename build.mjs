import { build } from 'esbuild';
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';

const artifactPath = 'src/ml/generated/model-artifact.json';
const integrityPath = 'src/ml/generated/model-integrity.json';
const artifactBytes = await readFile(artifactPath);
const artifact = JSON.parse(artifactBytes);
const expected = JSON.parse(await readFile(integrityPath, 'utf8'));
const runtimeMetadata = JSON.parse(await readFile('src/ml/generated/model-runtime.json', 'utf8'));
const sha256 = createHash('sha256').update(artifactBytes).digest('hex');
if (
  artifact.modelVersion === 'pending-training' ||
  expected.modelVersion !== artifact.modelVersion ||
  runtimeMetadata.modelVersion !== artifact.modelVersion ||
  runtimeMetadata.maxCharacters !== artifact.maxCharacters ||
  JSON.stringify(runtimeMetadata.thresholds) !== JSON.stringify(artifact.thresholds) ||
  expected.sha256 !== sha256 ||
  expected.bytes !== artifactBytes.byteLength
) {
  throw new Error(`ML artifact integrity failure: ${artifact.modelVersion} ${sha256}`);
}

await rm('dist', { recursive: true, force: true });
await mkdir('dist', { recursive: true });
await cp('src/manifest.json', 'dist/manifest.json');
await cp('src/popup/popup.html', 'dist/popup.html');
await cp('src/options/options.html', 'dist/options.html');
await cp('src/icons', 'dist/icons', { recursive: true });

// IIFE background works as a Chrome/Safari service worker and as a Firefox MV3 event page
// when listed under background.scripts.
await build({
  entryPoints: {
    'background/service-worker': 'src/background/service-worker.ts',
    'content/content': 'src/content/content.ts',
    'popup/popup': 'src/popup/popup.ts',
    'options/options': 'src/options/options.ts'
  },
  outdir: 'dist',
  bundle: true,
  format: 'iife',
  target: 'es2022',
  sourcemap: false,
  legalComments: 'none'
});

const backgroundPath = 'dist/background/service-worker.js';
const background = await readFile(backgroundPath);
const runtimeIntegrity = {
  modelVersion: artifact.modelVersion,
  host: 'shared-background-context',
  bytes: background.byteLength,
  sha256: createHash('sha256').update(background).digest('hex')
};
await mkdir('dist/ml', { recursive: true });
await writeFile('dist/ml/runtime-integrity.json', JSON.stringify(runtimeIntegrity, null, 2) + '\n');
