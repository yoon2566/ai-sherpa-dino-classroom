function classroomRandomId(){
  if(typeof crypto.randomUUID==='function')return crypto.randomUUID();
  const bytes=crypto.getRandomValues(new Uint8Array(16));bytes[6]=(bytes[6]&15)|64;bytes[8]=(bytes[8]&63)|128;const hex=Array.from(bytes,v=>v.toString(16).padStart(2,'0')).join('');return hex.slice(0,8)+'-'+hex.slice(8,12)+'-'+hex.slice(12,16)+'-'+hex.slice(16,20)+'-'+hex.slice(20);
}
const classroomErrorReports=new Map();
function attachClassroomErrorReport(container,stage){
  if(!container||container.querySelector?.('[data-error-report]'))return;
  const codes={generate:'DH-GENERATE',runtime:'DH-RUNTIME',save:'DH-SAVE',publish:'DH-PUBLISH'},code=codes[stage];if(!code)return;
  const page=typeof index==='number'?index+1:1,key=stage+':'+page;
  let report=classroomErrorReports.get(key);if(!report){report={reportId:classroomRandomId(),sent:false,busy:false};classroomErrorReports.set(key,report)}
  const row=document.createElement('span');row.dataset.errorReport='true';row.className='classroom-error-report';
  const label=document.createElement('span');label.textContent='오류 코드 '+code+' · ';
  const send=document.createElement('button');send.type='button';send.textContent=report.sent?'보냈어요':'정환쌤에게 보내기';send.disabled=report.sent||report.busy;
  send.onclick=async()=>{
    if(report.sent||report.busy)return;report.busy=true;send.disabled=true;send.textContent='보내는 중…';
    const ua=navigator.userAgent,browser=/Edg\//.test(ua)?'edge':/Chrome\//.test(ua)?'chrome':/Firefox\//.test(ua)?'firefox':/Safari\//.test(ua)?'safari':'other';
    try{
      const response=await fetch('https://ai-lounge-flappy-lesson-20261025.yoon2566.workers.dev/api/error-report',{method:'POST',credentials:'omit',headers:{'Content-Type':'application/json'},body:JSON.stringify({version:1,game:'dino-high',code,stage,page,browser,viewport:innerWidth<600?'phone':innerWidth<1100?'tablet':'desktop',touch:navigator.maxTouchPoints>0,reportId:report.reportId}),signal:AbortSignal.timeout(10000)});
      if(!response.ok)throw Error('report-failed');report.sent=true;send.textContent='보냈어요';label.textContent='오류 코드 '+code+' · 알려 주셔서 고마워요. 원래 작업은 다시 시도할 수 있어요. ';
    }catch{send.textContent='전송 다시 시도';label.textContent='오류 코드 '+code+' · 전송하지 못했어요. ';}finally{report.busy=false;send.disabled=report.sent}
  };
  row.append(label,send);container.append(row);
}
