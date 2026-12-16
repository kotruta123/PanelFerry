import assert from "node:assert/strict";
import {gzipSync,gunzipSync} from "node:zlib";
import {chrome,openChromium} from "./chromium.mjs";
import {fixtureServer} from "./fixture-server.mjs";

if(!chrome){console.log("Cloud chapter fixture skipped: no Chromium.");process.exit(0);}

// Runs in Chromium. Only the account, chapter relay and publisher are fixtures.
// The reader's scan, translation, compression and IndexedDB saves run normally.
function setup(){
  const state=window.syncTest={calls:[],translations:0,claims:0},stores=new Map();
  state.signIn=uid=>{
    state.session?.abort();
    state.session=new AbortController();
    state.profile={verified:true};
    state.uid=uid;
    if(!stores.has(uid))stores.set(uid,new Map());
    state.rows=stores.get(uid);
  };
  state.signIn("fake-uid");
  FerryAccount.profile=()=>state.profile;
  FerryAccount.localNamespace=()=>"cloud-sync:"+state.uid;
  FerryAccount.aiSession=async()=>state.session.signal;
  FerryAccount.relayToken=async()=>"fixture-"+state.uid;
  FerryAccess.claim=doc=>{state.claims++;return FerryAccess.chapterKey(doc);};
  const translate=FerryDevice.translate;
  FerryDevice.translate=(...args)=>{
    state.translations++;
    if(args[6]?.translationNotes)state.notes=args[6].translationNotes;
    return translate(...args);
  };
  const fetchLocal=window.fetch;
  window.fetch=async(input,opts)=>{
    const url=new URL(input.url||input,location.href);
    if(url.href===window.FERRY_WEB_CONFIG.aiOrigin+"/v1/chapters"){
      const body=JSON.parse(opts.body);
      state.calls.push(body);
      if(opts.method!=="POST"||opts.credentials!=="omit"||opts.cache!=="no-store"||
        opts.redirect!=="error"||opts.referrerPolicy!=="no-referrer"||
        new Headers(opts.headers).get("authorization")!=="Bearer fixture-"+state.uid)
        return Response.json({code:"UNAUTHORIZED"},{status:401});
      const {op,id,expected,title,target,content}=body;
      const prior=state.rows.get(id);
      if(op==="list"){
        const chapters=[...state.rows.values()].map(({content,...row})=>row).sort((a,b)=>b.updated-a.updated);
        // Simulate a reply that finishes even after its session was aborted.
        if(state.hold)await new Promise(ok=>state.release=ok);
        return Response.json({chapters});
      }
      if(op==="get")return prior?Response.json(prior):Response.json({code:"NOT_FOUND"},{status:404});
      if((prior?.revision??"")!==expected)return Response.json({code:"CONFLICT"},{status:409});
      if(op==="remove")return Response.json({removed:state.rows.delete(id)});
      if(op==="put"){
        if(state.offline)throw TypeError("Offline");
        const row={id,title,target,revision:crypto.randomUUID(),updated:Date.now()};
        state.rows.set(id,{...row,content});
        return Response.json(row);
      }
      throw Error("Unexpected chapter operation");
    }
    if(url.origin!==location.origin)throw Error("External network disabled");
    if(url.pathname==="/private-panel.png"){
      const c=document.createElement("canvas");c.width=650;c.height=460;
      const ctx=c.getContext("2d");ctx.fillStyle="#fff";ctx.fillRect(0,0,c.width,c.height);
      ctx.fillStyle="#111";ctx.font="bold 44px Arial";ctx.fillText("Where is my sister?",75,180);
      return new Response(await new Promise(ok=>c.toBlob(ok)),{headers:{"Content-Type":"image/png"}});
    }
    if(!url.pathname.startsWith("/chapter/"))return fetchLocal(input,opts);
    const n=Number(url.pathname.split("/").pop());
    const art=n===2?'<img lang="en" src="/private-panel.png?not-shared" width="650" height="460">':"";
    return new Response('<html lang="en"><title>Chapter '+n+'</title><article><p>The clock strikes '+n+
      '.</p>'+art+'<a href="/chapter/'+(n+1)+'?private-link" aria-label="Next chapter"></a></article></html>',
      {headers:{"Content-Type":"text/html"}});
  };
}

