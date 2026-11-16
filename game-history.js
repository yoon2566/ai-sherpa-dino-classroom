let gameHistoryDatabase;
const gameHistoryQueues=new Map();
function gameHistoryScope(){return typeof lessonStorage==='undefined'?'legacy':lessonStorage.scope||'legacy'}
function openGameHistoryDatabase(){
  if(!gameHistoryDatabase)gameHistoryDatabase=new Promise((resolve,reject)=>{const request=indexedDB.open('dino-high-game-history',1);request.onupgradeneeded=()=>{const store=request.result.createObjectStore('games',{keyPath:'id'});store.createIndex('scope','scope')};request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error)});
  return gameHistoryDatabase;
}
async function gameHistoryList(scope=gameHistoryScope()){
  const db=await openGameHistoryDatabase();return new Promise((resolve,reject)=>{const request=db.transaction('games').objectStore('games').index('scope').getAll(scope);request.onsuccess=()=>resolve(request.result.sort((a,b)=>b.at-a.at));request.onerror=()=>reject(request.error)});
}
async function pruneGameHistoryRooms(){
  if(typeof classroomStorageCleanupKeys!=='function'||typeof location==='undefined'||location.pathname==='/feedback-test')return;
  const room=new URLSearchParams(location.search).get('room')||'';if(!/^[0-9]{6}$/.test(room))return;
  try{
    const db=await openGameHistoryDatabase(),records=await new Promise((resolve,reject)=>{const request=db.transaction('games').objectStore('games').getAll();request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error)});
    const extra=records.map(record=>record.scope+'game-history'),remove=new Set(classroomStorageCleanupKeys(localStorage,room,Date.now(),extra));
    const rooms=new Set([...remove].map(key=>key.slice(12,18)));
    for(const oldRoom of rooms)await classroomStorageDeleteIfIdle(oldRoom,async()=>{
      if(classroomProtectedRooms(localStorage,Date.now()).includes(oldRoom))return;
      for(const key of remove)if(key.slice(12,18)===oldRoom&&!key.endsWith(':game-history'))try{localStorage.removeItem(key)}catch{}
      const obsolete=records.filter(record=>record.scope.slice(12,18)===oldRoom&&remove.has(record.scope+'game-history'));
      if(obsolete.length)await new Promise((resolve,reject)=>{const tx=db.transaction('games','readwrite'),store=tx.objectStore('games');for(const record of obsolete)store.delete(record.id);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error)});
    });
  }catch{}
}
function recordGameVersion(html){
  if(!html||typeof indexedDB==='undefined')return;
  const scope=gameHistoryScope(),previous=gameHistoryQueues.get(scope)||Promise.resolve();
  const next=previous.catch(()=>{}).then(async()=>{
    // One readwrite transaction also serializes other tabs using this scope.
    const db=await openGameHistoryDatabase();await new Promise((resolve,reject)=>{const tx=db.transaction('games','readwrite'),store=tx.objectStore('games'),request=store.index('scope').getAll(scope);
      request.onsuccess=()=>{const list=request.result.sort((a,b)=>b.at-a.at);if(list[0]?.html===html)return;store.put({id:(typeof classroomRandomId==='function'?classroomRandomId():crypto.randomUUID()),scope,at:Math.max(Date.now(),(list[0]?.at||0)+1),html});for(const old of list.slice(2))store.delete(old.id)};
      tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);
    });if(typeof reportLessonStorage==='function')reportLessonStorage('game-history',true);await pruneGameHistoryRooms();
  }).catch(()=>{if(typeof reportLessonStorage==='function')reportLessonStorage('game-history',false)});
  gameHistoryQueues.set(scope,next);return next;
}
if(typeof indexedDB!=='undefined')void pruneGameHistoryRooms();
async function openSavedGameHistory(onRestore){
  const dialog=document.createElement('dialog');dialog.className='saved-game-dialog';dialog.setAttribute('aria-label','저장본 복원');const title=document.createElement('h2');title.textContent='저장본 복원';const note=document.createElement('p');note.textContent='이 브라우저에 저장한 최근 게임 3개예요. 다른 기기에서는 표시되지 않아요.';const list=document.createElement('div'),close=document.createElement('button');close.type='button';close.textContent='닫기';close.onclick=()=>dialog.close();dialog.addEventListener('close',()=>dialog.remove(),{once:true});dialog.append(title,note,list,close);document.body.append(dialog);dialog.showModal();
  try{await gameHistoryQueues.get(gameHistoryScope());const versions=await gameHistoryList();if(!versions.length){list.textContent='아직 저장본이 없어요.';return}for(const version of versions){const row=document.createElement('p'),button=document.createElement('button');button.type='button';button.textContent=new Date(version.at).toLocaleString('ko-KR')+' 저장본 복원';button.onclick=()=>{dialog.close();onRestore(version.html)};row.append(button);list.append(row)}}catch{list.textContent='저장본을 읽지 못했어요. 현재 게임은 그대로예요.'}
}
