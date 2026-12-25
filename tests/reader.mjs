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
for(const f of ["model-data.js","device.js","lettering.js","dialogue.js","paddle.js"])vm.runInContext(fs.readFileSync(new URL(f,root),"utf8"),context);
const run=(page,engine="device",to="ru",quality="best",neighbors,extra={})=>env.FerryDevice.translate(page,to,"",()=>{},()=>true,()=>true,{engine,quality,neighbors,...extra});
const page={lang:"ko",title:"제목",items:Array.from({length:30},(_,i)=>({type:"text",lang:"ko",text:"대화 "+i}))};
const a=await run(page);assert.equal(a.items[13].translated,"Переведённый диалог 13");assert.equal(count.native,2);
await run({...page,url:"https://different.example/chapter"});assert.equal(count.native,2);
await run(page,"device","ro");assert.equal(count.native,4);
await run(page,"device","ro","quick");assert.equal(count.native,6);
const beforeSaved=count.native;
const saved=await run({lang:"ko",items:[{type:"text",lang:"ko",text:"Exact saved line!"}]},"device","ru","best",undefined,
  {savedPhrases:[{source:"Exact saved line!",translation:"Мой точный вариант!",target:"ru"}]});
assert.equal(saved.items[0].translated,"Мой точный вариант!");
assert.equal(saved.items[0].translationProvider,"Saved translation");
assert.equal(count.native,beforeSaved,"An exact saved translation bypasses model requests.");
const manualEdit=await run({lang:"ko",items:[{type:"text",lang:"ko",text:"Exact saved line!",translated:"Manual edit!",edited:true}]},"device","ru","best",undefined,
  {savedPhrases:[{source:"Exact saved line!",translation:"Мой точный вариант!",target:"ru"}]});
assert.equal(manualEdit.items[0].translated,"Manual edit!","Manual chapter edits take precedence over saved phrases.");
const punctuation=await run({lang:"ko",items:[{type:"text",lang:"ko",text:"Exact saved line?"}]},"device","ru","best",undefined,
  {savedPhrases:[{source:"Exact saved line!",translation:"Мой точный вариант!",target:"ru"}]});
assert.notEqual(punctuation.items[0].translated,"Мой точный вариант!","A saved phrase never matches different punctuation.");
assert.ok(count.native>beforeSaved);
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
assert.equal(requests.length,2,"DeepL cooldown reuses device translation memory");
env.FerryDevice.resetDeepL();
env.PanelHost.cloud=raw=>{
  const r=JSON.parse(raw);
  env.panelDeviceReply({id:r.id,texts:r.texts.map(()=>"Диалог из DeepL")});
};
const resumed=await run(mixed,"cloud","ru");
assert.equal(resumed.items[1].regions[0].translated,"Диалог из DeepL","Device fallback does not overwrite DeepL’s translation memory");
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

const priorTranslate=env.PanelHost.translate;
const questionPage={lang:"ko",items:[{type:"image",regions:[{text:"그녀는 어느 쪽을 봤어요?…",lang:"ko"}]}]};
const spokenRussian="На какую она посмотрела?…";
let compactQuestionCalls=0,nativeQuestionCalls=0;
env.PanelHost.compact=raw=>{
  const r=JSON.parse(raw);compactQuestionCalls++;
  env.panelDeviceReply({id:r.id,texts:r.texts.map(()=>"Она посмотрела туда.")});
};
env.PanelHost.translate=raw=>{
  const r=JSON.parse(raw);nativeQuestionCalls++;
  env.panelDeviceReply({id:r.id,texts:r.texts.map(()=>spokenRussian)});
};
const reviewedRussian=await run(questionPage,"device","ru");
assert.equal(reviewedRussian.items[0].regions[0].translated,spokenRussian);
assert.ok(!reviewedRussian.items[0].regions[0].translationIssue);
await run(questionPage,"device","ru");
assert.equal(compactQuestionCalls,1,"A missing question mark falls through to the next provider.");
assert.equal(nativeQuestionCalls,1,"The preserved question is accepted and cached.");
env.PanelHost.compact=native;env.PanelHost.translate=priorTranslate;

const whole="스, 슬아... 왔어...?";
assert.ok(env.FerryDevice.usableDialogue("«С… Сэул‑а… ты пришла…?»",whole,"ko","ru"));
const bubblePage={lang:"ko",title:"웹사이트 제목",items:[{type:"text",lang:"ko",text:"사이트 소개"},{type:"image",regions:[
  {text:whole,lang:"ko",sourceLines:["스, 슬아...","왔어...?"]},
  {text:"이건 일부만",lang:"ko",incomplete:true},
  {text:[line,line].join(" "),lang:"ko",sourceLines:[line,line]},
]}]};
let dialogueRequest,localRequest;
env.PanelHost.cloud=raw=>{
  const r=JSON.parse(raw);
  if(r.texts.some(s=>s.includes("슬아")))dialogueRequest=r;
  env.panelDeviceReply({id:r.id,texts:r.texts.map(s=>s.includes("슬아")?"Sweets, sad ... I came ... ?":"I put it in, I took it out.")});
};
env.PanelHost.compact=raw=>{
  localRequest=JSON.parse(raw);
  env.panelDeviceReply({id:localRequest.id,texts:["S-Seul-a… you're here…?"]});
};
const reviewed=await run(bubblePage,"cloud","en","best",{
  before:[{lang:"ko",text:"앞 장면",lettering:true},{lang:"ko",text:"다른 제목",lettering:false}],
  after:[{lang:"ko",text:"뒷 장면",lettering:true},{lang:"ja",text:"別の話",lettering:true}],
});
assert.deepEqual(dialogueRequest.texts,["스, 슬아… 왔어…?",line+"."]);
assert.deepEqual(localRequest.texts,["스, 슬아… 왔어…?"]);
assert.deepEqual(dialogueRequest.context.split("\n"),["앞 장면",whole,[line,line].join(" "),"뒷 장면"]);
assert.equal(reviewed.items[1].regions[0].translated,"S-Seul-a… you're here…?");
assert.equal(reviewed.items[1].regions[1].translated,"이건 일부만");
assert.ok(reviewed.items[1].regions[1].translationIssue);
assert.equal(reviewed.items[1].regions[2].translated,"I put it in, I took it out. I put it in, I took it out.");

const bounded=[];
env.PanelHost.cloud=raw=>{
  const r=JSON.parse(raw);bounded.push(r.texts);
  env.panelDeviceReply({id:r.id,texts:r.texts.map(()=>"Valid output")});
};
const longPage={lang:"es",items:Array.from({length:8},(_,i)=>({type:"text",lang:"es",text:i+"É".repeat(620)+". "+i+"À".repeat(620)+"."}))};
const longOutput=await run(longPage,"cloud","en");
assert.ok(longOutput.items.every(r=>!r.translationIssue));
assert.ok(bounded.length>1);
assert.ok(bounded.every(values=>values.length<=12&&values.reduce((n,s)=>n+Array.from(s).length,0)<=6000));
console.log("Complete Korean questions, repeated dialogue, artwork-specific context, incomplete OCR and relay batch limits passed with mocked providers.");

env.FERRY_WEB_CONFIG={aiOrigin:"https://panelferry-test.workers.dev"};
let signedIn=true;
env.FerryAccount={profile:()=>({verified:signedIn}),relayToken:async()=>"test-id-token",
  aiSession:async()=>new AbortController().signal};
