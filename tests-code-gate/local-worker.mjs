// Test entry only: no remote bindings or paid AI requests.
import worker from '../classroom-worker.mjs';
export {ClassroomEvents} from '../classroom-events.mjs';
export {GameRateLimit} from '../classroom-ai-rate.mjs';
let upstream=0,rate=0;
globalThis.fetch=async(url,options)=>{
  if(String(url)!=='https://openrouter.ai/api/v1/chat/completions')throw Error('External network disabled in code-gate test');
  upstream++;
  const input=JSON.parse(options.body);
  if(!input.stream){const data=JSON.parse(input.messages.at(-1).content);return Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify({items:data.items.map(item=>({id:item.id,request:item.text+' 해 줘.'}))})}}]});}
  const html='<!doctype html><html lang="ko"><head><meta charset="utf-8"></head><body><h1>로컬 테스트 게임</h1><button onclick="this.textContent=\'점프 성공\'">점프</button></body></html>';
  return new Response('data: '+JSON.stringify({choices:[{delta:{content:'```html\n'+html+'\n```'},finish_reason:'stop'}]})+'\n\ndata: [DONE]\n\n',{headers:{'Content-Type':'text/event-stream'}});
};
export default {async fetch(request,env){
  if(!['127.0.0.1','localhost'].includes(new URL(request.url).hostname))return new Response('Local test only',{status:403});
  if(new URL(request.url).pathname==='/__test/metrics')return Response.json({upstream,rate});
  const binding=env.GAME_RATE_LIMIT;
  return worker.fetch(request,{...env,SHERPA_OPENROUTER_KEY:'local-mock-not-a-secret',GAME_RATE_LIMIT:{idFromName:name=>binding.idFromName(name),get:id=>({fetch:async(...args)=>{rate++;return binding.get(id).fetch(...args)}})}});
}};
