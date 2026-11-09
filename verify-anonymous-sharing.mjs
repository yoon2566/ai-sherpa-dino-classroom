import assert from 'node:assert/strict';
import fs from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {handleBoard} from './board-api.mjs';

const sqlite=new DatabaseSync(':memory:');
sqlite.exec(fs.readFileSync(new URL('board-schema.sql',import.meta.url),'utf8'));
const env={ARTWORK_DB:{prepare(sql){return {bind(...args){
  const statement=sqlite.prepare(sql);
  return {
    async all(){return {results:statement.all(...args)}},
    async first(){return statement.get(...args)||null},
    async run(){return {meta:{changes:Number(statement.run(...args).changes)}}}
  };
}}}}};
const origin='https://board.example';
const html='<!doctype html><html lang="ko"><title>공룡 점프</title><body><button>점프!</button></body></html>';
const call=(path='',method='GET',input,headers={})=>handleBoard(new Request(origin+'/api/board'+path,{
  method,headers:{Origin:origin,'Content-Type':'application/json',...headers},
  ...(input===undefined?{}:{body:JSON.stringify(input)})
}),env);

// An existing work must remain byte-for-byte intact, including its old author.
const legacyId='a'.repeat(32),legacyTime=Date.now()-120000;
sqlite.prepare('INSERT INTO works VALUES (?,?,?,?,?,?,?)').run(legacyId,'기존 작성자','기존 작품','공룡 게임 만들기',html,Buffer.byteLength(html),legacyTime);
const legacyBefore=sqlite.prepare('SELECT * FROM works WHERE id=?').get(legacyId);

assert.equal((await call('','POST',null)).status,400);
for(const title of ['', '  ', '가'.repeat(81), 123])assert.equal((await call('','POST',{title,html})).status,400);
assert.equal((await call('','POST',{title:'게임',html:'oops'})).status,400);
assert.equal((await call('','POST',{title:'게임',html:'<html>'+('가'.repeat(510000))+'</html>'})).status,413);
assert.equal((await call('','POST',{title:'게임',html},{Origin:'https://elsewhere.example'})).status,403);
assert.equal((await call('','POST',{title:'게임',html},{'Content-Type':'text/plain'})).status,415);

const payload={title:'  이름 없는 공룡🐈  ',html};
const created=await call('','POST',payload);assert.equal(created.status,201);
const {item}=await created.json();assert.equal(item.author,'익명');assert.equal(item.title,payload.title.trim());
assert.equal(item.bytes,Buffer.byteLength(html));
const stored=sqlite.prepare('SELECT * FROM works WHERE id=?').get(item.id);assert.equal(stored.author,'익명');
assert.equal(stored.html,html);

// Cached clients may still send author. It must never affect storage or deduplication.
for(const author of ['보내면 안 되는 이름', '', null, 123, {name:'이름'}, '가'.repeat(100)]){
  const response=await call('','POST',{...payload,author,nickname:'받지 않는 별명'});
  assert.equal(response.status,200);const data=await response.json();
  assert.equal(data.duplicate,true);assert.equal(data.item.id,item.id);assert.equal(data.item.author,'익명');
}
const staleCreated=await call('','POST',{title:'이전 클라이언트의 새 작품',html,author:'저장 금지 이름',nickname:'저장 금지 별명'});
assert.equal(staleCreated.status,201);
const staleItem=(await staleCreated.json()).item;
assert.equal(sqlite.prepare('SELECT author FROM works WHERE id=?').get(staleItem.id).author,'익명');

const detail=(await(await call('/'+item.id)).json()).item;
assert.equal(detail.author,'익명');assert.equal(detail.html,html);
const download=await call('/'+item.id+'/download');assert.equal(download.status,200);
assert.match(download.headers.get('Content-Disposition'),/^attachment;/);
assert.equal(Buffer.from(await download.arrayBuffer()).toString('utf8'),'\ufeff'+html);
for(let i=0;i<25;i++)assert.equal((await call('','POST',{title:'페이지 '+i,html})).status,201);
const page1=await(await call()).json(),page2=await(await call('?cursor='+page1.nextCursor)).json();
assert.equal(page1.items.length,20);assert.equal(page2.items.length,8);
assert.equal(new Set([...page1.items,...page2.items].map(work=>work.id)).size,28);
assert.ok([...page1.items,...page2.items].every(work=>!Object.hasOwn(work,'html')));
assert.deepEqual(sqlite.prepare('SELECT * FROM works WHERE id=?').get(legacyId),legacyBefore);
assert.equal((await(await call('/'+legacyId)).json()).item.author,'기존 작성자');

const lesson=fs.readFileSync(new URL('AI셰르파_수업16장.html',import.meta.url),'utf8');
for(const file of ['모두의AI라운지_HTML템플릿.html','cloudflare/index.html'])assert.equal(fs.readFileSync(new URL(file,import.meta.url),'utf8'),lesson);
assert.ok(lesson.includes('JSON.stringify({title:title.value.trim(),html})'));
assert.ok(!lesson.includes('이름 또는 닉네임'));
assert.ok(!lesson.includes("localStorage.setItem('sherpa-share-author'"));
assert.ok(!lesson.includes("localStorage.getItem('sherpa-share-author'"));
assert.ok(lesson.includes("localStorage.removeItem('sherpa-share-author')"));
console.log(JSON.stringify({anonymousCreate:true,clientNamesIgnored:true,duplicateIndependentOfNames:true,storedHtmlAndDownloadMatch:true,existingWorkUnchanged:true,titleValidation:true,pagination:true,generatedHtmlsMatch:true,aiCalls:0}));
sqlite.close();
