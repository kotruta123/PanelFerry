import assert from "node:assert/strict";
import {mkdtempSync, readFileSync, rmSync, writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {pathToFileURL} from "node:url";
import vm from "node:vm";
import {chrome,openChromium} from "./chromium.mjs";

const read = name => readFileSync(new URL("../reader/"+name,import.meta.url),"utf8");
const messages=[];
let opening;
const env=vm.createContext({setTimeout:(fn,ms)=>ms===12000?setTimeout(fn,ms).unref():queueMicrotask(fn),clearTimeout,
  PanelHost:{layout(){}},FerryDevice:{
  call:async(kind,payload)=>{
    assert.equal(kind,"layout");
    const {op}=payload;
    messages.push({op,...payload});
    if(op==="open"){opening=payload;return {opened:true};}
    if(op==="patch")return {applied:payload.patch.ref!==12 && payload.patch.ref!==429};
    return {};
  }
},FerryLettering:{
  panelRegions:(items,i)=>items[i].regions||[],patch:(_,region)=>region.box?{box:region.box,data:"cG5n"}:null,overlay:()=>null
},Image:class {
  naturalWidth=420;naturalHeight=840;
  set src(value){queueMicrotask(this.onload);}
}});
env.window=env;
vm.runInContext(read("dialogue.js"),env);
const layout=vm.runInContext(read("website-layout.js")+"\nFerryLayout",env);
const page={url:"https://fixture.example/chapter",layoutVersion:1,items:Array.from({length:430},(_,ref)=>({
  ref,type:"text",text:"Source "+ref,translated:"Translation "+ref
}))};
const positions=[];
assert.equal(await layout.open(page,(...at)=>positions.push(at),()=>{},()=>{},420,false,.6),true);
const active={running:true,target:"en",scanned:2,panels:15,ready:0,failed:1,partial:0,total:15};
layout.status(page,active);
assert.equal(messages.at(-1).message,"2 / 15 panels checked");
layout.status(page,{...active,phase:"Preparing English on this device"});
assert.equal(messages.at(-1).message,"Preparing English on this device");
layout.status(page,{...active,scanned:15});
assert.equal(messages.at(-1).message,"1 / 15 sections processed");
layout.status(page,{complete:true});
assert.deepEqual(messages.map(m=>m.op),["open","status","status","status","status"]);
assert.equal(opening.offset,.6);
env.panelLayoutEvent({ready:true,token:opening.token});
await new Promise(resolve=>setImmediate(resolve));
const patches=messages.filter(m=>m.op==="patch");
assert.equal(patches.length,430);
assert.equal(patches[0].patch.ref,420);
assert.equal(messages.at(-1).message,"Some text to review");
layout.status(page,{complete:true,failed:1,scanIssue:"A panel image could not be loaded."});
assert.equal(messages.at(-1).message,"A panel image could not be loaded. Tap Reader to retry.");
env.panelLayoutEvent({ref:420,offset:.91,token:opening.token});
assert.deepEqual(positions,[[420,.91]]);
page.items[420].translated="";
layout.update(420);
await new Promise(resolve=>setImmediate(resolve));
assert.equal(messages.filter(m=>m.op==="patch").at(-1).patch.text,"Source 420");
const beforeReload=messages.filter(m=>m.op==="patch").length;
env.panelLayoutEvent({preparing:true,token:opening.token});
page.items[420].translated="Newly translated after reload";
layout.update(420);
assert.equal(messages.filter(m=>m.op==="patch").length,beforeReload);
env.panelLayoutEvent({ready:true,token:opening.token});
await new Promise(resolve=>setImmediate(resolve));
const replay=messages.filter(m=>m.op==="patch").slice(beforeReload);
assert.equal(replay.length,430);
assert.equal(replay[0].patch.text,"Newly translated after reload");
layout.close();
env.panelLayoutEvent({ready:true,token:opening.token});
assert.equal(messages.at(-1).op,"close");
const comic={url:"https://fixture.example/comic",layoutVersion:1,items:[{
  type:"image",ref:0,src:"media?url=panel",originalURL:"https://fixture.example/panel.png",regions:[
    {text:"Source one",confidence:.95,translated:"Translated one",box:[.25,.38,.3,.09]},
    {text:"Source two",confidence:.95,translated:"Translated two"}
  ]
}]};
assert.equal(await layout.open(comic,()=>{},()=>{},()=>{},0),true);
const start=messages.length;
env.panelLayoutEvent({ready:true,token:opening.token});
await new Promise(resolve=>setImmediate(resolve));
const artwork=messages.slice(start).filter(m=>m.op==="patch").map(m=>m.patch);
assert.deepEqual(artwork.map(p=>p.type),["beginArt","image","commitArt"]);
assert.equal(artwork[0].count,1,"An unplaceable region does not prevent committing its translated neighbor.");
assert.equal(artwork[1].line,0);
layout.status(comic,{complete:true});
assert.equal(messages.at(-1).message,"Some text to review");
layout.close();
console.log("Publisher bridge waited for readiness, prioritized the visible panel, delivered 430 patches and surfaced rejected patches.");

if(!chrome){
  console.log("Chromium fixture skipped. Set CHROME_PATH to run the DOM regression.");
  process.exit(0);
}
const dir=mkdtempSync(join(tmpdir(),"ferry-website-"));
try{
  const html=`<!doctype html><meta charset="utf-8"><title>Panel Ferry layout fixture</title>
<script>window.popups=0;window.open=()=>{window.popups++;};</script>
<script>${read("publisher-policy.js")}</script><script>${read("publisher-clean.js")}</script>
<script>window.open("https://ads.example/first-load");</script>
<style>body{margin:0} main{padding:0 40px} #lead{height:280px}
#strip img{display:block;width:420px;border:2px solid #aaa;padding:8px;height:840px;box-sizing:content-box}
#after{height:1000px} .toast-card{position:fixed;bottom:12px;right:10px}</style>
<main id="comic"><div id="lead"></div><p id="source">Two <em>source</em> words</p><div id="strip"><img id="panel" alt="Panel"></div><div id="after"></div></main>
<script>window.requestAnimationFrame=callback=>setTimeout(()=>callback(performance.now()),16);</script>
<script>${read("publisher-layout.js")}</script>
<script>
(async()=>{
  const a = document.createElement("canvas");
  const svg=color=>"data:image/svg+xml,"+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="420" height="840"><rect width="420" height="840" fill="'+color+'"/></svg>');
  const painted=svg("#f5e6cb"),wrong=svg("#caffed");
  a.width=8;a.height=8;const png=a.toDataURL().split(",")[1];
  const layout=window.__panelFerryLayout,panel=document.querySelector("#panel"),source=document.querySelector("#source"),root=document.querySelector("#strip");
  const wait=ms=>new Promise(ok=>setTimeout(ok,ms));
  function check(ok,message){if(!ok)throw Error(message);}
  async function until(checker,message){for(let i=0;i<100;i++){if(checker())return;await wait(25);}throw Error(message);}
  async function setImage(el,src){el.src=src;await el.decode();}
  await setImage(panel,painted);
  const original=source.textContent;
  const parts=[...source.childNodes].map(n=>n.firstChild||n).map(node=>({node,original:node.nodeValue,value:node.nodeValue}));
  layout.register([{type:"image",source:panel.currentSrc,node:panel},{type:"text",source:original,parts}]);
  const patch={page:location.href,ref:0,source:panel.currentSrc,box:[.25,.38,.3,.09],width:420,height:840,data:png,text:"Translated bubble"};
  const receive=(type,extra={})=>layout.receive({...patch,type,revision:1,...extra});
  check(!receive("image",{line:0}),"a patch was accepted outside a panel batch");
  check(receive("beginArt",{count:1})&&receive("image",{line:0}),"failed to stage valid patch");
  const canvas=()=>document.querySelector("[data-panel-ferry-lettering]");
  check(!canvas(),"staged lettering appeared before commit");
  check(receive("commitArt"),"commit failed");
  layout.scrollToRef(0,.4);
  const initial=layout.near();
  check(initial.ref===0&&Math.abs(initial.offset-.4)<.005,"within-panel position failed");
  await until(()=>canvas()?.style.display==="block","lettering did not appear");
  function aligned(img){
    const box=img.getBoundingClientRect(),ink=canvas().getBoundingClientRect();
    const sx=box.width/img.offsetWidth,sy=box.height/img.offsetHeight;
    check(Math.abs(ink.left-box.left-(10+.25*420)*sx)<1.5,"lettering moved horizontally");
    check(Math.abs(ink.top-box.top-(10+.38*840)*sy)<1.5,"lettering moved vertically");
  }
  aligned(panel);
  const originalBounds=panel.getBoundingClientRect();
  check(layout.receive({page:location.href,type:"text",ref:1,source:original,text:"Two target words"}),"text patch failed");
  layout.show(false);
  check(!canvas().getBoundingClientRect().width&&source.textContent===original,"original mode failed to restore source");
  check(Math.abs(panel.getBoundingClientRect().height-originalBounds.height)<.01,"original toggle changed panel dimensions");
  layout.show(true);
  check(source.textContent==="Two target words","translation did not return");
  root.style.transform="scale(.8,1.1)";
  window.scrollBy(0,120);
  await wait(80);aligned(panel);
  await setImage(panel,wrong);
  await until(()=>!canvas(),"stale lettering covered a different image");
  check(layout.near().review,"source mismatch was not reported for review");
  const recycled=panel.cloneNode();
  recycled.removeAttribute("src");panel.replaceWith(recycled);
  await setImage(recycled,painted);
  await until(()=>canvas()?.style.display==="block","lettering did not follow the uniquely restored panel");
  aligned(recycled);
  root.style.transform="rotate(3deg)";
  await until(()=>!canvas(),"lettering covered an unsupported CSS layout");
  root.style.transform="";
  await until(()=>canvas()?.style.display==="block","lettering did not return to supported CSS layout");
  const ambiguous=recycled.cloneNode();
  recycled.before(ambiguous);await ambiguous.decode();
  await until(()=>!canvas(),"the patch was applied to ambiguous recycled panels");
  ambiguous.remove();
  await until(()=>canvas()?.style.display==="block","lettering did not return after removing the duplicate");
  const fallback=(type,extra={})=>receive(type,{revision:2,...extra});
  check(fallback("beginArt",{count:1}),"a verified replacement could not be staged");
  check(!fallback("image",{line:0,data:""}),"a translation without a verified repair was accepted");
  check(fallback("image",{line:0,data:"",overlay:{box:patch.box,background:"#f5e6cb",foreground:"#171717"}}),
    "a verified flat replacement was rejected");
  check(fallback("commitArt"),"the verified flat replacement could not be committed");
  await until(()=>canvas()?.tagName==="DIV"&&canvas().style.visibility==="visible","the translation was not placed in the repaired box");
  aligned(recycled);
  check(canvas().textContent==="Translated bubble"&&!document.querySelector("[data-panel-ferry-overlay] button"),
    "a translation must be directly on the artwork without an arrow");
  // Re-registering the same DOM snapshot must preserve the active translation,
  // but a changed target list must clear patches from the previous chapter.
  layout.register([{type:"image",source:recycled.currentSrc,node:recycled},{type:"text",source:original,parts}]);
  check(source.textContent==="Two target words","same-snapshot registration lost the active text");
  const nextText=document.createElement("p");nextText.textContent="Next chapter heading";source.after(nextText);
  const nextParts=[...nextText.childNodes].map(node=>({node,original:node.nodeValue,value:node.nodeValue}));
  layout.register([{type:"image",source:recycled.currentSrc,node:recycled},{type:"text",source:original,parts:[...nextText.previousSibling.childNodes].map(node=>{const textNode=node.firstChild||node;return {node:textNode,original:textNode.nodeValue,value:textNode.nodeValue};})},{type:"text",source:"Next chapter heading",parts:nextParts}]);
  check(source.textContent===original,"changed target registration retained a stale translation");
  check(!document.querySelector("[data-panel-ferry-overlay]"),"old chapter artwork survived target replacement");
  check(nextText.textContent==="Next chapter heading","new chapter text was altered by an old patch");
  check(layout.receive({page:location.href,type:"text",ref:1,source:original,text:"Fresh translation"}),"new chapter text patch failed");
  check(source.textContent==="Fresh translation","new chapter translation was not applied");
  check(layout.receive({page:location.href,type:"text",ref:1,source:original,text:"Final translation"}),"repeated text patch failed");
  check(source.textContent==="Final translation","repeated text swap left stale content");
  const quote=document.createElement("p");quote.textContent="Join InstaCams is a line from this page";source.after(quote);
  const first=document.createElement("aside");first.className="toast-card";
  const late=document.createTextNode("Loading…");first.append(late);
  const second=document.createElement("div");second.className="toast-card";
  second.innerHTML="<h2>Dominant or Submissive Wife or Wild</h2><p>Create your AI Girl</p>";
  document.body.append(first,second);
  await wait(145);late.data="Join InstaCams / Cam to Cam now!";
  await until(()=>!first.isConnected&&!second.isConnected,"delayed advertisement containers remained visible");
  const host=document.createElement("div");host.style.position="fixed";
  const shadow=host.attachShadow({mode:"open"});
  const lateShadow=document.createTextNode("Waiting…"),card=document.createElement("aside");
  card.className="toast-card";card.append(lateShadow);shadow.append(card);
  document.body.append(host);
  await wait(155);lateShadow.data="Cam to Cam now!";
  await until(()=>!card.isConnected,"delayed ad in a publisher component remained visible");
  check(quote.isConnected&&recycled.isConnected,"the ad cleaner removed legitimate comic content");
  check(window.__panelFerryClean.hidden>=3,"removed elements were not counted");
  check(!window.popups,"a document-start popup opened");
  const consent=document.createElement("section");
  consent.className="cookie-consent";
  consent.style.position="fixed";
  consent.innerHTML="<p>Advertisement choices</p><button>Manage cookies</button>";
  const chapter=document.createElement("a");
  chapter.href="#next";chapter.target="_blank";chapter.textContent="Next chapter";
  chapter.style.cssText="position:fixed;left:8px;top:8px;z-index:10000;background:white";
  chapter.addEventListener("click",()=>window.open("https://ad.example/pop"));
  document.body.append(consent,chapter);
  for(let i=0;i<2;i++){
    const trap=document.createElement("a");
    trap.style.cssText="position:fixed;inset:0;z-index:99999;opacity:0";
    trap.href="https://random.example/click";
    const ad=document.createElement("section");
    ad.className="ad-popup";
    document.body.style.overflow="hidden";
    document.body.append(trap,ad);
    await until(()=>!trap.isConnected&&!ad.isConnected,"repeated ad or tap trap remained visible");
    check(document.body.style.overflow!=="hidden","ad left the reader unable to scroll");
  }
  const indirect=document.createElement("a");
  indirect.href="https://unrelated.example/";
  indirect.addEventListener("click",event=>{window.escaped=true;event.preventDefault();});
  document.body.append(indirect);indirect.click();
  check(!window.escaped&&consent.isConnected&&chapter.isConnected&&recycled.isConnected,
    "automatic navigation escaped or content controls disappeared");
  document.documentElement.dataset.result="passed";
})().catch(error=>{document.documentElement.dataset.result=error.message;});
</script>`;
  const file=join(dir,"index.html");
  writeFileSync(file,html);
  const chromium=await openChromium(pathToFileURL(file).href);
  try{
    const result=await chromium.until('document.documentElement?.dataset.result');
    assert.equal(result,"passed","Chromium fixture");
    for (const type of ["mousePressed","mouseReleased"]) {
      await chromium.call("Input.dispatchMouseEvent",{type,x:25,y:15,button:"left",clickCount:1});
    }
    await chromium.until('location.hash==="#next"');
    assert.equal(await chromium.evaluate("window.popups"),0,"chapter tap opened a popunder");
  }finally{await chromium.close();}
  console.log("Chromium passed original restoration, scroll/scale alignment, source reuse, and delayed ad filtering.");
}finally{
  rmSync(dir,{recursive:true,force:true,maxRetries:5});
}
