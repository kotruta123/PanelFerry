import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {pathToFileURL} from "node:url";
import vm from "node:vm";

const read = name => readFileSync(new URL("../reader/"+name,import.meta.url),"utf8");
const messages=[];
let opening;
const env=vm.createContext({setTimeout:queueMicrotask,PanelHost:{layout(){}},FerryDevice:{
  call:async(kind,payload)=>{
    assert.equal(kind,"layout");
    const {op}=payload;
    messages.push({op,...payload});
    if(op==="open"){opening=payload;return {opened:true};}
    if(op==="patch")return {applied:payload.patch.ref!==12 && payload.patch.ref!==429};
    return {};
  }
}});
env.window=env;
const layout=vm.runInContext(read("website-layout.js")+"\nFerryLayout",env);
const page={url:"https://fixture.example/chapter",layoutVersion:1,items:Array.from({length:430},(_,ref)=>({
  ref,type:"text",text:"Source "+ref,translated:"Translation "+ref
}))};
const positions=[];
assert.equal(await layout.open(page,(...at)=>positions.push(at),()=>{},()=>{},420,false,.6),true);
layout.status(page,{complete:true});
assert.deepEqual(messages.map(m=>m.op),["open","status"]);
assert.equal(opening.offset,.6);
env.panelLayoutEvent({ready:true,token:opening.token});
await new Promise(resolve=>setImmediate(resolve));
const patches=messages.filter(m=>m.op==="patch");
assert.equal(patches.length,430);
assert.equal(patches[0].patch.ref,420);
assert.equal(messages.at(-1).message,"Some text to review");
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
console.log("Publisher bridge waited for readiness, prioritized the visible panel, delivered 430 patches and surfaced rejected patches.");

const chrome=[
  process.env.CHROME_PATH,
  join(process.env.ProgramFiles||"C:/Program Files","Google/Chrome/Application/chrome.exe"),
  join(process.env["ProgramFiles(x86)"]||"C:/Program Files (x86)","Microsoft/Edge/Application/msedge.exe"),
  "/usr/bin/google-chrome","/usr/bin/chromium","/usr/bin/chromium-browser",
].filter(Boolean).find(existsSync);
if(!chrome){
  if(process.env.CHROME_PATH)throw Error("CHROME_PATH does not point to a browser.");
  console.log("Chromium fixture skipped. Set CHROME_PATH to run the DOM regression.");
  process.exit(0);
}
const dir=mkdtempSync(join(tmpdir(),"ferry-website-"));
try{
  const html=`<!doctype html><meta charset="utf-8"><title>Panel Ferry layout fixture</title>
<style>body{margin:0} main{padding:0 40px} #lead{height:280px}
#strip img{display:block;width:420px;border:2px solid #aaa;padding:8px;height:840px;box-sizing:content-box}
#after{height:1000px} .toast-card{position:fixed;bottom:12px;right:10px}</style>
<main id="comic"><div id="lead"></div><p id="source">Two <em>source</em> words</p><div id="strip"><img id="panel" alt="Panel"></div><div id="after"></div></main>
<script>window.requestAnimationFrame=callback=>setTimeout(()=>callback(performance.now()),16);</script>
<script>${read("publisher-clean.js")}</script><script>${read("publisher-layout.js")}</script>
<script>
(async()=>{
  const a = document.createElement("canvas");
  const svg=color=>"data:image/svg+xml,"+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="420" height="840"><rect width="420" height="840" fill="'+color+'"/></svg>');
  const painted=svg("#f5e6cb"),wrong=svg("#caffed");
  a.width=8;a.height=8;const png=a.toDataURL().split(",")[1];
  const layout=window.__panelFerryLayout,panel=document.querySelector("#panel"),source=document.querySelector("#source"),root=document.querySelector("#strip");
  const wait=ms=>new Promise(ok=>setTimeout(ok,ms));
  function check(ok,message){if(!ok)throw Error(message);}
  async function until(checker,message){for(let i=0;i<40;i++){if(checker())return;await wait(25);}throw Error(message);}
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
  const quote=document.createElement("p");quote.textContent="Join InstaCams is a line from this page";source.after(quote);
  const first=document.createElement("aside");first.className="toast-card";
  const late=document.createTextNode("Loading…");first.append(late);
  const second=document.createElement("div");second.className="toast-card";
  second.innerHTML="<h2>Dominant or Submissive Wife or Wild</h2><p>Create your AI Girl</p>";
  document.body.append(first,second);
  await wait(145);late.data="Join InstaCams / Cam to Cam now!";
  await until(()=>!first.isConnected&&!second.isConnected,"delayed advertisement containers remained visible");
  check(quote.isConnected&&recycled.isConnected,"the ad cleaner removed legitimate comic content");
  document.documentElement.dataset.result="passed";
})().catch(error=>{document.documentElement.dataset.result=error.message;});
</script>`;
  const file=join(dir,"index.html");
  writeFileSync(file,html);
  const result=spawnSync(chrome,["--headless","--disable-gpu","--no-first-run","--no-default-browser-check",
    "--no-sandbox","--disable-background-timer-throttling","--disable-renderer-backgrounding",
    "--user-data-dir="+join(dir,"profile"),"--dump-dom","--window-size=920,800","--virtual-time-budget=5500",
    pathToFileURL(file).href],{encoding:"utf8",timeout:25000,maxBuffer:2*1024*1024});
  assert.equal(result.status,0,result.error?.message||result.stderr);
  assert.equal(result.stdout.match(/<html[^>]*data-result="([^"]+)"/)?.[1],"passed","Chromium fixture");
  console.log("Chromium passed original restoration, scroll/scale alignment, source reuse, and delayed ad filtering.");
}finally{
  rmSync(dir,{recursive:true,force:true,maxRetries:5});
}
