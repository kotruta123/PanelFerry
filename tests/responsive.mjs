import assert from "node:assert/strict";
import {mkdirSync} from "node:fs";
import {chromium,firefox,webkit} from "./browser/node_modules/playwright/index.mjs";
import {chrome} from "./chromium.mjs";
import {fixtureServer} from "./fixture-server.mjs";
const fixture=await fixtureServer();
mkdirSync(new URL("../outputs/responsive/",import.meta.url),{recursive:true});
const buttonTextIssues=page=>page.evaluate(()=>{
  const issues=[];
  for(const button of document.querySelectorAll("button,[role=button]")){
    const box=button.getBoundingClientRect();if(!box.width||!box.height)continue;
    if(button.scrollWidth>button.clientWidth+1)issues.push("clipped control "+button.textContent.trim());
    const walker=document.createTreeWalker(button,NodeFilter.SHOW_TEXT);
    while(walker.nextNode()){
      if(!walker.currentNode.textContent.trim())continue;
      const range=document.createRange();range.selectNodeContents(walker.currentNode);
      for(const rect of range.getClientRects())if(rect.left<box.left-1||rect.right>box.right+1||rect.top<box.top-1||rect.bottom>box.bottom+1)
        issues.push("control text outside bounds "+button.textContent.trim());
    }
  }
  return issues;
});
const sizes=[[280,653],[320,568],[360,640],[390,844],[430,932],[568,320],[768,1024],[1024,768],[1440,900]];
let windows=0,screens=0;
try{
  const engines=[["chromium",chromium],["webkit",webkit],["firefox",firefox]]
    .filter(([name])=>!process.env.RESPONSIVE_ENGINES||process.env.RESPONSIVE_ENGINES==="all"||process.env.RESPONSIVE_ENGINES.split(",").includes(name));
  assert.ok(engines.length,"Set RESPONSIVE_ENGINES to chromium, webkit, firefox or all.");
  for(const [name,type] of engines){
    const browser=await type.launch({headless:true,...(name==="chromium"&&chrome?{executablePath:chrome}:{})});
    try{
      const context=await browser.newContext({reducedMotion:"reduce"});
      await context.route("https://**",route=>route.abort());
      const page=await context.newPage();
      for(const [width,height] of sizes)for(const locale of ["en","ru"])for(const scale of [1,2]){
        await page.setViewportSize({width,height});
        await page.goto(fixture.url);
        await page.evaluate(({locale,scale})=>{
          localStorage.removeItem("ferry-tour-v4-done");localStorage.setItem("ferry-interface-language",locale);
          localStorage.setItem("ferry-prefs",JSON.stringify({theme:"paper",contextAI:false}));
        },{locale,scale});
        await page.reload();await page.locator("#ferryTour[open]").waitFor();
        await page.evaluate(scale=>document.documentElement.style.fontSize=16*scale+"px",scale);
        const label=name+" "+width+"x"+height+" "+locale+" "+scale+"x";
        for(let step=0;step<14;step++){
          const issues=await page.evaluate(()=>{
            const dialog=document.querySelector("#ferryTour"),footer=dialog.querySelector("footer"),rect=dialog.getBoundingClientRect();
            const errors=[];
            if(dialog.scrollWidth>dialog.clientWidth+1)errors.push("dialog overflow");
            if(rect.left<0||rect.right>innerWidth+1||rect.top<0||rect.bottom>innerHeight+1)errors.push("dialog outside viewport");
            if(footer.getBoundingClientRect().bottom>innerHeight+1)errors.push("unreachable navigation");
            for(const button of dialog.querySelectorAll("button")){
              const b=button.getBoundingClientRect();
              if(b.height<43)errors.push("small touch target "+button.textContent);
              if(button.scrollWidth>button.clientWidth+1)errors.push("button overflow "+button.textContent);
              const text=document.createTreeWalker(button,NodeFilter.SHOW_TEXT);
              while(text.nextNode()){
                if(!text.currentNode.textContent.trim())continue;
                const range=document.createRange();range.selectNodeContents(text.currentNode);
                for(const r of range.getClientRects())if(r.left<b.left-1||r.right>b.right+1||r.top<b.top-1||r.bottom>b.bottom+1)errors.push("text outside button "+button.textContent);
              }
            }
            return {page:dialog.dataset.page,errors};
          });
          assert.deepEqual(issues.errors,[],label+" "+issues.page);windows++;
          if(width===390&&locale==="ru"&&scale===1&&[0,8,13].includes(step))await page.screenshot({path:new URL("../outputs/responsive/"+name+"-guide-"+step+".png",import.meta.url).pathname.replace(/^\/(?=[A-Za-z]:)/,"")});
          if(step<13)await page.locator('[data-tour=next]').click();
        }
        await page.locator('[data-tour=done]').click();
        const navigation=width<=840?".bottomnav":".topnav";
        for(const screen of ["home","settings","shelf","library"]){
          await page.locator(navigation+' [data-do='+screen+']').click();
          if(screen==="settings")await page.locator("details.settings-group").evaluateAll(nodes=>nodes.forEach(n=>n.open=true));
          assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),label+" "+screen+" overflow");screens++;
          assert.deepEqual(await buttonTextIssues(page),[],label+" "+screen+" button text layout");
        }
        // Chapter-end layout from the phone report. Check word breaks
        // separately, since splitting a word still fits its button box.
        const footer=await page.evaluate(async scale=>{
          const host=document.createElement("section");host.className="reader";
          host.innerHTML='<div class="spread footline"><span class="small muted">End of this page</span>'+
            '<button class="btn" data-do="prepareNext"><svg class="ic"></svg>Prepare next chapter</button>'+
            '<button class="btn" data-do="next"><svg class="ic"></svg>Read next page</button></div>';
          document.querySelector("main").append(host);
          const bar=host.firstElementChild;
          await new Promise(resolve=>requestAnimationFrame(resolve));
          const errors=[];
          for(const el of bar.children){
            const box=el.getBoundingClientRect(),node=el.lastChild;
            if(el.scrollWidth>el.clientWidth+1||box.right>innerWidth+1||box.left<-1)errors.push("footer overflow");
            if(innerWidth<=700&&Math.abs(bar.clientWidth-box.width)>1)errors.push("actions should stack");
            for(const m of node.textContent.matchAll(/\S+/gu)){
              const range=document.createRange();range.setStart(node,m.index);range.setEnd(node,m.index+m[0].length);
              const rects=[...range.getClientRects()];
              if(rects.some(r=>Math.abs(r.top-rects[0].top)>2))errors.push("split word "+m[0]);
            }
          }
          const caption=bar.textContent;
          const previous=document.querySelector("#end-test");
          previous?.remove();
          host.id="end-test";
          return {errors,caption};
        },scale);
        if(name==="chromium"&&width===360&&locale==="ru"){
          const path=new URL("../outputs/responsive/footer-ru-"+scale+".png",import.meta.url).pathname.replace(/^\/(?=[A-Za-z]:)/,"");
          await page.locator("#end-test .footline").screenshot({path});
        }
        await page.locator("#end-test").evaluate(el=>el.remove());
        assert.deepEqual(footer.errors,[],label+" chapter end");
        assert.match(footer.caption,locale==="ru"?/Конец страницы.*Подготовить следующую главу.*Следующая страница/u:/Prepare next chapter/);
      }
      // Signed-in tools must fit too. Use a local identity fixture without network calls.
      await page.setViewportSize({width:320,height:568});
      await page.evaluate(()=>{FerryAccount.profile=()=>({verified:true});window.PanelHost={compact(){}};});
      await page.locator('.bottomnav [data-do=settings]').click();
      await page.locator("#translationPreferences").evaluate(node=>node.open=true);
      for(const [engine,mode,value] of [["device","localMode","adaptive"],["device","localMode","checked"],["horde","finishOffline","off"]]){
        await page.locator('[data-pref=engine][data-val='+engine+']').click();
        await page.locator('[data-pref='+mode+'][data-val='+value+']').click();
        await page.locator("#translationPreferences").evaluate(node=>node.open=true);
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),name+" "+mode);
        assert.deepEqual(await buttonTextIssues(page),[],name+" "+mode+" button text layout");
        assert.equal(await page.locator(".engine-local span").evaluate(el=>getComputedStyle(el).animationName),"none");
      }
      await page.locator('[data-pref=engine][data-val=device]').click();
      await page.evaluate(()=>{delete window.PanelHost;});
      for(const tool of ["translationPresets","savedPhrases"]){
        await page.locator('[data-do='+tool+']').click();
        assert.ok(await page.locator(".dialog").evaluate(el=>el.scrollWidth<=el.clientWidth+1),name+" "+tool);
        assert.deepEqual(await buttonTextIssues(page),[],name+" "+tool+" button text layout");
        await page.locator('#modal [data-do=close]').click();
      }
      await page.locator('[data-do=translationPresets]').click();
      await page.locator("#presetName").fill("Phone preset");
      await page.locator('#presetForm button[type=submit]').click();
      await page.locator('.tool-list [data-do=applyPreset]').first().click();
      assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem("ferry-prefs")).contextAI),false,
        "Applying a settings preset must preserve the separate online sharing choice.");
      await page.locator('[data-do=savedPhrases]').click();
      await page.locator("#phraseSource").fill("Корабль уже близко.");
      await page.locator("#phraseTranslation").fill("The ship is close.");
      await page.locator('#phraseForm button[type=submit]').click();
      assert.ok(await page.locator(".tool-list li").count()>0,"Saved phrase form should persist and display its entry.");
      const savedPhrases=await page.evaluate(()=>JSON.parse(localStorage.getItem("ferry-reader-tools-v1")).phrases);
      assert.deepEqual(savedPhrases.map(({source,translation,target})=>[source,translation,target]),
        [["Корабль уже близко.","The ship is close.","en"]]);
      await page.locator('#modal [data-do=close]').click();
      await page.emulateMedia({reducedMotion:"no-preference"});
      await page.locator('.bottomnav [data-do=home]').click();
      await page.locator('[data-do=replayTour]').click();
      assert.notEqual(await page.locator(".tour-content").evaluate(el=>getComputedStyle(el).animationName),"none");
      await page.emulateMedia({reducedMotion:"reduce"});
      assert.equal(await page.locator(".tour-content").evaluate(el=>getComputedStyle(el).animationName),"none");
      await context.close();console.log(name+" passed guide, screens, large text, reader tools and reduced motion.");
    }finally{await browser.close();}
  }
  console.log(windows+" guide windows and "+screens+" app screens passed across "+engines.map(([name])=>name).join(", ")+
    ", nine viewports, EN/RU and 100%/200% text.");
}finally{await fixture.close();}
