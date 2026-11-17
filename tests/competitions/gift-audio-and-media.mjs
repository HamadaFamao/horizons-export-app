import { build } from 'esbuild';
import fs from 'node:fs';

fs.mkdirSync('tests/competitions/.runtime', { recursive: true });

const lottieNodeShimPlugin = {
  name: 'lottie-node-shim',
  setup(b) {
    b.onResolve({ filter: /^lottie-react$/ }, () => ({
      path: 'lottie-react',
      namespace: 'lottie-node-shim',
    }));
    b.onLoad({ filter: /.*/, namespace: 'lottie-node-shim' }, () => ({
      contents: `
        import React, { useEffect } from 'react';
        export default function LottieMock({ animationData, onDOMLoaded, style }) {
          useEffect(() => {
            onDOMLoaded?.();
          }, []);
          return React.createElement('div', {
            'data-lottie-player': 'true',
            'data-lottie-version': animationData?.v || '',
            'data-lottie-layers': String(animationData?.layers?.length || 0),
            style,
          });
        }
      `,
      loader: 'js',
    }));
  },
};

await build({
  entryPoints: ['tests/competitions/gift-audio-and-media.test.jsx'],
  outfile: 'tests/competitions/.runtime/gift-audio-and-media.test.mjs',
  bundle: true,
  platform: 'node',
  format: 'esm',
  packages: 'external',
  plugins: [lottieNodeShimPlugin],
  alias: { '@': './src' },
  loader: { '.css': 'empty' },
  logLevel: 'warning',
});
await import('./.runtime/gift-audio-and-media.test.mjs');