env.AbortController=AbortController;
const aiRequests=[];
env.fetch=async(url,options)=>{
  assert.equal(url,"https://panelferry-test.workers.dev/v1/translate");
  assert.equal(options.headers.authorization,"Bearer test-id-token");
  const payload=JSON.parse(options.body);aiRequests.push(payload);
  assert.deepEqual(Object.keys(payload).sort(),["context","dialogue","from","partial","texts","to"]);
  assert.equal(payload.partial,true);
  if(payload.texts.some(text=>text.includes("한도")))return {ok:false,status:429,json:async()=>({error:"Daily allowance reached."})};
  if(payload.texts.includes("밥 먹었어."))return {ok:true,status:200,json:async()=>({texts:["I ate.",null]})};
  return {ok:true,status:200,json:async()=>({texts:payload.texts.map(text=>text.startsWith("뭘")?
    "Ты что-то спрятала?":text.startsWith("어디가")?"Is our brother sick? Tell me.":
    payload.to==="ru"?"С-Сыль-а… ты пришла…?":"S-Seul-a… you’re here…?")})};
};
vm.runInContext(fs.readFileSync(new URL("cloud-ai.js",root),"utf8"),context);
env.Worker=class {
  postMessage(){queueMicrotask(()=>this.onerror({message:"The test has no local translation model."}));}
  terminate(){}
};
const aiFixture={lang:"en",url:"https://chapter.example/",items:[{type:"image",regions:[{text:whole,lang:"ko"}]}]};
const automatic=()=>env.FerryDevice.translate(aiFixture,"en","",()=>{},()=>true,()=>true,{engine:"device",contextAI:true,
  neighbors:{before:[{lang:"ko",lettering:true,text:"먼 장면 "+"가".repeat(2000)+" 친구가 문을 열었다."},
    {lang:"ko",lettering:false,text:"페이지 제목"}],after:[{lang:"ko",lettering:true,text:"두 사람이 고개를 돌렸다. "+"나".repeat(2000)+" 먼 장면"}]}});
const aiEdition=await automatic();
assert.equal(aiEdition.engine,"Context AI");
assert.equal(aiEdition.items[0].regions[0].translated,"S-Seul-a… you’re here…?");
assert.equal(aiEdition.items[0].regions[0].translationProvider,"Context AI");
assert.equal(aiRequests.length,1);
assert.equal(aiRequests[0].dialogue,true);
assert.ok(aiRequests[0].context.length<=1600);
assert.match(aiRequests[0].context,/친구가 문을 열었다\.\n스, 슬아\.\.\. 왔어\.\.\.\?\n두 사람이 고개를 돌렸다\./u);
assert.doesNotMatch(aiRequests[0].context,/페이지 제목|먼 장면/u);
assert.equal((await automatic()).engine,"Context AI");
assert.equal(aiRequests.length,1,"Automatic Context AI reuses matches for identical text and context.");
const aiRussian=await run(aiFixture,"ai","ru");
assert.equal(aiRussian.items[0].regions[0].translated,"С-Сыль-а… ты пришла…?");
env.PanelHost.compact=native;
const question="뭘 숨긴 거야?";
const aiQuestionPage={lang:"ko",items:[{type:"image",regions:[{text:question,lang:"ko"}]}]};
const ambiguous=await run(aiQuestionPage,"ai","ru");
assert.equal(ambiguous.items[0].regions[0].translated,question,"A yes/no response to this open question needs review.");
assert.match(ambiguous.items[0].regions[0].aiIssue,/usable translation/u);
assert.ok(ambiguous.items[0].regions[0].translationIssue);
const multiSentence="어디가 아픈 거야? 말해 봐.";
const scene=await run({lang:"ko",items:[{type:"image",regions:[{text:multiSentence,lang:"ko"}]}]},"ai","en");
assert.equal(scene.items[0].regions[0].translated,multiSentence,"A trailing sentence does not cancel the question check.");
assert.match(scene.aiIssue,/usable translation/u);
let localRequests=0;
env.PanelHost.compact=raw=>{
  localRequests++;
  const payload=JSON.parse(raw);
  env.panelDeviceReply({id:payload.id,texts:payload.texts.map(()=>"The device translated this.")});
};
const partialBatch=await run({lang:"ko",items:[{type:"image",regions:[
  {text:"밥 먹었어.",lang:"ko"},{text:"늦게 왔어요.",lang:"ko"}
]}]},"ai","en");
assert.deepEqual(Array.from(partialBatch.items[0].regions,region=>[region.translated,region.translationProvider]),
  [["I ate.","Context AI"],["늦게 왔어요.",undefined]]);
assert.equal(localRequests,0,"Cloud-only mode never invokes a device model for missing lines.");
localRequests=0;
const fallbackFixture={lang:"ko",items:[{type:"image",regions:[{text:"오늘 한도를 다 썼어.",lang:"ko"}]}]};
const contextFallback=await run(fallbackFixture,"ai","en");
assert.equal(contextFallback.items[0].regions[0].translated,"오늘 한도를 다 썼어.");
assert.equal(contextFallback.items[0].regions[0].translationIssue,"Daily allowance reached.");
assert.equal(contextFallback.aiIssue,"Daily allowance reached.");
assert.equal(localRequests,0,"Explicit Context AI keeps the source available for a later online retry.");
const localEdition=await env.FerryDevice.translate(fallbackFixture,"en","",()=>{},()=>true,()=>true,{engine:"device",contextAI:true});
assert.match(localEdition.engine,/On-device/u);
assert.equal(localEdition.items[0].regions[0].translated,"The device translated this.");
assert.equal(localEdition.items[0].regions[0].translationProvider,"On-device translation");
assert.equal(localEdition.aiIssue,"Daily allowance reached.");
assert.equal(aiRequests.length,6);
signedIn=false;
const guest=await run({lang:"ko",items:[{type:"text",lang:"ko",text:"손님 모드"}]},"ai","en");
assert.match(guest.aiIssue,/verified account/u);
assert.equal(guest.items[0].translated,"손님 모드");
assert.equal(aiRequests.length,6,"A guest cannot submit text to Context AI.");
console.log("Context AI passed authenticated opt-in, scoped neighboring context, EN/RU output, isolated caching and quota fallback with a mocked endpoint.");

const fallbackCalls=[];
env.PanelHost.compact=raw=>{
  fallbackCalls.push("compact");
  env.panelDeviceReply({id:JSON.parse(raw).id,error:"MODEL_UNAVAILABLE"});
};
env.PanelHost.translate=raw=>{
  fallbackCalls.push("system");
  env.panelDeviceReply({id:JSON.parse(raw).id});
};
env.setTimeout=(callback,ms)=>{
  const timer=setTimeout(callback,ms);
  return ms===90000?timer.unref():timer;
};
env.Worker=class {
  postMessage(request){
    fallbackCalls.push(request.pair);
    queueMicrotask(()=>this.onmessage({data:{id:request.id,texts:["Мой друг здесь."]}}));
  }
  terminate(){}
};
const offlineEdition=await run({lang:"en",items:[{type:"text",lang:"en",text:"My friend is here."}]});
assert.deepEqual(fallbackCalls,["compact","system","en-ru"]);
assert.equal(offlineEdition.items[0].translated,"Мой друг здесь.");
assert.equal(offlineEdition.engine,"OPUS-MT");
console.log("Android Automatic prepares a portable English-to-Russian pack when both native providers are unavailable.");

