import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';
const root=import.meta.dirname,account=JSON.parse(fs.readFileSync(path.join(root,'wrangler.classroom.jsonc'),'utf8')).account_id;
const token=process.env['5_CLOUDFLARE_API_TOKEN'];if(!token)throw Error('Cloudflare token unavailable');
const statePath=path.join(root,'.classrooms-local','dino-board-merge-state.json');
const oldName='ai-sherpa-lessons',newName='ai-sherpa-dino-classroom';
const sourceIds=['4e553334-dc39-43c3-8a2a-efb92834c8c8','229a7b9d-3e99-4f0c-b1d7-1aa89041beae'];
const targetName='ai-sherpa-dino-artworks',columns=['id','author','title','lesson','html','bytes','created_at'];
const hash=value=>createHash('sha256').update(value).digest('hex');
const recordHash=record=>hash(JSON.stringify(columns.map(key=>record[key])));
const save=(file,value)=>fs.writeFileSync(file,JSON.stringify(value,null,2));
async function api(route,{method='GET',body}={}){
  const form=body instanceof FormData;
  const response=await fetch('https://api.cloudflare.com/client/v4'+route,{method,headers:{Authorization:'Bearer '+token,...(body&&!form?{'Content-Type':'application/json'}:{})},...(body?{body:form?body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(30000)});
  const data=await response.json();if(!response.ok||!data.success)throw Error('Cloudflare '+response.status+': '+JSON.stringify(data.errors));return data.result;
}
const dbRoute=id=>'/accounts/'+account+'/d1/database/'+id;
async function query(id,sql,params=[]){const result=await api(dbRoute(id)+'/query',{method:'POST',body:{sql,params}});assert.ok(result.every(item=>item.success));return result[0].results||[]}
const works=id=>query(id,'SELECT '+columns.join(',')+' FROM works ORDER BY created_at,id');
const settings=name=>api('/accounts/'+account+'/workers/scripts/'+name+'/settings');
async function source(name){const response=await fetch('https://api.cloudflare.com/client/v4/accounts/'+account+'/workers/scripts/'+name,{headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(30000)});assert.equal(response.status,200);const type=response.headers.get('Content-Type')||'';const bytes=Buffer.from(await response.arrayBuffer());const signatures={};if(type.includes('multipart/form-data')){const form=await new Response(bytes,{headers:{'Content-Type':type}}).formData();for(const [name,value]of form)if(!name.endsWith('.map'))signatures[name]=hash(typeof value==='string'?Buffer.from(value):Buffer.from(await value.arrayBuffer()))}else signatures.script=hash(bytes);return {signatures,bytes,type}}
async function copy(state){
  const rows=(await Promise.all(sourceIds.map(works))).flat(),unique=new Map();
  for(const row of rows){const prior=unique.get(row.id);if(prior)assert.equal(recordHash(prior),recordHash(row),'Conflicting existing artwork ID');else unique.set(row.id,row)}
  for(const row of unique.values())await query(state.databaseId,'INSERT OR IGNORE INTO works ('+columns.join(',')+') VALUES (?1,?2,?3,?4,?5,?6,?7)',columns.map(key=>String(row[key])));
  const target=new Map((await works(state.databaseId)).map(row=>[row.id,row]));for(const row of unique.values())assert.equal(recordHash(target.get(row.id)),recordHash(row),'Migrated artwork changed');
  state.expected=[...unique.values()].map(row=>({id:row.id,sha256:recordHash(row),htmlSha256:hash(row.html)}));save(statePath,state);return unique.size;
}
const phase=process.argv[2];
if(phase==='prepare'){
  assert.ok(!fs.existsSync(statePath),'Migration state already exists; use sync/verify');
  const folder=path.join(root,'.classrooms-local','board-merge-'+new Date().toISOString().replace(/[:.]/g,'-'));fs.mkdirSync(folder,{recursive:true});
  const state={folder,account,targetName,startedAt:new Date().toISOString(),sourceIds};
  const records=await Promise.all(sourceIds.map(works));records.forEach((rows,index)=>save(path.join(folder,'source-'+index+'-works.json'),rows));
  state.classrooms=await query(sourceIds[1],'SELECT * FROM classrooms ORDER BY code');
  state.settings={};state.modules={};for(const name of [oldName,newName]){state.settings[name]=await settings(name);const content=await source(name);fs.writeFileSync(path.join(folder,name+'.multipart'),content.bytes);state.modules[name]=content.signatures}
  const flappy=await fetch('https://ai-lounge-flappy-lesson-20261025.yoon2566.workers.dev/');state.flappyHomeSha256=hash(Buffer.from(await flappy.arrayBuffer()));
  save(path.join(folder,'before.json'),state);
  const databases=await api('/accounts/'+account+'/d1/database?per_page=100');let target=databases.find(db=>db.name===targetName);
  if(!target)target=await api('/accounts/'+account+'/d1/database',{method:'POST',body:{name:targetName,primary_location_hint:'apac'}});
  state.databaseId=target.uuid;assert.ok(state.databaseId);save(statePath,state);
  await query(state.databaseId,fs.readFileSync(path.join(root,'board-schema.sql'),'utf8'));
  const count=await copy(state);console.log(JSON.stringify({prepared:true,database:targetName,databaseId:state.databaseId,works:count,backup:folder}));
}else{
  const state=JSON.parse(fs.readFileSync(statePath,'utf8'));
  if(phase==='sync'){console.log(JSON.stringify({synced:await copy(state)}));}
  else if(phase==='attach-old'){
    await copy(state);const current=await settings(oldName);const bindings=current.bindings.map(binding=>binding.name==='ARTWORK_DB'?{name:'ARTWORK_DB',type:'d1',database_id:state.databaseId}:{name:binding.name,type:'inherit'});
    const form=new FormData();form.set('settings',new Blob([JSON.stringify({bindings,annotations:{'workers/message':'Shared Dino artwork database; preserve deployed code and other bindings'}})],{type:'application/json'}));
    if(current.bindings.find(b=>b.name==='ARTWORK_DB').id!==state.databaseId)await api('/accounts/'+account+'/workers/scripts/'+oldName+'/settings',{method:'PATCH',body:form});
    const after=await settings(oldName);assert.equal(after.bindings.find(b=>b.name==='ARTWORK_DB').id,state.databaseId);
    assert.deepEqual((await source(oldName)).signatures,state.modules[oldName],'Old Worker source changed');
    for(const binding of current.bindings.filter(b=>b.name!=='ARTWORK_DB'))assert.deepEqual(after.bindings.find(b=>b.name===binding.name),binding,'Unrelated old binding changed');
    console.log(JSON.stringify({oldBoardAttached:true,oldSourceUnchanged:true,otherBindingsPreserved:true}));
  }else if(phase==='verify'){
    await copy(state);const result={checkedAt:new Date().toISOString(),database:targetName,expectedWorks:state.expected.length};
    for(const name of [oldName,newName]){const s=await settings(name);assert.equal(s.bindings.find(b=>b.name==='ARTWORK_DB').id,state.databaseId)}
    const newer=await settings(newName);assert.ok(!newer.bindings.some(b=>b.type==='service'&&b.service===oldName));assert.ok(newer.bindings.some(b=>b.type==='secret_text'&&b.name==='SHERPA_OPENROUTER_KEY'));
    const fixtureIds=[];
    try{
      for(const [index,name]of [oldName,newName].entries()){
        const base='https://'+name+'.yoon2566.workers.dev';
        const response=await fetch(base+'/api/board',{method:'POST',headers:{Origin:base,'Content-Type':'application/json'},body:JSON.stringify({author:'익명',title:'[병합 검증] '+randomUUID(),html:'<!doctype html><html><body><button onclick="this.textContent=Number(this.textContent)+1">0</button></body></html>'}),signal:AbortSignal.timeout(15000)});assert.equal(response.status,201);const data=await response.json();fixtureIds.push(data.item.id);
        const other='https://'+[newName,oldName][index]+'.yoon2566.workers.dev';assert.equal((await fetch(other+'/api/board/'+data.item.id)).status,200);
      }result.bidirectionalWrites=true;
    }finally{for(const id of fixtureIds)await query(state.databaseId,'DELETE FROM works WHERE id=?1',[id]);}
    const rows=await works(state.databaseId);const perSite={};
    for(const name of [oldName,newName]){
      const base='https://'+name+'.yoon2566.workers.dev',ids=[];let cursor;
      do{const response=await fetch(base+'/api/board'+(cursor?'?cursor='+encodeURIComponent(cursor):''));assert.equal(response.status,200);const data=await response.json();ids.push(...data.items.map(row=>row.id));cursor=data.nextCursor}while(cursor);
      assert.deepEqual([...ids].sort(),rows.map(row=>row.id).sort());
      for(let start=0;start<rows.length;start+=8)await Promise.all(rows.slice(start,start+8).map(async row=>{const [r,d]=await Promise.all([fetch(base+'/api/board/'+row.id),fetch(base+'/api/board/'+row.id+'/download')]);assert.equal(r.status,200);assert.equal(d.status,200);const item=(await r.json()).item;assert.equal(recordHash(item),recordHash(row));assert.equal(hash(Buffer.from(await d.arrayBuffer())),hash(row.html.startsWith('\ufeff')?row.html:'\ufeff'+row.html));}));
      perSite[name]={works:ids.length,allMetadataHtmlAndDownloadsMatch:true};
    }
    assert.deepEqual(await query(sourceIds[1],'SELECT * FROM classrooms ORDER BY code'),state.classrooms,'Existing classrooms changed');
    const flappy=await fetch('https://ai-lounge-flappy-lesson-20261025.yoon2566.workers.dev/');assert.equal(hash(Buffer.from(await flappy.arrayBuffer())),state.flappyHomeSha256);
    assert.deepEqual((await source(oldName)).signatures,state.modules[oldName]);
    Object.assign(result,{perSite,fixturesRemoved:true,classroomsPreserved:true,flappyPreserved:true,noOldWorkerServiceDependency:true,ok:true});save(path.join(state.folder,'verification.json'),result);console.log(JSON.stringify(result));
  }else throw Error('Use prepare, sync, attach-old or verify');
}
