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
vm.runInContext(fs.readFileSync(new URL("../reader/dialogue.js",import.meta.url),"utf8"),env);
const FerryFlow=vm.runInContext(source+"\nFerryFlow",env);
assert.equal(FerryFlow.statusLabel({complete:true,failed:0,partial:20}),"Review needed");
assert.equal(FerryFlow.statusLabel({complete:true,failed:0,partial:0}),"Ready");
assert.equal(FerryFlow.statusLabel({complete:false,running:true,failed:0,partial:0}),"Preparing chapter");
let chapter=await FerryFlow.create({}, {}, {item(i){ready.push(i);if(i===1&&chapter.state(i)==="ready")showFirst();}});
chapter.select("ru","",{});
await first;assert.equal(chapter.state(1),"ready");assert.equal(chapter.state(2),"scan");assert.equal(chapter.status().complete,false);
chapter.pause();await chapter.flush();assert.ok(cleaned);assert.deepEqual(rows.get(chapter.keys[1]).regions[0].translated,"T Bubble 1");
let finish;
const final=new Promise(resolve=>finish=resolve);
chapter=await FerryFlow.create({}, {}, {finished:finish},chapter.header());
assert.equal(chapter.state(1),"ready");showLast();chapter.start();
await final;assert.equal(chapter.state(2),"ready");assert.equal(chapter.status().complete,true);
console.log("The first panel was translated while the second was held. Resume reused the first panel’s cached translation.");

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
console.log("Rescanning preserves edits at matching positions and keeps newly discovered dialogue.");

const scan=env.FerryLanguage.analyze;
const translate=env.FerryDevice.translate;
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
  else Object.assign(panel,{ocr:"ready",regions:[{text:"Recovered dialogue",lang:"en"}]});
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
assert.equal(aiChapter.status().scanIssue,failedImage);
assert.equal(aiChapter.status().ready,0);
assert.equal(aiChapter.status().failed,1);
assert.equal(aiChapter.status().partial,1);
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
console.log("Switching a resumed chapter to Automatic clears AI failures, retries failed images and preserves successful recognition.");