signedIn=true;
env.Date=class extends Date {static now(){return Date.now()+6*60000;}};
env.FerryLanguage.detect=(text,hint)=>hint||"es";
env.FerryLanguage.base=code=>code?.toLowerCase().split("-")[0]||"";
const visionCalls=[],crops=[];
let oversizedVisionAttempts=0;
const visionDataBytes=data=>Math.floor(data.length*3/4)-(data.endsWith("==")?2:data.endsWith("=")?1:0);
env.Image=class {naturalWidth=720;naturalHeight=2900;async decode(){}};
env.document.createElement=()=>({
  width:0,height:0,
  getContext(){return {fillRect(){},drawImage(...args){crops.push(args.slice(1));}};},
  toDataURL(type){
    assert.equal(type,"image/jpeg");
    if(this.width>500){oversizedVisionAttempts++;return "data:image/jpeg;base64,"+"a".repeat(524500);}
    return "data:image/jpeg;base64,/9j/";
  }
});
const cloudText={text:"Esto es una prueba.",translated:"This is a test.",box:[.12,.2,.3,.16],lang:"es",confidence:.9};
env.fetch=async(url,request)=>{
  assert.match(url,/\/v1\/translate$/);
  const body=JSON.parse(request.body);visionCalls.push(body);
  assert.deepEqual(body,{image:{mime:"image/jpeg",data:"/9j/"},from:"",to:"en",context:"Nearby dialogue"});
  return {ok:true,status:200,json:async()=>({regions:[cloudText,{...cloudText,box:[.99,.2,.3,.16]}]})};
};
const imageAI=vm.runInContext("FerryCloudAI",context);
const imageRegions=[];
await imageAI.recover(new Blob(["test panel"]),{
  from:"",to:"en",context:"Nearby dialogue",regions:[]
},new AbortController().signal,({regions})=>imageRegions.push(...regions));
assert.equal(visionCalls.length,3,"The 2,900-pixel strip is covered by three overlapping tiles.");
assert.ok(oversizedVisionAttempts>0,"Cloud vision retries oversized JPEGs at a smaller raster before sending them.");
  assert.ok(visionCalls.every(request=>visionDataBytes(request.image.data)<=384*1024),
    "Every cloud vision crop stays below the decoded provider byte cap.");
assert.equal(imageRegions.length,3,"Out-of-bounds model boxes are discarded.");
assert.ok(crops.every(([, , , , , ,w,h])=>w<=1280&&h<=1280));
assert.ok(imageRegions.every((r,i,list)=>i===0||r.box[1]>list[i-1].box[1]));
const firstBox=imageRegions[0].box,unchangedBox=imageRegions[1].box;
const localOCR=[
  {text:"Unrelated English OCR",lang:"en",box:firstBox,ink:[firstBox],confidence:.91},
  {text:"Saved manual reading",translated:"Saved manual translation",box:unchangedBox,edited:true},
];
const merged=imageAI.mergePanel(localOCR,[...imageRegions,imageRegions[0]],"en");
assert.equal(merged.added,2);
assert.equal(merged.regions[0].text,"Esto es una prueba.");
assert.equal(merged.regions[0].lang,"es");
assert.equal(merged.regions[0].uncertainBox,false,"A matching local ink box can be reused.");
assert.equal(merged.regions[1],localOCR[1],"A manual correction takes precedence.");
assert.equal(merged.regions[2].uncertainBox,true,"A new model-only box must pass the lettering placement check.");
assert.equal(imageAI.mergePanel(localOCR,imageRegions,"ru").added,0,"Reject English output for Russian.");
assert.equal(imageAI.mergePanel(localOCR,imageRegions,"ja").added,0,"Reject English output for Japanese.");
assert.equal(imageAI.mergePanel([], [{...cloudText,text:"¿Esto es una prueba?"}],"en").added,0,"Keep questions as questions.");
const protectedLine={...localOCR[0],leftAligned:true,field:true,text:"La primera frase. La segunda frase."};
assert.equal(imageAI.mergePanel([protectedLine],[{...imageRegions[0],text:"Frase.",translated:"Sentence.",confidence:.6}],"en").added,0);
const correctedVision=imageAI.mergePanel([protectedLine],[{...imageRegions[0],text:protectedLine.text,translated:"The first sentence. The second sentence."}],"en");
assert.ok(correctedVision.regions[0].leftAligned&&correctedVision.regions[0].field);
const visionPage={lang:"en",items:[{type:"image",regions:merged.regions.filter(r=>!r.edited)}]};
const imageEdition=await env.FerryDevice.translate(visionPage,"en","",()=>{},()=>true,()=>true,{engine:"device",cloudVision:true});
assert.equal(imageEdition.engine,"Context AI image recognition");
assert.ok(imageEdition.items[0].regions.every(row=>row.translated==="This is a test."));
assert.equal(visionCalls.length,3,"Image results do not go through the text endpoint again.");
assert.deepEqual(fallbackCalls,["compact","system","en-ru"]);
console.log("Image opt-in validates crop bounds, corrects misleading local OCR, preserves edits, and publishes model translations without another translation call.");

const fixtureLine={text:"También podemos leer sin conexión.",lang:"es",box:firstBox,ink:[firstBox],confidence:.92};
env.FerryLanguage.describe=()=>({comic:true,lang:"und",artLanguages:[],items:[1,2].map(index=>({
  type:"image",src:"media-"+index,ocr:"ready",ocrReview:true,regions:[{...fixtureLine,text:fixtureLine.text+" "+index}]
}))});
let quotaRequests=0;
env.fetch=async(_,request)=>{
  assert.ok(JSON.parse(request.body).image,"Only the opted-in vision request reaches the cloud.");
  quotaRequests++;
  return {ok:false,status:429,json:async()=>({error:"Daily allowance reached."})};
};
env.PanelHost.compact=raw=>{
  const {id,texts}=JSON.parse(raw);
  env.panelDeviceReply({id,texts:texts.map(()=>"We can also read offline.")});
};
const liveReader=vm.runInContext(fs.readFileSync(new URL("flow.js",root),"utf8")+"\nFerryFlow",context);
let finished;
const ready=new Promise(resolve=>{finished=resolve;});
const fallbackChapter=await liveReader.create({}, {}, {image:async()=>new Blob(["local image"]),finished});
fallbackChapter.select("en","",{engine:"device",cloudVision:true});
await ready;
assert.equal(quotaRequests,1,"The other panels and remaining tiles proceed locally after a quota response.");
assert.equal(env.FerryDevice.contextReady(),false,"Cloud first should not reserve a new chapter while the shared service is rate limited.");
assert.equal(fallbackChapter.status().visionIssue,"Daily allowance reached.");
assert.ok(fallbackChapter.doc.items.every(item=>item.regions[0].translated==="We can also read offline."));

