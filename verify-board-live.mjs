import fs from 'node:fs';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
const base='https://ai-sherpa-lessons.yoon2566.workers.dev';
const request=(path,options={})=>fetch(base+path,{...options,signal:AbortSignal.timeout(45000)});
const sha=data=>createHash('sha256').update(data).digest('hex');
const html=fs.readFileSync(new URL('15쪽_뿅_게임.html',import.meta.url),'utf8');
const payload={author:'기능 점검',title:'공유 연결 확인 (점검 후 삭제)',html};
const result={checkedAt:new Date().toISOString(),base,aiCalls:0};
const health=await(await request('/api/health')).json();assert.equal(health.ok,true);assert.equal(health.aiConfigured,true);result.existingAiConfigured=true;
const created=await request('/api/board',{method:'POST',headers:{Origin:base,'Content-Type':'application/json'},body:JSON.stringify(payload)});
const data=await created.json();assert.ok(created.ok,JSON.stringify(data));result.testWorkId=data.item.id;
fs.writeFileSync(new URL('게시판_운영검증.json',import.meta.url),JSON.stringify(result,null,2));
const listing=await(await request('/api/board')).json();assert.ok(listing.items.some(work=>work.id===data.item.id));assert.ok(listing.items.every(work=>!Object.hasOwn(work,'html')));result.listExcludesHtml=true;
const detail=await(await request('/api/board/'+data.item.id)).json();assert.equal(detail.item.html,html);result.savedHtmlMatches=true;
const duplicate=await(await request('/api/board',{method:'POST',headers:{Origin:base,'Content-Type':'application/json'},body:JSON.stringify(payload)})).json();assert.equal(duplicate.item.id,data.item.id);assert.equal(duplicate.duplicate,true);result.duplicateSubmitSafe=true;
const download=await request('/api/board/'+data.item.id+'/download');assert.match(download.headers.get('Content-Disposition'),/^attachment;/);const downloaded=Buffer.from(await download.arrayBuffer());assert.equal(downloaded.subarray(3).toString('utf8'),html);result.downloadMatches=true;
for(const [url,file] of [['/','cloudflare/index.html'],['/board','cloudflare/board.html'],['/board.js','cloudflare/board.js']]){
  const response=await request(url);assert.equal(response.status,200);const remote=Buffer.from(await response.arrayBuffer()),local=fs.readFileSync(new URL(file,import.meta.url));assert.equal(sha(remote),sha(local));result[url]={bytes:remote.length,sha256:sha(remote)};
}
result.crossOriginBlocked=(await request('/api/board',{method:'POST',headers:{Origin:'https://other.example','Content-Type':'application/json'},body:JSON.stringify(payload)})).status===403;assert.ok(result.crossOriginBlocked);
fs.writeFileSync(new URL('게시판_운영검증.json',import.meta.url),JSON.stringify(result,null,2));console.log(JSON.stringify(result));
