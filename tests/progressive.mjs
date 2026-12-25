import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
const source=fs.readFileSync(new URL("../reader/flow.js",import.meta.url),"utf8");
const rows=new Map(),ready=[];
let showFirst,showLast;
const first=new Promise(resolve=>showFirst=resolve),slow=new Promise(resolve=>showLast=resolve);
const doc={title:"Chapter",items:[{type:"text",lang:"en",text:"Opening"},{type:"image",ocr:"pending"},{type:"image",ocr:"pending"}],lang:"en",languages:["en"]};
let cleaned=false;
const env=vm.createContext({Date,Map,Set,Math,setTimeout,clearTimeout,
  FerryLanguage:{describe:()=>structuredClone(doc),analyze:async(s,p,r,d,o,h)=>{
    for(const i of [1,2]){
      if(h.page.items[i].ocr==="ready")continue;
      if(i===2)await slow;
      if(!r())return;
      h.page.items[i].regions=[{text:"Bubble "+i,lang:"en"}];
      h.page.items[i].ocr="ready";h.ready(i);
    }
  }},
  FerryDevice:{cancel(){cleaned=true;},translate:async d=>({engine:"test engine",translatedTitle:"Title",
    items:d.items.map(i=>i.type==="text"?{...i,translated:"T "+i.text}:{...i,regions:i.regions.map(r=>({...r,translated:"T "+r.text}))})})},
  FerryData:{read:async(_,keys)=>keys.map(k=>rows.get(k)),write:async(_,vals)=>vals.forEach(([k,v])=>v===null?rows.delete(k):rows.set(k,v))}});
vm.runInContext(fs.readFileSync(new URL("../reader/effects.js",import.meta.url),"utf8"),env);
vm.runInContext(fs.readFileSync(new URL("../reader/dialogue.js",import.meta.url),"utf8"),env);
vm.runInContext(fs.readFileSync(new URL("../reader/horde.js",import.meta.url),"utf8"),env);
const FerryFlow=vm.runInContext(source+"\nFerryFlow",env);
assert.equal(FerryFlow.statusLabel({complete:true,failed:0,partial:20}),"Review needed");
assert.equal(FerryFlow.statusLabel({complete:true,failed:0,partial:0}),"Ready");
assert.equal(FerryFlow.statusLabel({complete:false,running:true,failed:0,partial:0}),"Preparing chapter");
const work=[];
env.PanelHost={translationWork:message=>work.push(JSON.parse(message))};
env.document=Object.assign(new EventTarget(),{hidden:false});
let chapter=await FerryFlow.create({}, {}, {item(i){ready.push(i);if(i===1&&chapter.state(i)==="ready")showFirst();}});
chapter.select("ru","",{});
const firstRun=work[0].run;
assert.equal(work[0].running,true);
assert.equal(work[0].token,chapter.token);
env.document.hidden=true;
env.document.dispatchEvent(new Event("visibilitychange"));
await first;assert.equal(chapter.state(1),"ready");assert.equal(chapter.state(2),"scan");assert.equal(chapter.status().complete,false);
assert.equal(work.at(-1).processed,2);
assert.equal(work.at(-1).scanned,1);
env.panelPauseTranslation({run:firstRun});
assert.equal(chapter.status().running,false);
assert.equal(chapter.resume(),false,"A manual notification pause must not restart on foreground return.");
assert.equal(work.at(-1).running,false);
await chapter.flush();assert.ok(cleaned);assert.deepEqual(rows.get(chapter.keys[1]).regions[0].translated,"T Bubble 1");
let finish;
const final=new Promise(resolve=>finish=resolve);
chapter=await FerryFlow.create({}, {}, {finished:finish},chapter.header());
assert.equal(chapter.state(1),"ready");showLast();chapter.start();
assert.notEqual(work.at(-1).run,firstRun);
env.panelPauseTranslation({run:firstRun});
assert.equal(chapter.status().running,true,"An old notification cannot pause a new run.");
await final;assert.equal(chapter.state(2),"ready");assert.equal(chapter.status().complete,true);
await new Promise(resolve=>setImmediate(resolve));
assert.equal(work.at(-1).running,false);
assert.equal(env.panelPauseTranslation,undefined);
assert.equal(work.at(-2).processed,3);
let releaseBackground;
const backgroundGate=new Promise(resolve=>releaseBackground=resolve);
const previousAnalyze=env.FerryLanguage.analyze;
env.FerryLanguage.analyze=async(...args)=>{await backgroundGate;return previousAnalyze(...args);};
let finishBackground;
const backgroundFinished=new Promise(resolve=>finishBackground=resolve);
const backgroundResume=await FerryFlow.create({}, {}, {finished:finishBackground});
backgroundResume.select("ru","",{});
const backgroundRun=work.at(-1).run;
env.panelPauseTranslation({run:backgroundRun,manual:false});
assert.equal(backgroundResume.status().running,false);
assert.equal(backgroundResume.resume(),true,"A system service interruption should resume on foreground return.");
releaseBackground();
await backgroundFinished;
assert.equal(backgroundResume.status().complete,true);
env.FerryLanguage.analyze=previousAnalyze;
await new Promise(resolve=>setImmediate(resolve));
const scanOnly=await FerryFlow.create({}, {}, {});
scanOnly.start();
assert.equal(work.at(-1).scanning,true);
await new Promise(resolve=>setImmediate(resolve));
assert.equal(work.at(-1).running,false,"Stop the scan-only service when no target has been chosen.");
const early=await FerryFlow.create({}, {}, {});
early.start();
const scanRun=work.at(-1).run;
early.select("ru","",{});
assert.equal(work.at(-1).run,scanRun,"Keep a single service while switching from OCR to translation.");
assert.equal(work.at(-1).scanning,false);
early.dispose();
assert.equal(work.at(-1).running,false);
delete env.PanelHost;
delete env.document;
console.log("The first panel was translated while the second was held. Resume reused the first panel’s cached translation.");

