import assert from "node:assert/strict";
import {chrome,openChromium} from "./chromium.mjs";
import {fixtureServer} from "./fixture-server.mjs";

if(!chrome||process.env.PANELFERRY_OCR_MODELS!=="1"){
  console.log("Set PANELFERRY_OCR_MODELS=1 to benchmark the small-print OCR fixtures.");
  process.exit(0);
}
const test=async(lang,sizes,detailed=false)=>{
  const [font,words]={
    en:["Rubik",["No!","Hi!","WHY?","WAIT!","WHOOSH","BOOM!"]],
    es:["Rubik",["Sí","¿Yo?","¡Ya!","¡Oye!","¡PUM!","¡ZAS!"]],
    ja:["Yu Gothic",["はい","いや","何？","待って","ドキ","ドン"]],
    zh:["SimSun",["好的","不要","什么","等等","哗啦","砰砰"]],
    ko:["Malgun Gothic",["안녕","아니","뭐야","잠깐","두근","쿵쿵"]],
    // Independent holdouts, selectable as additional command line arguments.
    "zh-extra":["SimSun",["走开","现在","不要紧","明天","回来","好吧"]],
    "es-extra":["Rubik",["Tú","Él","¡Eh!","Ojalá","¡BUM!","¡PLOF!"]],
    "es-control":["Rubik",["El","Él","Tu","Tú","Si","Sí"]],
    // Similar-looking syllables must not force the same reading just
    // because they share an initial consonant.
    "ko-repeat":["Malgun Gothic",["쾅쾅","콩콩","광광","톡톡","착착","탁탁"]],
    "ko-mixed":["Malgun Gothic",["쿵콩","콩쿵","광쾅","쾅광","톡탁","툭탁"]]
  }[lang];
  if(font!=="Rubik"){
    try{await new FontFace("OCRProbe",'local("'+font+' Bold"),local("'+font+'")').load();}
    catch{return {skip:"reference typeface unavailable: "+font};}
  }
  await document.fonts.load('bold 18px "' +font+'"');
  const files=[],results=[];
  for(const size of sizes){
    const c=document.createElement("canvas");c.width=900;c.height=640;
    const ctx=c.getContext("2d");ctx.textAlign="center";
    ctx.fillStyle="white";ctx.fillRect(0,0,c.width,c.height);
    ctx.fillStyle="black";
    ctx.font="bold "+size+"px '"+font+"',sans-serif";
    for(const [i,t] of words.entries())ctx.fillText(t,350+i%2*190,58+i*100);
    files.push(await new Promise(resolve=>c.toBlob(resolve)));
  }
  const snapshot={url:location.origin+"/chapter/"+lang,title:"Generated fixture",local:true,
    items:files.map((_,i)=>({type:"image",localImage:String(i)}))};
  const start=performance.now();
  const doc=await FerryLanguage.analyze(snapshot,()=>{},()=>true,{}, {artLanguage:lang.split("-")[0],ocrDetail:detailed?"detailed":"standard"},
    {localBlob:item=>files[Number(item.localImage)]});
  // Ignore punctuation, case and full-width variants for word accuracy;
  // keep accents and report separate exact-string matches and wrong readings.
  const strip=text=>text.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu,"");
  let exact=0,placed=0,wrong=0;
  for(const [i,item] of doc.items.entries()){
    const output=words.map((_,j)=>item.regions.find(r=>Math.abs((r.box[1]+r.box[3])*640-(58+j*100))<25)?.text||"");
    const matches=output.filter((t,j)=>strip(t)===strip(words[j])).length;
    results.push({size:sizes[i],status:item.ocr,matches,output,regions:item.regions.map(r=>({text:r.text,confidence:r.confidence,box:r.box}))});
    exact+=output.filter((t,j)=>t===words[j]).length;
    placed+=matches;
    wrong+=item.regions.length-matches;
  }
  return {ms:Math.round(performance.now()-start),results,placed,exact,wrong,total:sizes.length*words.length};
};
const fixture=await fixtureServer();
let browser;
try{
  browser=await openChromium(fixture.url);
  await browser.until('!!window.FerryLanguage && document.readyState==="complete"');
  await browser.evaluate("FerryImports.validKey=()=>true;FerryData.read=async()=>[];FerryData.write=async()=>{};void 0");
  const args=process.argv.slice(2),detailed=args.includes("--detailed"),strict=args.includes("--strict");
  const chosen=args.filter(arg=>!["--detailed","--strict"].includes(arg));
  for(const lang of chosen.length?chosen:["en","es","ja","zh","ko"]){
    const sizes=[10,12,14,16,18];
    await browser.evaluate("window.out=null;void ("+test+")("+JSON.stringify(lang)+","+JSON.stringify(sizes)+","+detailed+").then(r=>window.out=r).catch(e=>window.out={error:String(e)})");
    const result=await browser.until("window.out",120000);
    assert.ifError(result.error);
    if(result.skip){if(strict)assert.fail(result.skip);console.log(lang+" skipped: "+result.skip);continue;}
    assert.ok(result.results.every(it=>it.status==="ready"));
    console.log(lang,result.ms+"ms",result.placed+"/"+result.total+" located words",result.exact+" verbatim",result.wrong+" unmatched readings");
    for(const {size,output,regions} of result.results)console.log(size,output.join("|"),lang.startsWith("ko")?JSON.stringify(regions):"");
    if(strict){
      assert.equal(result.placed,result.total,lang+" dropped or misread a tiny word");
      assert.equal(result.wrong,0,lang+" has unmatched readings");
    }
  }
}finally{
  await browser?.close();
  await fixture.close();
}
