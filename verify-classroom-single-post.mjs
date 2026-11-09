import assert from 'node:assert/strict';
import {test} from 'node:test';
import fs from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
import worker from './classroom-worker.mjs';

const sha=value=>createHash('sha256').update(value).digest('hex');
const origin='https://dino2.example',html='<html><body>original</body></html>',secret='b'.repeat(64),teacher='a'.repeat(64);
const schema=fs.readFileSync(new URL('./classroom-schema.sql',import.meta.url),'utf8');
const singleSchema=fs.readFileSync(new URL('./classroom-board-single-post-schema.sql',import.meta.url),'utf8');
function binding(db){
  class Statement{
    constructor(sql,values=[]){this.sql=sql;this.values=values}
    bind(...values){return new Statement(this.sql,values)}
    prepared(){const used=[...new Set([...this.sql.matchAll(/\?(\d+)/g)].map(match=>Number(match[1])))];return {statement:db.prepare(this.sql.replace(/\?(\d+)/g,':p$1')),values:Object.fromEntries(used.map(index=>['p'+index,this.values[index-1]]))}}
    async first(){const {statement,values}=this.prepared();return statement.get(values)||null}
    async all(){const {statement,values}=this.prepared();return {results:statement.all(values),success:true}}
    execute(){const {statement,values}=this.prepared();return {meta:{changes:Number(statement.run(values).changes)},success:true}}
    async run(){return this.execute()}
  }
  return {prepare:sql=>new Statement(sql),async batch(statements){db.exec('BEGIN');try{const result=statements.map(statement=>statement.execute());db.exec('COMMIT');return result}catch(error){db.exec('ROLLBACK');throw error}}};
}
function fixture(){
  const db=new DatabaseSync(':memory:'),shared=new DatabaseSync(':memory:'),peer=new DatabaseSync(':memory:');db.exec(schema);peer.exec(schema);
  shared.exec('CREATE TABLE works(id TEXT PRIMARY KEY,author TEXT NOT NULL,title TEXT NOT NULL,lesson TEXT NOT NULL,html TEXT NOT NULL,bytes INTEGER NOT NULL,created_at INTEGER NOT NULL); CREATE INDEX works_newest ON works(created_at DESC,id DESC);');
  shared.exec(fs.readFileSync(new URL('./classroom-board-public-sync-schema.sql',import.meta.url),'utf8'));
  for(const store of [db,peer]){
    for(const [code,visibility]of [['111111','class'],['222222','public'],['333333','public']])store.prepare('INSERT INTO classrooms(code,name,created_at,board_visibility) VALUES(?,?,?,?)').run(code,'QA',Date.now(),visibility);
    store.prepare('INSERT INTO classroom_sessions VALUES(?,?)').run(sha(teacher),Date.now()+3600000);
  }
  db.prepare('INSERT INTO classroom_code_aliases VALUES(?,?,?)').run('ABCDEF','111111',Date.now());
  const env={CLASSROOM_DB:binding(db),ARTWORK_DB:binding(shared),OTHER_CLASSROOM_DB:binding(peer),OTHER_CLASSROOM_ORIGIN:'https://older.example'};
  async function call(path,method='GET',body,cookie='',extra={}){
    const response=await worker.fetch(new Request(origin+path,{method,headers:{Origin:origin,'Content-Type':'application/json',Cookie:cookie,...extra},...(body===undefined?{}:{body:typeof body==='string'?body:JSON.stringify(body)})}),env);
    const data=response.headers.get('Content-Type')?.includes('application/json')?await response.json():await response.text();
    if(typeof data==='object'){const text=JSON.stringify(data);assert.ok(!text.includes(secret));assert.ok(!text.includes('edit_secret_hash'));assert.ok(!text.includes('owner_hash'))}
    return {status:response.status,body:data,headers:response.headers};
  }
  function browser(){
    const cookies=new Map();return {cookies,get cookie(){return [...cookies].map(([name,value])=>name+'='+value).join('; ')},async call(path,method='GET',body,extra={}){const result=await call(path,method,body,this.cookie,extra);const set=result.headers.get('Set-Cookie');if(set){const [name,value]=set.split(';')[0].split('=');cookies.set(name,value)}return result},async session(room='111111',input={}){return this.call('/api/board/session?room='+room,'POST',input)},async post(room='111111',input={}){return this.call('/api/board?room='+room,'POST',input)}};
  }
  function seed(id='f'.repeat(32),room='111111',store=db,deleted=null){store.prepare('INSERT INTO classroom_works(id,room_code,author,title,lesson,html,bytes,created_at,edit_secret_hash,updated_at,deleted_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)').run(id,room,'익명','기존 작품','공룡',html,html.length,Date.now(),sha(secret),Date.now(),deleted);return id}
  const close=()=>[db,shared,peer].forEach(store=>store.close());return {db,shared,peer,env,call,browser,seed,close};
}
const input=(key='c',extra={})=>({workKey:key.repeat(32),editSecret:secret,title:'첫 작품',html,...extra});
const editPath=id=>'/api/board/'+id+'?room=111111';
const count=(db,table)=>db.prepare('SELECT COUNT(*) AS n FROM '+table).get().n;