// Simulate a hidden Android WebView with fast test timers. Do not advance
// the chapter until its own completion callback runs.
{
  const messages=[],phases=[],waits=[];
  const hidden=vm.createContext({document:{hidden:true},clearTimeout,
    setTimeout:(fn,ms)=>{waits.push(ms);return setTimeout(fn,Math.min(12,ms));},
    FerryData:env.FerryData,FerryDialogue:vm.runInContext("FerryDialogue",env),FerryLanguage:{describe:src=>structuredClone(src)},
    PanelHost:{translationWork:s=>messages.push(JSON.parse(s))},FerryDevice:{cancel(){}}});
  const flow=vm.runInContext(source+"\nFerryFlow",hidden);
  const image=(text,extra={})=>({type:"image",ocr:"ready",regions:[{lang:"en",text,box:[.2,.2,.4,.1]}],...extra});
  const run=async(items,handler)=>{
    let finish,job;
    const done=new Promise(resolve=>finish=resolve);
    job=await flow.create({title:"",lang:"en",comic:true,items},{},{
      status(){phases.push(job.status().phase);handler?.(job);},finished:finish});
    job.select("ru","",{engine:"horde"});
    await done;
    await new Promise(resolve=>setImmediate(resolve));
    return job;
  };
  let scans=0,network=0,accepted=0;
  hidden.FerryLanguage.analyze=async(_s,_p,_a,_d,_o,h)=>{
    scans++;
    assert.ok(h.page.items[1].detailedRetry);
    assert.equal(h.page.items[0].ocr,"ready");
    const it=h.page.items[1];
    Object.assign(it,{ocr:"ready",ocrReview:false,digest:"same",
      regions:[{text:"Recovered",lang:"en",box:[.2,.2,.4,.1]}]});
    h.ready(1);
  };
  hidden.FerryDevice.translate=async subset=>({engine:"AI Horde",items:subset.items.map(it=>({...it,
    regions:it.regions.map(r=>{
      if(r.text==="First")accepted++;
      if(r.text==="Recovered"&&++network===1)return {...r,translationIssue:"Network timed out."};
      return {...r,translated:"Перевод",translationIssue:""};
    })}))});
  const recovered=await run([image("First"),image("Missed",{ocrReview:true,digest:"same"})]);
  assert.equal(recovered.status().ready,2);
  assert.deepEqual([scans,accepted,network],[1,1,2]);
  assert.ok(phases.includes("Rescanning missed text")&&phases.includes("Retrying unfinished translations"));
  assert.equal(new Set(messages.map(m=>m.run)).size,1,"Retries keep the same foreground notification.");
  assert.equal(messages.filter(m=>!m.running).length,1);
  assert.equal(messages.at(-1).running,false);
  {
    let now=100000;
    hidden.Date=class extends Date {static now(){return now;}};
    hidden.FerryDevice.translate=async(subset,_to,_from,progress)=>{
      const start=messages.length;
      for(const [delta,done] of [[1000,1],[19000,2],[20000,2],[20000,8]]){
        now+=delta;progress("private download name",done,10);
      }
      assert.equal(messages.length-start,2,"Only new progress can renew background CPU protection.");
      assert.ok(!JSON.stringify(messages).includes("private download name"));
      return {engine:"test",items:subset.items.map(i=>({...i,regions:i.regions.map(r=>({...r,translated:"Да"}))}))};
    };
    const transferred=await run([image("Yes")]);
    assert.equal(transferred.status().ready,1);
    hidden.Date=Date;
  }
  let permanentCalls=0;
  hidden.FerryDevice.translate=async subset=>{permanentCalls++;return {engine:"test",
    items:subset.items.map(it=>({...it,regions:it.regions.map(r=>({...r,translationIssue:"Daily allowance reached."}))}))};};
  assert.equal((await run([image("Blocked")])).status().partial,1);
  assert.equal(permanentCalls,1,"Never loop on an exhausted allowance.");
  let failures=0;
  hidden.FerryDevice.translate=async subset=>{failures++;return {engine:"test",
    items:subset.items.map(it=>({...it,regions:it.regions.map(r=>({...r,translationIssue:"Network timed out."}))}))};};
  assert.equal((await run([image("No response")])).status().partial,1);
  assert.equal(failures,3,"Uninterrupted failures must still leave a usable reader.");
  assert.ok(waits.includes(500)&&waits.includes(2500));
  let paused;
  const stopping=run([image("Pause")],job=>{
    if(!paused&&job.status().phase==="Retrying unfinished translations"){paused=job;job.pause(true);}
  });
  await new Promise(resolve=>setTimeout(resolve,45));
  assert.ok(paused&&!paused.status().running);
  assert.equal(failures,4,"Manual pause cancels scheduled requests.");
  hidden.FerryDevice.translate=async subset=>({engine:"test",items:subset.items.map(it=>({...it,
    regions:it.regions.map(r=>({...r,translated:"Перевод",translationIssue:""}))}))});
  paused.start();await stopping;
  hidden.FerryLanguage.analyze=async(_s,_p,_a,_d,_o,h)=>{
    Object.assign(h.page.items[0],{ocr:"ready",ocrReview:false,regions:[]});h.ready(0);
  };
  const original=image("Keep me",{ocrReview:true,digest:"same",outputTarget:"ru"});
  Object.assign(original.regions[0],{edited:true,translated:"Моя правка"});
  const retained=await run([original]);
  assert.equal(retained.doc.items[0].regions[0].translated,"Моя правка");
  assert.equal(retained.status().partial,1,"Empty rescans preserve the previous translation and warning.");
  hidden.FerryLanguage.analyze=async(_s,_p,_a,_d,_o,h)=>{
    Object.assign(h.page.items[0],{ocr:"ready",ocrReview:false,regions:[
      {lang:"en",text:"New line",box:[.2,.7,.3,.1]}]});h.ready(0);
  };
  const combined=await run([original]);
  assert.deepEqual(Array.from(combined.doc.items[0].regions,r=>r.text),["Keep me","New line"]);
  assert.equal(combined.doc.items[0].regions[0].translated,"Моя правка");
  assert.equal(combined.doc.items[0].regions[1].translated,"Перевод");
  assert.equal(combined.status().partial,1,"Disjoint detections are preserved with an honest review flag.");
  console.log("Hidden retries, cooldown bounds, manual pause, quota handling and edit preservation passed.");
}

const edited={box:[.1,.25,.2,.1],text:"Corrected dialogue",translated:"A saved edit",edited:true};
const previous={box:[.71,.66,.19,.12],text:"Missed caption",translated:"Another edit",edited:true,manual:true};
const added={box:[.4,.1,.18,.1],text:"New OCR line"};
const corrected=FerryFlow.preserveCorrections([added,{box:[.102,.251,.199,.098],text:"Old reading"}],[edited,previous]);
assert.equal(corrected[0].text,added.text);
assert.equal(corrected[1].translated,"A saved edit");
assert.equal(corrected[2].text,"Missed caption");
const joined={box:[.099,.25,.203,.22],text:"A newly recognized second line"};
assert.equal(FerryFlow.preserveCorrections([joined],[{...edited,manual:true}]).length,1);
assert.equal(FerryFlow.preserveCorrections([joined],[edited])[0].text,joined.text);
const ambiguous=[
  {box:[.1,.25,.2,.1],text:"First OCR"},
  {box:[.1,.35,.2,.1],text:"Second OCR"}
];
const ambiguousEdit={box:[.1,.25,.2,.2],text:"Manual source",translated:"Manual target",edited:true};
const ambiguousResult=FerryFlow.preserveCorrections(ambiguous,[ambiguousEdit]);
assert.equal(ambiguousResult.length,2);
assert.ok(ambiguousResult.every(row=>!row.edited),
  "Do not move a saved correction when two OCR boxes are equally plausible matches.");
