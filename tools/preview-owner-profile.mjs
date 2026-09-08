// Local-only UI fixtures. Does not load production credentials or contact Supabase.
// Run: node tools/preview-owner-profile.mjs then open http://127.0.0.1:3001
import { createServer, transformWithEsbuild } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';

const mocks = {
  '@/contexts/AuthContext': `export const useAuth=()=>({user:{id:'owner'},refreshUserProfile:async()=>{}});`,
  '@/contexts/AdminPermissionsContext': `export const useAdminPermissions=()=>({staffRole:'manager'});`,
  '@/components/ui/use-toast': `export const useToast=()=>({toast:()=>{}});`,
  '@/components/Layout': `export default function Layout({children}){return children;}`,
  '@/components/UserWall': `import React,{useState} from 'react';export default function Wall(){const [text,setText]=useState('');return <div><h2>Posts</h2><label>Post draft<input value={text} onChange={e=>setText(e.target.value)} /></label></div>}`,
  '@/components/PostCard': `export default function PostCard(){return null;}`,
  '@/components/AgentDashboard': `import React from 'react';export default function Agent(){return <p>Agent dashboard fixture</p>}`,
  '@/components/AgencyMembersSection': `import React from 'react';export default function Members(){return <p>Family members fixture</p>}`,
  '@/components/AgencySection': `import React from 'react';export default function Join(){return <p>Browse and join families fixture</p>}`,
};
const databaseMock = `
const basic=new URLSearchParams(location.search).has('basic');
const profile={id:'owner',profile_id:123456,name:'Nour Hassan',username:'nour',age:28,bio:'A little creativity, a lot of good company. Welcome to my corner of Famo.',country_code:'EG',gender:'Female',location:'Cairo',avatar_url:'/branding/logo-primary.png',coins:987654,gems:basic?900:4500,xp:57000,is_vip:!basic,vip_number:3,vip_until:'2099-01-01',last_seen:new Date().toISOString(),interests:['Music','Travel','Photography'],is_agent:!basic};
export const supabase={auth:{refreshSession:async()=>({}),getUser:async()=>({data:{user:{id:'owner'}}})},
from(table){const q={then(resolve){return Promise.resolve({data: table==='v_user_profile_with_wallet'?profile:table==='v_user_agency'?(basic?null:{agency_id:'family',agency_name:'Famo Creators'}):table==='recharge_agents'?(basic?null:{id:'agent'}):table==='countries'?[{code:'EG',name_en:'Egypt'}]:table==='photos'?[{id:'photo',url:'/branding/logo-primary.png'}]:[],error:null}).then(resolve)}};for(const method of ['select','eq','order','maybeSingle','single','range','in'])q[method]=()=>q;return q;},rpc:async()=>({data:{success:true,gems_spent:1000,coins_added:100},error:null})};
`;
const server = await createServer({
  configFile: false,
  cacheDir: 'node_modules/.vite-owner-profile-preview',
  optimizeDeps: { entries: [], include: ['react', 'react-dom/client', 'react-router-dom'], esbuildOptions: { loader: { '.js': 'jsx' } } },
  root: process.cwd(),
  server: { host: '127.0.0.1', port: 3001, strictPort: true },
  resolve: { alias: { '@': path.resolve('src') } },
  plugins: [
    { name: 'owner-profile-fixtures', enforce: 'pre',
      resolveId(source) {
        if (source.endsWith('supabaseClient') || source.endsWith('supabaseClient.js')) return '\0fixture:db';
        const normalized = source.replaceAll('\\','/').replace(/\.(jsx?|tsx?)$/, '');
        const key = Object.keys(mocks).find(key => source === key || normalized === path.resolve('src',key.slice(2)).replaceAll('\\','/'));
        if (key) return '\0fixture:'+key+'.jsx';
        if (source === '/owner-fixture.jsx') return '\0fixture:entry.jsx';
      },
      load(id) {
        if(id==='\0fixture:db')return databaseMock;
        if(id==='\0fixture:entry.jsx')return `import React from 'react';import{createRoot}from'react-dom/client';import{BrowserRouter}from'react-router-dom';import ProfilePage from '/src/pages/ProfilePage.jsx';import '/src/index.css';createRoot(document.getElementById('root')).render(<BrowserRouter><ProfilePage/></BrowserRouter>);`;
        if(id.startsWith('\0fixture:'))return mocks[id.slice(9,-4)];
      },
      async transform(code, id) {
        if (id.replaceAll('\\', '/').includes('/src/') && id.endsWith('.js')) return transformWithEsbuild(code, id, { loader: 'jsx' });
        if (id.startsWith('\0fixture:') && id.endsWith('.jsx')) return transformWithEsbuild(code, 'fixture.jsx', { loader: 'jsx' });
      },
      configureServer(server) {
        server.middlewares.use(async(req,res,next)=>{
          if(req.url?.split('?')[0]!=='/')return next();
          const html=await server.transformIndexHtml('/',`<!doctype html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Owner Profile — isolated UI test</title></head><body><div id="root"></div><script type="module" src="/owner-fixture.jsx"></script></body></html>`);
          res.setHeader('Content-Type','text/html');res.end(html);
        });
      },
    }, react(),
  ],
});
await server.listen();
console.log('Isolated Owner Profile: http://127.0.0.1:3001 (add ?basic for ordinary account)');
