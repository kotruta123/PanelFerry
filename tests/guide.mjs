import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createServer} from "node:http";
import {chrome,openChromium} from "./chromium.mjs";
if(!chrome){console.log("Chromium guide fixture skipped.");process.exit(0);}
const reader=new URL("../reader/",import.meta.url);
const mime={html:"text/html; charset=utf-8",js:"text/javascript",css:"text/css",png:"image/png",webp:"image/webp",svg:"image/svg+xml",wasm:"application/wasm"};
const server=createServer((request,response)=>{
  const path=new URL(request.url,"http://localhost").pathname.slice(1)||"index.html";
  if(!/^[a-z0-9_-]+(?:\/[a-z0-9_-]+)*\.[a-z0-9]+$/i.test(path)){response.writeHead(404).end();return;}
  try{response.writeHead(200,{"Content-Type":mime[path.split(".").at(-1)]||"application/octet-stream"}).end(readFileSync(new URL(path,reader)));}catch{response.writeHead(404).end();}
});
await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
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
      await until('document.querySelector(".tour-art canvas")?.width>1');await click('[data-tour=compare]');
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
  console.log("All 14 guide windows passed EN/RU navigation, layout, saved preferences, comparison, upgrade, replay, keyboard and destinations.");
}finally{await browser?.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