const swappedOriginal=[
  {box:[.12,.10,.24,.10],text:"First bubble",translated:"Old first"},
  {box:[.12,.42,.24,.10],text:"Second bubble",translated:"Old second"}
];
const swappedOutput=[
  {...swappedOriginal[1],translated:"New second"},
  {...swappedOriginal[0],translated:"New first"}
];
const swappedResult=FerryFlow.mergeTranslations(swappedOriginal,swappedOutput);
const echoes=[3,5].map(publisherLine=>({text:"Toc!",unplaced:true,publisherLine}));
const assigned=FerryFlow.mergeTranslations(echoes,[{...echoes[1],translated:"Tap!"},{...echoes[0],translated:"Knock!"}]);
assert.deepEqual(Array.from(assigned,r=>r.translated),["Knock!","Tap!"]);
assert.deepEqual(Array.from(swappedResult,row=>row.translated),["New first","New second"],
  "A reordered provider response must stay attached to the matching OCR bubble.");
const repeatedOriginal=[
  {box:[.12,.10,.24,.10],text:"Same bubble",translated:"Old top"},
  {box:[.12,.42,.24,.10],text:"Same bubble",translated:"Old bottom"}
];
const repeatedOutput=[
  {text:"Same bubble",translated:"Unsafe A"},
  {text:"Same bubble",translated:"Unsafe B"}
];
const repeatedResult=FerryFlow.mergeTranslations(repeatedOriginal,repeatedOutput);
assert.deepEqual(Array.from(repeatedResult,row=>row.translated),Array.from(repeatedOriginal,row=>row.translated),
  "Repeated source text without geometry must not be assigned by array order.");
console.log("Rescanning preserves edits at matching positions and keeps newly discovered dialogue.");

const scan=env.FerryLanguage.analyze;
const translate=env.FerryDevice.translate;
// Reprocessing an edition rebuilds the snapshot under a different chapter
// ID. Only edits for the same source, bytes and destination can be restored.
const savedEdition={url:"https://example.test/1",id:"original",target:"ru",items:["a","b","c"].map(originalURL=>
  ({type:"image",originalURL,digest:"same",regions:[edited,previous]}))};
env.FerryLanguage.describe=()=>({...doc,url:savedEdition.url,id:"rescan",recognition:44,
  items:["a","b","other"].map(originalURL=>({type:"image",originalURL,ocr:"pending",regions:[]}))});
env.FerryLanguage.analyze=async(s,p,r,d,o,h)=>{
  for(const [i,item] of h.page.items.entries()){
    Object.assign(item,{ocr:"ready",digest:i===1?"changed":"same",regions:[{box:edited.box,text:"Fresh OCR",lang:"en"}]});
    h.ready(i);
  }
};
const repair=await FerryFlow.create({}, {}, {});
repair.restoreEdits(savedEdition);
assert.equal(repair.doc.items[0].regions.length,0,"Old lettering must stay hidden until the source digest is verified.");
const resumeRepair=structuredClone(repair.header());
const upgrade={token:"old",target:"ru",recognition:43};
savedEdition.items.forEach((item,i)=>rows.set("old/"+i,item));
for(const [saved,to] of [[resumeRepair,"ru"],[resumeRepair,"en"],[upgrade,"ru"]]){
  let done;
  const completed=new Promise(resolve=>done=resolve);
  const restored=await FerryFlow.create({}, {}, {finished:done},saved);
  restored.select(to,"",{});
  await completed;
  const result=restored.doc.items.map(item=>Array.from(item.regions,region=>region.translated));
  assert.deepEqual(result,[to==="ru"?[edited.translated,previous.translated]:["T Fresh OCR"],["T Fresh OCR"],["T Fresh OCR"]]);
  assert.equal(restored.header().pendingEdits,undefined);
  await restored.forget();
}

let releaseContext,readyForContext,finishContext;
const waitForContext=new Promise(resolve=>releaseContext=resolve);
const contextPending=new Promise(resolve=>readyForContext=resolve);
const contextFinished=new Promise(resolve=>finishContext=resolve);
const batches=[];
env.FerryLanguage.describe=()=>({...doc,comic:true,items:[1,2,3].map(()=>({type:"image",ocr:"pending",regions:[]}))});
env.FerryLanguage.analyze=async(s,p,r,d,o,h)=>{
  for(const [i,item] of h.page.items.entries()){
    if(i===1){readyForContext();await waitForContext;}
    if(!r())return;
    Object.assign(item,{ocr:"ready",regions:[{text:"Bubble "+i,lang:"en"}]});h.ready(i);
  }
};
env.FerryDevice.translate=async(d,...args)=>{batches.push(d.items.length);return translate(d,...args);};
const contextual=await FerryFlow.create({}, {}, {finished:finishContext});
contextual.select("ru","",{engine:"ai"});
await contextPending;
assert.deepEqual(batches,[],"Context AI waits for nearby OCR before sending the first sparse batch.");
releaseContext();
await contextFinished;
assert.deepEqual(batches,[3]);
env.FerryLanguage.analyze=scan;

const failedImage="A panel image could not be loaded.";
let scanAttempts=0;
env.FerryLanguage.describe=()=>({...doc,recognition:32,comic:true,items:[
  {type:"image",ocr:"ready",regions:[{text:"Continuing dialogue",lang:"en"}]},
  {type:"image",ocr:"pending",regions:[]}
]});
env.FerryLanguage.analyze=async(s,p,r,d,o,h)=>{
  assert.equal(h.page.items[0].ocr,"ready","Switching engines reuses successful recognition.");
  const panel=h.page.items[1];
  assert.equal(panel.ocr,"pending");
  assert.equal(panel.ocrIssue,undefined,"Retry clears the previous media error.");
  if(++scanAttempts===1)Object.assign(panel,{ocr:"failed",ocrIssue:failedImage});
  else Object.assign(panel,{ocr:"ready",ocrReview:false,regions:[{text:"Recovered dialogue",lang:"en"}]});
  h.ready(1);
};
env.FerryDevice.translate=async(d,to,o,progress,p,a,{engine})=>{
  progress(engine==="ai"?"Translating with Context AI":"Preparing Russian on this device",0,0);
  if(engine!=="ai")return translate(d);
  return {engine:"Original where translation is unavailable",items:d.items.map(i=>({...i,regions:i.regions.map(r=>
    ({...r,translated:r.text,translationIssue:"Daily allowance reached.",aiIssue:"Daily allowance reached."}))}))};
};
let end;
const aiFinished=new Promise(resolve=>end=resolve);
const aiChapter=await FerryFlow.create({}, {}, {finished:end});
aiChapter.select("ru","",{engine:"ai"});
await aiFinished;
assert.equal(aiChapter.status().scanIssue,"");
assert.equal(scanAttempts,2,"The failed panel should recover without a reader action.");
assert.equal(aiChapter.status().ready,0);
assert.equal(aiChapter.status().failed,0);
assert.equal(aiChapter.status().partial,2,"Both panels keep their quota warning without retrying the exhausted service.");
const localFinished=new Promise(resolve=>end=resolve),phases=[];
const localChapter=await FerryFlow.create({}, {}, {finished:end,status(){phases.push(localChapter.status().phase);}},aiChapter.header());
localChapter.select("ru","",{engine:"device"});
await localFinished;
assert.ok(phases.includes("Preparing Russian on this device"));
assert.equal(localChapter.status().phase,"");
assert.equal(localChapter.status().scanIssue,"");
assert.equal(localChapter.status().aiIssue,"");
assert.equal(localChapter.status().ready,2);
assert.equal(localChapter.doc.items[1].regions[0].translated,"T Recovered dialogue");
assert.equal(scanAttempts,2);
console.log("Automatic image recovery and switching a resumed chapter to offline translation preserve successful recognition.");

