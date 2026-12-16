import assert from "node:assert/strict";
import {fixtureServer} from "./fixture-server.mjs";
import {openChromium} from "./chromium.mjs";
const site=await fixtureServer();
let browser;
try{
  browser=await openChromium("about:blank");
  const {evaluate,call,until}=browser;
  const click=sel=>evaluate('document.querySelector('+JSON.stringify(sel)+').click()');
  // Hold just this profile's initial shelf read. Use the actual database,
  // not a fake shelf, and keep the normal offline session tables running.
  await call("Page.enable");
  await call("Network.enable");
  await call("Network.setBlockedURLs",{urls:["https://*"]});
  await call("Page.addScriptToEvaluateOnNewDocument",{source:'('+function delay(){
    localStorage.setItem("ferry-tour-v4-done","1");
    const open=IDBFactory.prototype.open;
    IDBFactory.prototype.open=function(name,...args){
      const request=open.call(this,name,...args);
      if(name==="panel-ferry-v1"&&location.search==="?slow"){
        request.addEventListener("success",event=>{
          event.stopImmediatePropagation();
          window.releaseShelf=()=>{request.onsuccess(event);};
        },{once:true});
      }
      return request;
    };
  }+')()'});
  const visit=async query=>{
    await call("Page.navigate",{url:site.url+query});
    await until('location.search==='+JSON.stringify(query)+'&&!!document.querySelector("#openform")');
  };
  const openSample=async()=>{
    await until('!!window.releaseShelf');
    await click('[data-do=sample]');
    await click('[data-do=target][data-val=ru]');
    await evaluate("new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true))))");
  };
  await visit("?slow");
  await openSample();
  await evaluate("releaseShelf()");
  await until('document.querySelectorAll(".overlay:not([hidden])").length===2');
  await click(".reader-top [data-do=bookmark]");
  await click("[data-do=shelf]");
  assert.ok(await evaluate('!!document.querySelector("[data-do=openRecord]")'),"An early read was lost on startup");
  await visit("?fast");
  await click("[data-do=shelf]");
  await until('!!document.querySelector("[data-do=openRecord]")');
  await visit("?slow");await openSample();await evaluate("releaseShelf()");
  await until('!!document.querySelector(".reader-top [data-do=bookmark]")');
  assert.equal(await evaluate('document.querySelector(".reader-top [data-do=bookmark]").getAttribute("aria-pressed")'),"true");
  console.log("Delayed shelf: fast opening, saved chapter, reload and existing bookmark passed.");
}finally{await browser?.close();await site.close();}
