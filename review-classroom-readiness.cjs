const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const base='https://ai-sherpa-lessons.yoon2566.workers.dev',account='82356ad65ade9e0a481f823ca538d437';
const report={checkedAt:new Date().toISOString(),scope:'Read-only review; 50 health checks and 50 HEAD requests, no AI generation calls',aiCalls:0};
const stats=rows=>{const t=rows.map(r=>r.ms).sort((a,b)=>a-b);return {requests:rows.length,statusCounts:rows.reduce((a,r)=>(a[r.status]=(a[r.status]||0)+1,a),{}),medianMs:t[Math.ceil(t.length*.5)-1],p95Ms:t[Math.ceil(t.length*.95)-1],maxMs:t.at(-1)}};
async function check(url,method='GET'){const started=performance.now();try{const r=await fetch(url,{method,signal:AbortSignal.timeout(20000)});if(r.body)await r.body.cancel();return {status:r.status,ms:Math.round(performance.now()-started)}}catch(e){return {status:'error',ms:Math.round(performance.now()-started),error:e.name}}}
async function inspect(){
 const r=await fetch(base+'/?review=class50-20261024'),data=Buffer.from(await r.arrayBuffer()),local=fs.readFileSync(path.join(__dirname,'cloudflare/index.html'));
 const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
 report.site={status:r.status,htmlBytes:data.length,contentEncoding:r.headers.get('content-encoding'),encodedContentLength:r.headers.get('content-length'),deployedHtmlMatchesLocal:sha(data)===sha(local)};
 report.health=await (await fetch(base+'/api/health')).json();
 report.healthWave50=stats(await Promise.all(Array.from({length:50},()=>check(base+'/api/health'))));
 report.headWave50=stats(await Promise.all(Array.from({length:50},()=>check(base+'/','HEAD'))));
 report.awsPublic=await check('https://moduco.space/');
 report.awsLinkHealth=await check('https://moduco.space/api/link-health');
 if(process.env.SH_REVIEW_KEY){
  const headers={Authorization:'Bearer '+process.env.SH_REVIEW_KEY};
  const kr=await fetch('https://openrouter.ai/api/v1/key',{headers}),k=(await kr.json()).data;
  report.openrouterKey={status:kr.status,limit:k?.limit,limitRemaining:k?.limit_remaining,limitReset:k?.limit_reset,usageToday:k?.usage_daily,isFreeTier:k?.is_free_tier,budgets:k?.budgets?.map(b=>({scope:b.scope,remaining:b.remaining_usd,resetInterval:b.reset_interval})),effectiveBudget:k?.effective_budget?{scope:k.effective_budget.scope,remaining:k.effective_budget.remaining_usd}:null};
  const cr=await fetch('https://openrouter.ai/api/v1/credits',{headers}),c=(await cr.json()).data;
  report.openrouterBalance={status:cr.status,totalCredits:c?.total_credits,totalUsage:c?.total_usage,remaining:c?c.total_credits-c.total_usage:null};
 }
 if(process.env.CF_REVIEW_TOKEN){
  const headers={Authorization:'Bearer '+process.env.CF_REVIEW_TOKEN};
  const sr=await fetch('https://api.cloudflare.com/client/v4/accounts/'+account+'/workers/scripts/ai-sherpa-lessons',{headers});
  const source=await sr.text();
  report.deployedWorker={status:sr.status,requestsPerMinute:Number(source.match(/REQUESTS_PER_MINUTE\s*=\s*([0-9.e+]+)/)?.[1]),modelHaiku55:source.includes('anthropic/claude-haiku-5.5'),effortHigh:/EFFORT\s*=\s*["']high/.test(source),maxTokens128000:/max_tokens:\s*(?:128000|128e3)/.test(source),reasoningDisabled:/enabled:\s*false/.test(source),streamsUpstreamDirectly:source.includes('new Response(response.body')};
 }
 fs.writeFileSync(path.join(__dirname,'수업50명_읽기전용점검_20261024.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report));
}
inspect().catch(e=>{console.error(e.message);process.exitCode=1});