const historyBatches=[];
const longLine=i=>"Diálogo "+i+" con contexto ".repeat(8);
env.FerryLanguage.describe=()=>({...doc,title:"Hacia Arin",lang:"es",comic:true,
  items:Array.from({length:18},(_,i)=>({type:"image",ocr:"ready",regions:[{lang:"es",text:longLine(i)}]}))
});
let retrying=false;
env.FerryDevice.translate=async(d,to,o,p,c,a,settings)=>{
  historyBatches.push({settings,lines:d.items.map(it=>it.regions[0].text)});
  const result=await translate(d);
  for(const item of result.items){
    const region=item.regions[0];
    region.translationIssue=!retrying&&[longLine(3),longLine(11)].includes(region.text)?"Retry":"";
  }
  return result;
};
let finishPass;
const firstPass=new Promise(resolve=>finishPass=resolve);
const story=await FerryFlow.create({}, {}, {finished:()=>finishPass()});
story.select("en","",{engine:"horde"});
await firstPass;
assert.equal(story.status().partial,2);
const history=historyBatches.at(-1).settings.chapter;
assert.ok(history.length<=1050);
assert.ok(history.startsWith("Hacia Arin → Title\n"));
assert.ok(history.endsWith(longLine(15)+" → T "+longLine(15)),"The most recent bilingual pair is complete.");
assert.ok(!history.includes(longLine(11)),"A failed translation cannot become chapter memory.");
retrying=true;
const secondPass=new Promise(resolve=>finishPass=resolve);
story.retryRemaining();
await secondPass;
assert.equal(story.status().partial,0);
const retries=historyBatches.slice(-2);
assert.deepEqual(retries.map(batch=>[...batch.lines]),[[longLine(3)],[longLine(11)]]);
assert.ok(retries.every(batch=>batch.settings.retrying));
assert.equal(retries[0].settings.neighbors.after[0].text,longLine(4));
assert.equal(retries[1].settings.neighbors.before.at(-1).text,longLine(10));
console.log("Chapter memory keeps the latest complete exchanges and retries isolated scenes with their own neighbors.");

// A one-syllable object can recur with a different particle after a scene change.
const koreanLines=Array.from({length:18},(_,i)=>"잠시 기다려 "+i+".");
koreanLines[2]="눈만 보고 알았어.";
koreanLines[16]="그의 눈을?";
env.FerryLanguage.describe=()=>({...doc,title:"산책",lang:"ko",comic:true,
  items:koreanLines.map(text=>({type:"image",ocr:"ready",regions:[{lang:"ko",text}]}))
});
const koreanPass=new Promise(resolve=>finishPass=resolve);
const koreanStory=await FerryFlow.create({}, {}, {finished:finishPass});
koreanStory.select("en","",{engine:"horde"});
await koreanPass;
const laterScene=historyBatches.find(batch=>batch.lines.includes(koreanLines[16]));
assert.ok(laterScene.settings.chapter.includes(koreanLines[2]+" → T "+koreanLines[2]));

koreanLines[2]="저는 하늘입니다.";
koreanLines[3]="자신을 제온이라고 소개했던 남자.";
koreanLines[4]="카르단님께서 오십니다.";
koreanLines[15]="카르단의 계약자!";
koreanLines[16]="하늘선생을 만났니?";
koreanLines[17]="제온 신부님.";
const namePass=new Promise(resolve=>finishPass=resolve);
const nameStory=await FerryFlow.create({}, {}, {finished:finishPass});
nameStory.select("ru","",{engine:"horde"});
await namePass;
const namedScene=historyBatches.find(batch=>batch.lines.includes(koreanLines[16]));
const referenced=historyBatches.find(batch=>batch.lines.includes(koreanLines[15]));
assert.ok(referenced.settings.chapter.includes(koreanLines[4]+" → T "+koreanLines[4]),
  "An honorific with no preceding space can be dropped on a later possessive name.");
assert.ok(namedScene.settings.chapter.includes(koreanLines[2]+" → T "+koreanLines[2]));
assert.ok(namedScene.settings.chapter.includes(koreanLines[3]+" → T "+koreanLines[3]),
  "An introduction should follow the character even when addressed by a new title.");
assert.ok(namedScene.settings.chapter.indexOf(koreanLines[2])<namedScene.settings.chapter.indexOf(koreanLines[10]),
  "An older name reference must precede the recent exchange in the prompt.");

koreanLines.splice(0,9,"하나","둘","셋","넷","시작했다.","결단을 내린 레이는.","영혼을 '찢었다.'","그 후","몇 년이 흘렀다.");
const splitPass=new Promise(resolve=>finishPass=resolve);
const splitStory=await FerryFlow.create({}, {}, {finished:finishPass});
splitStory.select("ru","",{engine:"horde"});
await splitPass;
const namedAction=historyBatches.find(batch=>batch.lines.includes(koreanLines[5]));
assert.ok(namedAction.lines.includes(koreanLines[6]),"A period on a topic and a closing quote must not separate an action from its subject.");

