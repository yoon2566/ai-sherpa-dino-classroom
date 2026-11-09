const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'lounge-portal.js'),'utf8');
const tag=fs.readFileSync(path.join(__dirname,'lounge-portal.html'),'utf8').match(/<input id="join-code"[^>]*>/)[0];
assert.match(tag,/maxlength="6"/);assert.match(tag,/pattern="\[A-Z0-9\]\{6\}"/);
function fixture(){
 const elements=new Map(),calls=[];
 const element=id=>{if(!elements.has(id))elements.set(id,{value:'',textContent:'',selectionStart:0,selectionEnd:0,dataset:{},listeners:{},classList:{toggle(){}},addEventListener(n,f){this.listeners[n]=f},closest(){return null},querySelectorAll(){return []},setSelectionRange(a,b){this.selectionStart=a;this.selectionEnd=b},setRangeText(s,a,b){this.value=this.value.slice(0,a)+s+this.value.slice(b);this.setSelectionRange(a+s.length,a+s.length)}});return elements.get(id)};
 const location={pathname:'/',search:'',href:'https://fixture.test/'};
 vm.runInNewContext(source,{URLSearchParams,AbortSignal,location,document:{getElementById:element,querySelectorAll(){return []},addEventListener(){}},window:{addEventListener(){}},fetch:async(url)=>{calls.push(url);if(url.endsWith('/config'))return {ok:true,json:async()=>({authenticated:false})};if(url.endsWith('/ABC123'))return {ok:true,json:async()=>({code:'ABC123'})};return {ok:false,status:404,json:async()=>({error:'없는 기능입니다.'})}}});
 const input=element('join-code');
 return {element,input,calls,location,set(v,a=v.length,b=a){input.value=v;input.setSelectionRange(a,b)},type(){input.listeners.input({isComposing:false})},paste(text){let prevented=false;input.listeners.paste({clipboardData:{getData:()=>text},preventDefault(){prevented=true}});assert.equal(prevented,true)},send:()=>element('join-form').onsubmit({preventDefault(){},currentTarget:element('join-form')})};
}
(async()=>{
 let cases=0;
 for(const [input,want] of [['abcxyz','ABCXYZ'],['ghijkl','GHIJKL'],['uvwxyz','UVWXYZ'],['0123456789','012345'],['abc123456','ABC123'],['한글',''],['ㅁㅠㅊ',''],['a한b글12','AB12'],['ＡｂＣ１２３','ABC123'],['a-b!12','AB12']]){const f=fixture();f.set(input);f.type();assert.equal(f.input.value,want);cases++}
 for(const text of ['abc123',' abc123 ','ＡＢＣ１２３','AB\u200bC123','ABC\r\n123','ABC123789']){const f=fixture();f.paste(text);assert.equal(f.input.value,'ABC123');cases++}
 for(const [value,start,end,text,want,caret] of [['AAAAAA',0,6,'b7c0a4','B7C0A4',6],['ABC123',6,6,'ZZZ','ABC123',6],['ABC123',1,4,'xyz','AXYZ23',4],['AB',1,1,'cdefgh','ACDEFB',5]]){const f=fixture();f.set(value,start,end);f.paste(text);assert.equal(f.input.value,want);assert.equal(f.input.selectionStart,caret);cases++}
 const ime=fixture();ime.input.listeners.compositionstart();ime.set('한');ime.input.listeners.input({isComposing:true});assert.equal(ime.input.value,'한');ime.input.listeners.compositionend();assert.equal(ime.input.value,'');ime.paste('abc123');assert.equal(ime.input.value,'ABC123');cases++;
 const valid=fixture();valid.paste('abc123');await valid.send();assert.equal(valid.location.href,'/lesson?room=ABC123');cases++;
 const missing=fixture();missing.paste('xyz789');await missing.send();assert.match(missing.element('join-error').textContent,/수업을 찾지/);assert.equal(missing.input.value,'XYZ789');missing.set('',0,0);missing.paste('abc123');await missing.send();assert.equal(missing.location.href,'/lesson?room=ABC123');cases++;
 const short=fixture();short.paste('ab12');await short.send();assert.match(short.element('join-error').textContent,/6자리/);assert.equal(short.calls.length,1);cases++;
 console.log(JSON.stringify({ok:true,cases,scope:'uppercase A-Z/0-9, max 6, paste, selection, IME, submit; mocked server'}));
})().catch(e=>{console.error(e);process.exitCode=1});