const f=vm.runInContext("FerryLettering",context),W=60,H=24;
const paddle=vm.runInContext("FerryPaddle",context);
assert.deepEqual(Array.from(paddle.tiles(120,500)),[]);
assert.deepEqual(Array.from(paddle.tiles(140,0)),[]);
assert.deepEqual(Array.from(paddle.tiles(NaN,500)),[]);
assert.deepEqual(Array.from(paddle.tiles(9000,8000)),[]);
const scanTiles=Array.from(paddle.tiles(720,8000),tile=>({...tile}));
assert.equal(scanTiles.length,6,"Very tall scans are split into bounded overlapping worker tasks.");
assert.equal(scanTiles[0].top,0);
assert.equal(scanTiles.at(-1).top+scanTiles.at(-1).height,8000);
assert.ok(scanTiles.every((tile,index)=>index===0||tile.top<scanTiles[index-1].top+scanTiles[index-1].height),"Every vertical seam has overlap.");
const mergedTiles=Array.from(paddle.mergeTiles([
  {text:"안녕  친구",confidence:.81,box:[.2,.32,.25,.04]},
  {text:"안녕 친구",confidence:.96,box:[.2,.32,.25,.04]},
  {text:"다른 대화",confidence:.9,box:[.2,.38,.25,.04]},
]));
assert.equal(mergedTiles.length,2,"Overlapping tiles do not duplicate the same reading.");
assert.equal(mergedTiles[0].confidence,.96,"The stronger duplicate is retained.");
assert.equal(mergedTiles[1].text,"다른 대화");
env.self=env;env.OffscreenCanvas=class{};
env.createImageBitmap=async(_img,_x=0,top=0,_width=720,height=8000)=>({top,height,close(){}});
let scannedTiles=0,scannerTerminated=0;
env.Worker=class{
  postMessage({image}){
    scannedTiles++;
    const lines=[[1300,"같은 줄"],[4000,"중간 줄"],[7600,"마지막 줄"]]
      .filter(([y])=>y>=image.top&&y<image.top+image.height)
      .map(([y,text],i)=>({text,confidence:.8+i*.05,box:[.2,(y-image.top)/image.height,.24,.018]}));
    queueMicrotask(()=>this.onmessage({data:{rows:lines}}));
  }
  terminate(){scannerTerminated++;}
};
const scan=paddle.scanner();
const scanRows=Array.from(await scan.read({naturalWidth:720,naturalHeight:8000},"standard"));
assert.equal(scannedTiles,6,"The real OCR scanner should process each overlapping tile.");
assert.deepEqual(scanRows.map(row=>row.text),["같은 줄","중간 줄","마지막 줄"]);
assert.ok(Math.abs(scanRows[0].box[1]-1300/8000)<1e-9,"Tile-local OCR coordinates map back to full-page coordinates.");
scan.close();assert.equal(scannerTerminated,1);
let pendingWorkerTerminated=0;
env.Worker=class{postMessage(){}terminate(){pendingWorkerTerminated++;}};
const pendingScan=paddle.scanner(),pendingRead=pendingScan.read({naturalWidth:720,naturalHeight:8000},"standard");
await new Promise(resolve=>setTimeout(resolve,0));pendingScan.close();
assert.equal(await pendingRead,undefined,"Cancelling an OCR scan resolves without publishing partial rows.");
assert.equal(pendingWorkerTerminated,1,"Cancelling the scan terminates its active OCR worker.");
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
assert.equal(f.candidate({...r,uncertainBox:true},[],800,1000),null,"Model-only boxes cannot repaint artwork.");
const balloon={...r,paddle:true,box:[.08,.61,.27,.03]};
const heartbeat={...r,text:"두근",paddle:true,effect:"illustrated",box:[.34,.637,.23,.145],
  graphic:{kind:"chalk",width:800,corners:[73,0,0,0]}};
assert.ok(f.candidate(balloon,[heartbeat],800,1000,.18),"A clear corner leaves the caption paintable.");
assert.ok(f.candidate(heartbeat,[balloon],800,1000),"The same clear corner leaves the sound paintable.");
heartbeat.graphic.corners[0]=14;
assert.equal(f.candidate(balloon,[heartbeat],800,1000,.18),null,"Protect the sound's actual stroke and halo.");
assert.equal(f.candidate(heartbeat,[balloon],800,1000),null);
console.log("31 different inputs: two native batches on first read, zero additional calls on repeat. Translation memory separates languages, quality and cloud context.");
console.log("Clean balloon eligibility passed for flat lettering, textured borders, overlapping regions, clipped boxes and uncertain OCR.");

const accountSession=new AbortController();
let hasAccount=true;
const webContext=vm.createContext({
  FerryAccount:{aiSession:async()=>{
    if(!hasAccount)throw Error("Sign in to Panel Ferry to use online AI.");
    return accountSession.signal;
  }},
  URL,console,setTimeout,clearTimeout,setInterval,clearInterval,document:{hidden:false},
  FerryWeb:{web:true},FerryLanguage:{detect:()=>"ko"},FerryData:env.FerryData,
  navigator:{userActivation:{isActive:true}},
  FerryCloudAI:{available:()=>true,translate:async()=>({status:429,error:"Daily allowance reached."})},
  Translator:{
    availability:async()=> "downloadable",
    create:async({sourceLanguage,targetLanguage})=>{
      assert.equal(sourceLanguage,"ko");assert.equal(targetLanguage,"ru");
      return {translate:async text=>text==="이제 가셔야 합니다."?"Вам пора идти.":"Гора Удан (武當山)"};
    }
  }
});
webContext.window=webContext;
for(const name of ["model-data","effects","dialogue","horde","device"])
  vm.runInContext(fs.readFileSync(new URL(name+".js",root),"utf8"),webContext);
const soundEffect=vm.runInContext("FerryHorde.soundEffect",webContext);
const badgeRows=(text,opts={})=>paddle.regions([
  {box:[.29,.12,.17,.032],text,confidence:.95,...opts},
  {box:[.55,.12,.17,.03],text:"1207",confidence:.98}
],690,1600);
const nameTags=badgeRows("왕오혁");
assert.equal(nameTags.length,1);
assert.equal(nameTags[0].nameBadge,true);
assert.equal(badgeRows("김민수",{confidence:.74})[0].incomplete,true);
assert.equal(badgeRows("김민수",{onPaper:true})[0].nameBadge,undefined);
assert.equal(badgeRows("정말로",{box:[.18,.25,.17,.032]})[0].nameBadge,undefined);
const tagged=async (regions,target,savedPhrases=[])=>{
  const result=await webContext.FerryDevice.translate({comic:true,lang:"ko",items:[{type:"image",regions}]},
    target,"",()=>{},()=>false,()=>true,{engine:"portable",savedPhrases});
  return result.items[0].regions[0].translated;
};
assert.equal(await tagged(nameTags,"ru"),"Ван Охёк");
assert.equal(await tagged(badgeRows("김민수"),"es"),"Kim Min-su");
assert.equal(await tagged(nameTags,"ru",[{source:"왕오혁",target:"ru",translation:"Мой вариант"}]),"Мой вариант");
assert.equal(soundEffect("안","en",true),undefined,"Ordinary words must not become split sound fragments.");
assert.equal(soundEffect("안","en",true,heartbeat.graphic),"da!");
assert.equal(soundEffect("두근","ru",true),"Тук");
assert.equal(soundEffect("우웅","ru",true),"М-м-м");
assert.equal(soundEffect("우웅","ru",true,{vibration:true}),"Вж-ж");
assert.equal(soundEffect("아","en",true,heartbeat.graphic,["쫘"]),"–i–");
assert.equal(soundEffect("아","en",true,heartbeat.graphic,["쏴"]),"HHH");
assert.equal(soundEffect("쏴","en"),undefined);
assert.equal(soundEffect("첨 벙!","en",true),"Splash!");
assert.equal(soundEffect("バシャッ！","ru",true),"Плеск!");
assert.equal(soundEffect("哗啦","en",true),"Splash!");
assert.equal(soundEffect("哗啦","es",true),"¡CHOF!");
assert.equal(soundEffect("¡PUM!","es",true),"¡PUM!");
assert.equal(soundEffect("ドキドキ","es",true),"Toc-toc");
assert.equal(soundEffect("쾅","en",true),"BAM!");
assert.equal(soundEffect("TAP","es",true),"Toc");
assert.equal(soundEffect("¡CHOF!","ru",true),"Плеск!");
const offlineLines=async(to,lines,neighbors)=>{
  const regions=lines.map(row=>({lang:"ko",...row}));
  const doc=await webContext.FerryDevice.translate({lang:"ko",items:[{type:"image",regions}]},
    to,"",()=>{},()=>false,()=>true,{engine:"portable",neighbors});
  return Array.from(doc.items[0].regions,r=>r.translated);
};
const clippedDialogue=[{text:"너클?"},{text:"끊지 마."},{text:"빠",effect:true,graphic:{kind:"brush"}},
  {text:"억",effect:true},{text:"말",isolated:true},{text:"콰",effect:true},{text:"아니겠지..?"}];
