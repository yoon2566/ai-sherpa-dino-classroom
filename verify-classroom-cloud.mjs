import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {DatabaseSync} from 'node:sqlite';
import {handleClassroom,makeCloudPasswordHash} from './classroom-cloud.mjs';
import worker from './classroom-worker.mjs';
import {slides} from './classroom-deck.mjs';
const dir=path.dirname(fileURLToPath(import.meta.url));
const file=path.join(dir,'.classroom-cloud-qa-'+process.pid+'.sqlite');
let sqlite;
class Statement{
  constructor(sql,values=[]){this.sql=sql;this.values=values}
  bind(...values){return new Statement(this.sql,values)}
  prepared(){const used=[...this.sql.matchAll(/\?(\d+)/g)].map(match=>Number(match[1])),values=Object.fromEntries([...new Set(used)].map(index=>['p'+index,this.values[index-1]]));return {statement:sqlite.prepare(this.sql.replace(/\?(\d+)/g,':p$1')),values}}
  async first(){const {statement,values}=this.prepared();return statement.get(values)||null}
  async all(){const {statement,values}=this.prepared();return {results:statement.all(values),success:true}}
  async run(){const {statement,values}=this.prepared(),result=statement.run(values);return {meta:{changes:Number(result.changes)},success:true}}
}
const db={prepare:sql=>new Statement(sql),async batch(statements){sqlite.exec('BEGIN');try{const results=[];for(const statement of statements)results.push(await statement.run());sqlite.exec('COMMIT');return results}catch(error){sqlite.exec('ROLLBACK');throw error}}};
function open(){sqlite=new DatabaseSync(file);sqlite.exec(fs.readFileSync(path.join(dir,'classroom-schema.sql'),'utf8'));sqlite.exec(fs.readFileSync(path.join(dir,'board-schema.sql'),'utf8'))}
const base='https://classroom.test',password='fixture-cloud-password';
const env={CLASSROOM_DB:db,ARTWORK_DB:db,TEACHER_PASSWORD_HASH:await makeCloudPasswordHash(password)};
let now=1000,cookie='';
async function call(route,{method='GET',input,auth=cookie,origin=base,address='127.0.0.1',raw}={}){
  const headers={'CF-Connecting-IP':address};if(auth)headers.Cookie=auth;
  if(method!=='GET'){headers.Origin=origin;headers['Content-Type']='application/json'}
  const request=new Request(base+route,{method,headers,...(method!=='GET'?{body:raw??JSON.stringify(input||{})}:{})});
  const response=await handleClassroom(request,env,slides,now),data=await response.json();return {status:response.status,data,cookie:response.headers.get('Set-Cookie')};
}
try{
  open();
  assert.equal((await call('/api/classroom')).status,401);
  assert.equal((await call('/api/classroom',{method:'POST',input:{name:'인증 없음'}})).status,401);
  assert.equal((await call('/api/classroom/login',{method:'POST',input:{password:'wrong'}})).status,401);
  const login=await call('/api/classroom/login',{method:'POST',input:{password}});assert.equal(login.status,200);cookie=login.cookie.split(';')[0];
  for(const flag of ['HttpOnly','SameSite=Strict','Secure'])assert.ok(login.cookie.includes(flag));
  const config=await call('/api/classroom/config');assert.equal(config.data.authenticated,true);assert.equal(config.data.slides.length,16);
  assert.equal((await call('/api/classroom/config',{auth:''})).data.authenticated,false);
  assert.equal((await call('/api/classroom',{method:'POST',input:{name:''}})).status,400);
  const first=await call('/api/classroom',{method:'POST',input:{name:'첫 수업'}}),second=await call('/api/classroom',{method:'POST',input:{name:'두 번째 수업'}});
  assert.equal(first.status,201);assert.deepEqual(first.data.openPages,[1]);assert.equal(first.data.teacherToken,undefined);
  assert.ok(second.data.createdAt>first.data.createdAt);assert.deepEqual((await call('/api/classroom')).data.rooms.map(room=>room.name),['두 번째 수업','첫 수업']);
  const route='/api/classroom/'+first.data.code;
  assert.equal((await call(route,{auth:''})).data.canManage,false);
  assert.equal((await call(route,{method:'PATCH',input:{page:3,open:true},auth:''})).status,403);
  assert.equal((await call(route,{method:'PATCH',input:{lockAll:true},origin:'https://other.test'})).status,403);
  for(const input of [{page:0,open:true},{page:17,open:true},{page:2,open:'true'},{lockAll:false},{maxPage:0}])assert.equal((await call(route,{method:'PATCH',input})).status,400);
  assert.equal((await call(route,{method:'PATCH',raw:'x'.repeat(5000)})).status,413);
  await Promise.all([call(route,{method:'PATCH',input:{page:3,open:true}}),call(route,{method:'PATCH',input:{page:5,open:true}})]);
  assert.deepEqual((await call(route)).data.openPages,[1,3,5]);
  assert.equal((await call(route,{method:'PATCH',input:{screenLockMinutes:1},auth:''})).status,403);
  const beforeSchedule=(await call(route)).data;
  for(const value of [0,1,240,241,1.5,'10',null])assert.equal((await call(route,{method:'PATCH',input:{screenLockMinutes:value}})).status,400);
  assert.deepEqual((await call(route)).data,beforeSchedule);
  sqlite.prepare('UPDATE classrooms SET screen_lock_at=? WHERE code=?').run(now+60000,first.data.code);
  assert.equal((await call(route)).data.screenLockAt,null);now+=60001;
  assert.equal((await call(route,{auth:''})).data.screenLocked,false);
  assert.equal(sqlite.prepare('SELECT screen_lock_at FROM classrooms WHERE code=?').get(first.data.code).screen_lock_at,now-1);
  let manual=await call(route,{method:'PATCH',input:{screenLock:true}});assert.equal(manual.data.screenLocked,true);
  manual=await call(route,{method:'PATCH',input:{screenLock:false}});assert.equal(manual.data.screenLocked,false);assert.equal(manual.data.screenLockAt,null);assert.deepEqual(manual.data.openPages,[1,3,5]);
  assert.deepEqual((await call(route,{method:'PATCH',input:{page:1,open:false}})).data.openPages,[3,5]);
  assert.deepEqual((await call(route,{method:'PATCH',input:{lockAll:true}})).data.openPages,[]);
  assert.equal((await call(route,{method:'PATCH',input:{maxPage:slides.length},auth:''})).status,403);
  assert.deepEqual((await call(route,{method:'PATCH',input:{maxPage:slides.length}})).data.openPages,slides.map((_,index)=>index+1));
  assert.deepEqual((await call('/api/classroom/'+second.data.code)).data.openPages,[1]);
  assert.deepEqual((await call(route,{method:'PATCH',input:{lockAll:true}})).data.openPages,[]);
  sqlite.close();open();
  assert.deepEqual((await call(route)).data.openPages,[]);assert.equal((await call('/api/classroom/config')).data.authenticated,true);
  assert.deepEqual((await call(route,{method:'PATCH',input:{page:16,open:true}})).data.openPages,[16]);
  assert.deepEqual((await call(route,{method:'PATCH',input:{page:16,open:false}})).data.openPages,[]);
  assert.equal((await call(route,{method:'DELETE',auth:''})).status,403);
  assert.equal((await call(route,{method:'DELETE'})).data.deleted,true);assert.equal((await call(route)).status,404);
  assert.equal((await call(route,{method:'PATCH',input:{page:1,open:true}})).status,404);
  assert.deepEqual((await call('/api/classroom')).data.rooms.map(room=>room.name),['두 번째 수업']);
  // Same timestamps, a deleted row, and a concurrent insertion must not skip or duplicate older rooms.
  for(let i=0;i<29;i++)sqlite.prepare('INSERT INTO classrooms (code,name,created_at,open_mask,revision) VALUES (?,?,?,?,?)').run('80'+String(i).padStart(4,'0'),'pagination fixture',5000+Math.floor(i/3),1,1);
  sqlite.prepare('UPDATE classrooms SET deleted_at=1 WHERE code=?').run('800004');
  const expected=(await call('/api/classroom')).data.rooms.map(room=>room.code);
  const page1=await call('/api/classroom?limit=12');assert.equal(page1.data.rooms.length,12);assert.ok(page1.data.nextCursor);
  sqlite.prepare('INSERT INTO classrooms (code,name,created_at,open_mask,revision) VALUES (?,?,?,?,?)').run('899999','concurrent insertion',6000,1,1);
  const page2=await call('/api/classroom?limit=12&cursor='+encodeURIComponent(page1.data.nextCursor));assert.equal(page2.data.rooms.length,12);
  const page3=await call('/api/classroom?limit=12&cursor='+encodeURIComponent(page2.data.nextCursor));assert.equal(page3.data.rooms.length,5);assert.equal(page3.data.nextCursor,null);
  assert.deepEqual([...page1.data.rooms,...page2.data.rooms,...page3.data.rooms].map(room=>room.code),expected);
  assert.equal((await call('/api/classroom?limit=12',{auth:''})).status,401);
  for(const query of ['limit=0','limit=51','limit=x','limit=12&cursor=bad','limit=12&cursor=9999999999999999:ABCDEF'])assert.equal((await call('/api/classroom?'+query)).status,400);
  assert.equal((await call('/api/classroom?limit=12&cursor=0:000000')).data.rooms.length,0);
  assert.equal((await call('/api/classroom?limit=12&cursor=0:000000')).data.nextCursor,null);
  sqlite.prepare("DELETE FROM classrooms WHERE name IN ('pagination fixture','concurrent insertion')").run();
  assert.ok(!fs.readFileSync(file).includes(Buffer.from(password)));assert.ok(!fs.readFileSync(file).includes(Buffer.from(cookie.split('=')[1])));
  now+=8*60*60*1000+1;assert.equal((await call('/api/classroom')).status,401);cookie='';
  for(let attempt=0;attempt<10;attempt++)assert.equal((await call('/api/classroom/login',{method:'POST',input:{password:'bad'},address:'brute-force'})).status,401);
  assert.equal((await call('/api/classroom/login',{method:'POST',input:{password},address:'brute-force'})).status,429);
  now+=15*60*1000+1;assert.equal((await call('/api/classroom/login',{method:'POST',input:{password},address:'brute-force'})).status,200);
  env.SHERPA_OPENROUTER_KEY='fixture-only-not-a-provider-key';
  env.GAME_RATE_LIMIT={idFromName(){return 'fixture-limit'},get(){return {async fetch(){return Response.json({ok:true})}}}};
  Object.defineProperty(env,'AI_BACKEND',{get(){throw Error('The legacy Worker is unavailable')}});
  env.ASSETS={async fetch(request){return new Response(new URL(request.url).pathname)}};
  assert.equal(await (await worker.fetch(new Request(base+'/'),env)).text(),'/index.html');
  assert.equal(await (await worker.fetch(new Request(base+'/classes'),env)).text(),'/index.html');
  assert.equal(await (await worker.fetch(new Request(base+'/lesson?room=ABCDEF'),env)).text(),'/lesson.html');
  assert.equal((await worker.fetch(new Request(base+'/teacher'),env)).headers.get('Location'),base+'/classes');
  assert.equal((await worker.fetch(new Request(base+'/?room=ABCDEF'),env)).headers.get('Location'),base+'/lesson?room=ABCDEF');
  const health=await (await worker.fetch(new Request(base+'/api/health'),env)).json();assert.equal(health.aiConfigured,true);assert.equal(health.aiBackend,'direct');
  const savedFetch=globalThis.fetch;let providerCall;
  try{
    globalThis.fetch=async(url,options)=>{providerCall={url,options};return new Response('data: test\n\n',{headers:{'Content-Type':'text/event-stream'}})};
    const ai=await worker.fetch(new Request(base+'/api/game',{method:'POST',headers:{Origin:base,'Content-Type':'application/json',Cookie:'private-cookie',Authorization:'private-token'},body:JSON.stringify({prompt:'공룡 게임을 만들어 줘.'})}),env);
    assert.equal(ai.status,200);assert.match(ai.headers.get('Content-Type'),/^text\/event-stream/);assert.equal(await ai.text(),'data: test\n\n');
    assert.equal(providerCall.url,'https://openrouter.ai/api/v1/chat/completions');
    const providerHeaders=new Headers(providerCall.options.headers);assert.equal(providerHeaders.get('Cookie'),null);assert.equal(providerHeaders.get('Authorization'),'Bearer '+env.SHERPA_OPENROUTER_KEY);assert.equal(providerHeaders.get('Origin'),null);
  }finally{globalThis.fetch=savedFetch}
  assert.equal((await worker.fetch(new Request(base+'/api/game',{method:'POST',headers:{Origin:'https://other.test'},body:'{}'}),env)).status,403);
  now=Date.now();const realtimeLogin=await call('/api/classroom/login',{method:'POST',input:{password}});cookie=realtimeLogin.cookie.split(';')[0];
  let socketRequest,published;
  env.CLASSROOM_EVENTS={getByName(code){assert.equal(code,second.data.code);return {async fetch(request){socketRequest=request;return Response.json({connected:true})},async publish(snapshot){published=snapshot}}}};
  const eventUrl=base+'/api/classroom/'+second.data.code+'/events';
  assert.equal((await worker.fetch(new Request(eventUrl),env)).status,426);
  assert.equal((await worker.fetch(new Request(eventUrl,{headers:{Upgrade:'websocket',Origin:'https://other.test'}}),env)).status,403);
  assert.equal((await worker.fetch(new Request(eventUrl,{headers:{Upgrade:'websocket',Origin:base,'X-Classroom-Can-Manage':'true'}}),env)).status,200);
  assert.equal(socketRequest.headers.get('X-Classroom-Can-Manage'),'false');assert.equal(socketRequest.headers.get('X-Classroom-Code'),second.data.code);
  assert.equal((await worker.fetch(new Request(eventUrl,{headers:{Upgrade:'websocket',Origin:base,Cookie:cookie}}),env)).status,200);
  assert.equal(socketRequest.headers.get('X-Classroom-Can-Manage'),'true');assert.equal(socketRequest.headers.get('Cookie'),null);assert.ok(Number(socketRequest.headers.get('X-Classroom-Auth-Until'))>now);
  await call('/api/classroom/'+second.data.code,{method:'PATCH',input:{page:4,open:true}});assert.equal(published.code,second.data.code);assert.deepEqual(published.openPages,[1,4]);
  const board=await worker.fetch(new Request(base+'/api/board',{method:'POST',headers:{Origin:base,'Content-Type':'application/json'},body:JSON.stringify({title:'공유 확인',html:'<!doctype html><html><body>game</body></html>'})}),env);
  assert.equal(board.status,400);assert.equal((await board.json()).code,'ROOM_REQUIRED');
  const newConfig=JSON.parse(fs.readFileSync(path.join(dir,'wrangler.classroom.jsonc'),'utf8'));
  assert.equal(newConfig.name,'ai-sherpa-dino-classroom');
  const newBoard=newConfig.d1_databases.find(binding=>binding.binding==='ARTWORK_DB'),classrooms=newConfig.d1_databases.find(binding=>binding.binding==='CLASSROOM_DB');
  assert.equal(newBoard.database_id,'e23ecc9b-0b76-4cc8-8b8a-39ebc5f4c48a');assert.notEqual(classrooms.database_id,newBoard.database_id);
  assert.equal(classrooms.database_id,'229a7b9d-3e99-4f0c-b1d7-1aa89041beae');assert.ok(!(newConfig.services||[]).some(binding=>binding.name==='AI_BACKEND'));
  console.log(JSON.stringify({ok:true,persistentClassrooms:true,persistentTeacherSessions:true,secureCookies:true,passwordNeverStoredInDatabase:true,loginThrottling:true,atomicConcurrentPageChanges:true,atomicLockAll:true,locksSurviveRestart:true,singlePageReopen:true,authenticatedDeletion:true,otherRoomsPreserved:true,portalAndLessonRoutes:true,directAiStreaming:true,teacherCookiesNotForwarded:true,realtimeAuthenticationVerified:true,forgedRealtimeTeacherHeaderIgnored:true,mutationPublishesSavedState:true,unscopedBoardWriteBlocked:true,timedLockRequestsRejected:true,legacySchedulesIgnored:true,manualScreenLockPreserved:true,classroomDatabaseIsolated:true,artworkDatabaseShared:true,oldWorkerDependencyRemoved:true,paidCalls:0}));
}finally{sqlite?.close();if(fs.existsSync(file))fs.unlinkSync(file)}
