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
const FerryFlow=vm.runInContext(source+"\nFerryFlow",env);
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
