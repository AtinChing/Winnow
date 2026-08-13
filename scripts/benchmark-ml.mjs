import { build } from 'esbuild';
import { mkdir, writeFile } from 'node:fs/promises';
import { performance } from 'node:perf_hooks';

const started = performance.now();
const result = await build({
  entryPoints: ['src/ml/inference.ts'],
  bundle: true,
  write: false,
  platform: 'browser',
  format: 'esm',
  target: 'es2022'
});
const moduleUrl = `data:text/javascript;base64,${Buffer.from(result.outputFiles[0].contents).toString('base64')}`;
const inference = await import(moduleUrl);
const initializationMs = performance.now() - started;
const texts = [
  'ordinary chat message about the game',
  'please stop insulting other viewers',
  'the quick brown fox jumps over the lazy dog',
  'this is a somewhat longer live chat message with a username and several repeated words'
];
for (let index = 0; index < 50; index++) inference.classifyLocally(texts[index % texts.length]);
const durations = [];
for (let index = 0; index < 1000; index++) {
  const before = performance.now();
  inference.classifyLocally(texts[index % texts.length]);
  durations.push(performance.now() - before);
}
durations.sort((left, right) => left - right);
const percentile = (fraction) => durations[Math.round((durations.length - 1) * fraction)];
const report = {
  schemaVersion: 1,
  runtime: `${process.version} ${process.platform} ${process.arch}`,
  proxy: 'Bundled browser-target JavaScript executed in Node; real-browser smoke is tracked by Issue 6',
  initializationMs,
  warmSingleMessageMedianMs: percentile(0.5),
  warmSingleMessageP95Ms: percentile(0.95),
  warmSingleMessageP99Ms: percentile(0.99),
  iterations: durations.length
};
await mkdir('ml/reports', { recursive: true });
await writeFile('ml/reports/benchmark-js.json', JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify(report, null, 2));