assert.deepEqual(await offlineLines("en",clippedDialogue),
  ["Brass knuckles?","Don’t interrupt","WH–","–AM!","me.","KRA–","It can’t be… can it?"]);
assert.deepEqual(await offlineLines("ru",clippedDialogue),
  ["Кастет?","Не перебивай","Б–","–АХ!","меня.","ГРО–","Не может быть… правда?"]);
assert.deepEqual(await offlineLines("ru",[{text:"말"}],{before:[{text:"끊지 마세요"}]}),["меня."]);
assert.deepEqual(await offlineLines("en",[{text:"끊지 마세요"}],{after:[{text:"말"}]}),["Please don’t interrupt"]);
assert.equal(soundEffect("촤악","en",true),"Splash!");
assert.deepEqual(await offlineLines("en",[{text:"아니겠지…?",translated:"My correction",edited:true}]),["My correction"]);
const localDialogue=vm.runInContext("FerryHorde.localDialogue",webContext);
assert.equal(localDialogue("말","en","전화를 끊지 마.\n말","horse"),"horse");
assert.equal(localDialogue("아","en","아","Ah"),"Ah");
assert.equal(localDialogue("15세 이상 이용을 권장합니다.","en",""),"Recommended for ages 15 and up.");
assert.equal(localDialogue("학생은 사람도 아닙니까?", "en", "", "You aren't human."),"Aren’t students people too?");
assert.equal(localDialogue("건달은 사람도 아닙니까~","ru","","Ты же не человек."),"А бандиты разве не люди?");
assert.equal(localDialogue("끊지 마세요","en","Scene:\n[0] 끊지 마세요\n[1] 말","Don't hang up."),"Please don’t interrupt");
assert.equal(localDialogue("형님?!","ru","조폭","Брат?!"),"Босс?!");
assert.equal(localDialogue("형님?!","ru","가족","Брат?!"),"Брат?!");
assert.match(localDialogue("한 두 번도 아니고 나 오영칠의 물건을 건드려 부러?","en",""),/my goods.*Oh Yeong-chil/u);
await webContext.FerryDevice.prepareBrowser("ko","ru");
webContext.navigator.userActivation.isActive=false;
const webFallback=await webContext.FerryDevice.translate({lang:"ko",items:[{type:"image",regions:[
  {text:"이제 가셔야 합니다.",lang:"ko"},{text:"무당산 (武當山)",lang:"ko"}
]}]},"ru","",()=>{},()=>false,()=>true,{engine:"device",contextAI:true});
assert.equal(webFallback.engine,"Browser translation");
assert.deepEqual(Array.from(webFallback.items[0].regions,r=>r.translated),["Вам пора идти.","Гора Удан"]);
webContext.Date=class extends Date {static now(){return Date.now()+6*60000;}};
webContext.FerryCloudAI.translate=async()=>({texts:["Гора Удан (Wudangshan)"]});
const locationCard=await webContext.FerryDevice.translate({lang:"ko",items:[{type:"image",regions:[
  {text:"무당산 (武當山)",lang:"ko"}
]}]},"ru","",()=>{},()=>false,()=>true,{engine:"ai"});
assert.equal(locationCard.engine,"Context AI");
assert.equal(locationCard.items[0].regions[0].translated,"Гора Удан");

webContext.AbortController=AbortController;
webContext.AbortSignal=AbortSignal;
let callsToHorde=0;
const backoffs=[];
webContext.fetch=async(url,request)=>{
  assert.equal(request.credentials,"omit");
  assert.equal(request.headers.Authorization,undefined);
  if(url.endsWith("/models"))return {ok:true,json:async()=>({data:[{
    id:"Qwen/Qwen4-35B-A3B",context_length:8192,top_provider:{max_completion_tokens:512},
    supported_parameters:["response_format","reasoning_effort"]
  }]})};
  assert.equal(url,"https://oai.aihorde.net/v1/chat/completions");
  const body=JSON.parse(request.body);
  assert.equal(body.max_tokens,512);
  assert.equal(body.reasoning_effort,"none");
  const {context,lines}=JSON.parse(body.messages[1].content);
  assert.match(context,/Chapter one/);
  if(lines[0]==="아저씨?"){
    const english=body.messages[0].content.includes("into concise, natural English");
    const answers=english?["Dad?","Father","Yuwol wrote both","Cry"]:["Папа?","Папа","Юволь написал всё","Плач"];
    const content=JSON.stringify({...answers});
    return {ok:true,json:async()=>({choices:[{finish_reason:"stop",message:{content}}]})};
  }
  if(lines[0]==="기특하잖아?"){
    return {ok:true,json:async()=>({choices:[{finish_reason:"stop",message:{content:'{"0":"Так ты молодец!"}'}}]})};
  }
  if(lines[0]==="이걸로 돌아갈게."){
    const retry=body.messages[0].content.includes("failed validation");
    const result=retry?["Вернусь с этим.","Я ещё здесь."]:["Вернусь, Using всё это.","Здесь ещё 있어.","Откройте приложение Panel Ferry."];
    assert.equal(Object.keys(lines).length,result.length);
    const content=JSON.stringify({...result});
    return {ok:true,json:async()=>({choices:[{finish_reason:"stop",message:{content}}]})};
  }
  assert.equal(lines[0],"왜?");
  callsToHorde++;
  if(backoffs.length){
    const seconds=backoffs.shift();
    return {ok:false,status:429,headers:{get:()=>String(seconds)}};
  }
  return {ok:true,json:async()=>({choices:[{finish_reason:"stop",message:{content:'{"0":"Почему?"}'}}]})};
};
const corrected=await webContext.FerryDevice.translate({lang:"ko",items:[{type:"image",regions:[
  {text:"이걸로 돌아갈게.",lang:"ko"},{text:"아직 여기 있어.",lang:"ko"},{text:"Panel Ferry를 열어.",lang:"ko"}
]}]},"ru","",()=>{},()=>false,()=>true,{engine:"horde",chapter:"Chapter one"});
assert.deepEqual(Array.from(corrected.items[0].regions,r=>r.translated),["Вернусь с этим.","Я ещё здесь.","Откройте приложение Panel Ferry."]);
const rhetorical=await webContext.FerryDevice.translate({lang:"ko",items:[{type:"image",regions:[
  {text:"기특하잖아?",lang:"ko"}
]}]},"ru","",()=>{},()=>false,()=>true,{engine:"horde",chapter:"Chapter one"});
assert.equal(rhetorical.items[0].regions[0].translated,"Так ты молодец?");
for(const target of ["en","ru"]){
  const texts=["아저씨?","아저씨","글유월 그림|눈냐","푸하"];
  const output=await vm.runInContext("FerryHorde",webContext).translate({
    from:"ko",to:target,dialogue:true,texts,context:"Chapter one"
  },new AbortController().signal);
  assert.deepEqual([...output.texts],target==="ru"?
    ["Аджосси?","Аджосси","Текст — Юволь. Рисунок — Нуння","Фух!"]:
    ["Mister?","Mister","Story by Yuwol. Art by Nunnya","Phaa!"]);
}
const askHorde=chapter=>webContext.FerryDevice.translate({lang:"ko",items:[{type:"image",regions:[
  {text:"왜?",lang:"ko"}
]}]},"ru","",()=>{},()=>{throw Error("Unexpected model download");},()=>true,{engine:"horde",chapter});
for(let i=0;i<2;i++){
  const answer=await askHorde("Chapter one");
  assert.equal(answer.engine,"AI Horde");
  assert.equal(answer.items[0].regions[0].translated,"Почему?");
}
assert.equal(callsToHorde,1);
const delays=[];
let clock=Date.now();
webContext.Date=class extends Date {static now(){return clock;}};
webContext.setTimeout=(callback,delay)=>{
  if([38000,45000,65000,85000].includes(delay))return setTimeout(callback,delay);
  delays.push(delay);
  return setTimeout(()=>{clock+=delay;callback();},0);
};
backoffs.push(5);
const afterThrottle=await askHorde("Chapter one, temporary queue");
assert.equal(afterThrottle.items[0].regions[0].translated,"Почему?");
assert.equal(callsToHorde,3);
backoffs.push(5,7);
const afterCooldown=await askHorde("Chapter one, another speaker");
assert.equal(afterCooldown.items[0].regions[0].translated,"Почему?");
assert.equal(callsToHorde,6);
assert.deepEqual(delays,[5000,5000,7000],"A second busy response should defer the current scene until the new deadline.");
const controller=new AbortController();
backoffs.push(5);
const interrupted=vm.runInContext("FerryHorde",webContext).translate({from:"ko",to:"ru",texts:["왜?"],context:"Chapter one"},controller.signal,
  ()=>setTimeout(()=>controller.abort(),0));
