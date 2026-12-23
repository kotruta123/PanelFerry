import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createServer} from "node:http";
import {runInNewContext} from "node:vm";
import {chrome,openChromium} from "./chromium.mjs";

// Exercise the actual Android bridge path, including a tester flag received
// independently of Plus and an already visible banner during account changes.
{
  const calls=[], modal={firstChild:null}, profile={verified:true};
  let plan=null, screen="home";
  const api=runInNewContext(readFileSync(new URL("../reader/membership.js",import.meta.url),"utf8")+
    "\nFerryMembership({screen:()=>screenName()})",{
    window:{PanelHost:{ads(){}},addEventListener(){}},
    document:{addEventListener(){},getElementById:id=>id==="modal"?modal:null},
    MutationObserver:class {observe(){}},
    FerryAccess:{plan:()=>plan,subscribe(){}},FerryAccount:{profile:()=>profile},
    FerryDevice:{async call(name,payload){assert.equal(name,"ads");calls.push(payload.op);}},
    screenName:()=>screen
  });
  api.ads();
  for(const role of [{tester:true},{admin:true},{plus:true},{blocked:true},{source:"tester"},{source:"unknown"}]){
    plan={source:"free",...role};
    for(screen of ["home","library","shelf"])api.ads();
  }
  assert.deepEqual(calls,[]);
  plan={source:"free",plus:false};
  api.ads();api.ads();
  plan.tester=true;api.ads();
  screen="library";api.ads();
  plan.tester=false;api.ads();
  screen="reader";api.ads();
  assert.deepEqual(calls,["show","hide","show","hide"]);
}

