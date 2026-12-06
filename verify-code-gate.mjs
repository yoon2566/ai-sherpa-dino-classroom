import assert from 'node:assert/strict';
import worker from './classroom-worker.mjs';
const origin='https://local.test',message='선생님이 알려 준 수업 코드로 들어와야 해요.';
let reads=0,rate=0;
const env={
  CLASSROOM_DB:{prepare(sql){assert.match(sql,/deleted_at IS NULL/);return {bind(code){return {async first(){reads++;return code==='123456'?{code}:null;}};}};}},
  SHERPA_OPENROUTER_KEY:'fake',
  GAME_RATE_LIMIT:{idFromName:()=>0,get:()=>({fetch:async()=>{rate++;return Response.json({error:'test-rate-limit'},{status:429});}})}
};
let checks=0;
for(const endpoint of ['/api/game','/api/prompt']){
  const body=endpoint.endsWith('game')?{prompt:'게임'}:{mode:'rules',items:[{id:'1',text:'점프',context:''}]};
  for(const suffix of ['', '?room=', '?room=999999', '?room=654321', '?room=12345', '?room=1234567', '?room=123456&room=999999', '?room=123456%20', '?role=teacher']){
    const response=await worker.fetch(new Request(origin+endpoint+suffix,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(body)}),env);
    assert.equal(response.status,403,suffix);assert.deepEqual(await response.json(),{error:message});assert.equal(rate,0);checks++;
  }
}
for(const endpoint of ['/api/game','/api/prompt']){
  const body=endpoint.endsWith('game')?{prompt:'게임'}:{mode:'rules',items:[{id:'1',text:'점프',context:''}]};
  const response=await worker.fetch(new Request(origin+endpoint+'?room=123456',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(body)}),env);
  assert.equal(response.status,429);assert.deepEqual(await response.json(),{error:'test-rate-limit'});checks++;
}
assert.equal(rate,2);
console.log(JSON.stringify({checks,invalidRequestsConsumeNoRate:true,existing429Preserved:true,reads}));
