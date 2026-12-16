import { build } from 'esbuild';
import { copyFile, mkdir, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const appRoot = fileURLToPath(new URL('..', import.meta.url));
const source = path.join(appRoot, 'src/interactive-town');
const output = path.join(appRoot, 'public/town-preview');

await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });
await build({
  entryPoints: { main: path.join(source, 'main.jsx') },
  outdir: path.join(output, 'assets'),
  bundle: true,
  splitting: true,
  format: 'esm',
  jsx: 'automatic',
  target: ['es2020'],
  minify: true,
  legalComments: 'linked',
  loader: { '.svg': 'file', '.woff2': 'file' },
  define: { 'process.env.NODE_ENV': '"production"' },
  chunkNames: 'chunks/[name]-[hash]',
});
await copyFile(path.join(source, 'index.html'), path.join(output, 'index.html'));
for (const name of ['geist-OFL.txt', 'instrument-serif-OFL.txt']) {
  await copyFile(path.join(source, 'fonts', name), path.join(output, 'assets', name));
}
console.log('Built the standalone interactive town at /town-preview/index.html');

await build({
  entryPoints: [path.join(source, 'contribute.js')],
  outfile: path.join(appRoot, 'public/contribute/assets/townsim.js'),
  bundle: true,
  format: 'esm',
  target: ['es2020'],
  minify: true,
  legalComments: 'linked',
});
