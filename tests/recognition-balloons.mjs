import {openChromium,chrome} from "./chromium.mjs";
import {fixtureServer} from "./fixture-server.mjs";
import assert from "node:assert/strict";
if(!chrome||process.env.PANELFERRY_OCR_MODELS!=="1"){
  console.log("Set PANELFERRY_OCR_MODELS=1 for the multilingual balloon stress test.");
  process.exit(0);
}
const setup=await fixtureServer();
const browser=await openChromium(setup.url);
const scan=async(lang,mode,width=720)=>{
  const [font,words]={
    zh:["SimSun",["等等","什么","砰砰"]],
    ja:["Yu Gothic",["待って","何？","ドン"]],
    ko:["Malgun Gothic",["잠깐","뭐야","쾅쾅"]],
    en:["Rubik",["Wait!","Why?","BOOM!"]],
    es:["Rubik",["¡Oye!","¿Yo?","¡PUM!"]]
  }[lang];
  if(font!=="Rubik"){
    try{await new FontFace("OCRProbe",'local("'+font+' Bold"),local("'+font+'")').load();}
    catch{return {skip:"reference typeface unavailable: "+font};}
  }
  await document.fonts.load('bold 18px "' +font+'"');
  const c=document.createElement("canvas");c.width=width;c.height=460;
  const ctx=c.getContext("2d");ctx.textAlign="center";ctx.fillStyle="#a6c1ce";ctx.fillRect(0,0,width,460);
  const boxes=[];
  for(const [j,text] of words.entries()){
    const x=[180,480,330][j],y=72+140*j,px=[24,17,28][j];
    ctx.fillStyle="#fff";ctx.beginPath();ctx.ellipse(x,y,121,54,0,0,2*Math.PI);ctx.fill();
    ctx.strokeStyle="#141421";ctx.lineWidth=3;ctx.stroke();ctx.fillStyle="#181824";
    ctx.font="bold "+px+"px '"+font+"',sans-serif";ctx.fillText(text,x,y+px*.35);
    const m=ctx.measureText(text);
    boxes.push([(x-m.actualBoundingBoxLeft)/width,(y+px*.35-m.actualBoundingBoxAscent)/460,
      (m.actualBoundingBoxRight+m.actualBoundingBoxLeft)/width,(m.actualBoundingBoxAscent+m.actualBoundingBoxDescent)/460]);
  }
  const blob=await new Promise(resolve=>c.toBlob(resolve));
  const snap={url:location.origin+"/chapter/"+lang,title:"Generated fixture",local:true,
    items:[{type:"image",localImage:"0"}]};
  const detailed=mode==="weak pair"||mode==="wrong pair";
  const question=mode==="wrong pair"?"誰?":words[1];
  // Replay weak Android confidences. The labels come from a mock but
  // detection, crop mapping, stroke verification and filtering are real.
  let calls=0,sourceBox;
  const original=FerryPanels.sheet;
  if(detailed)FerryPanels.sheet=(pixels,w,h,ss,...args)=>{
    const sheet=original(pixels,w,h,ss,...args);
    const {sx,sy,zoom}=sheet.mapping[0],[[x,y,a,b]]=ss[0].lines;
    sourceBox=[(sx+(x-ss[0].rect[0])*zoom)/sheet.width,(sy+(y-ss[0].rect[1])*zoom)/sheet.height,
      a*zoom/sheet.width,b*zoom/sheet.height];
    return sheet;
  };
  const device=mode!=="portable"?{nativeOCR:true,async call(){
    calls++;
    if(calls!==1)return {lines:detailed?[{text:question,confidence:.46875,box:sourceBox}]:[]};
    return {lines:words.map((text,j)=>({text:lang==="zh"&&j===2?"砰仰":j===1?question:text,
      confidence:lang==="zh"&&j===2?.2:lang==="ja"&&j===1?detailed?.408:.67:.96,box:boxes[j]}))};
  }}:{};
  try{
    const doc=await FerryLanguage.analyze(snap,()=>{},()=>true,device,
      {artLanguage:lang,ocrDetail:detailed?"detailed":"standard"},{localBlob:()=>blob});
    return {words,rows:doc.items[0].regions.map(r=>r.text),calls};
  }finally{FerryPanels.sheet=original;}
};
try{
  await browser.until('!!window.FerryLanguage && document.readyState==="complete"');
  await browser.evaluate("FerryImports.validKey=()=>true;FerryData.read=async()=>[];FerryData.write=async()=>{};void 0");
  const chosen=process.argv.slice(2);
  for(const lang of chosen.length?chosen:["ja","zh","ko","en","es"]){
    const modes=lang==="ja"?["native","weak pair","wrong pair","portable"]:
      ["zh","ko"].includes(lang)?["native","portable"]:["portable"];
    for(const mode of modes){
      await browser.evaluate("window.out=null;void ("+scan+")("+JSON.stringify(lang)+","+JSON.stringify(mode)+").then(r=>window.out=r).catch(e=>window.out={error:String(e)})");
      const r=await browser.until("window.out",120000);
      assert.ifError(r.error);
      if(r.skip){console.log(lang+" skipped: "+r.skip);break;}
      const fold=text=>text.normalize("NFKC");
      const expected=mode==="wrong pair"?[r.words[0],r.words[2]]:r.words;
      assert.deepEqual(r.rows.map(fold),expected.map(fold),lang+" "+mode);
      if(lang==="ko"&&mode==="native")assert.equal(r.calls,0,
        "Android-capable Korean scans should use the shared on-device Paddle reader before native fallback.");
      console.log(lang,mode,r.rows.join(" | "));
    }
  }
}finally{await browser.close();await setup.close();}
