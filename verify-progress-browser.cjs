const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'모두의AI라운지_HTML템플릿.html'),'utf8'),deck=JSON.parse(source.match(/<script id="deck-data" type="application\/json">([\s\S]*?)<\/script>/)[1]),quiz=deck.slides.find(slide=>slide.id==='game-sentences');
const initial='<html><head><title>진행 표시 검증</title></head><body>검증용 게임</body></html>';
const session='line-progress-qa-'+Date.now(),state={version:1,position:9,answered:10,mode:'game',sentences:quiz.questions.map(q=>q.sentence),prompt:'검증용 프롬프트',gameHtml:initial,gameSession:session};
const seed='<script>localStorage.setItem("sherpa-quiz-game-sentences",'+JSON.stringify(JSON.stringify(state)).replace(/</g,'\\u003c')+');</script>';
const page=source.replace('<script>',seed+'<script>');
const lines=['<!doctype html>','<html lang="ko">','<head>','<meta charset="utf-8">','<title>진행 표시 확인</title>','<style>body{font:24px sans-serif;padding:30px;background:#fffcf5}</style>','</head>','<body>','<h1>스트리밍 확인 완료</h1>',...Array.from({length:69},(_,i)=>'<!-- 검증용 코드 줄 '+(i+1)+' -->'),'</body>','</html>'];
const observed=[];
const server=http.createServer(async(req,res)=>{
 if(req.url==='/api/game'&&req.method==='POST'){
  for await(const _chunk of req){}
  res.writeHead(200,{'Content-Type':'text/event-stream; charset=utf-8','Cache-Control':'no-store'});res.flushHeaders();let position=0,timer;
  function send(){if(res.destroyed)return;const end=Math.min(position+20,lines.length),content=(position===0?'```html\n':'')+lines.slice(position,end).join('\n')+(end<lines.length?'\n':'\n```');res.write('data: '+JSON.stringify({choices:[{delta:{content}}]})+'\n\n');position=end;observed.push(position);if(position===lines.length){clearInterval(timer);res.end('data: '+JSON.stringify({choices:[{delta:{},finish_reason:'stop'}]})+'\n\ndata: [DONE]\n\n');fs.writeFileSync(path.join(__dirname,'실시간줄수_스트리밍검증.json'),JSON.stringify({simulatedStream:true,paidCalls:0,expectedLines:lines.length,observed},null,2));setTimeout(()=>server.close(),1500)}}
  const first=setTimeout(()=>{send();timer=setInterval(send,4000)},600);res.on('close',()=>{clearTimeout(first);clearInterval(timer)});return;
 }
 if(req.url==='/favicon.ico'){res.writeHead(204);res.end();return}
 if(req.url!=='/'){res.writeHead(404);res.end();return}
 res.writeHead(200,{'Content-Type':'text/html;charset=utf-8','Cache-Control':'no-store'});res.end(page);
});
server.listen(8878,'127.0.0.1',()=>console.log('Isolated stream QA: http://127.0.0.1:8878/ · '+lines.length+' lines · no AI calls'));
setTimeout(()=>server.close(),120000).unref();
