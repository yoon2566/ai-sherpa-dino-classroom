const numericCode=code=>/^[0-9]{6}$/.test(code||'');
const legacyCode=code=>/^[A-Z0-9]{6}$/.test(code||'')&&!numericCode(code);
const tableMissing=error=>/no such table:\s*(?:main\.)?classroom_code_aliases/i.test(String(error?.message||error));

async function lookup(db,code){
  if(!db||!legacyCode(code))return null;
  try{
    const row=await db.prepare('SELECT new_code FROM classroom_code_aliases WHERE old_code=?1').bind(code).first();
    return numericCode(row?.new_code)?row.new_code:null;
  }catch(error){if(tableMissing(error))return null;throw error}
}

// Old bookmarked pages keep working. API calls retain their method/body and
// teacher cookie; the canonical room is resolved before authorization or lookup.
export async function canonicalClassroomRequest(request,env){
  const url=new URL(request.url);let changed=false;
  const match=/^(\/api\/classroom\/)([A-Z0-9]{6})(\/.*)?$/i.exec(url.pathname);
  if(match){
    const canonical=await lookup(env.CLASSROOM_DB,match[2].toUpperCase());
    if(canonical){url.pathname=match[1]+canonical+(match[3]||'');changed=true}
  }
  for(const key of ['room','teach']){
    if(url.searchParams.getAll(key).length!==1)continue;
    const code=(url.searchParams.get(key)||'').toUpperCase();
    const canonical=await lookup(env.CLASSROOM_DB,code);
    if(canonical){url.searchParams.set(key,canonical);changed=true}
  }
  if(!changed)return {request,redirect:null};
  if(!url.pathname.startsWith('/api/')&&['GET','HEAD'].includes(request.method)){
    return {request,redirect:new Response(null,{status:302,headers:{Location:url.href,'Cache-Control':'no-store'}})};
  }
  return {request:new Request(url,request),redirect:null};
}

export function classroomStorageMigrationScript(code,aliases){
  if(!numericCode(code))return '';
  const oldCodes=[...new Set(aliases)].filter(legacyCode);
  if(!oldCodes.length)return '';
  const data=JSON.stringify({code,oldCodes});
  // Run before lesson scripts restore their saved state. Do not remove old keys
  // or overwrite newer work. A marker prevents restoring deliberately reset work.
  return '<script data-classroom-code-migration>(function(){"use strict";const migration='+data+';for(const storeName of ["localStorage","sessionStorage"]){try{const store=window[storeName],target="sherpa-room-"+migration.code+":";for(const oldCode of migration.oldCodes){const source="sherpa-room-"+oldCode+":",marker=target+"code-migrated-from-"+oldCode;if(store.getItem(marker)==="1")continue;const keys=[];for(let i=0;i<store.length;i++){const key=store.key(i);if(key&&key.startsWith(source))keys.push(key)}for(const key of keys){const destination=target+key.slice(source.length);if(store.getItem(destination)===null){const value=store.getItem(key);if(value!==null)store.setItem(destination,value)}}store.setItem(marker,"1")}}catch{}}})();</script>';
}

export async function withClassroomAliasStorage(request,env,response){
  if(request.method!=='GET'||!response.ok||!(response.headers.get('Content-Type')||'').includes('text/html'))return response;
  const url=new URL(request.url),code=url.searchParams.get('room');
  if(!env.CLASSROOM_DB||url.searchParams.getAll('room').length!==1||!numericCode(code))return response;
  let rows;
  try{rows=(await env.CLASSROOM_DB.prepare('SELECT old_code FROM classroom_code_aliases WHERE new_code=?1 ORDER BY old_code').bind(code).all()).results}
  catch(error){if(tableMissing(error))return response;throw error}
  const script=classroomStorageMigrationScript(code,(rows||[]).map(row=>row.old_code));
  if(!script)return response;
  const html=await response.text(),headers=new Headers(response.headers);
  headers.delete('Content-Length');headers.delete('ETag');headers.set('Content-Type','text/html; charset=utf-8');headers.set('Cache-Control','no-store');
  const content=/<head(?:\s[^>]*)?>/i.test(html)?html.replace(/<head(?:\s[^>]*)?>/i,match=>match+script):script+html;
  return new Response(content,{status:response.status,statusText:response.statusText,headers});
}