await assert.rejects(interrupted,/Paused/);
assert.equal(callsToHorde,7,"Pause cancels the queued retry.");
clock+=2000;
const continued=await askHorde("Chapter one, resume after pause");
assert.equal(delays.at(-1),3000,"A resumed batch waits for the remaining provider cooldown.");
assert.equal(continued.items[0].regions[0].translated,"Почему?");
backoffs.push(5,5,5);
const queued=await askHorde("Chapter one, extended outage");
assert.equal(queued.items[0].regions[0].translated,"왜?");
assert.match(queued.items[0].translationIssue||queued.items[0].regions[0].translationIssue,/busy/);
await askHorde("Chapter one, queue still busy");
assert.equal(callsToHorde,11,"A sustained outage must not queue a fresh retry for every scene.");
clock+=5000;
assert.equal((await askHorde("Chapter one, available again")).engine,"AI Horde");
backoffs.push(120);
const delayed=await askHorde("Chapter one, long cooldown");
assert.match(delayed.items[0].regions[0].translationIssue,/busy/);
clock+=119000;
const signedOut=vm.runInContext("FerryHorde",webContext).translate({from:"ko",to:"ru",texts:["왜?"],context:"Chapter one"},
  new AbortController().signal,()=>accountSession.abort());
await assert.rejects(signedOut,/Paused/);
assert.equal(callsToHorde,13,"Sign-out during an inherited cooldown prevents a request.");
clock+=12*60000;
webContext.setTimeout=setTimeout;
const teamSession=new AbortController();
webContext.FerryAccount.aiSession=async()=>{
  if(!hasAccount)throw Error("Sign in to Panel Ferry to use online AI.");
  return teamSession.signal;
};
const fastModel="Qwen/Qwen3.8-Flash-Next",reviewModel="Qwen/Qwen4-35B-A3B";
const modelsUsed=[];
let reviewReply="Мы на равных, | или он немного сильнее.";
webContext.fetch=async(url,request)=>{
  if(url.endsWith("/models"))return {ok:true,json:async()=>({data:[fastModel,reviewModel].map(id=>({
    id,context_length:8192,top_provider:{max_completion_tokens:512}
  }))})};
  const {model,models,messages}=JSON.parse(request.body);
  const {lines,draft}=JSON.parse(messages[1].content);
  modelsUsed.push(models||model);
  if(lines[0].startsWith("나와 동수이거나 반수")){
    const reply=draft?"Ты был не по силам ему.":"Он был тебе не по силам.";
    const agreement=draft?"Один такой реплики достаточно.":"Одной такой реплики достаточно.";
    const content=JSON.stringify(["Мы на равных, | или на полшага слабее.",reply,agreement]);
    return {ok:true,json:async()=>({choices:[{finish_reason:"stop",message:{content}}]})};
  }
  assert.equal(lines[0],"나와 동수이거나, | 혹은 반수 위다.");
  const original="Мы равны, | или он сильнее.";
  if(model===reviewModel){
    assert.equal(draft[0],original);
    if(reviewReply==="abort")teamSession.abort();
    if(reviewReply==="offline")throw new TypeError("disconnected");
  }else assert.equal(draft,undefined);
  const content=JSON.stringify({0:draft?reviewReply:original});
  return {ok:true,json:async()=>({choices:[{finish_reason:"stop",message:{content}}]})};
};
const teamScene=async(hordeMode,chapter)=>{
  const page=await webContext.FerryDevice.translate({lang:"ko",items:[{type:"image",regions:[
    {text:"나와 동수이거나,",lang:"ko"},{text:"저벅",lang:"ko",effect:true},{text:"혹은 반수 위다.",lang:"ko"}
  ]}]},"ru","",()=>{},()=>false,()=>true,{engine:"horde",chapter,hordeMode});
  return Array.from(page.items[0].regions,r=>r.translated);
};
const draftLines=["Мы равны,","Топ","или он сильнее."];
const checkedLines=["Мы на равных,","Топ","или он немного сильнее."];
assert.deepEqual(await teamScene("fast","Deep in the woods"),draftLines);
assert.deepEqual(await teamScene("team","Deep in the woods"),checkedLines);
assert.deepEqual(await teamScene("team","Deep in the woods"),checkedLines);
assert.deepEqual(modelsUsed,[[fastModel,reviewModel],fastModel,reviewModel],"Fast routes one request. Only a completed review can fill the team cache.");
reviewReply="Мы на равных, | 혹은 반수 위다.";
assert.deepEqual(await teamScene("team","Round two"),draftLines,"Keep both draft bubbles if the review fails validation.");
reviewReply="offline";
assert.deepEqual(await teamScene("team","Round two"),draftLines);
assert.equal(modelsUsed.length,7,"An incomplete review can be attempted again.");
const comparisons=await webContext.FerryDevice.translate({lang:"ko",items:[{type:"image",regions:
  ["나와 동수이거나 반수 위,","혹은 반수 아래다.","네가 어찌할 수 있는 놈이 아니었다.","그 한마디면 충분해."].map(text=>({text,lang:"ko"}))
}]},"ru","",()=>{},()=>false,()=>true,{engine:"horde",chapter:"A close fight",hordeMode:"team"});
const [stronger,weaker,opponent]=comparisons.items[0].regions;
assert.match(stronger.translated,/на полшага сильнее/u);
assert.match(weaker.translated,/на полшага слабее/u);
assert.equal(opponent.translated,"Он был тебе не по силам.","A review cannot reverse who was outmatched.");
assert.equal(comparisons.items[0].regions[3].translated,"Одной такой реплики достаточно.");
const oldHordeFetch=webContext.fetch,oldDraft=webContext.FerryCloudAI.translate;
let cloudStarts=0,allRequests=0,alternates=0;
webContext.FerryCloudAI.translate=async request=>{
  cloudStarts++;
  assert.ok(request.context.length<=1600);
  assert.deepEqual(Array.from(request.texts),["나와 동수이거나,","혹은 반수 위다."]);
  if(cloudStarts===2)return {error:"Quota exhausted",status:429};
  return {texts:["Мы равны,","либо он сильнее."]};
};
webContext.fetch=async (url,options)=>{
  if(url.endsWith("/models"))return oldHordeFetch(url,options);
  allRequests++;
  const {lines,draft,alternative}=JSON.parse(JSON.parse(options.body).messages[1].content);
  assert.equal(lines[0],"나와 동수이거나, | 혹은 반수 위다.");
  if(alternative){
    alternates++;
    assert.equal(alternative[0],"Мы равны, | либо он сильнее.");
    assert.equal(draft[0],"Мы равны, | или он сильнее.");
  }
  if(cloudStarts===3)throw new TypeError("Queue disconnected");
  const content=JSON.stringify({0:draft?"Мы на равных, | или он немного сильнее.":"Мы равны, | или он сильнее."});
  return {ok:true,json:async()=>({choices:[{finish_reason:"stop",message:{content}}]})};
};
assert.deepEqual(await teamScene("all","Two drafts"),checkedLines);
assert.deepEqual(await teamScene("all","Free allowance exhausted"),checkedLines);
assert.deepEqual(await teamScene("all","Queue unavailable"),["Мы равны,","Топ","либо он сильнее."]);
assert.equal(alternates,1);
assert.equal(allRequests,5);
webContext.fetch=oldHordeFetch;
webContext.FerryCloudAI.translate=oldDraft;
const replacementModel="koboldcpp/gemma-4-12B-it";
let refusals=0,refreshes=0,routed;
webContext.fetch=async (url,options)=>{
  if(url.endsWith("/models")){
    refreshes++;
    return {ok:true,json:async()=>({data:[reviewModel,replacementModel].map(id=>({
      id,context_length:16384,supported_parameters:["response_format","reasoning_effort"],
      top_provider:{max_completion_tokens:1024}
    }))})};
  }
  if(!refusals++){
    return {ok:false,status:404,json:async()=>({error:{code:"no_worker_supports_features"}})};
  }
  routed=JSON.parse(options.body);
  const content=JSON.stringify({0:"Мы равны, | или он сильнее."});
  return {ok:true,json:async()=>({model:replacementModel,choices:[{finish_reason:"stop",message:{content}}]})};
};
assert.deepEqual(await teamScene("fast","Changed worker capabilities"),draftLines);
assert.equal(refreshes,1);
assert.equal(refusals,2);
assert.deepEqual(routed.models,[reviewModel,replacementModel]);
assert.equal(routed.reasoning_effort,undefined);
assert.equal(routed.response_format,undefined);
clock+=6*60000;
webContext.fetch=oldHordeFetch;
reviewReply="abort";
await assert.rejects(vm.runInContext("FerryHorde",webContext).translate({
  from:"ko",to:"ru",dialogue:true,texts:["나와 동수이거나,","혹은 반수 위다."],positions:[0,1],context:"Round three",mode:"team"
},new AbortController().signal),/Paused/);
hasAccount=false;
await assert.rejects(teamScene("team","Deep in the woods"),/Sign in/);
await assert.rejects(askHorde("Chapter one"),/Sign in/,"Guests cannot reuse the AI phrase cache.");
await assert.rejects(vm.runInContext("FerryHorde",webContext).translate({from:"ko",to:"ru",texts:["왜?"]},controller.signal),/Sign in/);
assert.equal(callsToHorde,13);
console.log("Signed-in AI Horde requests use chapter context and isolated caching. Guest requests are blocked.");