test('session, cached clients, origin and payload validation fail closed',async()=>{
  const f=fixture();try{
    const b=f.browser();assert.equal((await b.post('111111',input())).status,428);
    assert.equal((await b.call(editPath('f'.repeat(32)),'PATCH',{...input(),expectedRevision:1})).status,428);
    assert.equal((await b.call('/api/board','POST',input())).status,400);
    assert.equal((await b.call('/api/board/session','POST',{})).status,400);
    assert.equal((await b.call('/api/board/session?room=111111','GET')).status,405);
    assert.equal((await b.session('bad')).status,400);assert.equal((await b.session('999999')).status,404);
    assert.equal((await b.call('/api/board/session?room=111111&room=222222','POST',{})).status,400);
    assert.equal((await b.call('/api/board/session?room=111111','POST',{}, {Origin:'https://other.example'})).status,403);
    assert.equal((await b.call('/api/board/session?room=111111','POST',{}, {'Sec-Fetch-Site':'cross-site'})).status,403);
    assert.equal((await b.call('/api/board/session?room=111111','POST','{"__proto__":{}}')).status,400);
    assert.equal((await b.call('/api/board/session?room=111111','POST',{}, {'Content-Type':'text/plain'})).status,415);
    assert.equal((await b.session('111111',{workKey:'c'.repeat(32)})).status,400);
    const session=await b.session();assert.equal(session.status,200);assert.equal(session.body.registered,false);
    for(const flag of ['HttpOnly','SameSite=Strict','Path=/api/board','Secure','Max-Age=31536000'])assert.ok(session.headers.get('Set-Cookie').includes(flag));
    assert.equal((await b.session()).headers.get('Set-Cookie'),null);
    assert.equal((await b.post('111111',{title:'cached',html})).status,428);
    assert.equal((await b.post('111111',input('c',{html:'<html>'+'가'.repeat(510000)+'</html>'}))).status,413);
    assert.equal(count(f.db,'classroom_works'),0);assert.equal(count(f.db,'classroom_board_owners'),0);
  }finally{f.close()}
});

test('one post across refresh and tabs; same work is editable and retries stay idempotent',async()=>{
  const f=fixture();try{
    const b=f.browser();await b.session();const first=await b.post('111111',input());assert.equal(first.status,201);const id=first.body.item.id;
    assert.equal((await b.post('111111',input())).status,200);
    const changedKey=await b.post('111111',input('d',{asNew:true}));assert.equal(changedKey.status,403);assert.equal(changedKey.body.code,'ALREADY_POSTED');
    assert.equal((await b.post('111111',input('c',{editSecret:'e'.repeat(64)}))).status,403);
    const state=await b.session();assert.equal(state.body.registered,true);assert.equal(state.body.item.id,id);assert.equal(state.headers.get('Set-Cookie'),null);
    assert.equal((await f.call('/api/board?room=111111','POST',input('e'),b.cookie)).status,403);
    const update={editSecret:secret,title:'수정 작품',html:'<html>changed</html>',expectedRevision:1};
    const saved=await b.call(editPath(id),'PATCH',update);assert.equal(saved.status,200);assert.equal(saved.body.item.revision,2);
    assert.equal((await b.call(editPath(id),'PATCH',update)).body.item.revision,2);
    assert.equal((await b.call(editPath(id),'PATCH',{...update,title:'충돌'})).status,409);
    assert.equal((await b.call(editPath(id),'PATCH',{...update,editSecret:'0'.repeat(64)})).status,403);
    assert.equal(count(f.db,'classroom_works'),1);assert.equal(count(f.db,'classroom_board_owners'),1);
    assert.equal(count(f.shared,'works'),0);
    assert.equal((await f.call('/api/board/'+id)).status,404);
    assert.equal((await b.call('/api/board?room=111111&scope=all')).body.items.length,1);
    const download=await b.call(editPath(id).replace('?','/download?'));assert.equal(download.status,200);assert.ok(download.headers.get('Content-Security-Policy').startsWith('sandbox'));
    await b.session('222222');assert.equal((await b.post('222222',input())).status,201);assert.equal(count(f.shared,'works'),1);
    assert.equal((await b.call('/api/board?room=333333&scope=all')).body.items.length,1);
    assert.equal((await b.call('/api/board?room=333333&scope=room')).body.items.length,0);
    assert.equal(count(f.db,'classroom_works'),2);
  }finally{f.close()}
});

