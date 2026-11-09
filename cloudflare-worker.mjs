import {DurableObject} from 'cloudflare:workers';
import {handleGame,json,REQUESTS_PER_MINUTE} from './ai-gateway.mjs';
import {handlePrompt} from './prompt-gateway.mjs';
import {handleBoard} from './board-api.mjs';
export class GameRateLimit extends DurableObject{
  async fetch(){return this.ctx.storage.transaction(async storage=>{const minute=Math.floor(Date.now()/60000);let state=await storage.get('rate');if(!state||state.minute!==minute)state={minute,total:0};if(state.total>=REQUESTS_PER_MINUTE)return json({error:'요청이 많습니다. 잠시 후 다시 시도해 주세요.'},429,{'Retry-After':String(60-new Date().getSeconds())});state.total++;await storage.put('rate',state);return json({ok:true})})}
}
export default{async fetch(request,env){
  const path=new URL(request.url).pathname;
  if(path==='/api/board'||path.startsWith('/api/board/'))return handleBoard(request,env);
  if(path==='/api/health'&&['GET','HEAD'].includes(request.method))return json({ok:true,aiConfigured:Boolean(env.SHERPA_OPENROUTER_KEY)});
  if(path==='/api/game'||path==='/api/prompt')return (path==='/api/prompt'?handlePrompt:handleGame)(request,{apiKey:env.SHERPA_OPENROUTER_KEY,checkRate:async()=>{if(!env.GAME_RATE_LIMIT)return json({error:'게임 생성 연결을 확인해 주세요.'},503);const response=await env.GAME_RATE_LIMIT.get(env.GAME_RATE_LIMIT.idFromName('shared')).fetch('https://internal/limit');return response.ok?null:response}});
  if(path.startsWith('/api/'))return json({error:'없는 기능입니다.'},404);
  return env.ASSETS.fetch(request);
}};
