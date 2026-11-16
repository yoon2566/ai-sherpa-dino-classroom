const lessonSaveFailures=new Set();
function reportLessonStorage(key,ok){
  if(ok)lessonSaveFailures.delete(key);else lessonSaveFailures.add(key);
  if(typeof document==='undefined'||!document.body)return;
  let notice=document.getElementById('lesson-save-warning');
  if(!notice&&lessonSaveFailures.size){notice=document.createElement('div');notice.id='lesson-save-warning';notice.setAttribute('role','alert');notice.style.cssText='position:fixed;bottom:68px;left:12px;right:12px;z-index:1500;padding:12px;background:#fff1d6;border:1px solid #ba7b24;border-radius:8px;font:16px/1.5 sans-serif';document.body.append(notice)}
  if(notice){notice.hidden=!lessonSaveFailures.size;notice.textContent='이 컴퓨터에 저장하지 못했어요. 새로고침하지 말고 게시판에 올리거나 HTML을 내려받으세요.';if(lessonSaveFailures.size&&typeof attachClassroomErrorReport==='function')attachClassroomErrorReport(notice,'save')}
}
function createLessonStorage(storage,room='',sample=false){
  const prefix=(sample?'dino-local-feedback:':'')+(room?'sherpa-room-'+room.toUpperCase()+':':'');
  return {scope:prefix,getItem:key=>storage.getItem(prefix+key),setItem:(key,value)=>{try{storage.setItem(prefix+key,value);try{storage.setItem(prefix+'lesson-save-at',String(Date.now()))}catch{}reportLessonStorage(key,true)}catch(error){reportLessonStorage(key,false);throw error}},removeItem:key=>storage.removeItem(prefix+key)};
}
const lessonStorage=createLessonStorage(localStorage,new URLSearchParams(location.search).get('room')||'',location.pathname==='/feedback-test');