test('atomic different-key race and same-key retries never create extra works',async()=>{
  const f=fixture();try{
    const b=f.browser();await b.session();const results=await Promise.all(['c','d'].map(key=>b.post('111111',input(key))));
    assert.deepEqual(results.map(result=>result.status).sort(),[201,403]);assert.equal(count(f.db,'classroom_works'),1);assert.equal(count(f.db,'classroom_board_owners'),1);
    const c=f.browser();await c.session();const same=await Promise.all([c.post('111111',input('e')),c.post('111111',input('e'))]);
    assert.deepEqual(same.map(result=>result.status).sort(),[200,201]);assert.equal(same[0].body.item.id,same[1].body.item.id);
    assert.equal(count(f.db,'classroom_works'),2);assert.equal(count(f.db,'classroom_board_owners'),2);
    const competing=await Promise.all(['f','1'].map(key=>c.post('111111',input(key))));assert.ok(competing.every(result=>result.status===403));assert.equal(count(f.db,'classroom_works'),2);
  }finally{f.close()}
});

test('existing ownership adoption, alias routing and deleted ownership retention',async()=>{
  const f=fixture();try{
    const id=f.seed(),other=f.seed('e'.repeat(32)),deleted=f.seed('d'.repeat(32),'111111',f.db,Date.now());
    const b=f.browser();assert.equal((await b.session('ABCDEF',{workId:id,editSecret:'e'.repeat(64)})).status,403);assert.equal(count(f.db,'classroom_board_owners'),0);
    const adopted=await b.session('ABCDEF',{workId:id,editSecret:secret});assert.equal(adopted.status,200);assert.equal(adopted.body.item.id,id);assert.ok(b.cookies.has('classroom_board_111111'));
    assert.equal((await b.session('111111',{workId:other,editSecret:secret})).body.code,'ALREADY_POSTED');
    assert.equal((await b.call(editPath(other),'PATCH',{editSecret:secret,expectedRevision:1,title:'other',html})).status,403);
    assert.equal((await b.post('111111',input('a'))).status,403);
    const another=f.browser();assert.equal((await another.session('111111',{workId:id,editSecret:secret})).status,200);
    assert.equal(count(f.db,'classroom_board_owners'),2);
    const gone=f.browser();const goneSession=await gone.session('111111',{workId:deleted,editSecret:secret});assert.equal(goneSession.status,410);assert.ok(goneSession.headers.get('Set-Cookie'));
    assert.equal((await gone.post('111111',input('a'))).status,410);assert.equal((await gone.session()).status,410);assert.equal(count(f.db,'classroom_works'),3);
    const missing=f.browser();await missing.session();assert.equal((await missing.session('222222',{workId:id,editSecret:secret})).status,404);
  }finally{f.close()}
});

test('teacher deletion, legacy moderation and other-version moderation remain intact',async()=>{
  const f=fixture();try{
    const b=f.browser();await b.session('222222');const first=await b.post('222222',input()),id=first.body.item.id,path='/api/classroom/222222/works/'+id,cookie='lounge_teacher='+teacher;
    assert.equal((await f.call(path,'DELETE',{expectedRevision:1})).status,401);
    assert.equal((await f.call(path,'PATCH',{expectedRevision:1,title:'교사 제목'},cookie)).status,200);
    assert.equal(f.shared.prepare('SELECT title FROM works WHERE id=?').get(id).title,'교사 제목');
    assert.equal((await f.call(path,'DELETE',{expectedRevision:2},cookie)).status,200);
    assert.equal((await f.call(path,'DELETE',{expectedRevision:2},cookie)).status,200);
    assert.equal(count(f.db,'classroom_board_owners'),1);assert.equal(count(f.shared,'works'),0);
    for(const key of ['c','d'])assert.equal((await b.post('222222',input(key))).status,410);
    assert.equal((await b.call('/api/board/'+id+'?room=222222','PATCH',{expectedRevision:3,editSecret:secret,title:'복구',html})).status,410);
    assert.equal((await b.session('222222')).status,410);
    const peerId=f.seed('e'.repeat(32),'222222',f.peer),peerPath='/api/classroom/works/'+peerId;
    assert.equal((await f.call(peerPath,'PATCH',{expectedRevision:1,title:'다른 버전',author:'교사'},cookie)).status,200);
    assert.equal(f.peer.prepare('SELECT title FROM classroom_works WHERE id=?').get(peerId).title,'다른 버전');
    assert.equal(f.shared.prepare('SELECT source FROM classroom_work_sync WHERE id=?').get(peerId).source,'https://older.example');
    assert.equal((await f.call(peerPath,'DELETE',{expectedRevision:2},cookie)).status,200);
    const legacy='9'.repeat(32);f.shared.prepare('INSERT INTO works VALUES(?,?,?,?,?,?,?)').run(legacy,'old','legacy','공룡',html,html.length,Date.now());
    assert.equal((await f.call('/api/classroom/works/'+legacy,'PATCH',{title:'기존 글',author:'이름',expectedTitle:'legacy',expectedAuthor:'old'},cookie)).status,200);
    assert.equal(f.shared.prepare('SELECT html FROM works WHERE id=?').get(legacy).html,html);
    assert.equal((await f.call('/api/classroom/works/'+legacy,'DELETE',{expectedTitle:'기존 글',expectedAuthor:'이름'},cookie)).status,200);
  }finally{f.close()}
});

