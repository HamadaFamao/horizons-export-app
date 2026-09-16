import {runtime} from './runtime.ts';
import {broadcastHandler} from './http.mjs';
Deno.serve(broadcastHandler(runtime));
