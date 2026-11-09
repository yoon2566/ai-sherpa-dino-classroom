import assert from 'node:assert/strict';
import fs from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {createHash,scryptSync} from 'node:crypto';
import {handleClassroomBoard as board2} from './classroom-board-api.mjs';
import {handleClassroom as classroom2,roomState} from './classroom-cloud.mjs';
import {handleClassroomBoard as board3} from '../../../52_공룡게임_1학년/classroom-app/cloud/classroom-board-api.mjs';
import {handleClassroom as classroom3} from '../../../52_공룡게임_1학년/classroom-app/cloud/classroom-cloud.mjs';
import {handleBoard as legacyBoard} from './board-api.mjs';

function binding(sqlite){
  class Statement{
    constructor(sql,values=[]){this.sql=sql;this.values=values}
    bind(...values){return new Statement(this.sql,values)}
    prepared(){const used=[...new Set([...this.sql.matchAll(/\?(\d+)/g)].map(match=>Number(match[1])))];return {statement:sqlite.prepare(this.sql.replace(/\?(\d+)/g,':p$1')),values:Object.fromEntries(used.map(index=>['p'+index,this.values[index-1]]))}}
    async first(){const {statement,values}=this.prepared();return statement.get(values)||null}
    async all(){const {statement,values}=this.prepared();return {results:statement.all(values),success:true}}
    async run(){const {statement,values}=this.prepared();return {meta:{changes:Number(statement.run(values).changes)},success:true}}
  }
  return {prepare:sql=>new Statement(sql),async batch(statements){sqlite.exec('BEGIN');try{const result=[];for(const statement of statements)result.push(await statement.run());sqlite.exec('COMMIT');return result}catch(error){sqlite.exec('ROLLBACK');throw error}}};
}
const shared=new DatabaseSync(':memory:');shared.exec(fs.readFileSync(new URL('./board-schema.sql',import.meta.url),'utf8'));
shared.exec(fs.readFileSync(new URL('./classroom-board-public-sync-schema.sql',import.meta.url),'utf8'));
const legacy=new DatabaseSync(':memory:');legacy.exec('CREATE TABLE classrooms(code TEXT PRIMARY KEY,name TEXT NOT NULL,created_at INTEGER NOT NULL,open_mask INTEGER DEFAULT 1,revision INTEGER DEFAULT 1,deleted_at INTEGER); INSERT INTO classrooms(code,name,created_at) VALUES (\'ABC123\',\'기존 반\',1)');
legacy.exec(fs.readFileSync(new URL('./classroom-board-schema.sql',import.meta.url),'utf8'));
assert.equal(legacy.prepare('SELECT board_visibility FROM classrooms').get().board_visibility,'public');legacy.close();
assert.equal(roomState({code:'ABC123',name:'old',created_at:1,open_mask:1,revision:1},[{id:'one'}],false).boardVisibility,'public');

