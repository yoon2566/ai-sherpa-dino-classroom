import assert from 'node:assert/strict';
import fs from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {handleBoard} from './board-api.mjs';
const sqlite=new DatabaseSync(':memory:');sqlite.exec(fs.readFileSync(new URL('board-schema.sql',import.meta.url),'utf8'));
const env={ARTWORK_DB:{prepare(sql){
  return {bind(...args){
    const statement=sqlite.prepare(sql);
    return {
      async all(){return {results:statement.all(...args)}},
      async first(){return statement.get(...args)||null},
      async run(){const meta=statement.run(...args);return {meta:{changes:Number(meta.changes)}}}
    };
  }};
}}};
const origin='https://board.example',html='<!doctype html><html lang="ko"><title>게임🐈</title><body><button>점프!</button></body></html>';
const request=(path='',method='GET',input,extra={})=>new Request(origin+'/api/board'+path,{method,headers:{Origin:origin,'Content-Type':'application/json',...extra},...(input!==undefined?{body:typeof input==='string'?input:JSON.stringify(input)}:{})});
const call=(...args)=>handleBoard(request(...args),env);
assert.equal((await handleBoard(request(),{})).status,503);
assert.equal((await call('','POST',{author:'가',title:'게임',html},{Origin:'https://elsewhere.example'})).status,403);
assert.equal((await call('','POST',{author:'가',title:'게임',html},{'Content-Type':'text/plain'})).status,415);
assert.equal((await call('','POST','{broken')).status,400);
assert.equal((await call('','POST',{author:' ',title:'게임',html})).status,400);
assert.equal((await call('','POST',{author:'가',title:'게임',html:'oops'})).status,400);
assert.equal((await call('','POST',{author:'가',title:'게임',html:'<html>'+('가'.repeat(510000))+'</html>'})).status,413);
assert.equal((await call('?cursor=bad')).status,400);
const input={author:'  선생님🐈  ',title:'<script>게임</script>',html};
const created=await call('','POST',input);assert.equal(created.status,201);const {item}=await created.json();assert.equal(item.author,'선생님🐈');assert.equal(item.bytes,Buffer.byteLength(html));
const duplicate=await call('','POST',input);assert.equal(duplicate.status,200);assert.equal((await duplicate.json()).duplicate,true);assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM works').get().n,1);
const details=await(await call('/'+item.id)).json();assert.equal(details.item.html,html);
const download=await call('/'+item.id+'/download');assert.equal(download.status,200);assert.match(download.headers.get('Content-Disposition'),/^attachment;/);assert.match(download.headers.get('Content-Security-Policy'),/sandbox/);assert.equal(Buffer.from(await download.arrayBuffer()).toString('utf8'),'\ufeff'+html);
sqlite.prepare('UPDATE works SET html=? WHERE id=?').run('\ufeff'+html,item.id);
const withBom=await call('/'+item.id+'/download');assert.equal(Buffer.from(await withBom.arrayBuffer()).toString('utf8'),'\ufeff'+html);
sqlite.prepare('UPDATE works SET html=? WHERE id=?').run(html,item.id);
for(let i=0;i<25;i++)assert.equal((await call('','POST',{author:'페이지 검사',title:'게임 '+i,html})).status,201);
const page1=await(await call()).json();assert.equal(page1.items.length,20);assert.ok(page1.nextCursor);assert.equal(Object.hasOwn(page1.items[0],'html'),false);
const page2=await(await call('?cursor='+page1.nextCursor)).json();assert.equal(page2.items.length,6);assert.equal(page2.nextCursor,null);assert.equal(new Set([...page1.items,...page2.items].map(work=>work.id)).size,26);
assert.equal((await call('/'+'0'.repeat(32))).status,404);assert.equal((await call('','DELETE')).status,405);
// Fill the current-minute count without adding requests or reading game bodies.
const insert=sqlite.prepare('INSERT INTO works VALUES (?, ?, ?, ?, ?, ?, ?)');for(let i=0;i<1000;i++)insert.run('rate-'+i,'rate','rate','test',html,Buffer.byteLength(html),Date.now());
assert.equal((await call('','POST',{author:'rate',title:'새 작품',html})).status,429);
const result={serverSqlite:true,sharedHtmlStored:true,unicodeRoundTrip:true,listExcludesHtml:true,keysetPagination:'20 + 6, no missing or duplicate items',duplicateSubmitSafe:true,downloadMatches:true,originAndInputValidation:true,oversizeRejected:true,rateLimit:true,aiCalls:0};
fs.writeFileSync(new URL('게시판_API_검증.json',import.meta.url),JSON.stringify(result,null,2));console.log(JSON.stringify(result));sqlite.close();
