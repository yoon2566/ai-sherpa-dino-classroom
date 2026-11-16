import assert from 'node:assert/strict';
import fs from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {handleClassroomBoard} from './classroom-board-api.mjs';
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

const db=new DatabaseSync(':memory:'),shared=new DatabaseSync(':memory:');db.exec(fs.readFileSync(new URL('./classroom-schema.sql',import.meta.url),'utf8'));shared.exec(fs.readFileSync(new URL('./board-schema.sql',import.meta.url),'utf8'));shared.exec(fs.readFileSync(new URL('./classroom-board-public-sync-schema.sql',import.meta.url),'utf8'));shared.exec('CREATE TABLE board_work_hearts(work_id TEXT,client_hash TEXT,PRIMARY KEY(work_id,client_hash))');
db.exec("INSERT INTO classrooms(code,name,created_at,board_visibility) VALUES('111111','TEST',1,'class'),('222222','TEST_PUBLIC',2,'public')");
const env={CLASSROOM_DB:binding(db),ARTWORK_DB:binding(shared)},base='https://classroom.test',html='<html><head></head><body>game</body></html>';
async function call(path,method='GET',input,cookie='',origin=base){const response=await handleClassroomBoard(new Request(base+'/api/board'+path,{method,headers:{Origin:origin,Cookie:cookie,'Content-Type':'application/json'},...(input===undefined?{}:{body:JSON.stringify(input)})}),env);const type=response.headers.get('Content-Type')||'';return {status:response.status,data:type.includes('json')?await response.json():await response.text(),cookie:response.headers.get('Set-Cookie')?.split(';')[0]||''}}
try{
 const input={title:'first',html,workKey:'1'.repeat(32),editSecret:'2'.repeat(64)};
 assert.equal((await call('?room=111111','POST',input)).status,428);
 const session=await call('/session?room=111111','POST',{});assert.equal(session.status,200);assert.ok(session.cookie);
 const saved=await call('?room=111111','POST',input,session.cookie);assert.equal(saved.status,201);const id=saved.data.item.id;assert.equal(saved.data.item.author,'익명');assert.equal(shared.prepare('SELECT count(*) n FROM works').get().n,0);
 assert.equal((await call('?room=111111','POST',input,session.cookie)).status,200);assert.equal((await call('?room=111111','POST',{...input,workKey:'3'.repeat(32)},session.cookie)).status,403);
 assert.equal((await call('/'+id+'?room=222222')).status,404);assert.equal((await call('/'+id+'?room=111111')).status,200);assert.equal((await call('/'+id+'/download?room=111111')).status,200);
 assert.equal((await call('/'+id+'?room=111111','PATCH',{title:'updated',html,editSecret:input.editSecret,expectedRevision:1},session.cookie)).status,200);
 assert.equal((await call('/'+id+'?room=111111','PATCH',{title:'stale',html,editSecret:input.editSecret,expectedRevision:1},session.cookie)).status,409);
 // A freshly assigned student identity must not adopt the previous browser student's post.
 const newStudent='dino_student_111111='+'4'.repeat(64),next={...input,title:'other student',workKey:'5'.repeat(32),editSecret:'6'.repeat(64)};
 assert.equal((await call('?room=111111','POST',next,session.cookie+'; '+newStudent)).status,201);assert.equal((await call('/session?room=111111','POST',{},newStudent)).data.item.title,'other student');
 assert.equal((await call('/'+id+'?room=111111','PATCH',{title:'stolen',html,editSecret:input.editSecret,expectedRevision:2},newStudent)).status,403);
 const pub=await call('/session?room=222222','POST',{});const pubSaved=await call('?room=222222','POST',input,pub.cookie);assert.equal(pubSaved.status,201);assert.equal(shared.prepare('SELECT count(*) n FROM works').get().n,1);
 assert.equal((await call('?room=222222','POST',input,pub.cookie,'https://evil.test')).status,403);
 console.log(JSON.stringify({ok:true,currentClassroomSource:true,privatePublicIsolation:true,sessionRequired:true,idempotentRetry:true,onePostPerIdentity:true,editRevisionConflict:true,studentAssignmentOwnershipSeparated:true,priorStudentWriteBlocked:true,download:true,crossOriginBlocked:true}));
}finally{db.close();shared.close()}
