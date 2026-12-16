import assert from "node:assert/strict";
import {chrome,openChromium} from "./chromium.mjs";
import {fixtureServer} from "./fixture-server.mjs";

if(!chrome){console.log("Chapter queue fixture skipped: no Chromium.");process.exit(0);}
const fixture=await fixtureServer();
let browser;
try{
  browser=await openChromium("about:blank");
  const {evaluate,call,until}=browser;
  const click=selector=>evaluate('document.querySelector('+JSON.stringify(selector)+').click()');
  await call("Page.enable");
  await call("Network.enable");
  await call("Network.setBlockedURLs",{urls:["https://*"]});
  await call("Emulation.setDeviceMetricsOverride",{width:320,height:640,deviceScaleFactor:1,mobile:true});
  await call("Page.addScriptToEvaluateOnNewDocument",{source:`
    localStorage.setItem("ferry-tour-v4-done","1");
    const fetchFile=window.fetch;
    window.imports=[];window.panelReads=0;
    window.fetch=async (input,params)=>{
      const path=new URL(input,location.href).pathname;
      if(path==="/panel.png"){
        panelReads++;
        const c=document.createElement("canvas");c.width=650;c.height=460;
        const ctx=c.getContext("2d");ctx.fillStyle="#fff";ctx.fillRect(0,0,c.width,c.height);
        ctx.fillStyle="#111";ctx.font="bold 44px Arial";ctx.fillText("Where is my sister?",75,180);
        return new Response(await new Promise(ok=>c.toBlob(ok)),{headers:{"Content-Type":"image/png"}});
      }
      if(!path.startsWith("/chapter/"))return fetchFile(input,params);
      const n=Number(path.split("/").pop());
      imports.push(n);
      if(n===2&&!window.released)await new Promise(ok=>window.release=()=>{window.released=true;ok();});
      if(n===3&&imports.filter(x=>x===3).length===1)throw Error("offline");
      if(n===11)await new Promise(ok=>window.releaseLate=ok);
      const label=["","Siguiente capítulo →","次話","다음 화","下一章"][n]||"Next chapter";
      const art=n===2?'<img lang="en" src="/panel.png" width="650" height="460">':"";
      return new Response('<html lang="en"><title>Chapter '+n+'</title><article><p>The clock strikes '+n+
        '.</p>'+art+'<a rel="next" href="#top"></a><a href="/chapter/'+(n===4?2:n+1)+'" aria-label="'+label+'"></a></article></html>',
        {headers:{"Content-Type":"text/html"}});
    };
  `});
  await call("Page.navigate",{url:fixture.url});
  await until('!!document.querySelector("#openform")');
  await evaluate('document.querySelector("#link").value=location.origin+"/chapter/1";document.querySelector("#openform").requestSubmit()');
  await until('!!document.querySelector("[data-do=target]")');
  // Hold a real foreground translation to verify that queuing never cancels it.
  await evaluate(`const translate=FerryDevice.translate;
    FerryDevice.translate=async (...args)=>{
      if(!window.finish)await new Promise(ok=>window.finish=ok);
      return translate(...args);
    };`);
  await click('[data-do=target][data-val=en]');
  await until('!!window.finish&&!!document.querySelector("#nextStatus")');
  await click('[data-do=chapterMore]');
  await click('[data-do=prepareNext]');
  await until('document.querySelector("#nextStatus").innerText.includes("queued after")');
  await click('[data-do=prepareNext]');
  await click('#nextStatus [data-do=queueMore]');
  await click('#nextProgress [data-do=queueMore]');
  assert.deepEqual(await evaluate('imports'),[1]);
  await evaluate('finish()');
  await until('!!window.release');
  assert.equal(await evaluate('document.querySelector("#nextStatus").hidden'),false);
  await click('[data-do=shelf]');
  assert.equal(await evaluate('document.querySelector("#nextStatus").hidden'),false);
  await evaluate('release()');
  await until('!!document.querySelector("#nextStatus [data-do=retryNext]")',30000);
  assert.deepEqual(await evaluate('imports'),[1,2,3]);
  await click('#nextStatus [data-do=retryNext]');
  await until('document.querySelector("#nextStatus").innerText.includes("3 / 3")',15000);
  assert.equal(await evaluate('document.querySelectorAll(".saved-row").length'),4);
  assert.equal(await evaluate('panelReads'),1,"Reuse the OCR blob for offline storage.");
  assert.equal(await evaluate('document.querySelector("[data-do=queueMore]")'),null,"Do not follow a cycle.");
  assert.equal(await evaluate('document.documentElement.scrollWidth<=innerWidth'),true);
  await click('#nextStatus [data-do=openPrepared]');
  await until('document.querySelector(".reader h1")?.textContent==="Chapter 2"');
  await click('[data-do=next]');
  await until('document.querySelector(".reader h1")?.textContent==="Chapter 3"');
  assert.deepEqual(await evaluate('imports'),[1,2,3,3,4],"Opening a prepared chapter must not import it again.");
  await call("Page.reload");
  await until('document.querySelectorAll("[data-do=openRecord]").length>0');
  await click('[data-do=shelf]');
  await until('document.querySelectorAll(".saved-row").length===4');
  await click('[data-do=openRecord][data-key$="/chapter/1"]');
  await click('[data-do=next]');
  await until('document.querySelector(".reader h1")?.textContent==="Chapter 2"');
  await until('document.querySelector(".art img")?.naturalWidth===650');
  assert.ok(await evaluate('document.querySelector(".art img").src.startsWith("blob:")'));
  assert.equal(await evaluate('panelReads'),0);
  assert.deepEqual(await evaluate('imports'),[],"Opening a saved chapter works after restart, without the publisher.");
  await click('[data-do=home]');
  await evaluate('document.querySelector("#link").value=location.origin+"/chapter/10";document.querySelector("#openform").requestSubmit()');
  await until('!!document.querySelector("[data-do=target]")');
  await click('[data-do=target][data-val=en]');
  await until('!!document.querySelector("[data-do=prepareNext]")');
  await click('[data-do=prepareNext]');
  await until('!!window.releaseLate');
  for(let i=0;i<4;i++)await click('#nextStatus [data-do=queueMore]');
  assert.equal(await evaluate('!!document.querySelector("[data-do=queueMore]")'),false);
  assert.match(await evaluate('document.querySelector("#nextStatus").innerText'),/0 \/ 5/);
  await click('#nextStatus [data-do=stopNext]');
  await evaluate('releaseLate();new Promise(ok=>setTimeout(ok,100))');
  assert.deepEqual(await evaluate('imports'),[10,11]);
  assert.equal(await evaluate('document.querySelector("#nextStatus").hidden'),true);
  await click('[data-do=shelf]');
  assert.equal(await evaluate('document.querySelectorAll(".saved-row").length'),5,"Never save a late reply after cancellation.");
  console.log("Preparation: duplicate taps, multi-chapter save, retry, loop guard, offline artwork, restart and cancellation passed.");
}catch(error){
  console.error(await browser?.evaluate('[document.body.innerText.slice(0,1200),window.imports]'));
  throw error;
}finally{
  await browser?.close();
  await fixture.close();
}
