import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {chrome,openChromium} from "./chromium.mjs";
import {fixtureServer} from "./fixture-server.mjs";

if(!chrome){
  console.log("Publisher transcript test skipped: set CHROME_PATH to run Chromium.");
  process.exit(0);
}
const site="https://www.peppercarrot.com/";
const chapter="ep02_Rainbow-potions";
const page=site+"es/webcomic/"+chapter+".html";
const image=(n,language="es")=>site+"0_sources/"+chapter+"/low-res/"+language+"_Pepper-and-Carrot_by-David-Revoy_E02P"+n+".jpg";
const srcs=[image("00"),image("02"),image("01"),image("03"),image("01","en"),image("01").replace("E02","E01"),
  image("01").replace(site,"https://www.peppercarrot.com.example/"),image("01").replace(chapter,"ep02_Elsewhere")];
const markup=srcs.map(src=>'<img data-src="'+src+'">').join("")+
  '<details><summary class="webcomic-details">Transcripción</summary>'+
  '<dl><dt>Título</dt><dd>Una historia</dd></dl>'+
  '<h2>Página 0</h2><dl><dt>Sonido</dt><dd>Cover</dd></dl>'+
  '<h2>Página 1</h2><dl><dt><strong>Sonido</strong></dt><dd>toc</dd><dd>toc</dd>'+
  '<dt>Créditos</dt><dd>Made with love</dd></dl>'+
  '<h2>Página 2</h2><dl><dt>Diálogo</dt><dd>¡Hola <em>tú</em>!</dd><dd>¡Sí!</dd>'+
  '<dd><a href="/">Outside link</a></dd><dd>'+"X".repeat(513)+'</dd><dd lang="en">Other</dd></dl>'+
  '<h2>Página 3</h2><dl><dt>Créditos</dt><dd>Author</dd></dl></details>'+
  '<h2>Página 3</h2><dl><dt>Sonido</dt><dd>Outside</dd></dl>';
const fixture=await fixtureServer();
let browser;
try{
  browser=await openChromium(fixture.url);
  await browser.until('typeof FerryWeb!=="undefined"&&document.readyState==="complete"');
  const extract=async(url,body,counts=false)=>{
    const source=JSON.stringify({url,mime:"text/html",body});
    const projection=counts?"[it.src.slice(-6,-4),it.transcript.length,it.transcript.filter(r=>r.sound).length]":"it.transcript";
    return browser.evaluate("FerryWeb.snapshot("+source+").items.filter(it=>it.transcript).map(it=>"+projection+")");
  };
  const expected=[[{text:"¡Hola tú!",sound:false},{text:"¡Sí!",sound:false}],[{text:"toc",sound:true},{text:"toc",sound:true}]];
  assert.deepEqual(await extract(page,markup),expected);
  assert.deepEqual(await extract(page.replace(site,"https://example.org/"),markup),[]);
  assert.deepEqual(await extract(page.replace("/es/","/en/"),markup),[]);
  assert.deepEqual(await extract(page,'<html lang="en">'+markup),[]);
  assert.deepEqual(await extract(page,markup.replace("webcomic-details","unknown")),[]);
  assert.deepEqual(await extract(page,markup.replace("<dd>toc","<dd contenteditable>toc")),[expected[0],expected[1].slice(1)]);
  const many=markup.replace("<dd>toc</dd>", "<dd>toc</dd>".repeat(80));
  assert.equal((await extract(page,many))[1].length,48);
  const checks=await browser.evaluate('('+async function verify(){
    const box=[.1,.2,.3,.2],row={text:"HOLA TU!",lang:"es",box,ink:[box],confidence:.95};
    const rows=FerryLanguage.reconcileTranscript([row],[{text:"¡Hola tú!"},{text:"toc",sound:true},{text:"toc",sound:true}],"es");
    const edits=FerryFlow.preserveCorrections(rows,[{...rows[2],edited:true,translated:"Стучат!"}]);
    const result=await FerryDevice.translate({lang:"es",title:"",items:[{type:"image",regions:rows.slice(1)}]},
      "ru","",()=>{},()=>true,()=>true,{engine:"device"});
    const interpreted=result.items[0].regions;
    const assisted=FerryCloudAI.mergePanel(rows,[{text:"toc",translated:"Тук!",box,lang:"es",confidence:1}],"ru");
    const multi=FerryLanguage.reconcileTranscript([{...row,text:"ES UNA PRUEBA."}],
      [{text:"Es una",sound:false},{text:"prueba.",sound:false}],"es");
    const bilingual=FerryLanguage.reconcileTranscript([],[{text:"DEEP OCEAN"},{text:"톡",sound:true}],"ko");
    return {text:rows[0].text,box:rows[0].box,original:row.text,size:rows.length,edited:edits[2].translated,
      sounds:interpreted.map(r=>r.translated),labels:interpreted.every(r=>FerryDialogue.visible(r)&&!FerryDialogue.needsLettering(r)&&!r.box),
      combined:multi.map(r=>r.text),merged:assisted.regions.length,languages:bilingual.map(r=>r.lang)};
  }.toString()+')()');
  assert.equal(checks.text,"¡Hola tú!");assert.equal(checks.original,"HOLA TU!");
  assert.deepEqual(checks.box,[.1,.2,.3,.2]);
  assert.deepEqual(checks.combined,["Es una prueba."]);
  assert.deepEqual(checks.languages,["en","ko"]);
  assert.equal(checks.size,3);assert.equal(checks.merged,3);assert.equal(checks.edited,"Стучат!");
  assert.ok(checks.labels);
  assert.ok(checks.sounds.every(value=>/тук/iu.test(value)),JSON.stringify(checks));
  const capture=readFileSync(new URL("../reader/capture.js",import.meta.url),"utf8");
  await browser.evaluate('document.documentElement.lang="es";document.body.innerHTML='+JSON.stringify(markup)+
    ';(function(location){'+capture+'})(new URL('+JSON.stringify(page)+'));');
  const mobile=await browser.until("window.__panelFerryScan?.ready&&window.__panelFerryScan");
  assert.ifError(mobile.error);
  assert.deepEqual(mobile.value.items.filter(it=>it.transcript).map(it=>it.transcript),expected);
  console.log("Web and mobile snapshots: numbered transcript pages, repeated sounds, edition checks, bounds and credit exclusion passed.");
  if(process.env.PANELFERRY_LIVE_OCR==="1"){
    // The ninth English entry is an ellipsis without any words.
    for(const [url,lines,effects] of [[page,17,1],[site+"en/webcomic/ep03_The-secret-ingredients.html",9,0]]){
      const response=await fetch(url,{signal:AbortSignal.timeout(20000),redirect:"error"});
      assert.ok(response.ok);
      const counts=await extract(url,await response.text(),true);
      assert.deepEqual(counts.find(([n])=>n==="02"),["02",lines,effects]);
      console.log(url,counts.length+" transcript pages, page 2: "+lines+" rows, "+effects+" sound effects.");
    }
  }
}finally{
  await browser?.close();
  await fixture.close();
}
