// Teacher-only student entry and survey QR. Its encoder is loaded from our own static assets.
const classroomQr=(()=>{
  const openButton=$('classroom-qr-open'),dialog=$('classroom-qr-dialog');
  const surveyButton=$('classroom-survey-qr-open');
  const surveyUrl='https://m.site.naver.com/2kanD';
  let activeButton=openButton;
  const image=$('classroom-qr-image'),status=$('classroom-qr-status');
  let encoderPromise,renderRequest=0;
  function loadEncoder(){
    if(typeof window.qrcode==='function')return Promise.resolve(window.qrcode);
    if(encoderPromise)return encoderPromise;
    encoderPromise=new Promise((resolve,reject)=>{
      const script=document.createElement('script');
      script.src='/vendor/qrcode-generator/qrcode.js';script.async=true;
      let timer;
      const failed=()=>{clearTimeout(timer);script.remove();encoderPromise=null;reject(Error('QR을 불러오지 못했어요. 닫은 뒤 다시 눌러 주세요.'))};
      script.onload=()=>{clearTimeout(timer);if(typeof window.qrcode==='function')resolve(window.qrcode);else failed()};
      script.onerror=failed;
      timer=setTimeout(failed,10000);
      document.head.append(script);
    });
    return encoderPromise;
  }
  function drawQr(encode,entryUrl,label){
    const qr=encode(0,'M');qr.addData(entryUrl,'Byte');qr.make();
    const modules=qr.getModuleCount(),quietZone=4,size=modules+quietZone*2;
    const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');
    svg.setAttribute('viewBox','0 0 '+size+' '+size);
    svg.setAttribute('xmlns',ns);svg.setAttribute('role','img');
    svg.setAttribute('aria-label',label);
    const background=document.createElementNS(ns,'rect');
    background.setAttribute('width',String(size));background.setAttribute('height',String(size));background.setAttribute('fill','#ffffff');
    const pixels=document.createElementNS(ns,'path');let path='';
    for(let row=0;row<modules;row++)for(let column=0;column<modules;column++)if(qr.isDark(row,column))path+='M'+(column+quietZone)+' '+(row+quietZone)+'h1v1h-1z';
    pixels.setAttribute('d',path);pixels.setAttribute('fill','#000000');
    svg.append(background,pixels);image.replaceChildren(svg);
  }
  async function open(survey=false){
    if(!classroom.room||!classroom.isTeacher||dialog.open)return;
    const request=++renderRequest;
    activeButton=survey?surveyButton:openButton;
    $('classroom-qr-title').textContent=survey?'만족도 조사':classroom.name||'공룡게임 수업';
    $('classroom-qr-code').textContent=survey?'카메라로 QR을 찍어 주세요':'코드 '+classroom.room;
    $('classroom-qr-code').classList.toggle('classroom-qr-survey-guide',survey);
    $('classroom-qr-help').hidden=survey;
    image.replaceChildren();image.setAttribute('aria-busy','true');
    status.textContent='QR을 준비하고 있어요.';status.hidden=false;
    dialog.showModal();activeButton.setAttribute('aria-expanded','true');
    dialog.setAttribute('tabindex','-1');dialog.focus({preventScroll:true});
    try{
      const encode=await loadEncoder();
      if(request!==renderRequest||!dialog.open||!classroom.isTeacher)return;
      const entryUrl=new URL('/lesson',location.origin);
      entryUrl.searchParams.set('room',classroom.room);
      drawQr(encode,survey?surveyUrl:entryUrl.href,survey?'만족도 조사 QR 코드':'수업 코드 '+classroom.room+' 학생 입장 QR 코드');status.hidden=true;
    }catch(error){if(request===renderRequest&&dialog.open){status.textContent=error.message;status.hidden=false}}
    finally{if(request===renderRequest)image.setAttribute('aria-busy','false')}
  }
  function close(){if(dialog.open)dialog.close()}
  openButton.addEventListener('click',()=>open());
  surveyButton.addEventListener('click',()=>open(true));
  $('classroom-qr-close').addEventListener('click',close);
  dialog.addEventListener('cancel',event=>event.preventDefault());
  dialog.addEventListener('keydown',event=>{if(event.key==='Escape'||event.key==='Enter'&&event.target!==$('classroom-qr-close'))event.preventDefault()});
  // Keep the lesson's page/game keyboard shortcuts out of the modal.
  for(const type of ['keydown','keyup','keypress'])dialog.addEventListener(type,event=>event.stopPropagation());
  dialog.addEventListener('close',()=>{
    renderRequest++;image.setAttribute('aria-busy','false');
    activeButton.setAttribute('aria-expanded','false');
    if(!activeButton.hidden)activeButton.focus({preventScroll:true});
  });
  return {update(){
    const allowed=Boolean(classroom.room&&classroom.isTeacher);
    openButton.hidden=!allowed;
    surveyButton.hidden=!allowed;
    if(!allowed)close();
  }};
})();
