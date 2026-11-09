import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {REQUESTS_PER_MINUTE,json} from './ai-gateway.mjs';
let clock=Date.UTC(2026,9,24,10,0,10),queue=Promise.resolve();const values=new Map();
const storage={get:async key=>structuredClone(values.get(key)),put:async(key,value)=>values.set(key,structuredClone(value)),transaction(fn){const result=queue.then(()=>fn(storage));queue=result.catch(()=>{});return result}};
class ClockDate extends Date{constructor(...args){super(...(args.length?args:[clock]))}static now(){return clock}}
class DurableObject{constructor(ctx){this.ctx=ctx}}
const source=fs.readFileSync(new URL('./cloudflare-worker.mjs',import.meta.url),'utf8').replace(/^import .*;\r?\n/gm,'').replace('export class GameRateLimit','class GameRateLimit').replace('export default','const worker =');
const scope=vm.createContext({DurableObject,Date:ClockDate,Math,REQUESTS_PER_MINUTE,json});vm.runInContext(source+'\nglobalThis.TestLimit=GameRateLimit;',scope);
const limiter=new scope.TestLimit({storage});const batch=await Promise.all(Array.from({length:1000},()=>limiter.fetch()));assert.ok(batch.every(r=>r.status===200));
const denied=await limiter.fetch();assert.equal(denied.status,429);assert.ok(Number(denied.headers.get('Retry-After'))>0);
const reopened=new scope.TestLimit({storage});assert.equal((await reopened.fetch()).status,429);clock+=60000;assert.equal((await reopened.fetch()).status,200);assert.equal(values.get('rate').total,1);
console.log(JSON.stringify({requestsPerMinute:REQUESTS_PER_MINUTE,first1000Allowed:true,request1001Blocked:true,restartKeepsCount:true,nextMinuteResets:true,paidAiCalls:0}));