env.window=env;
env.AbortController=AbortController;
env.FerryAccount={aiSession:async()=>new AbortController().signal};
env.FerryLanguage.detect=()=>"es";
for(const name of ["model-data","device"]){
  vm.runInContext(fs.readFileSync(new URL("../reader/"+name+".js",import.meta.url),"utf8"),env);
}
const spanish=["Anoche vi a Ana.","Se lo di.","Anoche vi a Pedro.","Se lo di.","¡No!","Arin","¿Qué quieres decir?","¡Socorro!"];
assert.ok(env.FerryDevice.usableDialogue("Los Ángeles","Los Ángeles","es","en"));
assert.ok(!env.FerryDevice.usableDialogue("Estaba pensando en ti.","Estaba pensando en ti.","es","en"));
const sourcePage={lang:"es",items:[{type:"image",regions:spanish.map(text=>({text,lang:"es"}))}]};
const answers={
  en:["I saw Ana last night.","I gave it to her.","I saw Pedro last night.","I gave it to him.","No!","Arin","What do you mean?","Help!"],
  ru:["Вчера я видел Ану.","Я отдал это ей.","Вчера я видел Педро.","Я отдал это ему.","Нет!","Арин","Что ты хочешь сказать?","Помогите!"]
};
const requests=[];
env.fetch=async(url,request)=>{
  if(url.endsWith("/models"))return {ok:true,json:async()=>({data:
    ["Qwen/Qwen4-35B-A3B","Qwen/Qwen3.8-Flash-Next"].map(id=>({
      id,context_length:8192,top_provider:{max_completion_tokens:512}
    }))})};
  const {messages}=JSON.parse(request.body);
  const payload=JSON.parse(messages[1].content);
  requests.push(payload);
  const target=messages[0].content.includes("natural Russian")?"ru":"en";
  const values=payload.positions.map(index=>answers[target][index]);
  if(payload.positions.length===8){
    values[3]=spanish[3];
    values[6]=target==="en"?"What quieres decir?":"Что ты хочешь decir quieres?";
    values[7]=spanish[7];
  }
  const content=JSON.stringify({...values});
  return {ok:true,json:async()=>({choices:[{finish_reason:"stop",message:{content}}]})};
};
for(const target of ["en","ru"]){
  const start=requests.length;
  for(let read=0;read<2;read++){
    const translated=await env.FerryDevice.translate(sourcePage,target,"",()=>{},()=>false,()=>true,{engine:"horde",chapter:"Hacia Arin"});
    assert.deepEqual(Array.from(translated.items[0].regions,r=>r.translated),answers[target]);
  }
  assert.equal(requests.length,start+2,"A reread reuses validated results by target language and scene position.");
  assert.deepEqual(requests[start].positions,[0,1,2,3,4,5,6,7]);
  const revision=requests[start+1];
  assert.deepEqual(revision.positions,[3,6,7],"Only untranslated or mixed-language replies need a second request.");
  assert.deepEqual(Object.values(revision.lines),[spanish[3],spanish[6],spanish[7]]);
  assert.match(revision.context,/\[2\] Anoche vi a Pedro\.\n\[3\] Se lo di\./u);
  const partial=structuredClone(sourcePage);
  partial.items[0].regions.forEach((region,i)=>{
    if(i===3)region.translationIssue="Retry";
    else Object.assign(region,{translated:answers[target][i],translationProvider:"AI Horde"});
  });
  const fixed=await env.FerryDevice.translate(partial,target,"",()=>{},()=>false,()=>true,
    {engine:"horde",chapter:"Hacia Arin → Updated title",retrying:true});
  assert.deepEqual(Array.from(fixed.items[0].regions,r=>r.translated),answers[target]);
  assert.deepEqual(requests.at(-1).positions,[3],"Changed context must not resubmit completed sibling bubbles.");
}
console.log("Spanish dialogue retains distinct recipients in English and Russian, including partial AI Horde retries.");

const attempts=[];
env.fetch=async(url,{body})=>{
  const {model,messages}=JSON.parse(body);
  attempts.push(model);
  const {lines}=JSON.parse(messages[1].content);
  assert.deepEqual(Object.values(lines),["정말 그래?"]);
  const answer=model==="Qwen/Qwen3.8-Flash-Next"?"Правда?":"Правда.";
  const content=JSON.stringify({"0":answer});
  return {ok:true,json:async()=>({choices:[{finish_reason:"stop",message:{content}}]})};
};
const question={lang:"ko",items:[{type:"image",regions:[{lang:"ko",text:"정말 그래?"}]}]};
const result=await env.FerryDevice.translate(question,"ru","",()=>{},()=>false,()=>true,{engine:"horde"});
assert.deepEqual(attempts,["Qwen/Qwen4-35B-A3B","Qwen/Qwen3.8-Flash-Next"],
  "A rejected command or question should try a different compatible model immediately.");
assert.equal(result.items[0].regions[0].translated,"Правда?");

const followUp={lang:"ko",items:[{type:"image",regions:[{lang:"ko",text:"그래요? 벌써 떠났네?"}]}]};
for(const [target,reply] of [["en","Really? She's already gone."],["ru","Правда? Она уже ушла."]]){
  let calls=0;
  env.fetch=async()=>{
    calls++;
    const content=JSON.stringify({"0":reply});
    return {ok:true,json:async()=>({choices:[{finish_reason:"stop",message:{content}}]})};
  };
  const page=await env.FerryDevice.translate(followUp,target,"",()=>{},()=>false,()=>true,{engine:"horde"});
  assert.equal(page.items[0].regions[0].translated,reply.slice(0,-1)+"?");
  assert.equal(calls,1,"Keep the translated second question when the model dropped only its final question mark.");
}

const counted={lang:"ko",items:[{type:"image",regions:[
  {lang:"ko",text:"네 개 아닙니까?"},{lang:"ko",text:"두 시진이나 기다렸어."}
]}]};
for(const [target,wrong,right,time] of [
  ["en","Isn't there one?","Aren't there four?","I waited four hours."],
  ["ru","Разве одна?","Разве не четыре?","Я ждал четыре часа."]
]){
  const batches=[];
  env.fetch=async(url,{body})=>{
    const {lines,notes}=JSON.parse(JSON.parse(body).messages[1].content);
    batches.push(Object.values(lines));
    if(batches.length===1)assert.match(notes,/4 hours/);
    const content=JSON.stringify(batches.length===1?{0:wrong,1:time}:{0:right});
    return {ok:true,json:async()=>({choices:[{finish_reason:"stop",message:{content}}]})};
  };
  const page=await env.FerryDevice.translate(counted,target,"",()=>{},()=>false,()=>true,{engine:"horde"});
  assert.deepEqual(batches.map(batch=>batch.length),[2,1]);
  assert.deepEqual(Array.from(page.items[0].regions,r=>r.translated),[right,time]);
}

const address={lang:"ko",items:[{type:"image",regions:[{lang:"ko",text:"사부님!"},{lang:"ko",text:"여기요!"}]}]};
for(const [target,wrong,right,other] of [
  ["en","Sabu!","Master!","Over here!"],
  ["ru","Сучабу!","Учитель!","Сюда!"]
]){
  let calls=0;
  env.fetch=async(url,{body})=>{
    const {lines,notes}=JSON.parse(JSON.parse(body).messages[1].content);
    assert.match(notes,/Master/);
    if(calls)assert.deepEqual(Object.values(lines),["사부님!"]);
    const content=JSON.stringify(calls++?{0:right}:{0:wrong,1:other});
    return {ok:true,json:async()=>({choices:[{finish_reason:"stop",message:{content}}]})};
  };
  const page=await env.FerryDevice.translate(address,target,"",()=>{},()=>false,()=>true,
    {engine:"horde",chapter:"사부 왔어? → "+wrong});
  assert.deepEqual(Array.from(page.items[0].regions,r=>r.translated),[right,other]);
  assert.equal(calls,2);
}