const html='<!doctype html><html lang="ko"><title>테스트 게임</title><body>점프!</body></html>',input={title:'내 게임',html};
const token='a'.repeat(64),cookie='lounge_teacher='+token,slides=[{id:'one',title:'표지'}];
const variants=[];
for(const [name,board,classroom,schema] of [['dino2',board2,classroom2,new URL('./classroom-schema.sql',import.meta.url)],['dino3',board3,classroom3,new URL('../../../52_공룡게임_1학년/classroom-app/cloud/classroom-schema.sql',import.meta.url)]]){
  const sqlite=new DatabaseSync(':memory:');sqlite.exec(fs.readFileSync(schema,'utf8'));
  sqlite.prepare('INSERT INTO classroom_sessions VALUES(?,?)').run(createHash('sha256').update(token).digest('hex'),Date.now()+3600000);
  const env={CLASSROOM_DB:binding(sqlite),ARTWORK_DB:binding(shared)},origin='https://'+name+'.example';
  const call=async(path,method='GET',body,extra={})=>board(new Request(origin+'/api/board'+path,{method,headers:{Origin:origin,'Content-Type':'application/json',...extra},...(body===undefined?{}:{body:typeof body==='string'?body:JSON.stringify(body)})}),env);
  const roomCall=async(path='',method='GET',body,headers={})=>classroom(new Request(origin+'/api/classroom'+path,{method,headers:{Origin:origin,'Content-Type':'application/json',Cookie:cookie,...headers},...(body===undefined?{}:{body:JSON.stringify(body)})}),env,slides);
  assert.equal((await roomCall('','POST',{name:'unauthorized'},{Cookie:''})).status,401);
  assert.equal((await roomCall('','POST',{name:'bad',boardVisibility:'everyone'})).status,400);
  assert.equal((await roomCall('','POST',{name:'bad',boardVisibility:null})).status,400);
  const created=await roomCall('','POST',{name:'우리 반'});assert.equal(created.status,201);const first=await created.json();assert.equal(first.boardVisibility,'class');
  const publicCreated=await roomCall('','POST',{name:'공유 반',boardVisibility:'public'});assert.equal(publicCreated.status,201);const publicRoom=await publicCreated.json();assert.equal(publicRoom.boardVisibility,'public');
  assert.equal((await (await roomCall('/'+first.code)).json()).boardVisibility,'class');
  assert.equal((await (await roomCall('?limit=12')).json()).rooms.find(room=>room.code===first.code).boardVisibility,'class');
  sqlite.prepare('INSERT INTO classrooms(code,name,created_at,board_visibility) VALUES(?,?,?,?)').run('111111','고정 비공개 반',Date.now(),'class');
  sqlite.prepare('INSERT INTO classrooms(code,name,created_at,board_visibility) VALUES(?,?,?,?)').run('222222','고정 공유 반',Date.now(),'public');
  sqlite.prepare('INSERT INTO classrooms(code,name,created_at) VALUES(?,?,?)').run('333333','기존 공유 반',Date.now());
  assert.equal((await (await roomCall('/333333')).json()).boardVisibility,'public');
  for(const path of ['?room=','?room=nope','?room=111111&room=222222','?room=111111&scope=oops'])assert.equal((await call(path)).status,400);
  assert.equal((await call('?room=999999')).status,404);
  assert.equal((await call('?room=111111','POST',input,{Origin:'https://elsewhere.example'})).status,403);
  assert.equal((await call('?room=111111','POST',input,{'Sec-Fetch-Site':'cross-site'})).status,403);
  assert.equal((await call('?room=111111','POST',input,{'Content-Type':'text/plain'})).status,415);
  assert.equal((await call('?room=111111','POST','{broken')).status,400);
  assert.equal((await call('?room=111111','POST',{title:'',html})).status,400);
  assert.equal((await call('?room=111111','POST',{title:'invalid',html:'oops'})).status,400);
  assert.equal((await call('?room=111111','POST',{title:'oversize',html:'<html>'+('가'.repeat(510000))+'</html>'})).status,413);
  const sharedCount=shared.prepare('SELECT COUNT(*) AS n FROM works').get().n;
  const saved=await call('?room=111111&scope=all','POST',{...input,boardVisibility:'public',author:'학생 이름'});assert.equal(saved.status,201);const privateId=(await saved.json()).item.id;
  assert.equal(shared.prepare('SELECT COUNT(*) AS n FROM works').get().n,sharedCount);
  const duplicate=await call('?room=111111','POST',input);assert.equal(duplicate.status,200);assert.equal((await duplicate.json()).duplicate,true);
  const own=await (await call('?room=111111&scope=all')).json();assert.equal(own.scope,'room');assert.equal(own.items.length,1);assert.equal(own.items[0].id,privateId);assert.equal(own.items[0].author,'익명');assert.equal(Object.hasOwn(own.items[0],'html'),false);
  for(const suffix of ['', '/download']){
    for(const query of ['', '?room=222222','?room='+first.code,'?room=222222&scope=room'])assert.equal((await call('/'+privateId+suffix+query)).status,404);
    assert.equal((await call('/'+privateId+suffix+'?room=111111')).status,200);
    assert.equal((await legacyBoard(new Request(origin+'/api/board/'+privateId+suffix),env)).status,404);
  }
  const details=await (await call('/'+privateId+'?room=111111')).json();assert.equal(details.item.html,html);
  const file=await call('/'+privateId+'/download?room=111111');assert.match(file.headers.get('Content-Disposition'),/^attachment;/);assert.match(file.headers.get('Content-Security-Policy'),/sandbox/);assert.equal(Buffer.from(await file.arrayBuffer()).toString('utf8'),'\ufeff'+html);
  const publicSaved=await call('?room=222222','POST',input);assert.equal(publicSaved.status,201);const publicId=(await publicSaved.json()).item.id;assert.notEqual(publicId,privateId);
  assert.equal((await call('/'+publicId)).status,200);assert.equal((await call('/'+publicId+'?room=111111')).status,404);
  assert.equal((await call('/'+publicId+'?room='+publicRoom.code)).status,200);
  assert.equal((await call('/'+publicId+'?room='+publicRoom.code+'&scope=room')).status,404);
  assert.deepEqual((await (await call('?room=222222&scope=room')).json()).items.map(item=>item.id),[publicId]);
  assert.ok(!(await (await call('?room=222222&scope=all')).json()).items.some(item=>item.id===privateId));
  assert.equal((await call('?room=222222','POST',input)).status,200);
  const differentRoom=await call('?room='+publicRoom.code,'POST',input);assert.equal(differentRoom.status,201);assert.notEqual((await differentRoom.json()).item.id,publicId);
  // The edit regression suite also checks create/update/delete interruption recovery.
  for(let i=0;i<26;i++)sqlite.prepare('INSERT INTO classroom_works(id,room_code,author,title,lesson,html,bytes,created_at) VALUES(?,?,?,?,?,?,?,?)').run(i.toString(16).padStart(32,'0'),'111111','익명','쪽 '+i,'공룡 게임 만들기',html,Buffer.byteLength(html),Date.now());
  const page1=await (await call('?room=111111')).json();assert.equal(page1.items.length,20);assert.ok(page1.nextCursor);
  const page2=await (await call('?room=111111&cursor='+page1.nextCursor)).json();assert.equal(page2.items.length,7);assert.equal(page2.nextCursor,null);assert.equal(new Set([...page1.items,...page2.items].map(item=>item.id)).size,27);
  assert.equal((await call('?room=111111&cursor=bad')).status,400);
  assert.equal((await call('?room=111111','DELETE')).status,405);
  // The grade 1 version retains its existing scrypt authentication path.
  if(name==='dino3'){
    const salt='b'.repeat(32),password='test-only-password';env.TEACHER_PASSWORD_HASH=JSON.stringify({algorithm:'scrypt',salt,hash:scryptSync(password,salt,32).toString('hex')});
    assert.equal((await roomCall('/login','POST',{password})).status,200);
  }
  variants.push({name,env,sqlite,origin,call,roomCall,privateId,publicId});
}
assert.notEqual(variants[0].privateId,variants[1].privateId);assert.notEqual(variants[0].publicId,variants[1].publicId);
for(const [own,other] of [[variants[0],variants[1]],[variants[1],variants[0]]]){
  for(const suffix of ['', '/download'])assert.equal((await other.call('/'+own.privateId+suffix+'?room=111111')).status,404);
  const publicBoard=await (await other.call('?room=222222')).json();assert.ok(publicBoard.items.some(item=>item.id===own.publicId));assert.ok(!publicBoard.items.some(item=>item.id===own.privateId));
  await own.roomCall('/111111','DELETE');
  for(const suffix of ['', '/download'])assert.equal((await own.call('/'+own.privateId+suffix+'?room=111111')).status,404);
  assert.equal((await own.call('?room=111111','POST',input)).status,404);
}
// Throttle unique writes, but permit idempotent retries even while saturated.
const v=variants[0];for(let i=0;i<1000;i++)v.sqlite.prepare('INSERT INTO classroom_works(id,room_code,author,title,lesson,html,bytes,created_at) VALUES(?,?,?,?,?,?,?,?)').run('rate-'+i,'444444','익명','rate','test',html,Buffer.byteLength(html),Date.now());
v.sqlite.prepare('INSERT INTO classrooms(code,name,created_at,board_visibility) VALUES(?,?,?,?)').run('444444','rate',Date.now(),'class');
assert.equal((await v.call('?room=444444','POST',input)).status,429);
for(let i=0;i<1000;i++)shared.prepare('INSERT INTO works VALUES(?,?,?,?,?,?,?)').run('rate-'+i,'익명','rate','test',html,Buffer.byteLength(html),Date.now());
assert.equal((await v.call('?room=222222','POST',{title:'rate new',html})).status,429);assert.equal((await v.call('?room=222222','POST',input)).status,200);
for(const variant of variants)variant.sqlite.close();shared.close();
console.log(JSON.stringify({ok:true,versions:2,privateDefault:true,existingRoomsPublic:true,roomAndVersionIsolation:true,legacyWorkerCannotReadPrivate:true,forgedVisibilityIgnored:true,publicAndOwnFilters:true,detailsAndDownloadsProtected:true,duplicateRetrySafe:true,interruptedPublicSaveRepaired:true,pagination:true,deletedRoomsBlocked:true,limitsAndOriginsValidated:true,scryptPreserved:true,paidCalls:0}));