// A busy preferred model must not hold Standard mode behind a queue that
// Fast mode would already consider crowded.
const hordeRoutingContext=vm.createContext({Date,Map,Set,AbortController,URL,setTimeout,clearTimeout,
  FerryAccount:{aiSession:async()=>new AbortController().signal},FerryDevice:{usableDialogue:()=>true}});
for(const name of ["model-data","effects","dialogue","horde"])
  vm.runInContext(fs.readFileSync(new URL(name+".js",root),"utf8"),hordeRoutingContext);
const hordeRouteRequests=[];
const routingCards=[
  {id:"Qwen/Qwen4-35B-A3B",context_length:8192,top_provider:{max_completion_tokens:512},x_horde:{queued:3000,workers:1}},
  {id:"Qwen/Qwen3.8-Flash-Next",context_length:8192,top_provider:{max_completion_tokens:512},x_horde:{queued:3000,workers:1}},
  {id:"koboldcpp/gemma-4-12B-it",context_length:8192,top_provider:{max_completion_tokens:512},x_horde:{queued:100,workers:2}}
];
hordeRoutingContext.fetch=async(url,options)=>{
  if(url.endsWith("/models"))return {ok:true,json:async()=>({data:routingCards})};
  const body=JSON.parse(options.body);hordeRouteRequests.push(body);
  return {ok:true,json:async()=>({model:"koboldcpp/gemma-4-12B-it",choices:[
    {finish_reason:"stop",message:{content:'{"0":"Где поезд?"}'}}
  ]})};
};
const route=await vm.runInContext("FerryHorde",hordeRoutingContext).translate({from:"en",to:"ru",texts:["Where is the train?"],mode:"standard"},new AbortController().signal);
assert.equal(route.texts[0],"Где поезд?");
assert.equal(hordeRouteRequests[0].model,"koboldcpp/gemma-4-12B-it","Standard mode should skip preferred models already beyond the crowded queue threshold.");
console.log("AI Horde Standard routing skips crowded preferred queues when a compatible model has capacity.");
const estimated=vm.createContext({Date,Map,Set,AbortController,URL,setTimeout,clearTimeout,
  FerryAccount:{aiSession:async()=>new AbortController().signal},FerryDevice:{usableDialogue:()=>true}});
for(const name of ["model-data","effects","dialogue","horde"])
  vm.runInContext(fs.readFileSync(new URL(name+".js",root),"utf8"),estimated);
