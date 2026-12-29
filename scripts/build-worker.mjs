import { build } from 'esbuild';

await build({
  entryPoints: ['src/worker/index.ts'],
  bundle: true,
  format: 'esm',
  platform: 'browser',
  target: 'es2022',
  conditions: ['workerd', 'worker', 'browser'],
  outfile: 'dist/worker.js',
  sourcemap: false,
  minify: false,
  legalComments: 'none',
});
