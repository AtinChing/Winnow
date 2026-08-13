import { execFileSync } from 'node:child_process';
import { mkdir, readFile, rm } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const packageJson = JSON.parse(await readFile(resolve(root, 'package.json'), 'utf8'));
const archive = resolve(root, 'chrome-artifacts', `winnow-${packageJson.version}-chrome.zip`);
const unpacked = resolve(root, 'chrome-artifacts', 'load-unpacked');
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const playwright = resolve(
  root,
  'node_modules',
  '.bin',
  process.platform === 'win32' ? 'playwright.cmd' : 'playwright'
);

function run(command, args, options = {}) {
  execFileSync(command, args, { cwd: root, stdio: 'inherit', ...options });
}

run(npm, ['run', 'package:chrome']);
run(npm, ['run', 'verify:chrome']);

await rm(unpacked, { recursive: true, force: true });
await mkdir(unpacked, { recursive: true });
run('unzip', ['-q', archive, '-d', unpacked]);

try {
  run(playwright, ['test'], {
    env: { ...process.env, WINNOW_EXTENSION_PATH: unpacked }
  });
} finally {
  await rm(unpacked, { recursive: true, force: true });
}
