// Isolated visual fixtures; no auth, backend client, or production data.
// node tools/preview-family-headquarters.mjs -> http://127.0.0.1:3002
import { createServer, transformWithEsbuild } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
const port = Number(process.argv[2] || 3002);

const entry = `import React from 'react';import{createRoot}from'react-dom/client';import{BrowserRouter,Link,useLocation}from'react-router-dom';import HQ,{FamilyHeadquartersEntry}from'/src/components/family/FamilyHeadquarters.jsx';import Studio from'/src/components/family/FamilyStudio.jsx';import'/src/index.css';
function Preview(){const location=useLocation();const q=new URLSearchParams(location.search);const family=q.has('nonmember')?null:{id:'fixture-family',name:q.has('long')?'A wonderfully creative Family with a very long name that always has room for everyone':q.has('team')?'Famo Team':q.has('ar')?'عيلتنا المبدعة':'The Kindred Collective'};return <>{location.pathname==='/entry'?<div style={{padding:30,maxWidth:1100,margin:'auto'}}><FamilyHeadquartersEntry family={family}/></div>:q.get('space')==='family-studio'?<Studio family={family}/>:<HQ family={family}/>}<nav aria-label="Local fixtures" style={{padding:'30px',display:'flex',gap:20,flexWrap:'wrap',fontSize:12}}><span>Local fixture only</span><Link to="/entry">Profile entry</Link><Link to="/profile?space=family-hq">Headquarters</Link><Link to="/profile?space=family-studio">Studio</Link><Link to="/profile?space=family-studio&team">Famo Team</Link><Link to="/profile?space=family-studio&nonmember">Nonmember</Link><Link to="/profile?space=family-studio&ar">Arabic</Link><Link to="/profile?space=family-studio&long">Long name</Link></nav></>};createRoot(document.getElementById('root')).render(<BrowserRouter><Preview/></BrowserRouter>);`;

const server = await createServer({ configFile: false, root: process.cwd(), cacheDir: 'node_modules/.vite-family-hq-preview',
  server: { host: '127.0.0.1', port, strictPort: true },
  resolve: { alias: { '@': path.resolve('src') } },
  optimizeDeps: { entries: [], include: ['react', 'react-dom/client', 'react-router-dom'] },
  plugins: [{ name: 'family-hq-fixtures', enforce: 'pre',
    resolveId(source) {
      if (source === '/hq-fixture.jsx') return '\0hq-fixture.jsx';
      if (source === 'react-i18next') return '\0hq-language';
    },
    load(id) {
      if (id === '\0hq-fixture.jsx') return entry;
      if (id === '\0hq-language') return `export const useTranslation=()=>({i18n:{language:new URLSearchParams(location.search).has('ar')?'ar':'en'}});`;
    },
    async transform(code, id) { if (id === '\0hq-fixture.jsx') return transformWithEsbuild(code, 'fixture.jsx', { loader: 'jsx' }); },
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (!['/', '/profile', '/entry'].includes(req.url?.split('?')[0])) return next();
        res.setHeader('Content-Type', 'text/html');
        res.end(await server.transformIndexHtml('/', '<!doctype html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Family HQ — local fixture</title></head><body><div id="root"></div><script type="module" src="/hq-fixture.jsx"></script></body></html>'));
      });
    },
  }, react()],
});
await server.listen();
console.log(`Family HQ and Studio isolated fixtures: http://127.0.0.1:${port}/profile?space=family-studio`);
