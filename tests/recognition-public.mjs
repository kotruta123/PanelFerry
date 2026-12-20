// Opt in to checking live Pepper & Carrot pages (David Revoy and translators).
// Use the reader's local OCR only. No artwork or transcript is saved as a fixture.
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {openChromium,chrome} from "./chromium.mjs";
import {fixtureServer} from "./fixture-server.mjs";

if(process.env.PANELFERRY_LIVE_OCR!=="1"){
  console.log("Set PANELFERRY_LIVE_OCR=1 to benchmark the publisher's public pages.");
  process.exit(0);
}
assert.ok(chrome,"Chrome or Chromium is needed for the real OCR worker.");
const cases=["en11","en12","en31","en32","es21","es22","es31","es32","ja31","ja32","kr11","kr32","cn11","cn12"];
const extra=["en41","en42","es43","es44","fr41","de42","it43","ru44","ja41","kr42","cn43",
  "ru42","it42","fr42","ja42","cn42",...["en","es","fr","de","it","ru","ja","kr","cn"]
    .flatMap(lang=>[1,2,3,4].map(page=>lang+"5"+page)),
  ...["en","es","ja","kr","cn"].flatMap(lang=>[6,7,8,9].flatMap(n=>[1,2].map(page=>lang+n+page)))];
const selected=process.argv.includes("--extended")?[...cases,...extra,"xkcd"]:process.argv.length>2?process.argv.slice(2):cases;
const transcripts=new Map();
const normalize=text=>text.replace(/&[^;]+;/g,"").normalize("NFC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu,"");
async function publisher(url){
  if(!transcripts.has(url)){
    const response=await fetch(url,{signal:AbortSignal.timeout(20000),redirect:"error"});
    assert.ok(response.ok,url);
    transcripts.set(url,await response.text());
  }
  return transcripts.get(url);
}
function reference(url,page,rows){
  const section=transcripts.get(url).match(new RegExp("<h2>[^<]+ "+page+"</h2>\\s*<dl>(.*?)</dl>","su"))?.[1]||"";
  const phrases=[...section.matchAll(/<dd>(.*?)<\/dd>/gs)].map(r=>normalize(r[1])).filter(Boolean);
  const found=rows.map(normalize).join("");
  return phrases.length?phrases.filter(line=>found.includes(line)).length+"/"+phrases.length:"no transcript";
}
const scan=async({url,language,src,bytes,body,profile})=>{
  const file=new Blob([Uint8Array.from(atob(bytes),c=>c.charCodeAt(0))],{type:/\.png$/i.test(src)?"image/png":"image/jpeg"});
  const imported=FerryWeb.snapshot({url,mime:"text/html",body});
  const image=imported.items.find(it=>it.src===src);
  if(!image)throw Error("Chapter did not include test image.");
  const snapshot={url,title:"Open comics test",lang:language,items:[image]};
  FerryData.read=async()=>[];FerryData.write=async()=>{};
  const measure={},saved={};
  if(profile)for(const method of ["cjkSpots","latinSpots"]){
    const original=saved[method]=FerryPanels[method];
    FerryPanels[method]=(...args)=>{
      const start=performance.now();
      const spots=original(...args);
      measure[method]=(measure[method]||0)+Math.round(performance.now()-start);
      return spots;
    };
  }
  const start=performance.now();
  const doc=await FerryLanguage.analyze(snapshot,()=>{},()=>true,{}, {scope:"auto"},{localBlob:()=>file});
  Object.assign(FerryPanels,saved);
  const item=doc.items[0];
  return {ms:Math.round(performance.now()-start),hint:item.hint,status:item.ocr,rows:item.regions.map(r=>r.text),profile:measure,
    placed:item.regions.filter(r=>r.box&&Number.isInteger(r.publisherLine)).length,
    unplaced:item.regions.filter(r=>r.unplaced).length,sounds:item.regions.filter(r=>r.effect==="sound").length};
};
const fixture=await fixtureServer();
let browser;
try{
  browser=await openChromium(fixture.url);
  await browser.until('!!window.FerryLanguage && document.readyState==="complete"');
  for(const key of selected){
    if(key==="xkcd"){
      for(const [number,count] of [[1,1],[2,0],[303,3],[327,7],[353,11]]){
        const url="https://xkcd.com/"+number+"/",body=await publisher(url);
        const src=await browser.evaluate("FerryWeb.snapshot("+JSON.stringify({url,body,mime:"text/html"})+
          ").items.find(r=>r.type==='image'&&r.src.includes('/comics/')).src");
        assert.equal(new URL(src).origin,"https://imgs.xkcd.com");
        const response=await fetch(src,{signal:AbortSignal.timeout(20000),redirect:"error"});
        assert.ok(response.ok&&response.headers.get("content-type")?.startsWith("image/"));
        const bytes=Buffer.from(await response.arrayBuffer()).toString("base64");
        const payload=JSON.stringify({url,body,src,bytes,language:"en",profile:false});
        await browser.evaluate("window.out=null;void ("+scan+")("+payload+").then(v=>window.out=v).catch(e=>window.out={error:String(e)})");
        const result=await browser.until("window.out",120000);
        assert.ifError(result.error);
        assert.equal(result.status,"ready");
        assert.equal(result.placed+result.unplaced,count,url);
        if(number===1)assert.equal(result.placed,1,"The handwriting should have a confirmed position.");
        if(number===2)assert.equal(result.rows.length,0,"The silent sketch must stay silent.");
        console.log("xkcd",number,result.ms+"ms",result.placed+"/"+count+" publisher lines placed",result.unplaced+" transcript-only");
      }
      continue;
    }
    assert.ok(cases.includes(key)||extra.includes(key),"Unknown language/episode/page: "+key);
    const language=key.slice(0,2),n=key[2],page=key[3];
    const ep=["","ep01_Potion-of-Flight","ep02_Rainbow-potions","ep03_The-secret-ingredients",
      "ep04_Stroke-of-genius","ep05_Special-holiday-episode","ep06_The-Potion-Contest",
      "ep07_The-Wish","ep08_Pepper-s-Birthday-Party","ep09_The-Remedy"][n];
    const url="https://www.peppercarrot.com/"+language+"/webcomic/"+ep+".html";
    const src="https://www.peppercarrot.com/0_sources/"+ep+"/low-res/"+language+"_Pepper-and-Carrot_by-David-Revoy_E0"+n+"P0"+page+".jpg";
    const image=await fetch(src,{signal:AbortSignal.timeout(20000),redirect:"error"});
    assert.ok(image.ok&&image.headers.get("content-type")?.startsWith("image/jpeg"),src);
    const bytes=Buffer.from(await image.arrayBuffer()).toString("base64");
    const profile=process.env.PANELFERRY_PROFILE_OCR==="1";
    const payload=JSON.stringify({url,language,src,bytes,body:await publisher(url),profile});
    await browser.evaluate("window.out=null;void ("+scan+")("+payload+").then(v=>window.out=v).catch(e=>window.out={error:String(e)});");
    const result=await browser.until("window.out",120000);
    assert.ifError(result.error);
    assert.equal(result.hint,({cn:"zh",kr:"ko"})[language]||language);
    assert.equal(result.status,"ready");
    const phrases=reference(url,page,result.rows);
    console.log(key,result.hint,result.status,result.ms+"ms",result.rows.length+" lines",result.unplaced+" transcript-only",phrases+" normalized phrases");
    if(profile)console.log(key,createHash("sha256").update(JSON.stringify(result.rows)).digest("hex").slice(0,12),JSON.stringify(result.profile));
    if(key==="es22"){assert.equal(phrases,"17/17");assert.equal(result.sounds,1);}
    if(key==="es62"){
      assert.equal(phrases,"3/3","Keep accents when a publisher sentence spans multiple balloons.");
      assert.equal(result.unplaced,0,"The inverted exclamation has one unique location.");
      assert.equal(result.rows.length,4,"Do not duplicate a corrected exclamation in page text.");
    }
    if(n==="3"&&page==="2")assert.ok(result.rows.length,"Dialogue missing from "+key);
  }
}finally{
  await browser?.close();
  await fixture.close();
}
