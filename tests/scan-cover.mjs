import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {chrome,openChromium} from "./chromium.mjs";
import {fixtureServer} from "./fixture-server.mjs";

if(!chrome){console.log("Scan cover skipped: set CHROME_PATH.");process.exit(0);}
const site=await fixtureServer(),browser=await openChromium("about:blank");
const {call,evaluate,until}=browser;
const capture=readFileSync(new URL("../reader/capture.js",import.meta.url),"utf8");
const markup='<article><p>Wait!</p><div role="textbox">Private draft</div><div contenteditable>Private draft</div>'+
  '<textarea>Private draft</textarea><form>Private draft</form><select><option>Private draft</option></select>'+
  '<div contenteditable="false">BOOM!</div><div style="height:2800px"></div><p>Last panel.</p></article>';
try{
  await call("Page.enable");
  await call("Network.enable");
  await call("Network.setBlockedURLs",{urls:["https://*"]});
  await call("Page.addScriptToEvaluateOnNewDocument",{source:`
    localStorage.setItem("ferry-tour-v4-done","1");
    const fetchResource=window.fetch;
    window.fetch=(url,options)=>{
      if(!String(url).includes("/delayed.html"))return fetchResource(url,options);
      window.openSignal=options.signal;
      return new Promise(ok=>window.finishPage=()=>ok(new Response("<title>A day out</title><article>Text without images.</article>",{headers:{"Content-Type":"text/html"}})));
    };`});
  await call("Page.navigate",{url:site.url});
  await until('document.querySelector("#openform")&&document.readyState==="complete"');
  for(const [lang,width,height,exit] of [["en",412,810,"button"],["ru",320,568,"escape"],["ru",600,300,"back"],["en",1080,800,"complete"]]){
    await call("Emulation.setDeviceMetricsOverride",{width,height,deviceScaleFactor:1,mobile:true});
    await call("Emulation.setEmulatedMedia",{features:[{name:"prefers-reduced-motion",value:lang==="ru"?"reduce":"no-preference"}]});
    await evaluate('document.querySelector("#uiLanguages [lang='+lang+']").click()');
    await until('!!document.querySelector("#openform")');
    await evaluate(`window.finishPage=null;document.querySelector("#link").value=location.origin+"/delayed.html";document.querySelector("#openform").requestSubmit()`);
    await until("!!window.finishPage||!!document.querySelector('.lede')");
    assert.ok(await evaluate("!!window.finishPage"),await evaluate("document.querySelector('main').innerText"));
    const info=await evaluate(`(()=>{
      const d=document.querySelector("dialog.scan-popup[open]");
      if(!d)return null;
      return {modal:d.matches(":modal"),labels:d.innerText,focus:d.contains(document.activeElement),
        fits:d.scrollWidth<=d.clientWidth&&d.offsetHeight<=innerHeight&&d.offsetWidth<=innerWidth,
        motion:d.getAnimations({subtree:true}).length>0};
    })()`);
    assert.ok(info?.modal&&info.fits&&info.focus,JSON.stringify(info));
    assert.match(info.labels,lang==="ru"?/страницы скрыты/:/Pages stay hidden/);
    assert.equal(info.motion,lang==="en");
    if(exit==="button")await evaluate('document.querySelector("[data-do=cancelOpen]").click()');
    if(exit==="escape")await call("Input.dispatchKeyEvent",{type:"rawKeyDown",key:"Escape",code:"Escape",windowsVirtualKeyCode:27});
    if(exit==="back")assert.equal(await evaluate("ferryBack()"),true);
    if(exit!=="complete")await until('!!document.querySelector("#openform")&&openSignal.aborted');
    await evaluate("finishPage()");
    await until(exit==="complete"?'!!document.querySelector(".setup")':'!!document.querySelector("#openform")');
    assert.equal(await evaluate('!!document.querySelector(".scan-popup")'),false);
  }
  const source=JSON.stringify({url:site.url,mime:"text/html",body:markup});
  const expected=["Wait!","BOOM!","Last panel."];
  assert.deepEqual(await evaluate("FerryWeb.snapshot("+source+").items.map(it=>it.text)"),expected);
  // Run the same script injected by Android, with a publisher that loads
  // a final panel only when the viewport reaches the bottom of the chapter.
  await call("Page.navigate",{url:"about:blank"});
  await until('location.href==="about:blank"');
  for(const scripted of [false,true]){
    await evaluate(`document.body.innerHTML=${JSON.stringify(markup)};
      document.documentElement.style.scrollBehavior="smooth";
      scrollTo({top:205,behavior:"instant"});
      window.steps=0;window.__panelFerryScan=null;
      window.addEventListener("scroll",()=>{
        if(scrollY<=205)return;
        steps++;
        if(scrollY+innerHeight>=document.documentElement.scrollHeight-1&&!document.querySelector("img")){
          const img=new Image();img.dataset.src="https://publisher.example/end.jpg";document.querySelector("article").append(img);
        }
      });
      if(${scripted})document.body.append(document.createElement("script"));`);
    await evaluate(capture);
    const snapshot=await until("window.__panelFerryScan?.ready&&window.__panelFerryScan");
    assert.ifError(snapshot.error);
    assert.deepEqual(snapshot.value.items.filter(it=>it.type==="text").map(it=>it.text),expected);
    assert.equal(await evaluate("scrollY"),205);
    assert.equal(await evaluate("steps>0"),scripted);
    if(scripted)assert.equal(snapshot.value.items.at(-1).src,"https://publisher.example/end.jpg");
  }
  console.log("Scan cover: EN/RU, narrow and landscape, motion preferences, Cancel/Escape/Back, delayed completion, editable fields, static and lazy chapters passed.");
}finally{await browser.close();await site.close();}
