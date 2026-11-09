import assert from 'node:assert/strict';
import fs from 'node:fs';
import worker from './classroom-worker.mjs';
import {MODEL} from './ai-gateway.mjs';

// No real credentials, network calls, or paid generations are used in this test.
const base='https://classroom.test',fakeKey='fixture-only-not-a-provider-key';
const inputItems=[{id:'1',text:'스페이스바로 2번 점프하고 3번째에는 점프하지 않는다.',context:'점프는 어떻게 할까요?'}];
const convertedItems=[{id:'1',request:'스페이스바로 2번 점프하고 3번째에는 점프하지 않도록 해 줘.'}];
const gameChunk='data: {"choices":[{"delta":{"content":"<html>한글 게임</html>"}}]}\n\n';
const endChunk='data: [DONE]\n\n';
const calls=[];let rateCalls=0,legacyAccesses=0,rateBlocked=false,activeStream=null;
const db={prepare(){return {async all(){return {results:[],success:true}}}}};
const env={CLASSROOM_DB:db,SHERPA_OPENROUTER_KEY:fakeKey,CLASSROOM_EVENTS:{},GAME_RATE_LIMIT:{
  idFromName(name){assert.equal(name,'shared');return 'fixture-rate-limit'},
  get(id){assert.equal(id,'fixture-rate-limit');return this.stub},
  getByName(name){assert.equal(name,'shared');return this.stub},
  stub:{async fetch(){rateCalls++;return rateBlocked?Response.json({error:'fixture rate limit'},{status:429,headers:{'Retry-After':'2'}}):Response.json({ok:true})}}
}};
Object.defineProperty(env,'AI_BACKEND',{get(){legacyAccesses++;throw Error('Legacy Worker was deleted')}});
function request(route,payload,extra={}){
  return new Request(base+route,{method:'POST',headers:{Origin:base,'Content-Type':'application/json',Cookie:'fixture-private-cookie',...extra},body:JSON.stringify(payload)});
}
const savedFetch=globalThis.fetch;
globalThis.fetch=async(url,options)=>{
  assert.equal(url,'https://openrouter.ai/api/v1/chat/completions','AI must call the provider directly');
  const headers=new Headers(options.headers),body=JSON.parse(options.body);
  assert.equal(headers.get('Authorization'),'Bearer '+fakeKey);
  assert.equal(headers.get('Cookie'),null,'Browser cookies must not reach the AI provider');
  assert.equal(body.model,MODEL);calls.push(body);
  if(body.stream===true){
    assert.equal(body.messages.at(-1).content,'간단한 공룡 게임을 만들어 줘.');
    return new Response(new ReadableStream({start(controller){activeStream=controller;controller.enqueue(new TextEncoder().encode(gameChunk))}}),{headers:{'Content-Type':'text/event-stream'}});
  }
  assert.equal(body.stream,false);
  assert.deepEqual(JSON.parse(body.messages.at(-1).content),{mode:'rules',items:inputItems});
  return Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify({items:convertedItems})}}]});
};
try{
  const health=await worker.fetch(new Request(base+'/api/health'),env);
  assert.equal(health.status,200);assert.equal((await health.json()).aiConfigured,true);
  assert.equal(calls.length,0,'Health must not depend on a remote AI Worker');
  const payloads=[['/api/game',{prompt:'간단한 공룡 게임을 만들어 줘.'}],['/api/prompt',{mode:'rules',items:inputItems}]];
  for(const [route,payload] of payloads){
    assert.equal((await worker.fetch(request(route,payload,{Origin:'https://other.test'}),env)).status,403);
    assert.equal((await worker.fetch(request(route,payload,{'Sec-Fetch-Site':'cross-site'}),env)).status,403);
    assert.equal((await worker.fetch(new Request(base+route),env)).status,405);
  }
  assert.equal(calls.length,0);assert.equal(rateCalls,0);

  let timer;
  const started=worker.fetch(request(...payloads[0]),env);
  const streamed=await Promise.race([started.then(response=>({response})),new Promise(resolve=>timer=setTimeout(()=>resolve({timedOut:true}),1000))]);
  clearTimeout(timer);
  if(streamed.timedOut){activeStream?.close();await started;assert.fail('Game response was buffered until the provider stream ended')}
  assert.equal(streamed.response.status,200);assert.match(streamed.response.headers.get('Content-Type'),/^text\/event-stream/);
  const reader=streamed.response.body.getReader(),first=await reader.read();assert.equal(new TextDecoder().decode(first.value),gameChunk);
  activeStream.enqueue(new TextEncoder().encode(endChunk));activeStream.close();activeStream=null;
  const rest=await reader.read();assert.equal(new TextDecoder().decode(rest.value),endChunk);assert.equal((await reader.read()).done,true);
  const prompt=await worker.fetch(request(...payloads[1]),env);assert.equal(prompt.status,200);assert.deepEqual(await prompt.json(),{items:convertedItems});
  assert.equal(calls.length,2);assert.equal(rateCalls,2);

  rateBlocked=true;
  for(const [route,payload] of payloads){const response=await worker.fetch(request(route,payload),env);assert.equal(response.status,429);assert.equal(response.headers.get('Retry-After'),'2')}
  assert.equal(calls.length,2,'A denied rate token must not call the provider');
  rateBlocked=false;delete env.SHERPA_OPENROUTER_KEY;
  for(const [route,payload] of payloads)assert.equal((await worker.fetch(request(route,payload),env)).status,503);
  const unconfigured=await worker.fetch(new Request(base+'/api/health'),env);assert.equal((await unconfigured.json()).aiConfigured,false);
  env.SHERPA_OPENROUTER_KEY=fakeKey;delete env.GAME_RATE_LIMIT;
  assert.equal((await (await worker.fetch(new Request(base+'/api/health'),env)).json()).aiConfigured,false);
  for(const [route,payload] of payloads)assert.equal((await worker.fetch(request(route,payload),env)).status,503);
  assert.equal(calls.length,2);assert.equal(legacyAccesses,0,'No code path may access the removed legacy Worker');

  const config=JSON.parse(fs.readFileSync(new URL('./wrangler.classroom.jsonc',import.meta.url),'utf8'));
  assert.ok(!(config.services||[]).some(binding=>binding.name==='AI_BACKEND'||binding.service==='ai-sherpa-lessons'));
  const classroom=config.d1_databases.find(binding=>binding.binding==='CLASSROOM_DB'),board=config.d1_databases.find(binding=>binding.binding==='ARTWORK_DB');
  assert.equal(classroom.database_id,'229a7b9d-3e99-4f0c-b1d7-1aa89041beae');
  assert.notEqual(board.database_id,classroom.database_id,'Shared works must not replace private classroom storage');
  assert.ok(config.durable_objects.bindings.some(binding=>binding.name==='GAME_RATE_LIMIT'&&binding.class_name==='GameRateLimit'));
  console.log(JSON.stringify({ok:true,legacyWorkerUnavailable:true,directGameStreamBeforeEOF:true,directPromptConversion:true,healthIndependent:true,originChecks:true,rateLimitRespected:true,browserCookiesNotForwarded:true,classroomDatabasePreserved:true,separateSharedArtworkDatabase:true,paidCalls:0}));
}finally{activeStream?.close();globalThis.fetch=savedFetch}