if(!chrome){
  console.log("Chromium fixture skipped. Set CHROME_PATH to run the membership regression.");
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
  chromium=await openChromium(base);
  const {evaluate,until}=chromium;
  await until('typeof FerryFlow!=="undefined" && !!document.querySelector("#openform")');

  const click=async name=>{
    const selector='[data-do="'+name+'"]';
    const button='(document.querySelector(\'#modal '+selector+'\')||document.querySelector(\''+selector+'\'))';
    await until(button+' && !'+button+'.disabled');
    await evaluate(button+".click()");
  };
  const display="document.querySelector('#membership')?.textContent";
  const modal="document.querySelector('#modal').textContent";
  const language=code=>evaluate('document.querySelector("#uiLanguages [lang='+code+']").click()');
  await until("!!document.querySelector('#ferryTour[open] [data-tour=skip]')");
  await evaluate("document.querySelector('#ferryTour [data-tour=skip]').click()");
  await click("settings");
  assert.match(await evaluate(display),/Translate offline for free.*without an account.*daily chapter limit.*Sign in.*AI needs the internet/);
  await language("ru");
  assert.match(await evaluate(display),/Переводите офлайн бесплатно.*без регистрации.*до двух глав.*нужен интернет/);
  await language("en");
  assert.equal(await evaluate("FerryAccess.claim({}).catch(e=>e.code)"),"SIGN_IN");
  assert.deepEqual(await evaluate(`(()=>({offline:FerryAccess.offline({engine:"device"}),expanded:FerryAccess.offline({engine:"portable"}),ai:FerryAccess.offline({engine:"horde"}),cloudAssist:FerryAccess.offline({engine:"device",contextAI:true})}))()`),
    {offline:true,expanded:true,ai:false,cloudAssist:false});
  await click("accountIn");
  await until("!!document.querySelector('#accountForm')");
  await click("close");
  await evaluate(`(async()=>{
    const hash=await crypto.subtle.digest("SHA-256",new TextEncoder().encode("reader"));
    const userId=Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,"0")).join("");
    const stats={activeSubscriptions:3,activeGifts:1,availableCodes:1,redeemedCodes:2,readersToday:8,chaptersToday:10};
    const codes=[],chapters=new Set();
    const browserFetch=window.fetch;
    window.test={admin:false,tester:false,plus:false,play:false,status:"none",calls:[],billing:[],active:true};
    FerryAccount.profile=()=>test.active?{verified:true,email:"reader@example.invalid"}:null;
    FerryAccount.membershipSession=async()=>({token:"fixture",uid:"reader",signal:new AbortController().signal});
    window.fetch=async(url,init)=>{
      if(!String(url).endsWith("/v1/membership"))return browserFetch(url,init);
      if(init.headers.authorization!=="Bearer fixture")throw Error("Missing token");
      const action=JSON.parse(init.body);
      test.calls.push(action);
      let extra={};
      if(test.blocked&&action.op!=="status")return Response.json({code:"BLOCKED"},{status:403});
      if(["readers","block","unblock"].includes(action.op)){
        const readerId="a".repeat(64);
        if(action.accountId===readerId&&action.op==="block")test.reason=action.reason;
        if(action.accountId===readerId&&action.op==="unblock")test.reason="";
        extra.readers=[{accountId:userId,admin:true},{accountId:readerId,blocked:!!test.reason,reason:test.reason,
          blockedAt:Date.now(),lastSeenAt:Date.now()}].filter(row=>
            (!action.blockedOnly||row.blocked)&&row.accountId.startsWith(action.query||""));
      }
      if(action.op==="claim"){
        extra.allowed=chapters.has(action.chapter)||chapters.size<2||test.plus;
        if(extra.allowed)chapters.add(action.chapter);
      }
      if(action.op==="redeem"){
        if(action.code==="PF-T-TEST")test.tester=true;
        else if(action.code==="PF-GIFT")test.plus=true;
        else return Response.json({code:"INVALID_CODE"},{status:400});
      }
      if(action.op==="verify"){
        if(action.token!=="verified-token")throw Error("Missing purchase");
        test.play=test.plus=true;
      }
      if(action.op==="create"){
        extra.code="PF-CODE-"+action.months;
        codes.unshift({id:"a".repeat(24),hint:"CODE"+action.months,months:action.months,createdAt:Date.now()});
      }
      if(action.op==="revoke")codes[0].revokedAt=Date.now();
      return Response.json({accountId:userId,limit:2,resetsAt:Date.now()+3600000,admin:test.admin,tester:test.tester,remaining:Math.max(0,2-chapters.size),
        plus:test.plus||test.admin||test.tester,billingReady:test.billingReady||false,source:test.tester?"tester":test.play?"google":test.plus?"gift":"free",
        expiresAt:test.plus?Date.now()+86400000:0,renewing:test.play,blocked:!!test.blocked,
        reason:test.blocked?"spam":"",codes,stats,...extra});
    };
    FerryAccess.sessionChanged();
    await FerryAccess.refresh();
  })()`);
  await click("settings");
  await until("!!document.querySelector('[data-do=planCode]')");
  assert.doesNotMatch(await evaluate('document.querySelector("main").textContent'),/AI Horde|Context AI|Cloudflare|DeepL|OPUS-MT/);
  assert.equal(await evaluate("!!document.querySelector('[data-do=planAdmin]')"),false);
  assert.equal(await evaluate("!!document.querySelector('[data-do=planOffer]')"),false);
  assert.equal(await evaluate("!!document.querySelector('[data-do=accountDelete]')"),true);
  for(const mode of ["horde","all"]){
    await evaluate('document.querySelector("[data-pref][data-val='+mode+']").click()');
    await until('document.querySelector("[data-pref][data-val='+mode+']").getAttribute("aria-pressed")==="true"');
    assert.equal(await evaluate("document.querySelector('#modal').childElementCount"),0);
    assert.doesNotMatch(await evaluate('document.querySelector("main").textContent'),/volunteer|Use AI\?|reader@example\.invalid/i);
  }
  assert.equal(await evaluate('FerryUI.engine("AI Horde + Context AI")'),"AI + Cloud AI");
  const results=await evaluate(`(async()=>{
    const chapter=url=>FerryAccess.claim({url:"https://example.org/"+url}).catch(e=>e.code);
    const [a,b]=await Promise.all([chapter("first?utm_source=reader"),chapter("first#32")]);
    const second=await chapter("second");
    const denied=await chapter("third");
    return [a,b,second,denied,await chapter("first")];
  })()`);
  assert.match(results[0],/^[a-f0-9]{64}$/);
  assert.equal(results[0],results[1]);
  assert.notEqual(results[0],results[2]);
  assert.equal(results[3],"DAILY_LIMIT");
  assert.equal(results[0],results[4]);
  assert.match(await evaluate(display),/0 \/ 2/);
  await click("shelf");
  await until("!!document.querySelector('#planAd')");
  await language("ru");
  assert.match(await evaluate("document.querySelector('#planAd').textContent"),/Реклама.*двух глав.*Скрыть/);
  await language("en");
  await click("settings");
  await click("planCode");
  await evaluate("document.querySelector('#giftCode').value='PF-T-TEST'");
  await click("planRedeem");
  await until("FerryAccess.plan()?.tester&&!document.querySelector('#giftCode')");
  assert.match(await evaluate(display),/Tester access.*No app ads.*Cloud AI/);
  assert.equal(await evaluate("!!document.querySelector('[data-do=planCode]')"),false);
  await language("ru");
  assert.match(await evaluate(display),/Доступ тестировщика.*нет рекламы/);
  await language("en");
  await click("shelf");
  await until("!document.querySelector('#planAd')");
  assert.equal(await evaluate("!!document.querySelector('#planAd')"),false);
  await evaluate("test.tester=false; FerryAccess.refresh(true)");
  await until("!!document.querySelector('#planAd')");
  await click("settings");
  await click("planCode");
  await evaluate("document.querySelector('#giftCode').value='invalid'");
  await click("planRedeem");
  await until("document.querySelector('#planError')?.textContent.includes('invalid')");
  await language("ru");
  assert.match(await evaluate(modal),/Активировать код.*Подарочный код.*недействителен/);
  assert.equal(await evaluate("document.querySelector('#giftCode').value"),"invalid");
  assert.match(await evaluate(display),/Осталось глав.*00:00 UTC.*Код читателя/);
  await evaluate("document.querySelector('#giftCode').value='PF-GIFT'");
  await click("planRedeem");
  await until("FerryAccess.plan()?.plus&&!document.querySelector('#giftCode')");
  assert.match(await evaluate(display),/Plus.*Доступ до.*г\./);
  await language("en");
  assert.match(await evaluate(display),/Plus.*Access ends on/);
  const local=await evaluate(`(async()=>{
    FerryImports.blob=async name=>new Blob([name.split("/")[1]]);
    const claim=id=>FerryAccess.claim({local:true,items:[{localImage:id}]});
    return [await claim("import/a"),await claim("import2/a"),await claim("import2/b")];
  })()`);
  assert.equal(local[0],local[1]);
  assert.notEqual(local[0],local[2]);
  await click("shelf");
  assert.equal(await evaluate("!!document.querySelector('#planAd')"),false);
  await click("settings");
  await evaluate("test.admin=true; FerryAccess.refresh(true)");
  await click("planAdmin");
  await until("!!document.querySelector('#planMonths')");
  assert.equal(await evaluate("!!document.querySelector('[data-do=accountDelete]')"),false);
  assert.doesNotMatch(await evaluate("document.body.innerText"),/reader@example\.invalid/);
  await click("planReaders");
  await until("document.querySelectorAll('[data-reader]').length===1");
  assert.equal(await evaluate("'readers' in FerryAccess.plan()"),false);
  await language("ru");
  assert.match(await evaluate(modal),/Управление читателями.*Последняя активность.*Заблокировать/);
  assert.doesNotMatch(await evaluate(modal),/Invalid Date|Last active/);
  await evaluate('document.querySelector("#readerQuery").value="aaaa"; document.querySelector("#readerSearch").requestSubmit()');
  await until("test.calls.at(-1)?.query==='aaaa'&&!document.querySelector('#readerSearch button').disabled");
  await evaluate("document.querySelector('[data-moderate=block]').click()");
  assert.match(await evaluate(modal),/Причина блокировки.*Нарушение авторских.*Отмена/);
  assert.equal(await evaluate("document.querySelector('#moderateReader').checkValidity()"),false);
  await evaluate("document.querySelector('#blockReason').value='rights';document.querySelector('#moderateReader').requestSubmit()");
  await until("!!document.querySelector('[data-moderate=unblock]')");
  assert.equal(await evaluate("test.reason"),"rights");
  await evaluate("document.querySelector('#blockedOnly').click()");
  await until("test.calls.at(-1)?.blockedOnly&&!document.querySelector('#readerSearch button').disabled");
  await evaluate("document.querySelector('[data-moderate=unblock]').click();document.querySelector('#moderateReader').requestSubmit()");
  await until("document.querySelector('#blockedOnly')?.checked&&!document.querySelector('[data-reader]')");
  assert.equal(await evaluate("test.reason"),"");
  await click("planAdmin");
  await until("!!document.querySelector('#planMonths')");
  assert.deepEqual(await evaluate('Array.from(document.querySelector("#planMonths").options,e=>e.text)'),["1 месяц","3 месяца","6 месяцев"]);
  assert.deepEqual(await evaluate('Array.from(document.querySelector("#planMonths").options,e=>Number(e.value))'),[1,3,6]);
  await evaluate('document.querySelector("#planMonths").value="6"');
  await click("planIssue");
  await until("document.querySelector('#issuedCode')?.value==='PF-CODE-6'");
  assert.equal(await evaluate("document.querySelector('#issuedCode').getAttribute('aria-label')"),"Новый подарочный код Plus");
  assert.match(await evaluate(modal),/Скопировать код.*6 месяцев.*Отозвать/);
  await language("en");
  assert.equal(await evaluate("document.querySelector('#issuedCode').value"),"PF-CODE-6");
  assert.match(await evaluate(modal),/Copy code.*6 months.*Revoke/);
  assert.equal(await evaluate("'code' in FerryAccess.plan()"),false);
  await click("planAdmin");
  await click("planRevoke");
  await click("planConfirm");
  await until("document.querySelector('.plan-codes')?.textContent.includes('Revoked')");
  await click("close");
  await evaluate("test.admin=test.plus=false;test.blocked=true");
  assert.equal(await evaluate('FerryAccess.claim({url:"https://example.org/blocked"}).catch(e=>e.code)'),"BLOCKED");
  await until(display+".includes('Spam')");
  assert.equal(await evaluate("!!document.querySelector('[data-do=planCode]')"),false);
  assert.equal(await evaluate("!!document.querySelector('[data-do=accountDelete]')"),true);
  await evaluate(`(()=>{
    test.admin=test.plus=test.blocked=false;
    test.billingReady=true;
    window.PanelHost={billing(raw){
      const request=JSON.parse(raw);
      test.billing.push(request);
      const response={id:request.id,ok:true};
      if(request.op==="products")Object.assign(response,{price:"$7.00",period:"P1M",currency:"USD"});
      else if(request.op!=="manage"){
        if(test.status==="paid")response.purchaseToken="verified-token";
        else Object.assign(response,{ok:false,code:test.status});
      }
      window.panelDeviceReply(response);
    }};
    return FerryAccess.refresh(true);
  })()`);
  await click("planOffer");
  await until("document.querySelector('#modal').textContent.includes('$7.00/month')");
  await language("ru");
  assert.match(await evaluate(modal),/\$7\.00 в месяц.*продлевается автоматически.*Подписаться за \$7\.00 в месяц/);
  await language("en");
  assert.match(await evaluate(modal),/renews automatically.*Subscribe for \$7\.00\/month/);
  for(const status of ["pending","cancelled"]){
    await evaluate('test.status="'+status+'"');
    await click("planBuy");
    await until("!document.querySelector('[data-do=planBuy]').disabled");
    assert.equal(await evaluate("FerryAccess.plan().plus"),false);
  }
  await evaluate('test.status="paid"');
  await click("planBuy");
  await until("FerryAccess.plan().source==='google'&& !document.querySelector('[data-do=planBuy]')");
  await click("planManage");
  await until("test.billing.at(-1)?.op==='manage'");
  assert.ok(await evaluate(`test.billing.every(b=>b.product==="panel_ferry_plus_monthly"&&b.accountId===FerryAccess.plan().accountId)`));
  await evaluate("test.plus=test.play=false;FerryAccess.request({op:'status'})");
  await click("planRestore");
  await until("FerryAccess.plan().source==='google'");
  await language("ru");
  await until(display+"?.includes('Управление в Google Play')");
  await evaluate("test.active=false;FerryAccess.sessionChanged()");
  assert.equal(await evaluate("FerryAccess.plan()"),null);
  assert.equal(await evaluate("!!document.querySelector('[data-do=planManage]')"),false);
  console.log("Membership UI passed for free limits, local and web retries, gifts, dashboard, ads, Play checkout and restore with service fixtures.");
}finally{
  await chromium?.close();
  server.closeAllConnections();
  await new Promise(resolve=>server.close(resolve));
}
