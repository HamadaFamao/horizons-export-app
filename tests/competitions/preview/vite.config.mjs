import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../../../', import.meta.url));
export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  publicDir: root + 'public',
  cacheDir: root + 'tests/competitions/.runtime/vite',
  plugins: [react()],
  resolve: { alias: { '@': root + 'src' } },
  server: { host: '127.0.0.1', port: 4178, strictPort: true, fs: { allow: [root] } },
});
