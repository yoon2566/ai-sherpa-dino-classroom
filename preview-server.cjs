const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const {Readable}=require('node:stream'),{pipeline}=require('node:stream/promises');
const target=path.join(__dirname,'모두의AI라운지_HTML템플릿.html');
const source=fs.readFileSync(target,'utf8'),deck=JSON.parse(source.match(/<script id="deck-data" type="application\/json">([\s\S]*?)<\/script>/)[1]);
const {createClassroomService}=require('./classroom-server.cjs');
const authFile=path.join(__dirname,'.classrooms-local','auth.json');
const classrooms=createClassroomService({slides:deck.slides.map(slide=>({id:slide.id,title:slide.title})),storeFile:path.join(__dirname,'.classrooms-local','rooms.json'),passwordHash:fs.existsSync(authFile)?JSON.parse(fs.readFileSync(authFile,'utf8')):null});
const port=Number(process.env.PORT||8876);
function feedbackTestPage(url){
  const source=fs.readFileSync(target,'utf8');
  const quiz=deck.slides.find(slide=>slide.id==='game-sentences');
  const sample={version:1,position:quiz.questions.length-1,answered:quiz.questions.length,mode:'game',sentences:quiz.questions.map(q=>q.sentence),prompt:'로컬 UI 확인용 예제입니다.',gameHtml:deck.assets.gameDocument,gameSession:'local-feedback-sample'};
  const room=url.searchParams.get('room')?.toUpperCase(),prefix='dino-local-feedback:'+(room?'sherpa-room-'+room+':':'');
  const seed='<script>localStorage.setItem('+JSON.stringify(prefix+'sherpa-quiz-game-sentences')+','+JSON.stringify(JSON.stringify(sample)).replace(/</g,'\\u003c')+');</script>';
  return source.replace('<script>',seed+'<script>').replace('renderRoute();','renderRoute();go('+deck.slides.findIndex(slide=>slide.id==='game-feedback')+');').replace('<body>','<body><div style="position:fixed;bottom:6px;right:14px;z-index:6;font:12px sans-serif;color:#8e390c">로컬 예제 · 실제 AI 생성 아님</div>');
}
(async()=>{
const {handleGame,json,REQUESTS_PER_MINUTE,MAX_REQUEST_BYTES}=await import('./ai-gateway.mjs');let minute=-1,count=0;
const {handlePrompt}=await import('./prompt-gateway.mjs');
http.createServer(async(req,res)=>{
  try{
    const url=new URL(req.url,'http://'+req.headers.host);
    if(await classrooms.handle(req,res,url))return;
    if(url.pathname==='/api/health'&&['GET','HEAD'].includes(req.method)){res.writeHead(200,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify({ok:true,localOnly:true,classroom:true,portal:true,aiConfigured:Boolean(process.env.SHERPA_OPENROUTER_KEY)}));return}
    if(['/api/game','/api/prompt'].includes(url.pathname)){
      const controller=new AbortController();res.on('close',()=>{if(!res.writableEnded)controller.abort()});
      let size=0;const chunks=[];for await(const chunk of req){size+=chunk.length;if(size>MAX_REQUEST_BYTES){res.writeHead(413,{'Content-Type':'application/json'});res.end(JSON.stringify({error:'게임 코드가 너무 큽니다.'}));return}chunks.push(chunk)}
      const request=new Request('http://'+req.headers.host+req.url,{method:req.method,headers:req.headers,...(!['GET','HEAD'].includes(req.method)?{body:Buffer.concat(chunks)}:{}),signal:controller.signal});
      const response=await (url.pathname==='/api/prompt'?handlePrompt:handleGame)(request,{apiKey:process.env.SHERPA_OPENROUTER_KEY,checkRate:async()=>{const current=Math.floor(Date.now()/60000);if(current!==minute){minute=current;count=0}if(count>=REQUESTS_PER_MINUTE)return json({error:'요청이 많습니다. 잠시 후 다시 시도해 주세요.'},429);count++;return null}});
      res.writeHead(response.status,Object.fromEntries(response.headers));res.flushHeaders();if(response.body)await pipeline(Readable.fromWeb(response.body),res);else res.end();return;
    }
    if(url.pathname==='/favicon.ico'){res.writeHead(204);res.end();return}
    if(url.pathname==='/teacher'){res.writeHead(302,{Location:'/classes'});res.end();return}
    if(url.pathname==='/classroom-controller.js'){res.writeHead(200,{'Content-Type':'text/javascript;charset=utf-8','Cache-Control':'no-store'});fs.createReadStream(path.join(__dirname,'classroom-controller.js')).pipe(res);return}
    if(url.pathname==='/feedback-test'){res.writeHead(200,{'Content-Type':'text/html;charset=utf-8','Cache-Control':'no-store'});res.end(feedbackTestPage(url));return}
    const staticFiles={'/lounge-portal.css':['lounge-portal.css','text/css'],'/lounge-portal.js':['lounge-portal.js','text/javascript'],'/assets/cover-art.png':['assets/cover-art.png','image/png']};
    if(staticFiles[url.pathname]){const [file,type]=staticFiles[url.pathname];res.writeHead(200,{'Content-Type':type+'; charset=utf-8','Cache-Control':'no-store'});fs.createReadStream(path.join(__dirname,file)).pipe(res);return}
    if(['/','/index.html','/classes'].includes(url.pathname)){
      if(url.searchParams.has('room')){res.writeHead(302,{Location:'/lesson'+url.search});res.end();return}
      res.writeHead(200,{'Content-Type':'text/html;charset=utf-8','Cache-Control':'no-store'});fs.createReadStream(path.join(__dirname,'lounge-portal.html')).pipe(res);return;
    }
    if(url.pathname!=='/lesson'){res.writeHead(404);res.end('Not found');return}
    res.writeHead(200,{'Content-Type':'text/html;charset=utf-8','Cache-Control':'no-store'});fs.createReadStream(target).pipe(res);
  }catch{if(!res.headersSent){res.writeHead(500,{'Content-Type':'application/json'});res.end(JSON.stringify({error:'연결을 확인한 뒤 다시 시도해 주세요.'}))}else res.destroy()}
}).listen(port,'127.0.0.1',()=>console.log('Local: http://127.0.0.1:'+port+'/ · Teacher: http://127.0.0.1:'+port+'/teacher · AI configured: '+Boolean(process.env.SHERPA_OPENROUTER_KEY)));
})();
