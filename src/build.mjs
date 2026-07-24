import { build } from 'esbuild';

await build({
  entryPoints: ['src/entry.js'],
  bundle: true,
  format: 'iife',
  target: 'es2020',
  legalComments: 'none',
  outfile: 'soda-plugin-poc.js',
});