const fixture=await fixtureServer();
let browser;
try{
  browser=await openChromium("about:blank");
  const {evaluate,call,until}=browser;
  async function click(selector){
    const elem='document.querySelector('+JSON.stringify(selector)+')';
    await until(elem+'?.disabled===false');
    await evaluate(elem+'.click()');
  }
  async function open(n){
    await click('[data-do=home]');
    await until('!!document.querySelector("#openform")');
    await evaluate('document.querySelector("#link").value=location.origin+"/chapter/'+n+'?private-link";document.querySelector("#openform").requestSubmit()');
    await until('!!document.querySelector("[data-do=target]")');
  }
  await call("Page.enable");
  await call("Network.enable");
  await call("Network.setBlockedURLs",{urls:["https://*"]});
  await call("Page.addScriptToEvaluateOnNewDocument",{source:'localStorage.setItem("ferry-tour-v4-done","1");'});
  await call("Page.navigate",{url:fixture.url});
  await until('!!document.querySelector("#openform")');
  await evaluate('('+setup.toString()+')()');

  await click('[data-do=settings]');
  await click('[data-do=chapterSyncOn]');
  assert.equal(await evaluate('FerryChapters.enabled()'),false);
  assert.deepEqual(await evaluate('syncTest.calls'),[],"Opening the opt-in must not send anything.");
  await click('[data-do=chapterSyncConfirm]');
  assert.equal(await evaluate('FerryChapters.enabled()'),true);
  await open(1);
  await click('[data-pref=engine][data-val=ai]');
  await evaluate(`(()=>{
    const notes=document.querySelector("#translationNotes");
    notes.value="DO-NOT-SHARE: Mina narrates.";
    notes.dispatchEvent(new Event("input",{bubbles:true}));
  })()`);
  await click('[data-do=target][data-val=en]');
  await until('syncTest.rows.size===1');
  assert.match(await evaluate("syncTest.notes"),/DO-NOT-SHARE/);
  await click('[data-do=chapterMore]');
  await click('[data-do=prepareNext]');
  await until('syncTest.rows.size===2',30000);
  const puts=await evaluate('syncTest.calls.filter(c=>c.op==="put")');
  assert.deepEqual(puts.map(p=>p.title),["Chapter 1","Chapter 2"]);
  const editions=puts.map(({content,...metadata})=>{
    assert.match(metadata.id,/^[a-f0-9]{64}$/);
    const json=gunzipSync(Buffer.from(content,"base64")).toString();
    assert.doesNotMatch(json+JSON.stringify(metadata),/DO-NOT-SHARE|private-|not-shared|fake-uid|translationNotes|https?:|blob:|data:image/i);
    return JSON.parse(json);
  });
  const panel=editions[1].items.find(item=>item.type==="image");
  assert.deepEqual(Object.keys(panel).sort(),["digest","regions","type"],"Sync text, not image pixels.");
  assert.ok(panel.digest);
  assert.ok(panel.regions.some(r=>r.translated&&r.box.length===4));

  // An offline correction should stay on the local chapter until reconnection.
  await click('#nextStatus [data-do=openPrepared]');
  await click('[data-do=chapterDialogue]');
  await click('#modal [data-do=line]');
  await click('#modal [data-do=editLine]');
  await evaluate(`syncTest.offline=true;
    document.querySelector("#lineTarget").value="Has anyone seen my sister?";
    document.querySelector("#dialogueForm").requestSubmit()`);
  await until('syncTest.calls.filter(c=>c.op==="put").length===3');
  const saved='syncTest.rows.get('+JSON.stringify(puts[1].id)+')';
  const previous=await evaluate(saved+'.revision');
  await evaluate('syncTest.offline=false;window.dispatchEvent(new Event("online"))');
  await until(saved+'.revision!=='+JSON.stringify(previous));
  const retries=await evaluate('syncTest.calls.filter(c=>c.op==="put").slice(2)');
  assert.deepEqual(retries.map(r=>r.expected),[previous,previous]);
  const update=JSON.parse(gunzipSync(Buffer.from(retries[1].content,"base64")).toString());
  const updatedPanel=update.items.find(i=>i.type==="image");
  const correction=updatedPanel.regions.find(r=>r.edited);
  assert.equal(correction.translated,"Has anyone seen my sister?");

  // Distinguish an edit on another device from the current local translation.
  correction.translated="Where did my sister go?";
  const corrected=gzipSync(JSON.stringify(update)).toString("base64");
  await evaluate('Object.assign('+saved+',{content:'+JSON.stringify(corrected)+',revision:crypto.randomUUID()})');
  await click('[data-do=shelf]');
  await click('[data-do=cloudShelf]');
  await until('document.querySelectorAll("#modal [data-do=cloudText]").length===2');
  await click('#modal [data-do=cloudText][data-index="0"]');
  await until('document.querySelector("#modal").textContent.includes("Where did my sister go?")');
  await click('#modal [data-do=cloudShelf]');
  await click('#modal [data-do=cloudDelete][data-index="1"]');
  assert.equal(await evaluate("syncTest.rows.size"),2);
  await click('#modal [data-do=cloudDeleteConfirm]');
  await until('document.querySelectorAll("#modal [data-do=cloudText]").length===1');
  assert.deepEqual(await evaluate('[...syncTest.rows.keys()]'),[puts[1].id]);
  await click('#modal [data-do=close]');
  assert.equal(await evaluate('document.querySelectorAll("#shelfrows .saved-row").length'),2,"Cloud removal preserves local chapters.");

  const work='[syncTest.translations,syncTest.claims,syncTest.calls.filter(c=>c.op==="put").length]';
  const before=await evaluate(work);
  await open(2);
  await until('document.querySelector("#dialogueCount").textContent!=="0 dialogue lines"',30000);
  // A publisher may replace the artwork at the same URL. Never overlay mismatched lettering.
  updatedPanel.digest="0".repeat(64);
  const mismatch=gzipSync(JSON.stringify(update)).toString("base64");
  await evaluate(saved+'.content='+JSON.stringify(mismatch));
  await click('[data-do=cloudRestore]');
  await click('[data-do=cloudRestoreConfirm]');
  await until('document.querySelector("#toast").textContent.includes("source changed")');
  assert.equal(await evaluate('!!document.querySelector(".reader")'),false);
  await evaluate(saved+'.content='+JSON.stringify(corrected));
  await click('[data-do=cloudRestoreConfirm]');
  await until('document.querySelector(".art img")?.naturalWidth===650');
  await click('[data-do=chapterDialogue]');
  await until('document.querySelector("#modal").textContent.includes("Where did my sister go?")');
  await click('#modal [data-do=close]');
  assert.deepEqual(await evaluate(work),before,"Restoring must not retranslate, reserve a chapter or upload.");

  await click('[data-do=settings]');
  await click('[data-do=chapterSyncOff]');
  assert.equal(await evaluate('FerryChapters.enabled()'),false);
  await open(3);
  await click('[data-do=target][data-val=en]');
  await until('document.querySelector("#liveInfo")?.hidden');
  await click('[data-do=shelf]');
  await until('document.querySelectorAll("#shelfrows .saved-row").length===3');
  assert.equal(await evaluate('syncTest.calls.filter(c=>c.op==="put").length'),before[2]);
  await click('[data-do=settings]');
  await click('[data-do=chapterSyncOn]');
  await click('[data-do=chapterSyncConfirm]');
  await evaluate('syncTest.hold=true');
  await click('[data-do=cloudShelf]');
  await until('!!syncTest.release');
  await evaluate('syncTest.signIn("second-uid");syncTest.hold=false;syncTest.release()');
  await until('!document.querySelector("[data-do=cloudShelf]").disabled');
  assert.equal(await evaluate('FerryChapters.enabled()'),false,"Consent is per account.");
  assert.equal(await evaluate('!!document.querySelector("#modal [data-do=cloudText]")'),false,"Discard the previous account's late reply.");
  await click('#modal [data-do=close]');
  await click('[data-do=cloudShelf]');
  await until('document.querySelector("#modal").textContent.includes("No cloud chapters yet")');
  const transcript=await evaluate('('+async function roundtrip(){
    const region={text:"toc",translated:"Тук!",effect:"sound",lang:"es",publisherLine:0,unplaced:true};
    const doc={url:"https://fixture.invalid/chapters/9",title:"Labels",target:"ru",
      items:[{type:"image",digest:"d".repeat(64),ocr:"ready",regions:[region]}]};
    const rec={doc};
    await FerryChapters.upload(rec,()=>true,true);
    const restored=await FerryChapters.restore({...doc,items:[{...doc.items[0],regions:[{...region,translated:""}]}]},"ru");
    const rows=restored.doc.items[0].regions;
    return [rows.length,rows[0].translated,rows[0].unplaced,FerryDialogue.needsLettering(rows[0]),FerryChapters.enabled()];
  }.toString()+')()');
  assert.deepEqual(transcript,[1,"Тук!",true,false,false],"Saving a single transcript must not enable auto sync or invent geometry.");
  console.log("Cloud chapters: opt-in, foreground and prepared saves, private payloads, offline edit retry, preview, removal, panel restore, opt-out and account switch passed.");
}catch(error){
  console.error(await browser?.evaluate('[document.body.innerText.slice(0,1400),window.syncTest?.calls.map(c=>c.op),document.querySelector("#toast")?.textContent]'));
  throw error;
}finally{
  await browser?.close();
  await fixture.close();
}
