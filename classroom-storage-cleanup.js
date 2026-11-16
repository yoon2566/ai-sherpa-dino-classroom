// 코드 이전으로 연결된 수업은 한 묶음으로 보존하고, 오래된 수업의 큰 자료만 정리한다.
function planClassroomStorageCleanup(keys,visits,currentCode,protectedRooms=[]){
  if(!/^[0-9]{6}$/.test(currentCode))return [];
  const parent=new Map(),large=[],groups=new Map(),compare=(a,b)=>a<b?-1:a>b?1:0;
  function find(code){if(!parent.has(code))parent.set(code,code);let root=code;while(parent.get(root)!==root)root=parent.get(root);while(parent.get(code)!==code){const next=parent.get(code);parent.set(code,root);code=next}return root}
  function join(a,b){a=find(a);b=find(b);if(a!==b)parent.set(compare(a,b)<0?b:a,compare(a,b)<0?a:b)}
  find(currentCode);
  for(const key of keys){const match=/^sherpa-room-([A-Z0-9]{6}):(.+)$/.exec(key);if(!match)continue;const [,code,rawSuffix]=match,suffix=rawSuffix.replace(/^student-(?:[1-9]|1[0-9]|2[0-5])-[a-zA-Z0-9-]+:/,'');find(code);const old=/^code-migrated-from-([A-Z0-9]{6})$/.exec(rawSuffix);if(old)join(code,old[1]);if(suffix==='sherpa-quiz-game-sentences'||suffix.startsWith('sherpa-feedback-')||suffix==='vibe-lesson-intro-three-pages-20261023'||suffix==='game-history')large.push({key,code})}
  for(const code of parent.keys()){const root=find(code),time=visits?.[code],group=groups.get(root)||{root,time:0,large:false};group.time=Math.max(group.time,typeof time==='number'&&Number.isFinite(time)?time:0);groups.set(root,group)}
  for(const item of large)groups.get(find(item.code)).large=true;
  const current=find(currentCode),recent=[...groups.values()].filter(group=>group.large&&group.root!==current).sort((a,b)=>b.time-a.time||compare(a.root,b.root)).slice(0,2),keep=new Set([current,...recent.map(group=>group.root)]);
  for(const code of protectedRooms)if(/^[A-Z0-9]{6}$/.test(code))keep.add(find(code));
  return large.filter(item=>!keep.has(find(item.code))).map(item=>item.key);
}
function classroomProtectedRooms(storage,now){
  // Chrome holds real page-lifetime locks. Leases are only the conservative
  // fallback for browsers without Web Locks, so closed Chrome tabs do not linger.
  if(typeof navigator!=='undefined'&&navigator.locks)return [];
  const rooms=[];for(let i=0;i<storage.length;i++){const key=storage.key(i);if(!key?.startsWith('sherpa-active-room:'))continue;try{const lease=JSON.parse(storage.getItem(key));if(/^[0-9]{6}$/.test(lease?.room)&&lease.expiresAt>now)rooms.push(lease.room)}catch{}}
  return rooms;
}
function startClassroomStorageLease(storage,room){
  if(!/^[0-9]{6}$/.test(room)||typeof window==='undefined')return;
  try{
    const id=Array.from(crypto.getRandomValues(new Uint8Array(16)),x=>x.toString(16).padStart(2,'0')).join(''),key='sherpa-active-room:'+id;
    const renew=()=>{try{storage.setItem(key,JSON.stringify({room,expiresAt:Date.now()+24*60*60*1000}))}catch{}};renew();
    let release;const lock=()=>{if(navigator.locks&&!release)navigator.locks.request('sherpa-active-room:'+room,{mode:'shared'},()=>new Promise(resolve=>{release=()=>{release=null;resolve()}})).catch(()=>{})};lock();
    setInterval(renew,60000);window.addEventListener('pageshow',()=>{renew();lock()});window.addEventListener('focus',renew);document.addEventListener('visibilitychange',renew);
    window.addEventListener('pagehide',event=>{if(!event.persisted){try{storage.removeItem(key)}catch{}release?.()}});
  }catch{}
}
async function classroomStorageDeleteIfIdle(room,remove){
  // Web Locks remain held while another Chrome tab is suspended, and release on close.
  if(typeof navigator!=='undefined'&&navigator.locks)return navigator.locks.request('sherpa-active-room:'+room,{ifAvailable:true},lock=>lock?remove():undefined);
  return remove();
}
function classroomStorageCleanupKeys(storage,room,now,extraKeys=[]){
  let visits={};try{visits=JSON.parse(storage.getItem('sherpa-room-visits-v1'))||{}}catch{}
  const keys=[];for(let i=0;i<storage.length;i++){const key=storage.key(i);if(typeof key==='string')keys.push(key)}
  return planClassroomStorageCleanup([...keys,...extraKeys],visits,room,classroomProtectedRooms(storage,now));
}
function runClassroomStorageCleanup(storage,room,now){
  try{
    const currentCode=room.toUpperCase();if(!/^[0-9]{6}$/.test(currentCode))return;
    let visits={};try{const saved=JSON.parse(storage.getItem('sherpa-room-visits-v1'));if(saved&&typeof saved==='object'&&!Array.isArray(saved)&&Object.entries(saved).every(([code,time])=>/^[A-Z0-9]{6}$/.test(code)&&typeof time==='number'&&Number.isFinite(time)&&time>=0))visits=saved}catch{}
    visits[currentCode]=now;visits=Object.fromEntries(Object.entries(visits).sort(([a,at],[b,bt])=>bt-at||(a<b?-1:a>b?1:0)).slice(0,30));
    try{storage.setItem('sherpa-room-visits-v1',JSON.stringify(visits))}catch{}
    const keys=[];for(let i=0;i<storage.length;i++){const key=storage.key(i);if(typeof key==='string')keys.push(key)}
    for(const key of keys)if(key.startsWith('sherpa-active-room:'))try{const lease=JSON.parse(storage.getItem(key));if(Number.isFinite(lease?.expiresAt)&&lease.expiresAt<now)storage.removeItem(key)}catch{}
    for(const key of planClassroomStorageCleanup(keys,visits,currentCode,classroomProtectedRooms(storage,now))){
      const remove=()=>{try{if(!classroomProtectedRooms(storage,Date.now()).includes(key.slice(12,18)))storage.removeItem(key)}catch{}};
      if(typeof navigator!=='undefined'&&navigator.locks)void classroomStorageDeleteIfIdle(key.slice(12,18),remove);else remove();
    }
  }catch{}
}
if(typeof module!=='undefined')module.exports={planClassroomStorageCleanup,runClassroomStorageCleanup,classroomStorageCleanupKeys,classroomProtectedRooms};
