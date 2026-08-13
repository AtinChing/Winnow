import { build } from 'esbuild';
import { cp, mkdir, rm } from 'node:fs/promises';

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
  sourcemap: true,
  legalComments: 'none'
});
