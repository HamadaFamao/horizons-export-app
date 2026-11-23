import { build } from 'esbuild';
import fs from 'node:fs';

fs.mkdirSync('tests/competitions/.runtime', { recursive: true });

const lottieNodeShimPlugin = {
  name: 'lottie-node-shim',
  setup(b) {
    b.onResolve({ filter: /^(lottie-react|@lottiefiles\/dotlottie-react)$/ }, (args) => ({
      path: args.path,
      namespace: 'lottie-node-shim',
    }));
    b.onLoad({ filter: /.*/, namespace: 'lottie-node-shim' }, () => ({
      contents: `
        import React from 'react';
        export default function LottieMock({ style }) {
          return React.createElement('div', { 'data-lottie-player': 'true', style });
        }
        export function DotLottieReact({ style }) {
          return React.createElement('div', { 'data-dotlottie-player': 'true', style });
        }
      `,
      loader: 'js',
    }));
  },
};

await build({
  entryPoints: ['tests/competitions/voice-room-stage-polish.test.jsx'],
  outfile: 'tests/competitions/.runtime/voice-room-stage-polish.test.mjs',
  bundle: true,
  platform: 'node',
  format: 'esm',
  packages: 'external',
  plugins: [lottieNodeShimPlugin],
  alias: { '@': './src' },
  loader: { '.css': 'empty' },
  logLevel: 'warning',
});
await import('./.runtime/voice-room-stage-polish.test.mjs');