// Keep a split question in reading order. An invalid reply should retry
// the whole sentence in its original slots and leave the next person alone.
for(const [lang,target,source,answers] of [
  ["ko","ru",["왜 고양이처럼","걷고 있니?","몰라."],["Почему ты ходишь","как кошка?","Не знаю."]],
  ["es","en",["No sé si","Puedo hacerlo.","¡Claro!"],["I don't know if","I can do it.","Of course!"]]
]){
  const scene={lang,items:[{type:"image",regions:source.map(text=>({lang,text}))}]};
  const calls=[];
  env.fetch=async(url,{body})=>{
    const payload=JSON.parse(JSON.parse(body).messages[1].content);
    calls.push(payload);
    const joined=answers[0]+" | "+(target==="ru"?"있니?":answers[1]);
    const content=JSON.stringify(calls.length===1?{0:joined,1:answers[2]}:{0:answers[0],1:answers[1]});
    return {ok:true,json:async()=>({choices:[{finish_reason:"stop",message:{content}}]})};
  };
  const result=await env.FerryDevice.translate(scene,target,"",()=>{},()=>false,()=>true,{engine:"horde"});
  assert.deepEqual(Object.values(calls[0].lines),[source[0]+" | "+source[1],source[2]]);
  assert.deepEqual(calls[0].positions,[0,2]);
  assert.ok(calls[0].context.includes("[0] "+source[0]+" | "+source[1]+"\n[2] "+source[2]));
  assert.deepEqual(Array.from(result.items[0].regions,r=>r.translated),answers);
  assert.equal(calls.length,target==="ru"?2:1);
  if(target==="ru")assert.deepEqual(calls[1].positions,[0,1]);
}

const dozen={lang:"es",items:[{type:"image",regions:[{lang:"es",text:"Dos docenas, por favor."}]}]};
let dozenRequests=0;
env.fetch=async(url,{body})=>{
  const {notes}=JSON.parse(JSON.parse(body).messages[1].content);
  assert.match(notes,/24/);
  const content=JSON.stringify({0:dozenRequests++?"Две дюжины, пожалуйста.":"Два десятка, пожалуйста."});
  return {ok:true,json:async()=>({choices:[{finish_reason:"stop",message:{content}}]})};
};
const quantity=await env.FerryDevice.translate(dozen,"ru","",()=>{},()=>false,()=>true,{engine:"horde"});
assert.equal(quantity.items[0].regions[0].translated,"Две дюжины, пожалуйста.");
assert.equal(dozenRequests,2);

for(const [target,wrong,right] of [
  ["en","Will Aru give Arin his life force?","Aru… Arin's life force?"],
  ["ru","Ару отдаст Арин свою жизненную силу?","Ару… жизненную силу Арин?"]
]){
  let attempts=0;
  const scene={lang:"ko",items:[{type:"image",regions:[{lang:"ko",text:"아루가 아린의 명을?"}]}]};
  env.fetch=async(url,{body})=>{
    const {notes}=JSON.parse(JSON.parse(body).messages[1].content);
    assert.match(notes,/owner is 아린/);
    const content=JSON.stringify({0:attempts++?right:reply});
    return {ok:true,json:async()=>({choices:[{finish_reason:"stop",message:{content}}]})};
  };
  let reply=wrong;
  const result=await env.FerryDevice.translate(scene,target,"",()=>{},()=>false,()=>true,{engine:"horde"});
  assert.equal(result.items[0].regions[0].translated,right);
  assert.equal(attempts,2);
  const chapter=target==="en"?"아루야 → Aru!\n아린이 → Arin":"아루야 → Ару!\n아린이 → Арин";
  attempts=0;
  reply=target==="en"?"Aru is Arin's life force?":"Ару взял жизненную силу Арин?";
  const grounded=await env.FerryDevice.translate(scene,target,"",()=>{},()=>false,()=>true,{engine:"horde",chapter});
  assert.equal(grounded.items[0].regions[0].translated,right);
  assert.equal(attempts,1);
}
const loss={lang:"ko",items:[{type:"image",regions:[{lang:"ko",text:"억울한 죽음일지라도 받아들여야 해…"}]}]};
let agreementChecks=0;
env.fetch=async()=>{
  const content=JSON.stringify({0:agreementChecks++?"Даже такую несправедливую смерть нужно принять…":"Даже такое несправедливое смерть нужно принять…"});
  return {ok:true,json:async()=>({choices:[{finish_reason:"stop",message:{content}}]})};
};
const correctedLoss=await env.FerryDevice.translate(loss,"ru","",()=>{},()=>false,()=>true,{engine:"horde"});
assert.match(correctedLoss.items[0].regions[0].translated,/несправедливую смерть/u);
assert.equal(agreementChecks,2);

const chapterNames=["아루와 아이들","아루야!","미리야!"];
env.fetch=async()=>({ok:true,json:async()=>({choices:[{finish_reason:"stop",
  message:{content:JSON.stringify({0:"А Ру и дети",1:"Ру!",2:"Мири!"})}}]})});
const names=await env.FerryDevice.translate({lang:"ko",items:[{type:"image",regions:chapterNames.map(text=>({text,lang:"ko"}))}]},
  "ru","",()=>{},()=>false,()=>true,{engine:"horde"});
assert.deepEqual(Array.from(names.items[0].regions,r=>r.translated),["Ару и дети","Ару!","Мири!"]);

// Each syllable of an earlier adjective can look like a different word.
for(const [target,echo] of [["ru","Разочарована…"],["en","Disappointed…"]]){
  const scene=["Estoy decepcionada.","DE… CEP… CIO… NADA…","Yo… no… sé…"];
  env.fetch=async(url,{body})=>{
    const {lines}=JSON.parse(JSON.parse(body).messages[1].content);
    assert.deepEqual(Object.values(lines),[scene[0],"Decepcionada…",scene[2]]);
    const content=JSON.stringify(target==="ru"?["Я разочарована.",echo,"Я… не… знаю…"]:["I'm disappointed.",echo,"I… don't… know…"]);
    return {ok:true,json:async()=>({choices:[{finish_reason:"stop",message:{content}}]})};
  };
  const translated=await env.FerryDevice.translate({lang:"es",items:[{type:"image",regions:scene.map(text=>({text,lang:"es"}))}]},
    target,"",()=>{},()=>false,()=>true,{engine:"horde"});
  assert.equal(translated.items[0].regions[1].translated,echo);
}

