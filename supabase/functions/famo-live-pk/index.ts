import {runtime} from './runtime.ts';
import {pkHandler} from './http.mjs';
Deno.serve(pkHandler(runtime));

