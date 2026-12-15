import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createServer} from "node:http";
import {chrome,openChromium} from "./chromium.mjs";

if(!chrome){
  console.log("Chromium fixture skipped. Set CHROME_PATH to run the tour regression.");
  process.exit(0);
}

const reader=new URL("../reader/",import.meta.url);
const mime={css:"text/css",html:"text/html; charset=utf-8",js:"text/javascript",png:"image/png",
  webp:"image/webp",svg:"image/svg+xml",wasm:"application/wasm"};
const server=createServer((req,res)=>{
  const path=new URL(req.url,"http://localhost").pathname.slice(1)||"index.html";
  if(!/^[a-z0-9_-]+(?:\/[a-z0-9_-]+)*\.[a-z0-9]+$/i.test(path)){res.writeHead(404).end();return;}
  try{
    const bytes=readFileSync(new URL(path,reader));
    res.writeHead(200,{"Content-Type":mime[path.split(".").at(-1)]||"application/octet-stream"})
      .end(req.method==="HEAD"?null:bytes);
  }catch{res.writeHead(404).end();}
});
await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
const base="http://127.0.0.1:"+server.address().port+"/";
let chromium;
try{
  chromium=await openChromium("about:blank");
  const {evaluate,until,call}=chromium;
  await call("Network.enable");
  await call("Network.setBlockedURLs",{urls:["https://*"]});
  await call("Emulation.setDeviceMetricsOverride",{width:320,height:568,deviceScaleFactor:1,mobile:true});
  await call("Emulation.setEmulatedMedia",{features:[{name:"prefers-reduced-motion",value:"reduce"}]});
  const tour='document.querySelector("#ferryTour[open]")';
  async function visit(name,hash=""){
    await call("Page.navigate",{url:base+"?"+name+hash});
    await until('location.search==="?'+name+'" && !!document.querySelector("#openform,#account")');
  }
  async function click(selector){
    const button="document.querySelector("+JSON.stringify(selector)+")";
    await until("!!"+button);
    await evaluate(button+".click()");
  }
  const action=name=>click('#ferryTour [data-tour="'+name+'"]');
  const language=code=>click('#uiLanguages [lang="'+code+'"]');
  async function key(key,modifiers=0){
    const windowsVirtualKeyCode={Tab:9,Escape:27,ArrowRight:39}[key];
    await call("Input.dispatchKeyEvent",{type:"keyDown",key,modifiers,windowsVirtualKeyCode});
    await call("Input.dispatchKeyEvent",{type:"keyUp",key,modifiers,windowsVirtualKeyCode});
  }
  async function step(number){
    await until(tour+'?.querySelector("progress").value==='+number);
    assert.ok(await evaluate(tour+".scrollWidth <= "+tour+".clientWidth"));
    assert.ok(await evaluate(tour+'.querySelector(".tour-content").scrollWidth <= '+tour+".clientWidth"));
    assert.ok(await evaluate(tour+'.querySelector(".tour-next").getBoundingClientRect().bottom <= innerHeight'));
  }
  async function reopen(){
    await click("[data-do=settings]");
    await click("#quickGuide");
    await step(1);
  }
  for(const locale of ["en","ru"]){
    await visit(locale,"#account-"+locale);
    assert.ok(await evaluate('!!document.querySelector("#account") && !'+tour));
    assert.equal(await evaluate("document.documentElement.lang"),locale);
  }
  // Existing readers saw the old inline guide. The new tour appears just once.
  await evaluate('localStorage.setItem("ferry-guide-done","1")');
  await evaluate('localStorage.setItem("ferry-tour-v2-done","1")');
  await visit("upgrade");
  await step(1);
  assert.equal(await evaluate("document.activeElement.id"),"tourTitle");
  await click('[data-locale="en"]');
  assert.match(await evaluate('document.querySelector(".tour-note").textContent'),/No account or daily chapter limit.*Download the language packs/);
  assert.equal(await evaluate("getComputedStyle("+tour+").animationName"),"none");
  await click('[data-choice="files"]');
  assert.match(await evaluate('document.querySelector("#tourText").textContent'),/CBZ.*No sign-in needed/);
  await click('[data-locale="ru"]');
  assert.equal(await evaluate(tour+'.querySelector("[data-tour=skip]").textContent'),"Пропустить");
  await key("ArrowRight");
  await step(2);
  await evaluate('document.querySelector("#ferryTour [data-setting=target]").value="ru"');
  await evaluate('document.querySelector("#ferryTour [data-setting=target]").dispatchEvent(new Event("change",{bubbles:true}))');
  await click('#ferryTour [data-setting=theme][value=night]');
  assert.equal(await evaluate('JSON.parse(localStorage.getItem("ferry-prefs")).target'),"ru");
  assert.equal(await evaluate("document.documentElement.dataset.theme"),"night");
  assert.equal(await evaluate('document.querySelector(".tour-preview strong").textContent'),await evaluate("FERRY_SAMPLE.title_ru"));
  await action("next");
  await step(3);
  await until('document.querySelector(".tour-art canvas")?.width>1');
  await action("compare");
  assert.equal(await evaluate('document.querySelector(".tour-line span").lang'),"ja");
  assert.equal(await evaluate('getComputedStyle(document.querySelector(".tour-art canvas")).display'),"none");
  await action("back");
  await step(2);
  assert.equal(await evaluate("window.ferryBack()"),true);
  await step(1);
  await action("skip");
  await visit("return");
  assert.equal(await evaluate("!!"+tour),false);
  await reopen();
  await key("Escape");
  await until("!"+tour);
  await call("Emulation.setDeviceMetricsOverride",{width:1080,height:840,deviceScaleFactor:1,mobile:false});
  await reopen();
  for(let n=2;n<=5;n++){
    await action("next");
    await step(n);
    if(n===4){
      await click('[data-choice="download"]');
      assert.equal(await evaluate('document.querySelector("[data-choice=download]").getAttribute("aria-pressed")'),"true");
    }
  }
  for(const [locale,offline,online] of [
    ["en","Translate offline","Sign in to use AI"],
    ["ru","Перевести офлайн","Войти для перевода с ИИ"]
  ]){
    await click("[data-locale="+locale+"]");
    assert.equal(await evaluate(tour+'.querySelector("[data-tour=done]").textContent'),offline);
    assert.equal(await evaluate(tour+'.querySelector("[data-do=accountIn]").textContent'),online);
    const finish=await evaluate('document.querySelector("#tourText").textContent');
    assert.match(finish,locale==="en"?/without an account.*Sign in.*AI needs the internet/:/без регистрации.*Войдите.*нужен интернет/);
  }
  await evaluate('document.querySelector("[data-tour=done]").focus()');
  await key("Tab");
  assert.equal(await evaluate("document.activeElement.dataset.locale"),"en");
  await key("Tab",8);
  assert.equal(await evaluate("document.activeElement.dataset.tour"),"done");
  await action("done");
  assert.equal(await evaluate("!!"+tour),false);
  for(const [destination,result] of [["accountIn","#accountForm"],["sample","#targetLanguage"]]){
    await reopen();
    for(let n=1;n<5;n++)await action("next");
    await click("#ferryTour [data-do="+destination+"]");
    await until('!!document.querySelector("'+result+'") && !'+tour);
    if(destination==="accountIn")await click("[data-do=close]");
  }
  assert.equal(await evaluate('document.querySelector("#targetLanguage").value'),"ru");
  await click('[data-do="home"]');
  await language("en");
  assert.equal(await evaluate('document.querySelector(".hero-art").getAttribute("src").endsWith("ferry-hero.svg")'),true);
  assert.match(await evaluate('document.querySelector(".hero").textContent'),/Free offline translation\. No account needed\..*Sign in for AI translation/);
  await language("ru");
  assert.match(await evaluate('document.querySelector(".hero").textContent'),/Бесплатный офлайн-перевод без регистрации.*Войдите для перевода с ИИ/);
  await reopen();
  await click("main [data-do=sample]");
  assert.ok(await evaluate('!!document.querySelector("#targetLanguage") && !'+tour));
  console.log("Guide upgrade, keyboard navigation, RU/EN, saved settings, live lettering, deep links, sign-in and sample passed.");
}finally{
  await chromium?.close();
  server.close();
}
