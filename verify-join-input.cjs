const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'lounge-portal.js'),'utf8');
const tag=fs.readFileSync(path.join(__dirname,'lounge-portal.html'),'utf8').match(/<input id="join-code"[^>]*>/)[0];
assert.match(tag,/maxlength="6"/);assert.match(tag,/pattern="\[0-9\]\{6\}"/);
function fixture(){
 const elements=new Map(),calls=[];
 const element=id=>{if(!elements.has(id))elements.set(id,{value:'',textContent:'',selectionStart:0,selectionEnd:0,dataset:{},listeners:{},classList:{toggle(){}},addEventListener(n,f){this.listeners[n]=f},closest(){return null},querySelectorAll(){return []},setSelectionRange(a,b){this.selectionStart=a;this.selectionEnd=b},setRangeText(s,a,b){this.value=this.value.slice(0,a)+s+this.value.slice(b);this.setSelectionRange(a+s.length,a+s.length)}});return elements.get(id)};
 const location={pathname:'/',search:'',href:'https://fixture.test/'};
 vm.runInNewContext(source,{URLSearchParams,AbortSignal,openStudentNumberPicker:async()=>null,location,document:{getElementById:element,querySelectorAll(){return []},addEventListener(){}},window:{addEventListener(){}},fetch:async(url)=>{calls.push(url);if(url.endsWith('/config'))return {ok:true,json:async()=>({authenticated:false})};if(url.endsWith('/123456'))return {ok:true,json:async()=>({code:'123456'})};return {ok:false,status:404,json:async()=>({error:'없는 기능입니다.'})}}});
 const input=element('join-code');
 return {element,input,calls,location,set(v,a=v.length,b=a){input.value=v;input.setSelectionRange(a,b)},type(){input.listeners.input({isComposing:false})},paste(text){let prevented=false;input.listeners.paste({clipboardData:{getData:()=>text},preventDefault(){prevented=true}});assert.equal(prevented,true)},send:()=>element('join-form').onsubmit({preventDefault(){},currentTarget:element('join-form')})};
}
(async()=>{
 let cases=0;
 for(const [input,want] of [["abcdef",""],["0123456789","012345"],["abc123456","123456"],["한글",""],["a한1글2","12"],["ＡｂＣ１２３","123"],["1-2!34","1234"]]){const f=fixture();f.set(input);f.type();assert.equal(f.input.value,want);cases++}
 for(const text of ["123456"," 123456 ","１２３４５６","123\u200b456","123\r\n456","123456789"]){const f=fixture();f.paste(text);assert.equal(f.input.value,'123456');cases++}
 for(const [value,start,end,text,want,caret] of [["111111",0,6,"234567","234567",6],["123456",6,6,"999","123456",6],["123456",1,4,"789","178956",4],["12",1,1,"345678","134562",5]]){const f=fixture();f.set(value,start,end);f.paste(text);assert.equal(f.input.value,want);assert.equal(f.input.selectionStart,caret);cases++}
 const ime=fixture();ime.input.listeners.compositionstart();ime.set('한');ime.input.listeners.input({isComposing:true});assert.equal(ime.input.value,'한');ime.input.listeners.compositionend();assert.equal(ime.input.value,'');ime.paste('123456');assert.equal(ime.input.value,'123456');cases++;
 const valid=fixture();valid.paste('123456');await valid.send();assert.equal(valid.location.href,'/lesson?room=123456');cases++;
 const missing=fixture();missing.paste('654321');await missing.send();assert.match(missing.element('join-error').textContent,/수업을 찾지/);assert.equal(missing.input.value,'654321');missing.set('',0,0);missing.paste('123456');await missing.send();assert.equal(missing.location.href,'/lesson?room=123456');cases++;
 const short=fixture();short.paste('12');await short.send();assert.match(short.element('join-error').textContent,/6자리/);assert.equal(short.calls.length,1);cases++;
 console.log(JSON.stringify({ok:true,cases,scope:'numeric 0-9, max 6, paste, selection, IME, submit; mocked server'}));
})().catch(e=>{console.error(e);process.exitCode=1});
