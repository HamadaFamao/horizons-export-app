import {build} from 'esbuild';
import fs from 'node:fs';
fs.mkdirSync('tests/competitions/.runtime',{recursive:true});
await build({entryPoints:['tests/competitions/design-render.test.jsx'],outfile:'tests/competitions/.runtime/design-render.test.mjs',bundle:true,platform:'node',format:'esm',packages:'external',alias:{'@':'./src'},loader:{'.css':'empty'},logLevel:'warning'});
await import('./.runtime/design-render.test.mjs');