test('failed public sync reserves the slot; exact pending POST and PATCH recover',async()=>{
  const f=fixture();try{
    const b=f.browser();await b.session('222222');const normal=f.env.ARTWORK_DB;
    f.env.ARTWORK_DB={...normal,async batch(){throw Error('fixture sync unavailable')}};
    assert.equal((await b.post('222222',input())).status,503);assert.equal(count(f.db,'classroom_works'),1);assert.equal(count(f.db,'classroom_board_owners'),1);
    const state=await b.session('222222');assert.equal(state.body.registered,true);const id=state.body.item.id;
    assert.equal((await b.post('222222',input('d'))).status,403);
    f.env.ARTWORK_DB=normal;assert.equal((await b.post('222222',input())).status,200);assert.equal(count(f.shared,'works'),1);
    const path='/api/board/'+id+'?room=222222',update={title:'중단 수정',html:'<html>new</html>',editSecret:secret,expectedRevision:1};
    f.env.ARTWORK_DB={...normal,async batch(){throw Error('fixture sync unavailable')}};assert.equal((await b.call(path,'PATCH',update)).status,503);
    f.env.ARTWORK_DB=normal;const retry=await b.call(path,'PATCH',update);assert.equal(retry.status,200);assert.equal(retry.body.item.revision,2);
    assert.equal(f.shared.prepare('SELECT title FROM works WHERE id=?').get(id).title,update.title);assert.equal(count(f.db,'classroom_works'),1);
  }finally{f.close()}
});

test('rate rejection and transaction failure do not consume a posting slot',async()=>{
  const f=fixture();try{
    const insert=f.db.prepare('INSERT INTO classroom_works(id,room_code,author,title,lesson,html,bytes,created_at) VALUES(?,?,?,?,?,?,?,?)');
    for(let i=0;i<1000;i++)insert.run(i.toString(16).padStart(32,'0'),'333333','QA','fixture','공룡',html,html.length,Date.now());
    const b=f.browser();await b.session();assert.equal((await b.post('111111',input())).status,429);assert.equal(count(f.db,'classroom_board_owners'),0);
    f.db.prepare('UPDATE classroom_works SET created_at=?').run(Date.now()-120000);
    const normal=f.env.CLASSROOM_DB;f.env.CLASSROOM_DB={...normal,async batch(statements){return normal.batch([...statements,normal.prepare('INSERT INTO missing_fixture_table VALUES (1)')])}};
    assert.equal((await b.post('111111',input())).status,503);assert.equal(count(f.db,'classroom_board_owners'),0);assert.equal(count(f.db,'classroom_works'),1000);
    f.env.CLASSROOM_DB=normal;assert.equal((await b.post('111111',input())).status,201);assert.equal(count(f.db,'classroom_board_owners'),1);
  }finally{f.close()}
});

test('migration is additive and repeatable; preexisting orphan reservation only admits its original key',async()=>{
  const f=fixture();try{
    const legacy=f.seed();const before=f.db.prepare('SELECT * FROM classroom_works WHERE id=?').get(legacy);f.db.exec(singleSchema);f.db.exec(singleSchema);assert.deepEqual(f.db.prepare('SELECT * FROM classroom_works WHERE id=?').get(legacy),before);
    const b=f.browser();await b.session();const key='c'.repeat(32),id=sha(JSON.stringify([origin,'111111','editable-work',key])).slice(0,32),token=b.cookies.get('classroom_board_111111');
    f.db.prepare('INSERT INTO classroom_board_owners VALUES(?,?,?,?)').run('111111',sha(token),id,Date.now());
    assert.equal((await b.post('111111',input('d'))).status,403);assert.equal((await b.post('111111',input())).status,201);assert.equal(count(f.db,'classroom_works'),2);
    f.db.prepare('UPDATE classrooms SET deleted_at=? WHERE code=?').run(Date.now(),'111111');
    assert.equal((await b.session()).status,404);assert.equal((await b.post('111111',input())).status,404);assert.equal((await b.call('/api/board?room=111111')).status,404);
  }finally{f.close()}
});
