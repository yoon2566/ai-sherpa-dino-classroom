// Patch the two LIVE lesson artifacts, preserving each site's unrelated features.
// Usage: node build-runner-release.cjs <read-only-snapshot/before>
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const root=__dirname,before=path.resolve(process.argv[2]||'');
assert.ok(process.argv[2],'Provide the verified before snapshot directory');
const baseline=JSON.parse(fs.readFileSync(path.join(before,'manifest.json'),'utf8'));
const sha=value=>crypto.createHash('sha256').update(value).digest('hex');
const game=require('./build-game.cjs')(),refresh=fs.readFileSync(path.join(root,'runner-lesson-refresh.js'),'utf8');
const {updateDeck}=require('./runner-lesson-content.cjs');
const dataTag=/<script id="deck-data" type="application\/json">([\s\S]*?)<\/script>/;
const gameRefresh='if(embedded.assets.gameDocument)deck.assets.gameDocument=embedded.assets.gameDocument;';
const oldFrameTitle='직접 하는 크롬 공룡 게임',newFrameTitle='직접 하는 트리케라톱스 질주 게임';
const output=path.join(root,'.runner-release');fs.mkdirSync(output,{recursive:true});
const report={createdAt:new Date().toISOString(),before,gameSha256:sha(game),gameBytes:Buffer.byteLength(game),sites:[]};
for(const site of baseline.sites){
  const name=site.name,prior=path.join(before,name),target=path.join(output,name);
  fs.mkdirSync(target,{recursive:true});
  fs.cpSync(path.join(prior,'assets'),path.join(target,'assets'),{recursive:true});
  fs.cpSync(path.join(prior,'worker','modules'),path.join(target,'modules'),{recursive:true});
  const lesson=name==='ai-sherpa-lessons'?'index.html':'lesson.html';
  const original=fs.readFileSync(path.join(prior,'assets',lesson),'utf8');
  const originalRecord=site.assets.records.find(asset=>asset.file===lesson);assert.equal(sha(original),originalRecord.sha256);
  const matched=original.match(dataTag);assert.ok(matched,'Missing lesson data');
  const deck=updateDeck(JSON.parse(matched[1]),game);
  assert.equal(original.split(gameRefresh).length,2,'Unexpected game refresh location');
  assert.equal(original.split(oldFrameTitle).length,2,'Unexpected original game frame title');
  let updated=original.replace(dataTag,()=>'<script id="deck-data" type="application/json">'+JSON.stringify(deck).replace(/</g,'\\u003c')+'</script>');
  updated=updated.replace(gameRefresh,()=>gameRefresh+'\n'+refresh).replace(oldFrameTitle,newFrameTitle);
  // Everything outside deck content, the narrow saved-default migration and the iframe title stays byte identical.
  assert.equal(updated.replace(dataTag,'DECK').replace(gameRefresh+'\n'+refresh,gameRefresh).replace(newFrameTitle,oldFrameTitle),original.replace(dataTag,'DECK'));
  new Function(updated.match(/<script>([\s\S]*?)<\/script>/)[1]);
  fs.writeFileSync(path.join(target,'assets',lesson),updated);
  const config=JSON.parse(fs.readFileSync(site.configFile,'utf8'));
  config.main='./modules/'+site.worker.mainModule;config.no_bundle=true;
  config.assets={...config.assets,directory:'./assets'};
  if(site.worker.modules.some(module=>module.sourceMap))config.upload_source_maps=true;
  fs.writeFileSync(path.join(target,'wrangler.json'),JSON.stringify(config,null,2));
  for(const record of site.assets.records)if(record.file!==lesson)assert.equal(sha(fs.readFileSync(path.join(target,'assets',record.file))),record.sha256,'Unrelated static asset changed');
  for(const module of site.worker.modules)assert.equal(sha(fs.readFileSync(path.join(target,'modules',module.name))),module.sha256,'Server module changed');
  report.sites.push({name,lesson,bytes:Buffer.byteLength(updated),sha256:sha(updated),config:path.join(target,'wrangler.json'),serverModulesUnchanged:true,unrelatedAssetsUnchanged:true,unrelatedLessonRuntimeUnchanged:true});
}
fs.writeFileSync(path.join(output,'manifest.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));
