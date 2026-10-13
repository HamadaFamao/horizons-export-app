import{defineConfig}from'vite';import react from'@vitejs/plugin-react';import{fileURLToPath}from'node:url';
const root=fileURLToPath(new URL('../../../',import.meta.url));
export default defineConfig({root:fileURLToPath(new URL('.',import.meta.url)),envDir:root+'.vercel/competition-release/public-source',publicDir:root+'.vercel/competition-release/public-source/public',plugins:[react()],cacheDir:root+'tests/competitions/.runtime/public-vite',resolve:{alias:{'@':root+'.vercel/competition-release/public-source/src'}},server:{host:'127.0.0.1',port:4189,strictPort:true,fs:{allow:[root]}}});
