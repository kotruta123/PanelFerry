import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createServer} from "node:http";
import {chrome,openChromium} from "./chromium.mjs";

if(!chrome){
  console.log("Chromium fixture skipped. Set CHROME_PATH to run the fullscreen regression.");
  process.exit(0);
}

const mime={css:"text/css",html:"text/html; charset=utf-8",js:"text/javascript",png:"image/png",
  webp:"image/webp",wasm:"application/wasm"};
const server=createServer((req,res)=>{
  const path=new URL(req.url,"http://localhost").pathname.slice(1)||"index.html";
  if(!/^[a-z0-9_-]+(?:\/[a-z0-9_-]+)*\.[a-z0-9]+$/i.test(path)){res.writeHead(404).end();return;}
  try{
    const bytes=readFileSync(new URL(path,new URL("../reader/",import.meta.url)));
    res.writeHead(200,{"Content-Type":mime[path.split(".").at(-1)]||"application/octet-stream"}).end(bytes);
  }catch{res.writeHead(404).end();}
});
await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
let chromium,call,evaluate,until;
async function click(x,y,touch=false){
  if(touch){
    await call("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x,y}]});
    await call("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
  }else{
    await call("Input.dispatchMouseEvent",{type:"mousePressed",button:"left",x,y,clickCount:1});
    await call("Input.dispatchMouseEvent",{type:"mouseReleased",button:"left",x,y,clickCount:1});
  }
}
async function button(selector,touch=false){
  const query=JSON.stringify(selector);
  await evaluate(`document.querySelector(${query}).scrollIntoView({block:"center",behavior:"instant"})`);
  const [x,y]=await until(`(()=>{const button=document.querySelector(${query});
    if(!button||button.disabled)return false;
    const r=button.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;
    return button.contains(document.elementFromPoint(x,y))?[x,y]:false;})()`);
  await click(x,y,touch);
}
async function press(code,key,windowsVirtualKeyCode){
  for(const type of ["keyDown","keyUp"])await call("Input.dispatchKeyEvent",{type,code,key,windowsVirtualKeyCode});
}
const url="http://127.0.0.1:"+server.address().port+"/";
const visible='!document.querySelector(".focus-toolbar")?.hidden';
// The reader restores its anchor on the second animation frame after a
// fullscreen transition. Wait for that layout before taking hit coordinates.
const settled=()=>evaluate("new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))))");
try{
  chromium=await openChromium(url);
  ({call,evaluate,until}=chromium);
  await until('!!document.querySelector("[data-do=sample]")');
  // Use the ordinary local-file path for the illustrated sample, including
  // its IndexedDB lookup and lazy object URL when the panel comes into view.
  await evaluate(`(async()=>{
    const panel=FERRY_SAMPLE.items[1];
    const bytes=await (await fetch(panel.src)).blob();
    const chapter=await FerryImports.importFiles([new File([bytes],"chapter.webp")]);
    panel.localImage=chapter.items[0].localImage;
    panel.src="";
  })()`);
  await evaluate('document.querySelector("[data-do=sample]").click()');
  await until('!!document.querySelector("[data-do=target]")');
  await evaluate('document.querySelector("[data-do=target][data-val=en]").click()');
  await until('!!document.querySelector(".reader-top [data-do=fullscreen]")');
  await until('document.querySelector(".reading-content .art > img")?.naturalWidth > 0');
  const imageURL=await evaluate('document.querySelector(".reading-content .art > img").src');
  assert.match(imageURL,/^blob:/);
  for(const mode of ["original","compare","translated"]){
    await evaluate(`document.querySelector('.reader-top [data-do=mode][data-val=${mode}]').click()`);
    await until(`(()=>{
      const images=[...document.querySelectorAll(".reading-content .art > img")];
      return images.length===${mode==="compare"?2:1}&&images.every(image=>
        image.naturalWidth===1200&&image.src===${JSON.stringify(imageURL)});
    })()`);
  }
  await evaluate(`(()=>{
    const chapter=document.querySelector(".reading-content"),art=chapter.querySelector(".comic-strip");
    for(let i=3;i<5;i++){
      const copy=art.cloneNode(true);
      copy.id="piece-"+i;
      copy.querySelectorAll("button,canvas").forEach(el=>el.remove());
      chapter.append(copy);
    }
  })()`);
  await button('.reader-top [data-do="fullscreen"]');
  await until('document.fullscreenElement === document.documentElement');
  await settled();
  assert.equal(await evaluate('getComputedStyle(document.querySelector(".mast")).display'),"none");
  assert.equal(await evaluate('document.documentElement.hasAttribute("data-reader-fullscreen")'),true);
  await button('[data-do="focusPanelList"]');
  await until('document.querySelector("#dialogtitle")?.textContent === "Jump to panel"');
  await press("Escape","Escape",27);
  await until('!document.querySelector("#modal").firstChild');
  await evaluate('document.activeElement.blur()');
  await until("!("+visible+")");
  const desktop=await evaluate('(()=>{const first=document.querySelector(".reading-content .art > img").getBoundingClientRect();return [innerWidth/2,Math.max(70,first.top+Math.min(first.height/2,180))];})()');
  await click(...desktop);
  await until(visible);
  const before=await evaluate('scrollY');
  await press("ArrowRight","ArrowRight",39);
  await until('scrollY > '+before);
  await button('.focus-top [data-do="fullscreen"]');
  await until('!document.fullscreenElement && !document.documentElement.hasAttribute("data-reader-fullscreen")');
  await settled();
  assert.equal(await evaluate('document.activeElement.matches(".reader-top [data-do=fullscreen]")'),true);

  await call("Emulation.setDeviceMetricsOverride",{width:390,height:800,deviceScaleFactor:2,mobile:true});
  await call("Emulation.setTouchEmulationEnabled",{enabled:true,maxTouchPoints:2});
  await evaluate('Object.defineProperty(document,"fullscreenEnabled",{value:false});scrollTo(0,0)');
  await until('innerWidth===390');
  await settled();
  await press("KeyF","f",70);
  await until('document.documentElement.hasAttribute("data-reader-fullscreen")');
  assert.equal(await evaluate('!!document.fullscreenElement'),false);
  assert.equal(await evaluate('document.querySelector(".reading-content .art > img").getBoundingClientRect().width'),390);
  const touch=await evaluate('(()=>{const r=document.querySelector(".reading-content .art > img").getBoundingClientRect();return [innerWidth/2,Math.max(80,r.top+Math.min(r.height/2,180))];})()');
  await click(...touch,true);
  await until("!("+visible+")");
  await new Promise(resolve=>setTimeout(resolve,550));
  await click(...touch,true);
  await until(visible);
  await press("KeyF","f",70);
  await until('!document.documentElement.hasAttribute("data-reader-fullscreen")');
  await evaluate("document.querySelector('.reader-top [data-do=home]').click()");
  assert.equal(await evaluate(`fetch(${JSON.stringify(imageURL)}).then(()=>true,()=>false)`),false,
    "Leaving the chapter must release the imported panel URL.");
  console.log("Fullscreen passed with the sample chapter on Chromium, including native browser fullscreen, control auto-hide, panel picker, keyboard, mobile edge-to-edge and center-tap reveal in fallback mode.");
}finally{
  await chromium?.close();
  server.closeAllConnections();
  await new Promise(resolve=>server.close(resolve));
}
