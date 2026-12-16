import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createServer} from "node:http";
import {chrome,openChromium} from "./chromium.mjs";
if(!chrome){console.log("Chromium guide fixture skipped.");process.exit(0);}
const reader=new URL("../reader/",import.meta.url);
const mime={html:"text/html; charset=utf-8",js:"text/javascript",css:"text/css",png:"image/png",webp:"image/webp",svg:"image/svg+xml",wasm:"application/wasm",ttf:"font/ttf"};
const server=createServer((request,response)=>{
  const path=new URL(request.url,"http://localhost").pathname.slice(1)||"index.html";
  if(!/^[a-z0-9_-]+(?:\/[a-z0-9_-]+)*\.[a-z0-9]+$/i.test(path)){response.writeHead(404).end();return;}
  try{response.writeHead(200,{"Content-Type":mime[path.split(".").at(-1)]||"application/octet-stream"}).end(readFileSync(new URL(path,reader)));}catch{response.writeHead(404).end();}
});
await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
// Inspect the cleanup before the new words cover it, then check the full
// composite against the original. The bounds stop short of the balloon rims.
function measurePreview(){
 const panel=document.querySelector(".tour-art"),image=panel.querySelector("img"),page=panel.querySelector("canvas");
 const source=document.createElement("canvas"),w=source.width=image.naturalWidth,h=source.height=image.naturalHeight;
 const ctx=source.getContext("2d",{willReadFrequently:true});ctx.drawImage(image,0,0);
 const regions=FERRY_SAMPLE.items[1].regions.map(r=>({...r,translated:r.ru}));
 const bubbles=regions.map(region=>{
   const layer=FerryLettering.inspect(image,region,regions);
   if(!layer)return null;
   const [l,t,width,height]=layer.box.map((v,i)=>Math.round(v*(i%2?h:w)));
   const before=ctx.getImageData(l,t,width,height).data;
   let ink=0,left=0;
   for(let p=0;p<before.length;p+=4){
     if(before[p]>=155)continue;
     ink++;
     const alpha=layer.rgba[p+3]/255;
     if(before[p]*(1-alpha)+layer.rgba[p]*alpha<220)left++;
   }
   return {ink,left};
 });
 const before=ctx.getImageData(0,0,w,h).data,after=page.getContext("2d").getImageData(0,0,w,h).data;
 let outside=0,top=0,bottom=0;
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
   const p=(y*w+x)*4;
   if(before[p]===after[p]&&before[p+1]===after[p+1]&&before[p+2]===after[p+2])continue;
   if(x>=49&&x<418&&y>=35&&y<125)top++;
   else if(x>=751&&x<1140&&y>=526&&y<624)bottom++;
   else outside++;
 }
 return {w,h,outside,top,bottom,bubbles};
}
let browser;
try{
  browser=await openChromium("about:blank");const {call,evaluate,until}=browser;
  const base="http://127.0.0.1:"+server.address().port+"/";
  const click=s=>evaluate('document.querySelector('+JSON.stringify(s)+').click()');
  const next=()=>click('[data-tour=next]');
  const visit=async name=>{await call("Page.navigate",{url:base+name});await until('!!document.querySelector("#openform,#account")');};
  await call("Network.enable");await call("Network.setBlockedURLs",{urls:["https://*"]});
  await call("Emulation.setDeviceMetricsOverride",{width:320,height:568,deviceScaleFactor:1,mobile:true});
  await call("Emulation.setEmulatedMedia",{features:[{name:"prefers-reduced-motion",value:"reduce"}]});
  await visit("#account-ru");assert.equal(await evaluate('!!document.querySelector("#ferryTour")'),false);
  await evaluate('localStorage.setItem("ferry-tour-v3-done","1")');
  await visit("?upgrade");await until('!!document.querySelector("#ferryTour[open]")');
  assert.equal(await evaluate('document.querySelector("progress").max'),14);
  assert.equal(await evaluate('document.activeElement.id'),"tourTitle");
  assert.equal(await evaluate('getComputedStyle(document.querySelector("#ferryTour")).animationName'),"none");
  const seen=[];
  for(let i=0;i<14;i++){
    const id=await evaluate('document.querySelector("#ferryTour").dataset.page');seen.push(id);
    for(const locale of ["en","ru"]){
      await click('[data-locale='+locale+']');
      assert.equal(await evaluate('document.querySelector("#ferryTour").lang'),locale);
      const fit=await evaluate(`(()=>{const d=document.querySelector("#ferryTour"),b=d.querySelector(".tour-next"),r=b.getBoundingClientRect();return d.scrollWidth<=d.clientWidth&&r.bottom<=innerHeight&&r.left>=0&&r.right<=innerWidth&&b.scrollWidth<=b.clientWidth;})()`);
      assert.ok(fit,id+"/"+locale);
    }
    if(id==="language"){
      await evaluate('document.querySelector("#ferryTour [data-setting=target]").value="ru";document.querySelector("#ferryTour [data-setting=target]").dispatchEvent(new Event("change",{bubbles:true}))');
      assert.equal(await evaluate('JSON.parse(localStorage.getItem("ferry-prefs")).target'),"ru");
      assert.equal(await evaluate('document.querySelector(".tour-preview strong").textContent'),await evaluate('FERRY_SAMPLE.title_ru'));
    }
    if(id==="appearance"){await click('[data-setting=theme][value=night]');assert.equal(await evaluate('document.documentElement.dataset.theme'),"night");}
    if(id==="offline")assert.match(await evaluate('document.querySelector("#tourText").textContent'),/Вход.*не нужен/);
    if(id==="compare"){
      await until('document.querySelector(".tour-art canvas")?.width===1200');
      const art=await evaluate("("+measurePreview+")()");
      assert.deepEqual([art.w,art.h,art.outside],[1200,668,0],"Preserve the original artwork outside speech balloons.");
      assert.ok(art.top>1000&&art.bottom>1000,"Place both translated lines.");
      assert.ok(art.bubbles.every(b=>b&&b.ink>900&&b.left===0),JSON.stringify(art.bubbles));
      const coverage=await evaluate(`(()=>{
        const img=document.querySelector(".tour-art img"),sample=FERRY_SAMPLE;
        const [first,panel,last]=sample.items;
        return Object.keys(FerryTargets).filter(language=>{
          const rows=panel.regions.map(r=>({...r,translated:r[language]}));
          return !sample["title_"+language]||!first[language]||!last[language]||
            rows.some(row=>!row.translated||(language===sample.lang?row.text!==row.translated:
              !FerryLettering.artwork(img,row,rows)));
        });
      })()`);
      assert.deepEqual(coverage,[],"Every sample language must include and fit both lines.");
      await click('[data-tour=compare]');
      assert.equal(await evaluate('document.querySelector(".tour-line span").lang'),"ja");
      assert.equal(await evaluate('getComputedStyle(document.querySelector(".tour-art canvas")).display'),"none");
    }
    if(i<13)await next();
  }
  assert.equal(new Set(seen).size,14);
  await evaluate('document.querySelector("[data-tour=done]").focus()');
  await call("Input.dispatchKeyEvent",{type:"keyDown",key:"Tab",windowsVirtualKeyCode:9});
  assert.equal(await evaluate('document.activeElement.dataset.locale'),"en");
  await click('[data-tour=done]');await visit("?return");assert.equal(await evaluate('!!document.querySelector("#ferryTour")'),false);
  for(const destination of ["accountIn","sample"]){
    await click('[data-do=settings]');await click('#quickGuide');await until('!!document.querySelector("#ferryTour[open]")');
    assert.equal(await evaluate('window.ferryBack()'),true);assert.equal(await evaluate('!!document.querySelector("#ferryTour")'),false);
    await click('[data-do=replayTour]');for(let i=0;i<13;i++)await next();
    await click('#ferryTour [data-do='+destination+']');
    await until(destination==="accountIn"?'!!document.querySelector("#accountForm")':'!!document.querySelector("#targetLanguage")');
    assert.equal(await evaluate('!!document.querySelector("#ferryTour")'),false);
    if(destination==="accountIn")await click('[data-do=close]');
  }
  await click('[data-do=target][data-val=ru]');
  await until('document.querySelectorAll(".overlay:not([hidden])").length===2');
  await evaluate("document.fonts.ready.then(()=>true)");
  // Hide only the replacement words. Screenshots of the composited DOM
  // catch source ink leaking through CSS rounding at fractional scale.
  await evaluate(`document.head.insertAdjacentHTML("beforeend",
    "<style>.art .overlay{opacity:0!important}.art{position:fixed;inset:0 auto auto 0;z-index:9999;width:100vw}</style>")`);
  const settle=()=>evaluate("new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true))))");
  await evaluate("dispatchEvent(new Event('resize'))");await settle();
  await evaluate(`window.fitCalls=0;window.originalFit=FerryLettering.fit;
    FerryLettering.fit=(...args)=>{window.fitCalls++;return originalFit(...args)};void 0`);
  await evaluate("dispatchEvent(new Event('resize'))");await settle();
  assert.equal(await evaluate("fitCalls"),0,"Do not remeasure unchanged panels on a toolbar resize.");
  for(const width of [280,320,360,374,390,412,480,640,752,800,1024,1200]){
    const calls=await evaluate("fitCalls");
    await call("Emulation.setDeviceMetricsOverride",{width,height:810,deviceScaleFactor:1,mobile:true});
    await settle();
    assert.ok(await evaluate("fitCalls")>=calls+2,"Re-fit both balloons at "+width+"px.");
    const height=await evaluate('Math.round(document.querySelector(".art img").getBoundingClientRect().height)');
    const pic=await call("Page.captureScreenshot",{format:"png",clip:{x:0,y:0,width,height,scale:1}});
    const counts=await evaluate("("+async function residual(src){
      const img=new Image();img.src="data:image/png;base64,"+src;await img.decode();
      const c=document.createElement("canvas");c.width=img.width;c.height=img.height;
      const ctx=c.getContext("2d");ctx.drawImage(img,0,0);
      return FERRY_SAMPLE.items[1].regions.map(({box:[x,y,w,h]})=>{
        const block=ctx.getImageData(Math.round(c.width*x)-2,Math.round(c.height*y)-1,
          Math.round(c.width*w)+4,Math.round(c.height*h)+2).data;
        let count=0;
        for(let i=0;i<block.length;i+=4)if(block[i]<225)count++;
        return count;
      });
    }+")("+JSON.stringify(pic.data)+")");
    assert.deepEqual(counts,[0,0],"Residual original lettering at "+width+"px.");
  }
  // A mask rejected near an illustration must not hide a translated line
  // from the reader. Resizing cannot duplicate it or lose the edit action.
  await evaluate('document.querySelector("style:last-child").remove()');
  await evaluate(`FerryLettering.fit=(el,rows)=>{
    if(el.dataset.line==="0"){el.hidden=true;el.previousElementSibling.hidden=true;}
    else originalFit(el,rows);
  };void 0`);
  for(const width of [412,1080,860,390]){
    await call("Emulation.setDeviceMetricsOverride",{width,height:810,deviceScaleFactor:1,mobile:true});
    await evaluate('document.querySelector(".comic-strip").scrollIntoView({block:"center"})');
    await settle();
    assert.equal(await evaluate('document.querySelectorAll(".panel-script .find-hit").length'),1);
    assert.equal(await evaluate('document.querySelector(".panel-script span[lang=ru]").textContent'),await evaluate('FERRY_SAMPLE.items[1].regions[0].ru'));
    const control=width<=840?".bottomnav [data-do=pageText]":".strip-notes";
    await until(`!!document.querySelector("${control}:not([hidden])")`);
    assert.ok(await evaluate(`(()=>{
      const piece=document.querySelector(".comic-strip"),img=piece.querySelector("img").getBoundingClientRect();
      const btn=document.querySelector("${control}").getBoundingClientRect();
      return !piece.querySelector("figcaption").offsetHeight && btn.width>0 && btn.right<=innerWidth &&
        (innerWidth<=840 || btn.left>=img.right) &&
        Math.abs(piece.getBoundingClientRect().height-img.height)<.01;
    })()`),"No seam or floating control on the drawing at "+width+"px");
  }
  await click(".bottomnav [data-do=pageText]");
  assert.equal(await evaluate('document.querySelectorAll("#modal .find-hit").length'),1);
  await click("#modal .find-hit");await click("[data-do=editLine]");
  assert.equal(await evaluate("document.querySelector('#lineTarget').value"),await evaluate("FERRY_SAMPLE.items[1].regions[0].ru"));
  console.log("Guide: 14 EN/RU steps, 20 sample editions and 12 rendered reader widths passed with no dark source remnants.");
}finally{await browser?.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
