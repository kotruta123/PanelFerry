import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createServer} from "node:http";
import {chrome,openChromium} from "./chromium.mjs";

if(!chrome){
  console.log("Chromium fixture skipped. Set CHROME_PATH to run the cloud image regression.");
  process.exit(0);
}

const reader=new URL("../reader/",import.meta.url);
const artwork=new URL("../web/fixtures/korean-panel-2.png",import.meta.url);
const mime={css:"text/css",html:"text/html; charset=utf-8",js:"text/javascript",png:"image/png",
  webp:"image/webp",wasm:"application/wasm"};
const server=createServer((req,res)=>{
  const path=new URL(req.url,"http://localhost").pathname.slice(1)||"index.html";
  if(!/^[a-z0-9_-]+(?:\/[a-z0-9_-]+)*\.[a-z0-9]+$/i.test(path)){res.writeHead(404).end();return;}
  try{
    const bytes=readFileSync(path==="fixture.png"?artwork:new URL(path,reader));
    res.writeHead(200,{"Content-Type":mime[path.split(".").at(-1)]||"application/octet-stream"})
      .end(req.method==="HEAD"?null:bytes);
  }catch{res.writeHead(404).end();}
});
await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
const base="http://127.0.0.1:"+server.address().port+"/";
let chromium;
try{
  chromium=await openChromium(base);
  const {evaluate,until}=chromium;
  await until('typeof FerryFlow!=="undefined" && !!document.querySelector("#openform")');
  const settings='button[data-do="settings"]', home='button[data-do="home"]';
  await click(settings);
  const engines='Array.from(document.querySelectorAll("[data-pref=engine]"),b=>b.dataset.val)';
  assert.deepEqual(await evaluate(engines),["device","portable","horde","ai"]);
  assert.equal(await evaluate('!!document.querySelector("[data-do=cloudVisionOn],[data-do=contextOn]")'),false);
  await click('#uiLanguages [lang=ru]');
  await until('document.querySelector("h1").textContent==="Настройки"');
  assert.deepEqual(await evaluate(engines),["device","portable","horde","ai"]);
  await click('#uiLanguages [lang=en]');
  await until('document.querySelector("h1").textContent==="Settings"');
  await click(home);
  await until('!!document.querySelector("#openform")');
  await evaluate(`(()=>{
    const original="서둘러. 마지막 배가 곧 출발한대!";
    const box=[.214,.111,.572,.142];
    window.visionTest={requests:[],fail:false,needsReview:false,owner:"reader-a",verified:true,claims:0};
    FerryAccount.profile=()=>({verified:visionTest.verified,email:"reader@example.com"});
    FerryAccount.localNamespace=()=>visionTest.owner;
    FerryAccess.claim=async()=>{
      visionTest.claims++;
      if(visionTest.claimError)throw Object.assign(Error("Claim unavailable"),{code:visionTest.claimError});
      return "a".repeat(64);
    };
    FerryAccount.aiSession=async()=>new AbortController().signal;
    FerryAccount.relayToken=async()=>"fixture-token";
    FerryLanguage.analyze=async(_snapshot,_progress,_active,_device,_options,hooks)=>{
      for(const [index,item] of hooks.page.items.entries()){
        Object.assign(item,{ocr:"ready",ocrReview:visionTest.needsReview,
          regions:[{text:original,lang:"ko",confidence:.95,cropped:true,box,ink:[box]}]});
        hooks.ready(index);
      }
      return hooks.page;
    };
    FerryDevice.translate=async(page,target,override,progress,confirm,active,options)=>{
      if(page.items.length)visionTest.latestOptions=options;
      const result=structuredClone(page);
      for(const item of result.items)for(const row of item.regions||[]){
        if(row.visionTarget!==target)row.translated=options?.fresh?"The ferry is about to leave.":"The last ferry will leave soon.";
      }
      return {...result,translatedTitle:result.title,engine:"On-device fixture"};
    };
    const fetchPage=window.fetch;
    window.fetch=(url,options)=>{
      if(!String(url).startsWith(window.FERRY_WEB_CONFIG.aiOrigin+"/"))return fetchPage(url,options);
      if(options.credentials!=="omit"||options.referrerPolicy!=="no-referrer"||options.cache!=="no-store"||options.redirect!=="error")
        throw Error("Image requests require the private transport settings.");
      const {image,texts,to}=JSON.parse(options.body);
      visionTest.requests.push({to,mime:image?.mime,length:image?.data?.length,texts:!!texts,
        authorized:options.headers.authorization==="Bearer fixture-token"&&options.headers["X-Panel-Chapter"]==="a".repeat(64),jpeg:image?.data?.startsWith("/9j/")});
      return Promise.resolve(visionTest.fail
        ?Response.json({error:"The daily Context AI allowance has been reached."},{status:429})
        :Response.json({regions:[{text:original,translated:"Hurry! They say the last boat is leaving soon!",box,lang:"ko",confidence:1}]}));
    };
  })()`);

  async function click(selector){
    await until("!!document.querySelector("+JSON.stringify(selector)+")");
    await evaluate("document.querySelector("+JSON.stringify(selector)+").click()");
  }
  async function read(id,translation,beforeSelect){
    await click(home);
    await until('!!document.querySelector("#openform")');
    await evaluate(`document.querySelector("#link").value=${JSON.stringify(base+"fixture.png?run="+id)};
      document.querySelector("#openform").requestSubmit()`);
    await until('document.querySelector("#dialogueCount")?.textContent==="1 dialogue line"');
    await beforeSelect?.();
    if(id==="notes")await evaluate(`(()=>{
      const field=document.querySelector("#translationNotes");
      field.value="Mina is the narrator.";
      field.dispatchEvent(new Event("input",{bubbles:true}));
    })()`);
    await click('[data-do="target"][data-val="en"]');
    const expected=JSON.stringify(translation);
    await until('(()=>{const info=document.querySelector("#liveInfo");return info&&(info.hidden||info.querySelector("strong").textContent.includes("1 of 1 sections processed"));})()');
    await click('[data-do="chapterDialogue"]');
    await until(`document.querySelector("#modal").textContent.includes(${expected})`);
  }

  const fallback="The last ferry will leave soon.";
  await read("local",fallback);
  assert.equal(await evaluate("visionTest.requests.length"),0,"default reading must never submit an image");
  assert.equal(await evaluate("visionTest.claims"),0,"Sign-in alone never opts a reader into Cloud AI.");
  await click('[data-do="close"]');
  await read("cloud-first",fallback,async()=>{
    const control='.destination [data-do="contextOn"]';
    assert.equal(await evaluate(`(()=>{const c=document.querySelector('${control}');
      return !!c&&!c.closest("details")&&c.getBoundingClientRect().top<document.querySelector(".quick-langs").getBoundingClientRect().top;})()`),true);
    assert.match(await evaluate('document.querySelector(".destination .pref").textContent'),/text, notes and nearby dialogue.*AI chapter allowance/);
    await click('#uiLanguages [lang=ru]');
    await until('document.querySelector(".destination .pref").textContent.includes("дневной лимит глав")');
    await chromium.call("Emulation.setDeviceMetricsOverride",{width:320,height:780,deviceScaleFactor:2,mobile:true});
    assert.equal(await evaluate("document.documentElement.scrollWidth>innerWidth"),false);
    await click('#uiLanguages [lang=en]');
    await chromium.call("Emulation.clearDeviceMetricsOverride");
    await evaluate(`(()=>{const target=document.querySelector("#targetLanguage");
      target.value="es";target.dispatchEvent(new Event("change",{bubbles:true}));})()`);
    await click(control);
    assert.equal(await evaluate('document.querySelector("#targetLanguage").value'),"es");
    assert.equal(await evaluate('!!document.querySelector(".destination [data-do=contextOff]")'),true);
    assert.equal(await evaluate('!!document.querySelector("[data-pref=engine][aria-pressed=true]")'),false);
    assert.equal(await evaluate("visionTest.claims"),0,"Changing preferences must not consume a chapter.");
    await evaluate(`(()=>{const notes=document.querySelector("#translationNotes");
      notes.value="The narrator speaks informally.";notes.dispatchEvent(new Event("input",{bubbles:true}));})()`);
  });
  const consented=await evaluate("visionTest.latestOptions");
  assert.equal(consented.engine,"device");
  assert.equal(consented.contextAI,true);
  assert.equal(consented.chapterKey,"a".repeat(64));
  assert.equal(consented.translationNotes,"The narrator speaks informally.");
  assert.ok(!consented.cloudVision);
  await click('[data-do="close"]');
  await evaluate('visionTest.claimError="DAILY_LIMIT"');
  await read("cloud-first-limit",fallback);
  assert.equal(await evaluate("FerryAccess.offline(visionTest.latestOptions)"),true);
  assert.equal(await evaluate("!!visionTest.latestOptions.chapterKey"),false);
  assert.match(await evaluate("visionTest.latestOptions.cloudFallback"),/daily/);
  assert.equal(await evaluate("visionTest.claims"),2);
  await click('[data-do="close"]');
  await evaluate('visionTest.claimError="";visionTest.owner="reader-b"');
  await read("another-reader",fallback);
  assert.equal(await evaluate("FerryAccess.offline(visionTest.latestOptions)"),true);
  assert.equal(await evaluate("visionTest.claims"),2,"A second account must not inherit Cloud first consent.");
  await click('[data-do="close"]');
  await evaluate('visionTest.owner="reader-a";visionTest.verified=false');
  await click(settings);
  assert.equal(await evaluate('!!document.querySelector("[data-do=cloudVisionOn],[data-do=contextOn],[data-do=contextOff]")'),false);
  await evaluate('visionTest.verified=true');
  await click(settings);
  assert.equal(await evaluate('!!document.querySelector("[data-do=contextOff]")'),true);
  await click('[data-pref="engine"][data-val="portable"]');
  await click('[data-pref="engine"][data-val="device"]');
  assert.equal(await evaluate('JSON.parse(localStorage.getItem("ferry-prefs")).contextAI'),false);
  assert.equal(await evaluate('!!document.querySelector("[data-do=contextOn]")'),true);
  console.log("Cloud first requires verified per-account opt-in, preserves language and notes, and falls back without uploading when the plan is exhausted.");

  await click(settings);
  assert.deepEqual(await evaluate(engines),["device","portable","horde","ai"]);
  await click('[data-pref="engine"][data-val="ai"]');
  assert.equal(await evaluate('!!document.querySelector("#modal [role=dialog]")'),false);
  assert.equal(await evaluate('document.querySelector("[data-pref=engine][aria-pressed=true]").dataset.val'),"ai");
  await read("notes",fallback);
  assert.equal(await evaluate("visionTest.latestOptions.translationNotes"),"Mina is the narrator.");
  await click('#modal [data-do="line"]');
  await click('#modal [data-do="editLine"]');
  await click('#modal [data-do="translateLine"]');
  await until('document.querySelector("#lineTarget").value==="The ferry is about to leave."');
  assert.equal(await evaluate("visionTest.latestOptions.translationNotes"),"Mina is the narrator.");
  await click('#modal [data-do="close"]');
  await click(settings);
  await click('[data-pref="engine"][data-val="device"]');
  await click('[data-do="contextOn"]');
  assert.equal(await evaluate('!!document.querySelector("#modal [role=dialog]")'),false);
  await click('[data-do="contextOff"]');
  await click('[data-do="cloudVisionOn"]');
  await until('document.querySelector("#modal").textContent.includes("cloud service")');
  assert.equal(await evaluate("visionTest.requests.length"),0,"opening the consent dialog must not submit an image");
  await click('[data-do="cloudVisionConfirm"]');
  await read("already-scanned",fallback);
  assert.equal(await evaluate("!!visionTest.latestOptions.translationNotes"),false,"Chapter notes cannot leak into a later import");
  assert.equal(await evaluate("visionTest.requests.length"),0,"A complete local scan preserves the free cloud quota");
  await click('[data-do="close"]');
  await evaluate("visionTest.needsReview=true");
  await read("vision","Hurry! They say the last boat is leaving soon!");
  const requests=await evaluate("visionTest.requests");
  assert.equal(requests.length,1);
  assert.equal(requests[0].to,"en");
  assert.equal(requests[0].mime,"image/jpeg");
  assert.ok(requests[0].authorized&&requests[0].jpeg&&requests[0].length>0&&requests[0].length<=524288);
  assert.equal(requests[0].texts,false);

  await click('[data-do="close"]');
  await evaluate("visionTest.fail=true");
  await read("quota",fallback);
  await until('document.querySelector("#liveInfo small")?.textContent.includes("daily Cloud AI allowance")');
  assert.equal(await evaluate("visionTest.requests.length"),2);
  await click('[data-do="close"]');
  await click('#liveInfo [data-do="reviewIssues"]');
  await until('!!document.querySelector("#modal [data-do=jump]")');
  await click('#modal [data-do="jump"]');
  await until('!!document.querySelector("#piece-0.located")');
  await click('[data-do="livePause"]');
  await until('document.querySelector("#liveInfo [data-do=livePause]").hidden');
  assert.equal(await evaluate('document.querySelector("#liveInfo [data-do=reviewIssues]").hidden'),false,
    "After a detailed retry leave a route to the affected panels.");
  console.log("Chromium verified consent, JPEG upload, reader dialogue, and local fallback after the daily quota.");
}finally{
  await chromium?.close();
  server.closeAllConnections();
  await new Promise(resolve=>server.close(resolve));
}
