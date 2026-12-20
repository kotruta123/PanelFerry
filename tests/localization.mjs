import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createServer} from "node:http";
import {chrome,openChromium} from "./chromium.mjs";

if(!chrome){
  console.log("Chromium fixture skipped. Set CHROME_PATH to run the localization regression.");
  process.exit(0);
}
const reader=new URL("../reader/",import.meta.url);
const mime={css:"text/css",html:"text/html; charset=utf-8",js:"text/javascript",svg:"image/svg+xml",
  png:"image/png",webp:"image/webp",wasm:"application/wasm"};
const server=createServer((request,response)=>{
  const path=new URL(request.url,"http://localhost").pathname.slice(1)||"index.html";
  if(!/^[a-z0-9_-]+(?:\/[a-z0-9_-]+)*\.[a-z0-9]+$/i.test(path)){response.writeHead(404).end();return;}
  try{
    const bytes=readFileSync(new URL(path,reader));
    response.writeHead(200,{"Content-Type":mime[path.split(".").at(-1)]||"application/octet-stream"})
      .end(request.method==="HEAD"?null:bytes);
  }catch{response.writeHead(404).end();}
});
await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
let chromium;
try{
  const base="http://127.0.0.1:"+server.address().port+"/";
  chromium=await openChromium("about:blank");
  const {call,evaluate,until}=chromium;
  await call("Network.enable");
  await call("Network.setBlockedURLs",{urls:["https://*"]});
  await call("Page.navigate",{url:base});
  await until('!!document.querySelector("#openform")');
  await evaluate(`localStorage.setItem("ferry-tour-v4-done","1");
    localStorage.setItem("ferry-prefs",JSON.stringify({engine:"horde",contextAI:true,cloudVision:true}));`);
  await call("Page.navigate",{url:base+"?guest"});
  await until('location.search==="?guest" && !!document.querySelector(".hero-art")');
  const click=async selector=>{
    await until("!!document.querySelector("+JSON.stringify(selector)+")");
    await evaluate("document.querySelector("+JSON.stringify(selector)+").click()");
  };
  const language=locale=>click('#uiLanguages [lang="'+locale+'"]');
  for(const width of [320,390,768,1280]){
    await call("Emulation.setDeviceMetricsOverride",{width,height:800,deviceScaleFactor:2,mobile:width<700});
    for(const locale of ["ru","en"]){
      await language(locale);
      assert.deepEqual(await evaluate('[...document.querySelectorAll("#uiLanguages button")].map(button=>({text:button.textContent,label:button.getAttribute("aria-label")}))'),[
        {text:"EN",label:locale==="ru"?"Переключить интерфейс на английский":"Switch interface to English"},
        {text:"RU",label:locale==="ru"?"Переключить интерфейс на русский":"Switch interface to Russian"}
      ]);
      await until('document.querySelector(".hero-art").naturalWidth>0');
      const layout=await evaluate(`(()=>{
        const art=document.querySelector(".hero-art"),button=document.querySelector("#openform button");
        return {overflow:document.documentElement.scrollWidth>innerWidth,
          fit:getComputedStyle(art).objectFit,source:art.getAttribute("src"),
          buttonOutside:button.getBoundingClientRect().right>innerWidth};
      })()`);
      assert.equal(layout.overflow,false,"No horizontal overflow at "+width+"/"+locale);
      assert.equal(layout.buttonOutside,false);
      assert.equal(layout.fit,"contain");
      assert.equal(layout.source,"assets/ferry-hero.svg");
      assert.equal(await evaluate('document.querySelector(".hero h1").textContent'),
        locale==="ru"?"Читайте мангу на своём языке":"Read manga in your language");
    }
  }
  await click('[data-do="settings"]');
  await evaluate('window.PanelHost={compact(){}}');
  await click('[data-pref="engine"][data-val="device"]');
  await click('[data-pref="localMode"][data-val="checked"]');
  await until('document.querySelector(".phone-credit img")?.naturalWidth===528');
  await click(".phone-credit");
  assert.match(await evaluate('document.querySelector("#modal").textContent'),/ML Kit/);
  assert.equal(await evaluate('!!document.querySelector("[data-do=translationTerms]")'),true);
  await click('#modal [data-do=close]');
  for(const locale of ["ru","en","ru","en"]){
    await language(locale);
    const phone=await evaluate('document.querySelector(".engine-local")?.textContent');
    assert.match(phone,locale==="ru"?/Перепроверка.*не ограничено/:/Double-check.*No chapter limit/);
    assert.equal(await evaluate('document.querySelector("[data-pref=localMode][aria-pressed=true]").dataset.val'),"checked");
    const labels=await evaluate('[...document.querySelectorAll("[data-pref=engine]")].map(button=>button.textContent)');
    assert.equal(labels[0],locale==="ru"?"На устройстве":"On-device");
    assert.equal(labels[1],locale==="ru"?"Языковые пакеты":"Offline language packs");
    assert.equal(labels[2],locale==="ru"?"Перевод с ИИ":"AI translation");
    assert.equal(await evaluate('document.querySelector("[data-pref=engine][aria-pressed=true]").dataset.val'),"device");
    assert.match(await evaluate('document.querySelector("#account").textContent'),
      locale==="ru"?/Для офлайн-перевода регистрация не нужна/:/No account is needed for offline translation/);
  }
  await click('[data-pref="engine"][data-val="device"]');
  await click('[data-pref="engine"][data-val="horde"]');
  await until('!!document.querySelector("#accountForm")');
  assert.equal(await evaluate('JSON.parse(localStorage.getItem("ferry-prefs")).engine'),"device");
  await evaluate('document.querySelector("#accountEmail").value="reader@example.invalid"');
  await language("ru");
  assert.match(await evaluate('document.querySelector("#modal").textContent'),/Офлайн-перевод бесплатный и доступен без регистрации/);
  await language("en");
  assert.equal(await evaluate('document.querySelector("#accountEmail").value'),"reader@example.invalid");
  assert.match(await evaluate('document.querySelector("#modal").textContent'),/Offline translation is free without an account/);
  await click('[data-do="close"]');
  for(const engine of ["device","portable"]){
    await click('[data-pref="engine"][data-val="'+engine+'"]');
    assert.equal(await evaluate('document.querySelector("#modal").childElementCount'),0);
    assert.equal(await evaluate('document.querySelector("[data-pref=engine][aria-pressed=true]").dataset.val'),engine);
  }
  await evaluate(`(()=>{
    const status=document.createElement("p");status.id="localeStatus";status.textContent="3 of 8 sections processed";
    document.querySelector("main").append(status);
    const original=document.createElement("p");original.className="bodycopy";original.id="sourceText";
    original.textContent="Settings";document.querySelector("main").append(original);
    const update=document.createElement("button");update.id="readerUpdate";
    update.textContent="Reader updated · Reload";document.querySelector(".mast-inner").append(update);
  })()`);
  await language("ru");
  await until('document.querySelector("#localeStatus").textContent==="Обработано разделов 3 из 8"');
  assert.equal(await evaluate('document.querySelector("#sourceText").textContent'),"Settings");
  assert.equal(await evaluate('document.querySelector("#readerUpdate").textContent'),"Приложение обновлено · Перезагрузить");
  await evaluate('document.querySelector("#localeStatus").textContent="4 of 8 sections processed"');
  await until('document.querySelector("#localeStatus").textContent==="Обработано разделов 4 из 8"');
  await language("en");
  assert.equal(await evaluate('document.querySelector("#localeStatus").textContent'),"4 of 8 sections processed");
  assert.equal(await evaluate('document.querySelector("#readerUpdate").textContent'),"Reader updated · Reload");
  await evaluate('document.querySelector("#readerUpdate").remove()');
  // Account-only settings need the same translations as the guest screens.
  await evaluate(`window.originalProfile=FerryAccount.profile;
    FerryAccount.profile=()=>({verified:true});`);
  await click('[data-do="settings"]');
  await click('[data-pref="engine"][data-val="horde"]');
  await click('[data-pref="finishOffline"][data-val="off"]');
  assert.equal(await evaluate('!!document.querySelector(".phone-credit")'),false);
  for(const locale of ["ru","en"]){
    await language(locale);
    assert.match(await evaluate('document.querySelector(".engine-local")?.textContent'),
      locale==="ru"?/Оставить оригинал.*повторно/:/Keep original.*another attempt/);
    const guide=await evaluate('document.querySelector(".horde-options .engine-guide")?.textContent');
    assert.match(guide,locale==="ru"?/Стандарт.*Проверка несколькими ИИ.*Быстрый/:/Standard.*Multiple AI checks.*Fast/);
    assert.deepEqual(await evaluate('[...document.querySelectorAll("[data-pref=hordeMode]")].map(button=>button.textContent)'),
      locale==="ru"?["Стандарт","Быстрый","Повторная проверка","Проверка несколькими ИИ"]:
        ["Standard","Fast","Second opinion","Multiple AI checks"]);
    for(const mode of ["standard","fast","team","all"]){
      await click('[data-pref="hordeMode"][data-val="'+mode+'"]');
      const help=await evaluate('document.querySelector(".horde-options>.small").textContent');
      assert.match(help,locale==="ru"?/[А-Яа-яЁё]/:/[A-Za-z]/);
      if(locale==="ru")assert.doesNotMatch(help,/\b(?:Uses|Sends|second|Another|available|needs)\b/);
    }
  }
  await evaluate('FerryAccount.profile=window.originalProfile;delete window.originalProfile;delete window.PanelHost');
  await click('[data-pref="engine"][data-val="device"]');
  await click('[data-do="home"]');
  await call("Network.emulateNetworkConditions",{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0});
  await evaluate(`(()=>{
    window.guestTranslations=[];
    FerryCloudAI.available=()=>true;
    FerryDevice.open=(url,token)=>{
      queueMicrotask(()=>window.panelCaptured({token,snapshot:{url,title:"Guest chapter",lang:"es",
        items:[{type:"text",lang:"es",text:"Hola mundo, gracias por venir."}]}}));
      return true;
    };
    FerryDevice.prepareBrowser=()=>{};
    FerryDevice.translate=async(doc,target,override,progress,packs,active,options)=>{
      guestTranslations.push(options);
      return {...doc,target,engine:"On-device translation",translatedTitle:"Guest chapter",
        items:doc.items.map(item=>({...item,translated:"Hello world, thanks for coming."}))};
    };
    document.querySelector("#link").value="https://example.org/guest-chapter";
    document.querySelector("#openform").requestSubmit();
  })()`);
  await until('!!document.querySelector("#targetLanguage")');
  await click('[data-do="translateNow"]');
  await until('!!document.querySelector(".reader .bodycopy[lang=en]")');
  const guestOptions=await evaluate("guestTranslations");
  assert.ok(guestOptions.length>0);
  assert.ok(guestOptions.every(options=>options.engine==="device"&&!options.contextAI&&!options.cloudVision&&!options.chapterKey));
  assert.equal(await evaluate('!!document.querySelector("#accountForm")'),false);
  assert.equal(await evaluate("navigator.onLine"),false);
  assert.equal(await evaluate('document.querySelector(".reader .bodycopy[lang=en]").textContent'),"Hello world, thanks for coming.");
  assert.equal(await evaluate('document.querySelector(".chapter-meta .phone-credit").hidden'),false);
  await click('[data-do=mode][data-val=original]');
  assert.equal(await evaluate('!!document.querySelector(".chapter-meta .phone-credit")'),false);
  console.log("EN/RU controls, live counters, preserved input and source text, guest AI sign-in, offline choices and sharp responsive hero passed.");
}finally{
  await chromium?.close();
  server.closeAllConnections();
  await new Promise(resolve=>server.close(resolve));
}
