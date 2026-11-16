// One-time, browser-local adoption. Legacy namespaces and history rows stay intact.
async function migrateNumberedLessonStorage(){
  const params=new URLSearchParams(location.search),room=params.get('room');
  if(location.pathname!=='/lesson'||!/^[0-9]{6}$/.test(room||''))return;
  const target='sherpa-room-'+room+':',marker=target+'number-storage-adopted-v1',pending=target+'number-storage-adoption-pending-v1';
  const adopt=async()=>{
    if(localStorage.getItem(marker))return;
    const values=new Map(),candidates=new Map();
    const legacyScope=key=>{const match=/^student-(?:[1-9]|1[0-9]|2[0-5])-[a-zA-Z0-9-]+:/.exec(key.slice(target.length));return key.startsWith(target)&&match?target+match[0]:null};
    const candidate=scope=>{if(!candidates.has(scope))candidates.set(scope,{scope,at:0,order:candidates.size});return candidates.get(scope)};
    const timestamp=value=>{const n=Number(value);return Number.isFinite(n)&&n>0&&n<=Date.now()+60000?n:0};
    for(let i=0;i<localStorage.length;i++){
      const key=localStorage.key(i);if(!key?.startsWith(target))continue;
      const value=localStorage.getItem(key);values.set(key,value);const scope=legacyScope(key);if(!scope)continue;
      const item=candidate(scope),suffix=key.slice(scope.length);let at=suffix==='lesson-save-at'?timestamp(value):0;
      try{const data=JSON.parse(value);at=Math.max(at,timestamp(data?.updatedAt),timestamp(data?.savedAt));const session=typeof data?.gameSession==='string'?parseInt(data.gameSession.split('-')[0],36):0;if(session>1577836800000)at=Math.max(at,timestamp(session))}catch{}
      item.at=Math.max(item.at,at);
    }
    let db=null;
    try{
      db=await new Promise((resolve)=>{
        let done=false;const finish=value=>{if(done){value?.close();return}done=true;clearTimeout(timer);resolve(value)},timer=setTimeout(()=>finish(null),3000);
        try{const request=indexedDB.open('dino-high-game-history',1);request.onupgradeneeded=()=>{const store=request.result.createObjectStore('games',{keyPath:'id'});store.createIndex('scope','scope')};request.onsuccess=()=>finish(request.result);request.onerror=()=>finish(null);request.onblocked=()=>finish(null)}catch{finish(null)}
      });
      const rows=db?await new Promise((resolve,reject)=>{const r=db.transaction('games').objectStore('games').getAll();r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)}):[];
      for(const row of rows){const scope=legacyScope(row.scope);if(scope===row.scope)candidate(scope).at=Math.max(candidate(scope).at,timestamp(row.at))}
      const unfinished=localStorage.getItem(pending);
      const existing=[...values.keys()].some(key=>!legacyScope(key)&&![marker,pending,target+'lesson-page:teacher'].includes(key)&&!key.startsWith(target+'code-migrated-from-'))||rows.some(row=>row.scope===target);
      if(existing&&!unfinished)return;
      const selected=(unfinished&&candidates.get(unfinished))||[...candidates.values()].sort((a,b)=>b.at-a.at||b.order-a.order)[0];
      if(!selected)return;
      localStorage.setItem(pending,selected.scope);
      const copyLocal=()=>{for(const [key,value] of values)if(key.startsWith(selected.scope)){const destination=target+key.slice(selected.scope.length);if(localStorage.getItem(destination)===null)localStorage.setItem(destination,value)}};
      if(db){
        // Recheck inside a readwrite transaction: another tab may already have saved.
        await new Promise((resolve,reject)=>{
          const tx=db.transaction('games','readwrite'),store=tx.objectStore('games'),read=store.index('scope').getAll(target);
          read.onsuccess=()=>{try{copyLocal();if(!read.result.length){const history=rows.filter(row=>row.scope===selected.scope).sort((a,b)=>b.at-a.at).slice(0,3);for(const row of history)store.put({...row,id:crypto.randomUUID(),scope:target})}}catch(error){tx.abort();reject(error)}};
          tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error||Error('adoption interrupted'));
        });
      }else copyLocal();
      // If IndexedDB was unavailable, retry its history adoption on a later visit.
      if(db){localStorage.setItem(marker,selected.scope);localStorage.removeItem(pending)}
    }finally{db?.close()}
  };
  if(navigator.locks)await navigator.locks.request('sherpa-number-storage-adoption:'+room,adopt);else await adopt();
}
