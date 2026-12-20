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
  const strip="https://xkcd.com/105/",drawing="https://imgs.xkcd.com/comics/test.png";
  const single='<div id="comic"><img src="'+drawing+'" srcset="'+drawing.replace(".png","_2x.png")+' 2x"></div>'+
    '<div id="transcript" style="display:none">[[Two people talk.\nPerson: stage note]]\n'+
    'Friend 1: Is the ferry here?\nFriend 2: Wait\u00e2\u0080\u0094listen.\nSFX: Knock!\n'+
    'Caption: Not dialogue.\n{{Title: No.\nPerson: title note}}\n</div>';
  const dialogue=[[{text:"Is the ferry here?",sound:false},{text:"Wait—listen.",sound:false},{text:"Knock!",sound:true}]];
  assert.deepEqual(await extract(strip,single),dialogue);
  for(const body of [single+single,single.replace("test_2x","other_2x"),
    single.replace("Friend 2:","<b>Friend</b> 2:"),single.replace('id="transcript"','id="transcript" contenteditable'),
    single.replaceAll("imgs.xkcd.com","imgs.xkcd.com.example"),single.replace("]]","")]){
    assert.deepEqual(await extract(strip,body),[]);
  }
  assert.deepEqual(await extract("https://xkcd.com/archive/",single),[]);
  assert.deepEqual(await extract("https://xkcd.com.example/105/",single),[]);
  const safety=await browser.evaluate('('+function verifyHandwriting(){
    const source="The last boat is leaving soon.";
    const row=text=>({text,lang:"en",confidence:.85,box:[.1,.2,.4,.1],ink:[[.1,.2,.4,.1]]});
    const check=(texts,expected=source)=>FerryLanguage.reconcileTranscript(texts.map(row),[{text:expected}],"en");
    const fixed=check(["The last boal 15 leaving soon."]);
    return [fixed.length,fixed[0].text,!!fixed[0].box,
      check(["The last boal is leaving soon.","The last boat is leaving soom."])[0].unplaced,
      check(["The last boat leaves at 12."],"The last boat leaves at 15.")[0].unplaced,
      check(["Go!"],"No!")[0].unplaced];
  }.toString()+')()');
  assert.deepEqual(safety,[1,"The last boat is leaving soon.",true,true,true,true]);
  const breaks=await browser.evaluate('('+function verifySpanish(){
    const row=(text,x)=>({text,lang:"es",box:[x,.2,.3,.2],confidence:.95});
    const first=row("¿HAS TRAIDO…",.1),second=row("… tu cafe?",.55);
    const phrase=[{text:"¿Has traído tu café?"}];
    const reconcile=(rows,transcript=phrase)=>FerryLanguage.reconcileTranscript(rows,transcript,"es");
    const result=reconcile([first,second]);
    const control=reconcile([{...first,edited:true},second]);
    const exclamation=[{text:"¡Brillante!"}];
    return [result.map(r=>[r.text,r.box[0]]),first.text,control[0].text,
      reconcile([row("iBrillante!",.1)],exclamation)[0].text,
      !!reconcile([row("iBrillante!",.1),row("iBrillante!",.5)],exclamation)[0].unplaced];
  }.toString()+')()');
  assert.deepEqual(breaks,[[["¿HAS TRAÍDO…",.1],["… tu café?",.55]],"¿HAS TRAIDO…","¿HAS TRAIDO…","¡Brillante!",true]);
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
  await browser.evaluate('document.documentElement.lang="en";document.body.innerHTML='+JSON.stringify(single)+
    ';(function(location){'+capture+'})(new URL('+JSON.stringify(strip)+'));');
  const handheld=await browser.until("window.__panelFerryScan?.ready&&window.__panelFerryScan");
  assert.ifError(handheld.error);
  assert.deepEqual(handheld.value.items.filter(it=>it.transcript).map(it=>it.transcript),dialogue);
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
