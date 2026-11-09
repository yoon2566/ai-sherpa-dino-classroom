const fs=require('node:fs'),path=require('node:path');const qa=path.join(__dirname,'.board-qa');fs.mkdirSync(path.join(qa,'assets'),{recursive:true});
const fixture=fs.readFileSync(path.join(__dirname,'15쪽_뿅_게임.html'),'utf8');
const source=fs.readFileSync(path.join(__dirname,'cloudflare/index.html'),'utf8');
const seed=`quizStates.set('game-sentences',{...freshQuizState(),gameHtml:${JSON.stringify(fixture).replace(/</g,'\\u003c')},gameSession:'board-qa'});`;
fs.writeFileSync(path.join(qa,'assets/index.html'),source.replace('renderRoute();',seed+'renderRoute();'));
for(const file of ['board.html','board.js'])fs.copyFileSync(path.join(__dirname,file),path.join(qa,'assets',file));
const config=JSON.parse(fs.readFileSync(path.join(__dirname,'wrangler.json'),'utf8'));config.name+='-qa';config.compatibility_date='2026-10-19';config.main='../cloudflare-worker.mjs';config.assets.directory='./assets';fs.writeFileSync(path.join(qa,'wrangler.json'),JSON.stringify(config,null,2));
console.log(JSON.stringify({qaAssets:qa,fixtureBytes:Buffer.byteLength(fixture),productionFilesSeeded:false}));