const shifted=["No sé si","Pasará.","Él me llamó.","Yo contesté.","¿Quién era?"];
const expected=["I don't know if","it'll happen.","He called me.","I answered.","Who was it?"];
let shiftCalls=0;
env.fetch=async(url,{body})=>{
  const {lines}=JSON.parse(JSON.parse(body).messages[1].content);
  const first=shiftCalls++===0;
  if(!first)assert.deepEqual(Object.values(lines),shifted.slice(2));
  const content=JSON.stringify(first?[expected[0]+" | "+expected[1],"He | called me.",expected[4],expected[4]]:expected.slice(2));
  return {ok:true,json:async()=>({choices:[{finish_reason:"stop",message:{content}}]})};
};
const fixedShift=await env.FerryDevice.translate({lang:"es",items:[{type:"image",regions:shifted.map(text=>({text,lang:"es"}))}]},
  "en","",()=>{},()=>false,()=>true,{engine:"horde"});
assert.deepEqual(Array.from(fixedShift.items[0].regions,r=>r.translated),expected);
assert.equal(shiftCalls,2);

// A worker can key the reply by scene position after a joined sentence.
// Such a response is safe only when every expected position is present.
let positionCalls=0;
env.fetch=async(url,{body})=>{
  const {positions}=JSON.parse(JSON.parse(body).messages[1].content);
  assert.deepEqual(positions,[0,1,3]);
  positionCalls++;
  const content=JSON.stringify({3:"Don't tell Mom yet.",0:"Is she at the harbor?",1:"When the rain stops, | I'll go get her."});
  return {ok:true,json:async()=>({choices:[{finish_reason:"stop",message:{content}}]})};
};
const harbor=["まだ港にいるの？","雨がやんだら、","僕が迎えに行くよ。","母さんにはまだ言わないで。"];
const positioned=await env.FerryDevice.translate({lang:"ja",items:[{type:"image",regions:harbor.map(text=>({text,lang:"ja"}))}]},
  "en","",()=>{},()=>false,()=>true,{engine:"horde"});
assert.equal(positionCalls,1);
assert.deepEqual(Array.from(positioned.items[0].regions,r=>r.translated),
  ["Is she at the harbor?","When the rain stops,","I'll go get her.","Don't tell Mom yet."]);

// A reply copied consecutive rows from a different conversation. Only the
// stale rows should be retried, keeping the genuine repeat in the first slot.
const memory="비가 온다. → It's raining.\n문을 닫아야 해. → We should close the door.\n그래. → Sure.";
const newLines=["비가 온다.","강이 넘쳤어.","도망쳐!"];
let replayCalls=0;
env.fetch=async(url,{body})=>{
  const {positions}=JSON.parse(JSON.parse(body).messages[1].content);
  const first=replayCalls++===0;
  assert.deepEqual(positions,first?[0,1,2]:[1,2]);
  const content=JSON.stringify(first?["It's raining.","We should close the door.","Sure."]:["The river flooded.","Run!"]);
  return {ok:true,json:async()=>({choices:[{finish_reason:"stop",message:{content}}]})};
};
const replay=await env.FerryDevice.translate({lang:"ko",items:[{type:"image",regions:newLines.map(text=>({text,lang:"ko"}))}]},
  "en","",()=>{},()=>false,()=>true,{engine:"horde",chapter:memory});
assert.deepEqual(Array.from(replay.items[0].regions,r=>r.translated),["It's raining.","The river flooded.","Run!"]);

let copies=0;
env.fetch=async()=>{
  const sentence="I was about to leave when I heard a noise.";
  const content=JSON.stringify(copies++===0?[sentence+" | "+sentence]:["I was about to leave","when I heard a noise."]);
  return {ok:true,json:async()=>({choices:[{finish_reason:"stop",message:{content}}]})};
};
const sceneParts=["나가려던 순간,","소리가 들렸다."].map(text=>({text,lang:"ko"}));
const distinct=await env.FerryDevice.translate({lang:"ko",items:[{type:"image",regions:sceneParts}]},
  "en","",()=>{},()=>false,()=>true,{engine:"horde"});
assert.deepEqual(Array.from(distinct.items[0].regions,r=>r.translated),["I was about to leave","when I heard a noise."]);
assert.equal(copies,2);

let perspectiveCalls=0;
env.fetch=async()=>{
  const content=JSON.stringify([perspectiveCalls++?"Я пойду с тобой.":"Ты пойдёшь со мной."]);
  return {ok:true,json:async()=>({choices:[{finish_reason:"stop",message:{content}}]})};
};
const perspective=await env.FerryDevice.translate({lang:"es",items:[{type:"image",regions:[{text:"Yo iré contigo.",lang:"es"}]}]},
  "ru","",()=>{},()=>false,()=>true,{engine:"horde"});
assert.equal(perspective.items[0].regions[0].translated,"Я пойду с тобой.");
assert.equal(perspectiveCalls,2);

let bilingualCalls=0;
env.fetch=async(url,{body})=>{
  const {lines}=JSON.parse(JSON.parse(body).messages[1].content);
  const retry=bilingualCalls++>0;
  assert.equal(Object.keys(lines).length,retry?1:2);
  const answers=retry?["Всегда рады вас обслужить."]:["Всегда pleasure вас обслуживать.","Добро пожаловать в Panel Ferry."];
  return {ok:true,json:async()=>({choices:[{finish_reason:"stop",message:{content:JSON.stringify(answers)}}]})};
};
const bilingual=await env.FerryDevice.translate({lang:"es",items:[{type:"image",regions:[
  {text:"Siempre es un placer servirla.",lang:"es"},{text:"Bienvenidos a Panel Ferry.",lang:"es"}
]}]},"ru","",()=>{},()=>false,()=>true,{engine:"horde"});
assert.deepEqual(Array.from(bilingual.items[0].regions,r=>r.translated),
  ["Всегда рады вас обслужить.","Добро пожаловать в Panel Ferry."]);
assert.equal(bilingualCalls,2);

const linkedDialogue=["내가 아니라…","이 아이에게 고마워해야 할 거야.","그때 직접 보여주겠네.","내가 무엇을 하려고 했는지."];
env.fetch=async(url,{body})=>{
  const {lines,context}=JSON.parse(JSON.parse(body).messages[1].content);
  assert.deepEqual(Object.values(lines),[linkedDialogue.slice(0,2).join(" | "),linkedDialogue.slice(2).join(" | ")]);
  assert.match(context,/Spoken reactions .*하하하\./u);
  const content=JSON.stringify(["Не меня… | Благодари этого ребёнка.","Тогда я сам покажу. | что собирался сделать."]);
  return {ok:true,json:async()=>({choices:[{finish_reason:"stop",message:{content}}]})};
};
const linked=await env.FerryDevice.translate({lang:"ko",items:[{type:"image",regions:
  ["하하하.",...linkedDialogue].map(text=>({text,lang:"ko"}))
}]},"ru","",()=>{},()=>false,()=>true,{engine:"horde"});
assert.deepEqual(Array.from(linked.items[0].regions,r=>r.translated),
  ["Ха-ха-ха.","Не меня…","Благодари этого ребёнка.","Тогда я сам покажу,","что собирался сделать."]);

