// Teacher-only student entry QR. Its encoder is loaded from our own static assets.
const classroomQr=(()=>{
  const openButton=$('classroom-qr-open'),dialog=$('classroom-qr-dialog');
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
  function drawQr(encode,entryUrl){
    const qr=encode(0,'M');qr.addData(entryUrl,'Byte');qr.make();
    const modules=qr.getModuleCount(),quietZone=4,size=modules+quietZone*2;
    const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');
    svg.setAttribute('viewBox','0 0 '+size+' '+size);
    svg.setAttribute('xmlns',ns);svg.setAttribute('role','img');
    svg.setAttribute('aria-label','수업 코드 '+classroom.room+' 학생 입장 QR 코드');
    const background=document.createElementNS(ns,'rect');
    background.setAttribute('width',String(size));background.setAttribute('height',String(size));background.setAttribute('fill','#ffffff');
    const pixels=document.createElementNS(ns,'path');let path='';
    for(let row=0;row<modules;row++)for(let column=0;column<modules;column++)if(qr.isDark(row,column))path+='M'+(column+quietZone)+' '+(row+quietZone)+'h1v1h-1z';
    pixels.setAttribute('d',path);pixels.setAttribute('fill','#000000');
    svg.append(background,pixels);image.replaceChildren(svg);
  }
  async function open(){
    if(!classroom.room||!classroom.isTeacher||dialog.open)return;
    const request=++renderRequest;
    $('classroom-qr-title').textContent=classroom.name||'공룡게임 수업';
    $('classroom-qr-code').textContent='코드 '+classroom.room;
    image.replaceChildren();image.setAttribute('aria-busy','true');
    status.textContent='QR을 준비하고 있어요.';status.hidden=false;
    dialog.showModal();openButton.setAttribute('aria-expanded','true');
    $('classroom-qr-close').focus({preventScroll:true});
    try{
      const encode=await loadEncoder();
      if(request!==renderRequest||!dialog.open||!classroom.isTeacher)return;
      const entryUrl=new URL('/lesson',location.origin);
      entryUrl.searchParams.set('room',classroom.room);
      drawQr(encode,entryUrl.href);status.hidden=true;
    }catch(error){if(request===renderRequest&&dialog.open){status.textContent=error.message;status.hidden=false}}
    finally{if(request===renderRequest)image.setAttribute('aria-busy','false')}
  }
  function close(){if(dialog.open)dialog.close()}
  openButton.addEventListener('click',open);
  $('classroom-qr-close').addEventListener('click',close);
  dialog.addEventListener('click',event=>{if(event.target===dialog)close()});
  // Keep the lesson's page/game keyboard shortcuts out of the modal.
  for(const type of ['keydown','keyup','keypress'])dialog.addEventListener(type,event=>event.stopPropagation());
  dialog.addEventListener('close',()=>{
    renderRequest++;image.setAttribute('aria-busy','false');
    openButton.setAttribute('aria-expanded','false');
    if(!openButton.hidden)openButton.focus({preventScroll:true});
  });
  return {update(){
    const allowed=Boolean(classroom.room&&classroom.isTeacher);
    openButton.hidden=!allowed;
    if(!allowed)close();
  }};
})();
