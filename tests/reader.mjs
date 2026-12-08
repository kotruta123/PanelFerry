import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
const root=new URL("../reader/",import.meta.url);
const cache=new Map(),count={native:0,cloud:0};
let context;
const env={console,URL,TextDecoder,TextEncoder,Map,Uint8ClampedArray,document:{hidden:false},setInterval,clearInterval,setTimeout,clearTimeout,
 FerryLanguage:{detect:()=>"ko"},FerryData:{read:async(n,keys)=>keys.map(k=>cache.get(k)),write:async(n,rows)=>rows.forEach(([k,v])=>cache.set(k,v))}};
env.window=env;
const output=(r,line)=>(r.to==="ru"?"Переведённый диалог":"Translated dialogue")+" "+(line.match(/\d+$/)?.[0]||r.from);
let cloudRequests=[];env.PanelHost={
 translate:raw=>{count.native++;const r=JSON.parse(raw);env.panelDeviceReply({id:r.id,texts:r.texts.map(line=>output(r,line))});},
 cloud:raw=>{count.cloud++;const r=JSON.parse(raw);cloudRequests.push(r);env.panelDeviceReply({id:r.id,texts:r.texts.map(line=>output(r,line))});}
};
context=vm.createContext(env);
for(const f of ["model-data.js","device.js","lettering.js","dialogue.js"])vm.runInContext(fs.readFileSync(new URL(f,root),"utf8"),context);
const run=(page,engine="device",to="ru",quality="best")=>env.FerryDevice.translate(page,to,"",()=>{},()=>true,()=>true,{engine,quality});
const page={lang:"ko",title:"제목",items:Array.from({length:30},(_,i)=>({type:"text",lang:"ko",text:"대화 "+i}))};
const a=await run(page);assert.equal(a.items[13].translated,"Переведённый диалог 13");assert.equal(count.native,2);
await run({...page,url:"https://different.example/chapter"});assert.equal(count.native,2);
await run(page,"device","ro");assert.equal(count.native,4);
await run(page,"device","ro","quick");assert.equal(count.native,6);
const cloud=await run(page,"cloud");assert.ok(cloudRequests.length>=3);assert.ok(cloud.engine.includes("DeepL"));
assert.ok(cloudRequests.every(r=>r.context.includes("대화")&&!Object.hasOwn(r,"url")&&!Object.hasOwn(r,"src")));
const base=count.cloud;await run(page,"cloud");assert.equal(count.cloud,base);
const edited=structuredClone(page);edited.items[1].text+=" 이름";await run(edited,"cloud");assert.ok(count.cloud>base);

const requests=[];
const korean={"넣었다.":["I put it in.","Я положила это внутрь."],"뺐다.":["I took it out.","Я вытащила это."]};
env.PanelHost.compact=raw=>{
  const r=JSON.parse(raw);
  requests.push(r);
  assert.equal(r.from,"ko");
  env.panelDeviceReply({id:r.id,texts:r.texts.map(line=>korean[line]?.[r.to==="ru"?1:0])});
};
const mixed={lang:"en",items:[
  {type:"text",lang:"jv",text:"ꦧꦱꦗꦮ"},
  {type:"image",regions:[{text:"넣었다~",lang:"jv"},{text:"뺐다~",lang:"und"}]},
]};
const english=await run(mixed,"device","en");
assert.ok(english.items[0].translationIssue);
assert.equal(english.items[0].translated,mixed.items[0].text);
assert.deepEqual([...english.items[1].regions.map(r=>r.translated)],["I put it in.","I took it out."]);
assert.deepEqual(requests[0].texts,["넣었다.","뺐다."]);
env.PanelHost.cloud=raw=>{
  const r=JSON.parse(raw);
  env.panelDeviceReply({id:r.id,error:"Account limit reached",status:456});
};
const recovered=await run(mixed,"cloud","ru");
assert.deepEqual([...recovered.items[1].regions.map(r=>r.translated)],["Я положила это внутрь.","Я вытащила это."]);
assert.ok(recovered.engine.includes("On-device translation"));
assert.equal(requests.length,2);
await run(mixed,"cloud","ru");
assert.equal(requests.length,3,"The device fallback does not overwrite DeepL’s translation memory");
console.log("An unsupported passage and a DeepL quota error leave both short Korean bubbles translatable.");

const line="넣었다, 뺐다",native=env.PanelHost.compact;
let excerpts;
env.PanelHost.compact=raw=>{
  const r=JSON.parse(raw);excerpts=r.texts;
  env.panelDeviceReply({id:r.id,texts:r.texts.map(s=>s.startsWith(line)?"I put it in, I took it out.":"Do not you do it?")});
};
const repeated=await run({lang:"ko",items:[{type:"image",regions:[
  {lang:"ko",text:[line,line].join(" "),sourceLines:[line,line]},
  {lang:"ko",text:"하지 않는 거야?"},
]}]},"device","en");
assert.deepEqual(excerpts,[line+".","하지 않는 거야?"]);
assert.equal(repeated.items[0].regions[0].translated,"I put it in, I took it out. I put it in, I took it out.");
assert.equal(repeated.items[0].regions[1].translated,"Don’t you do it?");
env.PanelHost.compact=native;

const f=vm.runInContext("FerryLettering",context),W=60,H=24;
const pixels=new Uint8ClampedArray(W*H*4).fill(255);
function paint(x,y,v){const i=(y*W+x)*4;pixels.fill(v,i,i+3);}
for(let y=6;y<18;y++)for(let x=6;x<54;x++)if((x%8)<2)paint(x,y,0);
assert.equal(f.flatColor(pixels,W,H).background,"rgb(255,255,255)");
for(let x=0;x<W;x++)paint(x,0,x%2===0?100:250);
assert.equal(f.flatColor(pixels,W,H),null);
const r={box:[.2,.1,.3,.15],confidence:.95,text:"Hello"};assert.ok(f.candidate(r,[r],800,1000));
assert.equal(f.candidate(r,[r,{box:[.4,.12,.2,.1]}],800,1000),null);
assert.equal(f.candidate({...r,confidence:.45},[r],800,1000),null);
assert.equal(f.candidate({...r,box:[0,.1,.5,.3]},[],800,1000),null);
console.log("31 different inputs: two native batches on first read, zero additional calls on repeat. Translation memory separates languages, quality and cloud context.");
console.log("Clean balloon eligibility passed for flat lettering, textured borders, overlapping regions, clipped boxes and uncertain OCR.");