env.fetch=async()=>{
  const content=JSON.stringify(["I'll tell you. | what happened.","You're a good person, aren't you."]);
  return {ok:true,json:async()=>({choices:[{finish_reason:"stop",message:{content}}]})};
};
const pause=await env.FerryDevice.translate({lang:"ko",items:[{type:"image",regions:
  ["말해 줄게.","무슨 일이 있었는지.","좋은 사람이군."].map(text=>({text,lang:"ko"}))
}]},"en","",()=>{},()=>false,()=>true,{engine:"horde"});
assert.deepEqual(Array.from(pause.items[0].regions,r=>r.translated),
  ["I'll tell you","what happened.","You're a good person, aren't you?"]);

// Two drawn sounds interrupt a single sentence. The first draft changes
// the measurement, so only the split sentence is sent for revision.
for(const target of ["en","ru"]){
  const scene=[
    {text:"죽음의 순간,"},{text:"스멀",effect:"glow"},{text:"스멀",effect:"glow"},
    {text:"사람의 시신은 21그램 줄어든다고 한다"},
    {text:"눈이 왔을 때나,"},{text:"비가 왔을 때,"}
  ].map(row=>({...row,lang:"ko"}));
  const [opening,sound,weight,snow,rain]=target==="ru"?
    ["В момент смерти","Шорох","тело, говорят, теряет 21 грамм.","Когда шёл снег,","когда шёл дождь,"]:
    ["At the moment of death,","Creep","a body is said to lose 21 grams.","When it snowed,","when it rained,"];
  const requests=[];
  env.fetch=async(url,{body})=>{
    const request=JSON.parse(JSON.parse(body).messages[1].content);
    requests.push(request);
    const wrong=target==="ru"?"тело теряет 12 граммов.":"a body gains 21 grams.";
    const content=JSON.stringify(requests.length===1?[opening+" | "+wrong,snow,rain]:[opening,weight]);
    return {ok:true,json:async()=>({choices:[{finish_reason:"stop",message:{content}}]})};
  };
  const chapter=await env.FerryDevice.translate({lang:"ko",items:[{type:"image",regions:scene}]},
    target,"",()=>{},()=>false,()=>true,{engine:"horde"});
  assert.deepEqual(Object.values(requests[0].lines),[scene[0].text+" | "+scene[3].text,scene[4].text,scene[5].text]);
  assert.doesNotMatch(requests[0].context,/스멀/u);
  assert.deepEqual(requests.map(r=>r.positions),[[0,2,3],[0,1]]);
  assert.deepEqual(Array.from(chapter.items[0].regions,r=>r.translated),[opening,sound,sound,weight,snow,rain]);
}

// The heading can use the network while OCR is busy. Keep navigation out
// of the story and preserve the original positions on single-slot retries.
const packets=[];
let releaseScan,finishBatch;
const scanning=new Promise(resolve=>releaseScan=resolve);
const batched=new Promise(resolve=>finishBatch=resolve);
const shortLines=Array.from({length:12},(_,i)=>"Escena "+i+".");
env.FerryLanguage.describe=()=>({...doc,title:"Capítulo 144",lang:"es",comic:true,items:[
  {type:"text",text:"Índice",lang:"es"},
  ...shortLines.map(()=>({type:"image",ocr:"pending"})),
  {type:"text",text:"Volver",lang:"es"}
]});
env.FerryLanguage.analyze=async(s,p,r,d,o,h)=>{
  await scanning;
  for(const [i,text] of shortLines.entries()){
    Object.assign(h.page.items[i+1],{ocr:"ready",regions:[{lang:"es",text}]});
    if(!i){
      h.ready(1);
      await new Promise(resolve=>setImmediate(resolve));
    }
  }
  for(let i=2;i<=shortLines.length;i++)h.ready(i);
};
env.fetch=async(url,{body})=>{
  const packet=JSON.parse(JSON.parse(body).messages[1].content);
  packets.push(packet);
  const labels={"Capítulo 144":"Chapter 144","Índice":"Index","Volver":"Back"};
  const result=Object.values(packet.lines).map(text=>labels[text]||"Scene "+text.match(/\d+/u)[0]+".");
  if(result.length===12)result[10]=null;
  return {ok:true,json:async()=>({choices:[{finish_reason:"stop",message:{content:JSON.stringify(result)}}]})};
};
const batchStory=await FerryFlow.create({}, {}, {finished:finishBatch});
batchStory.select("en","",{engine:"horde"});
await new Promise(resolve=>setImmediate(resolve));
assert.deepEqual(packets.map(p=>Object.values(p.lines)),[["Capítulo 144","Índice"]]);
releaseScan();
await batched;
assert.deepEqual(packets.slice(1).map(p=>Object.values(p.lines)),[shortLines,[shortLines[10]],["Volver"]]);
assert.deepEqual(packets[2].positions,[10]);
assert.match(packets[1].context,/Capítulo 144 → Chapter 144/u);
assert.deepEqual(batchStory.doc.items.slice(1,-1).map(item=>item.regions[0].translated),
  shortLines.map((_,i)=>"Scene "+i+"."));
assert.equal(batchStory.status().ready,14);

packets.length=0;
const longScene=Array.from({length:9},(_,i)=>({lang:"es",text:"Esperaremos aquí la señal número "+i+"."}));
await env.FerryDevice.translate({lang:"es",items:[{type:"image",regions:longScene}]},
  "en","",()=>{},()=>false,()=>true,{engine:"horde"});
assert.deepEqual(packets.map(p=>Object.keys(p.lines).length),[8,1],"Leave room for long translated lines in the response.");
const retrySizes=[];
env.fetch=async(url,{body})=>{
  const {lines}=JSON.parse(JSON.parse(body).messages[1].content);
  retrySizes.push(Object.keys(lines).length);
  const content=JSON.stringify(Object.values(lines).map(line=>line.replace("Escena","Scene")));
  return {ok:true,json:async()=>({choices:[{finish_reason:retrySizes.length===1?"length":"stop",message:{content}}]})};
};
const cutOff=await env.FerryDevice.translate({lang:"es",items:[{type:"image",regions:
  shortLines.map(text=>({text,lang:"es"}))
}]},"en","",()=>{},()=>false,()=>true,{engine:"horde",chapter:"A truncated reply"});
assert.deepEqual(retrySizes,[12,6,6]);
assert.deepEqual(Array.from(cutOff.items[0].regions,r=>r.translated),shortLines.map(line=>line.replace("Escena","Scene")));