let capacityChecks=0;
const queueChoices=[];
estimated.fetch=async(url,opts)=>{
  if(url.endsWith("/models"))return {ok:true,json:async()=>({data:routingCards.map(c=>({...c,x_horde:{queued:900,workers:2}}))})};
  if(url.includes("status/models")){
    assert.equal(opts.credentials,"omit");assert.equal(opts.body,undefined);
    capacityChecks++;
    return {ok:true,json:async()=>routingCards.map((c,i)=>({name:c.id,eta:[139,7,4][i],count:2,performance:12}))};
  }
  const {model}=JSON.parse(opts.body);queueChoices.push(model);
  return {ok:true,json:async()=>({model,choices:[{finish_reason:"stop",message:{content:'{"0":"Где поезд?"}'}}]})};
};
const ranking=vm.runInContext("FerryHorde",estimated);
const ask=from=>ranking.translate({from,to:"ru",texts:["Where is the train?"],mode:"standard"},new AbortController().signal);
await ask("en");
ranking.feedback(routingCards[1].id,"en","ru",0,3);
await ask("en");await ask("es");
assert.deepEqual(queueChoices,[routingCards[1].id,routingCards[2].id,routingCards[1].id]);
assert.equal(capacityChecks,1,"Reusing an active roster must not request fresh metadata for each panel.");
console.log("Horde uses public wait estimates and keeps rejected worker feedback specific to a language pair.");
{
  const requests=[],deadlines=[];
  estimated.setTimeout=(fn,ms)=>{deadlines.push(ms);return setTimeout(fn,ms);};
  estimated.fetch=async(url,opts)=>{
    const data=JSON.parse(opts.body);requests.push(data);
    const model=data.models?.[0]||data.model;
    return {ok:true,json:async()=>({model,choices:[{finish_reason:"stop",message:{content:'{"0":"Где поезд?"}'}}]})};
  };
  for(const [mode,recovery] of [["standard",false],["standard",true],["fast",false]]){
    await ranking.translate({from:"en",to:"ru",texts:["Where is the train?"],mode,recovery},new AbortController().signal);
  }
  assert.deepEqual(deadlines,[65000,45000,38000]);
  assert.equal(requests[0].model,routingCards[2].id);
  assert.equal(requests[1].models.length,2);
  assert.ok(requests[1].models.every(id=>id!==routingCards[1].id));
  assert.equal(requests.length,3,"A recovery request goes to one queue, never a fan-out.");
  await ranking.translate({from:"en",to:"ru",texts:["Where is the train?"],mode:"fast",repairLimit:16000},new AbortController().signal);
  assert.ok(deadlines.at(-1)>0&&deadlines.at(-1)<=16000,"Fast limits the initial wait with phone recovery.");
  await ranking.translate({from:"en",to:"ru",texts:["Where is the train?"],mode:"fast",revision:true,repairLimit:2300},new AbortController().signal);
  assert.ok(deadlines.at(-1)>0&&deadlines.at(-1)<=2300,"Do not restart the entire timeout on a later repair.");
}
// A review can be fluent and still contradict a number. Prefer a
// complete alternative, preserve the source of each bubble on cache hits.
const mixedAI=vm.createContext({
  URL,AbortController,setTimeout,clearTimeout,console,document:{hidden:false},navigator:{},
  FerryLanguage:{detect:()=>"en"},FerryData:env.FerryData,
  FerryAccount:{aiSession:async()=>new AbortController().signal},
  FerryCloudAI:{available:()=>true,translate:async()=>({texts:["У неё 13 ключей.","Не открывай дверь!"]})}
});
mixedAI.window=mixedAI;
for(const name of ["model-data","effects","dialogue","horde","device"])
  vm.runInContext(fs.readFileSync(new URL(name+".js",root),"utf8"),mixedAI);
let generations=0;
mixedAI.fetch=async(url,options)=>{
  if(url.endsWith("/models"))return {ok:true,json:async()=>({data:[routingCards[2]]})};
  generations++;
  const request=JSON.parse(options.body);
  const {draft}=JSON.parse(request.messages[1].content);
  const content=JSON.stringify({0:draft?"У неё 18 ключей.":"У неё 12 ключей.",1:"Открой дверь!"});
  return {ok:true,json:async()=>({model:request.model,choices:[{finish_reason:"stop",message:{content}}]})};
};
const mixedScene=async()=>mixedAI.FerryDevice.translate({lang:"en",items:[{type:"image",regions:[
  {text:"She has 12 keys.",lang:"en"},{text:"Don't open the door!",lang:"en"}
]}]},"ru","",()=>{},()=>false,()=>true,{engine:"horde",hordeMode:"all",chapter:"The locked door"});
const mixedRows=(await mixedScene()).items[0].regions;
assert.deepEqual(Array.from(mixedRows,r=>[r.translated,r.translationProvider,r.translationModel]),[
  ["У неё 12 ключей.","AI Horde",routingCards[2].id],["Не открывай дверь!","Context AI",undefined]]);
assert.equal(generations,2);
mixedAI.fetch=async(url,options)=>{
  if(url.endsWith("/models"))return {ok:true,json:async()=>({data:[routingCards[2]]})};
  generations++;
  return {ok:true,json:async()=>({model:JSON.parse(options.body).model,choices:[
    {finish_reason:"stop",message:{content:'{"0":"У неё 12 ключей."}'}}]})};
};
const repeatScene=async()=>mixedAI.FerryDevice.translate({lang:"en",items:[{type:"image",regions:[
  {text:"She has 12 keys.",lang:"en"}
]}]},"ru","",()=>{},()=>false,()=>true,{engine:"horde",hordeMode:"standard",chapter:"The locked door"});
for(let pass=0;pass<2;pass++){
  const rec=(await repeatScene()).items[0].regions[0];
  assert.deepEqual([rec.translated,rec.translationProvider,rec.translationModel],["У неё 12 ключей.","AI Horde",routingCards[2].id]);
}
assert.equal(generations,3,"An attributed cache hit must not send another AI request.");
// Fresh and cached drafts must not silently change a visible countdown.
const clockScene=()=>mixedAI.FerryDevice.translate({lang:"en",items:[{type:"image",regions:[
  {text:"Only 17 minutes remain.",lang:"en"}
]}]},"ru","",()=>{},()=>false,()=>true,{engine:"horde",hordeMode:"standard",chapter:"A timetable"});
let minutes="71";
mixedAI.fetch=async(url,options)=>{
  if(url.endsWith("/models"))return {ok:true,json:async()=>({data:[routingCards[2]]})};
  return {ok:true,json:async()=>({model:JSON.parse(options.body).model,choices:[
    {finish_reason:"stop",message:{content:JSON.stringify({0:"Осталось всего "+minutes+" минут."})}}]})};
};
assert.ok((await clockScene()).items[0].regions[0].translationIssue);
minutes="семнадцать";
assert.equal((await clockScene()).items[0].regions[0].translated,"Осталось всего семнадцать минут.");
for(const [lang,line] of [["ko","문을 열지 마!"],["ja","ドアを開けないで！"],["zh","别开门！"],["es","¡No abras la puerta!"],["en","Don't open the door!"]]){
  assert.equal(mixedAI.FerryDevice.usableDialogue("Открой дверь!",line,lang,"ru"),false,lang);
  assert.equal(mixedAI.FerryDevice.usableDialogue("Не открывай дверь!",line,lang,"ru"),true,lang);
}
const horde=vm.runInContext("FerryHorde",mixedAI);
for(const [source,good,bad] of [
  ["离开船还有八分钟。","The ship sails in eight minutes.","We leave the ship in eight minutes."],
  ["離開船還有15分鐘。","The ferry departs in 15 minutes.","We get off the ferry in 15 minutes."]
]){
  assert.ok(mixedAI.FerryDevice.usableDialogue(good,source,"zh","en"));
  assert.equal(mixedAI.FerryDevice.usableDialogue(bad,source,"zh","en"),false);
}
assert.ok(mixedAI.FerryDevice.usableDialogue("We leave the ship now.","现在我们离开船。","zh","en"));
mixedAI.fetch=async()=>({ok:true,json:async()=>({choices:[{finish_reason:"stop",message:{
  content:'{"0":"А","\\u0030":"Б"}'
}}]})});
const duplicate=await horde.translate({from:"en",to:"ru",texts:["Here"],mode:"standard"},new AbortController().signal);
assert.ok(!duplicate.texts.some(Boolean),"Duplicate response IDs cannot overwrite another bubble.");
console.log("Provider attribution, review number conflicts, duplicate keys and five-language prohibitions passed.");
