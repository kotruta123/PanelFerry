// Optional read-only publisher checks. HTML is parsed in an inert template;
// no site scripts execute, no images are fetched and nothing is saved.
import assert from "node:assert/strict";
import {openChromium} from "./chromium.mjs";
import {fixtureServer} from "./fixture-server.mjs";

if(process.env.PANELFERRY_LIVE_CHAPTERS!=="1"){
  console.log("Set PANELFERRY_LIVE_CHAPTERS=1 to check public chapter imports.");
  process.exit(0);
}
const fixtures=[
  ...[1,2,353].map(n=>["https://xkcd.com/"+n+"/",1,"en","/"+(n+1)+"/"]),
  ...["en","es","ja","kr","cn"].map(l=>["https://www.peppercarrot.com/"+l+"/webcomic/ep01_Potion-of-Flight.html",
    5,({kr:"ko",cn:"zh"})[l]||l,"/"+l+"/webcomic/ep02_"]),
  ["https://www.peppercarrot.com/es/webcomic/ep02_Rainbow-potions.html",7,"es","/es/webcomic/ep03_"],
  ["https://www.peppercarrot.com/en/webcomic/ep03_The-secret-ingredients.html",9,"en","/en/webcomic/ep04_"]
];
const site=await fixtureServer();
let browser;
try{
  browser=await openChromium(site.url);
  await browser.until("!!window.FerryLanguage");
  for(const [url,count,language,next] of fixtures){
    const r=await fetch(url,{signal:AbortSignal.timeout(12000),redirect:"error"});
    assert.ok(r.ok,url+" returned "+r.status);
    const source={url,body:await r.text(),mime:"text/html"};
    const result=await browser.evaluate("("+function parse(source){
      const snap=FerryWeb.snapshot(source),d=FerryLanguage.describe(snap,{scope:"auto"});
      return {comic:d.comic,items:d.items.map(it=>[it.type,it.hint]),next:d.next};
    }.toString()+")("+JSON.stringify(source)+")");
    assert.ok(result.comic,url);
    assert.deepEqual(result.items,Array(count).fill(["image",language]),url);
    assert.equal(new URL(result.next).origin,new URL(url).origin);
    assert.ok(new URL(result.next).pathname.startsWith(next),url+" produced an unexpected next chapter");
    console.log(url,language,count,"pages; next OK");
  }
}finally{
  await browser?.close();
  await site.close();
}
