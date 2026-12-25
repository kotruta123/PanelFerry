import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
import {chrome,openChromium} from "./chromium.mjs";
import {fixtureServer} from "./fixture-server.mjs";

// Keep runner-specific differences in the generated text visible in CI's
// annotations as well as the raw log. This does not handle or suppress errors.
if(process.env.GITHUB_ACTIONS==="true")process.on("uncaughtExceptionMonitor",error=>{
  const detail=[error.message,JSON.stringify(error.actual),error.stack?.split("\n").find(s=>s.includes("recognition.mjs:"))]
    .filter(Boolean).join(" ").replaceAll("%","%25").replace(/[\r\n]/g," ").slice(0,600);
  console.log("::error file=tests/recognition.mjs::"+detail);
});

const env=vm.createContext({TextEncoder});
for(const name of ["raster","dialogue","panels"]){
  vm.runInContext(readFileSync(new URL("../reader/"+name+".js",import.meta.url),"utf8"),env);
}
const panels=vm.runInContext("FerryPanels",env);
{
  const width=210,height=50;
  const scan=(side,count,tint=false)=>{
    const data=new Uint8ClampedArray(width*height*4).fill(255);
    for(let i=0;i<count;i++){
      const start=side<0?62-i*8:135+i*8;
      for(let x=start;x<start+3;x++)for(let y=22;y<25;y++){
        const index=(y*width+x)*4;
        data.fill(20,index,index+3);
        if(tint)data[index]=235;
      }
    }
    return panels.adjacentDots(data,width,height,[70,14,130,34],side);
  };
  assert.equal(scan(-1,6),21);
  assert.equal(scan(1,3),155);
  for(const n of [1,2,4,5,7])assert.equal(scan(-1,n),undefined);
  assert.equal(scan(1,3,true),undefined);
}
{
  const confirm=vm.runInContext("FerryDialogue.confirmedExpansion",env);
  const ink=[[.2,.4,.2,.02],[.2,.43,.2,.02]];
  const full={text:"明天早上我们一起坐车去公园",lang:"zh",ink,box:[.2,.4,.2,.05],confidence:.68};
  const prior={...full,incomplete:true,text:"明天早上我们一起坐军",ink:[ink[0],[.2,.43,.1,.02]]};
  const agree={...full,confidence:.62};
  assert.equal(confirm(prior,full,agree,[prior]),full);
  const ja={...prior,lang:"ja",text:"明日の朝はみんなで"};
  const complete={...full,lang:"ja",text:"明日の朝はみんなで公園に行こう"};
  assert.equal(confirm(ja,complete,{...complete},[ja]),complete);
  for(const change of [{edited:true},{manual:true},{incomplete:false},{confidence:.91},
    {text:"明天早上我们一起坐车去公园"},{text:"明天早上我们一起坐不"},{text:"明天早上我们一起坐2"}])
    assert.equal(confirm({...prior,...change},full,agree,[]),undefined);
  for(const change of [{text:full.text+"吧"},{ink:[ink[0]]},{confidence:.40},{incomplete:true},{lang:"ja"},
    {ink:[ink[0],[.6,.43,.2,.02]]}])assert.equal(confirm(prior,full,{...agree,...change},[prior]),undefined);
  assert.equal(confirm(prior,full,agree,[prior,{box:[.35,.43,.12,.025]}]),undefined);
  const weak={...full,cropped:true,confidence:.52,text:"明天早上我们一起坐军去公园"};
  const twice={...full,confidence:.89};
  assert.equal(confirm(weak,twice,{...twice},[weak]),twice);
  const long={...twice,text:full.text+"，"+full.text};
  const isolated={...weak,text:"明夭早上我们一起坐军去公园，明夭早上我们一起坐军去公园"};
  assert.equal(confirm(isolated,long,{...long},[isolated]),long);
  assert.equal(confirm(isolated,long,{...long,confidence:.68},[isolated]),undefined);
  for(const change of [{text:"明天早上我们一起坐车去公园？"},{confidence:.85},{manual:true},
    {text:"明天早上我们一起不车去公园"},{text:"明天早上我们一起坐车去河边"}]){
    assert.equal(confirm({...weak,...change},twice,twice,[]),undefined);
  }
  console.log("Chinese and Japanese caption expansion needs matching crops, anchors and safe geometry.");
}
const language=vm.createContext({URL,window:{},indexedDB:{open:()=>({})}});
vm.runInContext(readFileSync(new URL("../reader/linguistics.js",import.meta.url),"utf8"),language);
const {describe}=language.window.FerryLanguage;
const xkcd={url:"https://xkcd.com/353/?view=clean",lang:"es",items:[
  {type:"text",text:"Archive and links"},
  {type:"image",src:"https://imgs.xkcd.com/static/logo.png"},
  {type:"image",src:"https://imgs.xkcd.com/comics/python.png",secondary:true},
  {type:"image",src:"https://example.invalid/comics/other.png"}
]};
for(const scope of ["auto","story"]){
  const page=describe(xkcd,{scope});
  assert.equal(page.comic,true);
  assert.equal(page.items.length,1);
  assert.equal(page.items[0].originalURL,xkcd.items[2].src);
  assert.equal(page.items[0].hint,"en");
  assert.equal(page.lang,"en");
}
assert.equal(describe(xkcd,{scope:"all"}).items.length,4);
assert.equal(describe({...xkcd,url:"https://xkcd.com/archive/"},{scope:"auto"}).items.length,4);
for(const [locale,edition] of [["ko","en"],["zh","en"],["es","es"],["en","ja"]]){
  const site="https://www.peppercarrot.com/";
  const src=site+"0_sources/ep01_Potion-of-Flight/low-res/"+edition+"_Pepper-and-Carrot_by-David-Revoy_E01P00.jpg";
  const episode=describe({url:site+locale+"/webcomic/ep01_Potion-of-Flight.html",lang:locale,
    catalog:{language:locale},items:[{type:"text",text:"Comment"},{type:"image",src}]},{scope:"auto"});
  assert.equal(episode.items.length,1);
  assert.equal(episode.items[0].hint,edition);
  assert.equal(episode.lang,edition);
}
console.log("Numbered xkcd pages and fallback Pepper & Carrot editions select the actual artwork and language.");
const w=480,h=300,pixels=new Uint8ClampedArray(w*h*4).fill(255);
function mark(x,y,a,b,shade){
  for(let j=y;j<y+b;j++)for(let i=x;i<x+a;i++){
    const p=(j*w+i)*4;
    pixels.fill(shade,p,p+3);
  }
}
for(const paper of [0,255]){
  mark(0,0,w,h,paper);
  for(const x of [98,105])mark(x,36,5,8,255-paper);
  for(const x of [115,145,175,205])mark(x,198,16,24,255-paper);
  const spots=panels.latinSpots(pixels,w,h);
  assert.equal(spots.length,2,"A 12px-wide reply survives beside larger type.");
  const sheet=panels.sheet(pixels,w,h,spots,true,true);
  assert.deepEqual(Array.from(sheet.mapping,r=>r.zoom),[3,1]);
  for(const {group,x,y,sx,sy,zoom} of sheet.mapping){
    const [l,t,a,b]=spots[group].lines[0],left=sx+(l-x)*zoom,top=sy+(t-y)*zoom;
    const back=panels.locate([left,top,left+a*zoom,top+b*zoom],sheet.mapping);
    assert.deepEqual([...back.box],[l,t,l+a,t+b],"Magnified glyph coordinates map back to the original ink.");
  }
  mark(0,0,w,h,paper);
  for(const y of [65,91])mark(80,y,20,20,255-paper);
  const vertical=panels.cjkSpots(pixels,w,h);
  assert.equal(vertical.length,1);
  assert.equal(vertical[0].letters,2);
  assert.ok(vertical[0].reflow,"Two upright characters work as a vertical reply.");
}

for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const p=(y*w+x)*4;
  pixels.fill(131+(x*19+y*13)%48,p,p+3);
}
assert.ok(panels.hasContent(pixels,w,h));
const gradient=pixels.slice();
for(let y=0;y<h;y++)gradient.fill(y%256,y*w*4,(y+1)*w*4);
assert.equal(panels.hasContent(gradient,w,h),false);
gradient[gradient.length-4]^=255;
assert.ok(panels.hasContent(gradient,w,h),"Even a single edge pixel keeps a strip eligible for scanning.");
assert.equal(panels.latinSpots(pixels,w,h,false,true).length,0,"Bare texture is not a caption.");
for(const x of [135,157,179,219,241,263,285])mark(x,80,15,34,250);
for(const x of [107,116,125])mark(x,108,6,6,250);
const pale=panels.latinSpots(pixels,w,h,false,true).find(s=>s.glowing);
assert.ok(pale?.inverted&&pale.clearMargin,"White lettering on midtone texture gets a high-contrast crop.");
assert.equal(pale.ellipsisLeft,107);
assert.ok(pale.rect[0]>130,"Punctuation is kept for the original ink bounds but excluded from the OCR crop.");
console.log("Tiny text, vertical CJK, textured captions and inverse coordinate mapping passed.");

// A focused Korean retry must only replace the requested line, even when
// the padding around the crop also contains a neighboring bubble.
const calls=[],areas=[];
Object.assign(env,{self:env,setTimeout,clearTimeout,OffscreenCanvas:class {},
  createImageBitmap:async(img,x=0,y=0,width=img.naturalWidth,height=img.naturalHeight)=>({x,y,width,height,close(){}}),
  Worker:class {
    postMessage({image,area}){
      calls.push(image.width*image.height);
      areas.push(area&&[area[0]+image.x,area[1]+image.y,area[2],area[3]]);
      const {x,y,width,height}=image;
      const rows=[{text:"안녕",box:[(480-x)/width,(640-y)/height,120/width,48/height]},
        {text:"이웃",box:[.04,.04,.05,.05]}];
      queueMicrotask(()=>this.onmessage({data:{rows}}));
    }
    terminate(){}
  }
});
vm.runInContext(readFileSync(new URL("../reader/paddle.js",import.meta.url),"utf8"),env);
const scanner=vm.runInContext("FerryPaddle.scanner()",env);
try{
  assert.equal(scanner.canRefine({naturalWidth:920,naturalHeight:800}),false,
    "Identical 1.6x crops must not start a second detector pass.");
  assert.equal(scanner.canRefine({naturalWidth:760,naturalHeight:1400}),true);
  const page={naturalWidth:1200,naturalHeight:1600},focus=[.4,.4,.1,.03];
  const result=await scanner.read(page,true,[focus]);
  assert.equal(result.length,1);
  assert.equal(result[0].text,"안녕");
  assert.ok(result[0].box.every((v,i)=>Math.abs(v-focus[i])<1e-8));
  assert.ok(calls[0]<1200*1600*.32);
  assert.equal((await scanner.read(page,true,[[0,0,1,1]])).length,2);
  assert.equal(calls[1],1200*1600,"A broad retry must fall back to the full page.");
  assert.deepEqual(areas,[[480,640,120,48],undefined]);
}finally{scanner.close();}
console.log("Korean retries restrict the re-read to uncertain lines and retain original coordinates.");

const paddle=vm.runInContext("FerryPaddle",env);
const phrase={text:"지금 내 차례",confidence:.92,box:[.1,.3,.8,.092]};
const syllable={text:"내",confidence:1,isolated:true,onPaper:true,box:[.42,.315,.112,.062]};
for(const [a,b] of [[phrase,syllable],[syllable,phrase]]){
  for(const rows of [[a,b],paddle.reconcile([a],[b])]){
    assert.deepEqual(Array.from(paddle.regions(rows,690,1600),r=>r.text),[phrase.text],
      "A confident isolated glyph cannot displace its entire caption.");
  }
}
assert.equal(paddle.reconcile([syllable],[{...phrase,text:"지금 네 차례"}])[0].text,syllable.text);
assert.equal(paddle.reconcile([syllable],[{...phrase,confidence:.62}])[0].text,syllable.text);
const black={text:"대문 앞에",confidence:.96,box:[.12,.32,.72,.07],paperTone:"light"};
const white={text:"출입 금지",confidence:.97,box:[.23,.41,.5,.04],paperTone:"dark"};
assert.equal(paddle.regions([black,white],690,1600).length,2,"A dark sign is not part of a nearby narration.");
assert.equal(paddle.regions([black,{...white,paperTone:"light"}],690,1600).length,1);
const banner={text:"도시여행",box:[0,.24,1,.12],wordmark:true,confidence:.97};
assert.ok(paddle.regions([banner,{...syllable,box:[.3,.25,.1,.07]}],690,1600).signature);
assert.deepEqual(Array.from(paddle.regions([banner,white],690,1600),r=>r.text),[white.text]);

// Exercise the real two-axis detector packing with an identity probability
// map. Every dot, even an isolated one, must map to the original pixel.
const dims=[];
const worker=vm.createContext({URL,importScripts(){},self:{location:{href:"https://fixture.invalid/paddle-worker.js"}},
  ort:{env:{wasm:{}},Tensor:class {constructor(_,data,shape){this.data=data;this.dims=shape;}}}});
vm.runInContext(readFileSync(new URL("../reader/paddle-worker.js",import.meta.url),"utf8"),worker);
{
  const rows=[];
  const W=600,H=950,pixels=new Uint8ClampedArray(W*H*4).fill(255);
  const add=(x,y,w,text)=>rows.push({text,confidence:.98,box:[x/W,y/H,w/W,30/H]});
  for(const y of [12,52,92])pixels.fill(0,y*W*4,(y+1)*W*4);
  add(28,17,95,"받는 사람");add(180,17,81,"이준형");
  add(28,57,95,"보내는 사람");add(180,57,81,"이주하");
  for(let i=0;i<4;i++){
    add(50,150+i*92,350,"오랜만에 편지를 쓴다.");
    add(51,182+i*92,110,"잘 지내?");
  }
  worker.separateFields(rows,pixels,W,H);
  const found=paddle.regions(rows,W,H);
  assert.equal(found.filter(r=>r.field).length,4,"Keep separate fields on both sides of the rule.");
  assert.equal(found.filter(r=>r.nameBadge).length,2,"A sender and recipient are separate names.");
  assert.equal(found.filter(r=>r.leftAligned).length,4,"Preserve all four paragraphs.");
  assert.ok(found.slice(-4).every(r=>r.ink.length===2));
  assert.ok(vm.runInContext('FerryDialogue.promotion("S FOR THANKS READING AND VISITING -MANHWA A - MANHUA MANGA AT")',env));
  assert.equal(vm.runInContext('FerryDialogue.promotion("Thanks for reading my manga!")',env),false);
}
const detector={inputNames:["pixels"],outputNames:["map"],async run({pixels}){
  const [,,h,w]=pixels.dims;
  dims.push([w,h]);
  return {map:{dims:[1,1,h,w],data:Float32Array.from(pixels.data.subarray(0,w*h),v=>Number(v<0))}};
}};
const width=896,height=544;
for(const dots of [[[432,34],[451,406]],[[1,12],[888,520]],[[689,92],[724,101],[727,439]],
    Array.from({length:17},(_,i)=>[448,i*32+4])]){
  const data=new Uint8ClampedArray(width*height*4).fill(255);
  const ink=dots.map(([x,y])=>y*width+x);
  for(const p of ink)data.fill(0,p*4,p*4+3);
  const original=data.slice();
  const map=await worker.detectText(detector,data,width,height,false);
  assert.ok(data.every((value,i)=>value===original[i]),"Margin trimming must preserve source pixels for contrast retries.");
  assert.deepEqual([...map.dims],[1,1,height,width]);
  for(const p of ink)assert.equal(map.data[p],1);
  assert.equal(map.data.reduce((sum,v)=>sum+v,0),dots.length,"Removed paper never duplicates ink.");
}
assert.ok(dims[0][0]<width*.4&&dims[0][1]<height*.5);
assert.equal(dims[1][0],width,"Two isolated edge marks protect the entire span.");
for(const detect of [false,true]){
  const pixels=Uint8Array.from({length:1024},(_,i)=>Math.floor(i/4)+i%4);
  const normalized=worker.tensor(pixels,256,1,detect).data;
  for(let c=0;c<3;c++)for(let i=0;i<256;i++){
    const mean=detect?[.485,.456,.406][c]:.5,std=detect?[.229,.224,.225][c]:.5;
    assert.equal(normalized[256*c+i],Math.fround((pixels[4*i+2-c]/255-mean)*(1/std)));
  }
}

// Low-contrast screenshots get a single histogram-stretched detector retry;
// normal scans never allocate this second buffer.
const washed=new Uint8ClampedArray(64*64*4);
for(let i=0;i<washed.length;i+=4){washed[i]=washed[i+1]=washed[i+2]=i%32?118:154;washed[i+3]=255;}
const enhanced=worker.contrastRetry(washed);
assert.ok(enhanced&&enhanced[0]>200&&enhanced[4]<80,"Low-contrast detector retry expands the sampled range.");
console.log("Compact Korean detector preserves every marked location, including page edges.");

// All shape tests use hand-constructed pixels rather than platform fonts.
mark(0,0,w,h,255);
mark(102,80,40,58,0);mark(147,80,40,58,0);
for(const x of [193,210,227])mark(x,105,7,7,0);
const printed=()=>worker.printBounds(pixels,w,h,90,68,170,82);
assert.equal(worker.restorePauses("안녕",printed()),"안녕…");
mark(242,81,8,56,0);
assert.equal(worker.restorePauses("안녕!",printed()),"안녕…!");
mark(210,105,7,7,255);
assert.equal(worker.restorePauses("안녕!",printed()),"안녕!","Two dots are not an ellipsis.");
mark(0,0,w,h,255);
mark(110,80,54,76,0);mark(168,80,54,76,0);
for(let y=0;y<70;y++){
  const radius=Math.round(Math.min(30,(70-y)*.57));
  mark(269-radius,83+y,radius*2+1,1,0);
  if(y<12)mark(265,83+y,9,1,255);
}
const heart=()=>worker.printBounds(pixels,w,h,85,56,183,123);
assert.ok(heart().decorated);
assert.deepEqual([...heart().box],[110,80,112,76],"Word mask excludes the original heart.");
mark(265,83,9,12,0);
assert.equal(heart(),undefined,"A filled triangle is not a two-lobed decoration.");
const logoWidth=400,logoHeight=600,logo=new Uint8ClampedArray(logoWidth*logoHeight*4).fill(255);
for(let y=209;y<257;y++)logo.fill(0,y*logoWidth*4,(y+1)*logoWidth*4);
const style=()=>worker.paperStyle(logo,logoWidth,logoHeight,0,180,400,100);
assert.ok(style().wordmark);
assert.ok(worker.paperStyle(logo,logoWidth,logoHeight,9,195,147,70).wordmark,
  "A cropped first syllable cannot become dialogue when detail mode splits a logo.");
for(let y=209;y<257;y++)logo.fill(255,y*logoWidth*4,(y*logoWidth+50)*4);
assert.equal(style(),undefined,"A dark block without ink across the page is not a wordmark.");
for(let y=209;y<257;y++)logo.fill(0,y*logoWidth*4,(y*logoWidth+50)*4);
logo.fill(0,144*logoWidth*4,153*logoWidth*4);
assert.equal(style(),undefined,"Missing blank space rules out a standalone logo.");
const bands=[[126,60,78,50],[100,104,144,54]];
worker.FerryPanels={spots:(_p,_w,_h,inverted)=>inverted?[]:[{rect:[99,60,110,100],rows:3,
  clearMargin:true,lines:[[129,64,69,21],[149,88,48,17],[105,108,130,21]]}]};
assert.deepEqual(worker.completeGroups(bands,null,w,h),bands,
  "Detached lower consonants must not become a third line of dialogue.");
console.log("Korean caption ownership, distinct signs, compact reactions, ink pauses and title masks passed.");

// Exercise the tie-break independently from platform font rendering.
worker.FerryEffects={isSound:t=>t==="톡"||t==="탁"};
const pair=(left,right,score=1)=>{
  worker.FerryTilt={compactPrint(_pixels,_width,[x],_lang,hint){
    const text=x===0?left:right;
    if(text===hint||text==="탁")return {text,confidence:score};
  }};
  return worker.repeatedImpact(null,40,[0,0,40,22],{text:"특톡"})?.text;
};
assert.equal(pair("톡","톡"),"톡톡");
assert.equal(pair("톡","톡",.98),undefined,"A close but ambiguous glyph cannot replace its neighbor.");
assert.equal(pair("탁","톡"),undefined,"Distinct syllable shapes remain distinct.");
assert.equal(pair("특","톡"),undefined,"Do not override two different, independently supported readings.");

if(chrome){
  const server=await fixtureServer();
  let browser;
  try{
    browser=await openChromium(server.url);
    await browser.until('!!window.FerryLanguage && document.readyState==="complete"');
    await browser.evaluate(`{
      FerryImports.validKey=()=>true;
      FerryData.read=async()=>[];FerryData.write=async()=>{};
      window.scanFixture=async(lang,files,device={})=>{
        const snapshot={url:location.origin+"/chapter/"+lang,title:"Generated fixture",local:true,
          items:files.map((_,i)=>({type:"image",localImage:String(i)}))};
        const doc=await FerryLanguage.analyze(snapshot,()=>{},()=>true,device,{artLanguage:lang},
          {localBlob:item=>files[Number(item.localImage)]});
        return doc.items.map(item=>({ocr:item.ocr,rows:item.regions.map(r=>r.text)}));
      };
    }`);
    const native=await browser.evaluate(`(async()=>{
      const c=document.createElement("canvas");c.width=900;c.height=460;
      const ctx=c.getContext("2d");ctx.fillStyle="white";ctx.fillRect(0,0,c.width,c.height);
      ctx.fillStyle="black";
      for(let x=200;x<700;x+=30)ctx.fillRect(x,80,16,28);
      for(const x of [420,428])ctx.fillRect(x,275,6,9);
      const sizes=[];
      const items=await scanFixture("en",[await new Promise(r=>c.toBlob(r))],{nativeOCR:true,
        async call(kind,{image}){
          const img=new Image();img.src="data:image/jpeg;base64,"+image;await img.decode();
          sizes.push([img.width,img.height]);
          const row=sizes.length===1?{text:"The last ferry is here.",box:[200/900,80/460,496/900,28/460]}:
            {text:"OK",box:[.5-21/img.width,.5-13.5/img.height,42/img.width,27/img.height]};
          return {lines:[{...row,confidence:.99}]};
        }});
      return {sizes,items};
    })()`);
    assert.equal(native.sizes.length,2);
    assert.ok(native.sizes[1][0]<160&&native.sizes[1][1]<130,"A miss does not repeat the large native scan.");
    assert.deepEqual(native.items[0].rows,["The last ferry is here.","OK"]);
    console.log("The native retry scans only the missing crop and keeps its original group.");
    const chinese=await browser.evaluate(`(async()=>{
      const c=document.createElement("canvas");c.width=840;c.height=460;
      const ctx=c.getContext("2d");ctx.fillStyle="white";ctx.fillRect(0,0,c.width,c.height);
      ctx.fillStyle="black";
      for(let x=208;x<486;x+=40)ctx.fillRect(x,80,34,32);
      for(const x of [430,475])ctx.fillRect(x,245,39,39);
      const file=await new Promise(r=>c.toBlob(r));
      const spots=FerryPanels.cjkSpots(ctx.getImageData(0,0,c.width,c.height).data,c.width,c.height);
      const collect=async sound=>{
        let calls=0;
        const [item]=await scanFixture("zh",[file],{nativeOCR:true,async call(){
          const sheet=calls++?FerryPanels.sheet(ctx.getImageData(0,0,c.width,c.height).data,c.width,c.height,spots,true,true):null;
          return {lines:spots.map(({lines:[[x,y,w,h]]},i)=>{
            const text=sheet?["明天我们一起去吧",sound][i]:["明夫我们一起去吧","砰砰"][i];
            const confidence=sheet?[.63,.20][i]:[.59,.35][i];
            if(sheet){
              const {sx,sy,x:l,y:t}=sheet.mapping[i];x+=sx-l;y+=sy-t;
            }
            const {width,height}=sheet||c;
            return {text,confidence,box:[x/width,y/height,w/width,h/height]};
          })};
        }});
        return item.rows;
      };
      return [await collect("砰砰"),await collect("咚咚")];
    })()`);
    assert.deepEqual(chinese,[["明天我们一起去吧","砰砰"],["明天我们一起去吧"]],
      "A weak sound needs ML Kit agreement on the same ink; a stronger one-character correction survives.");

    const cache=await browser.evaluate(`(async()=>{
      const read=FerryData.read,write=FerryData.write,stored=new Map();
      FerryData.read=async(_,keys)=>keys.map(key=>stored.get(key));
      FerryData.write=async(_,pairs)=>pairs.forEach(([key,value])=>stored.set(key,value));
      try{
        const c=document.createElement("canvas");c.width=840;c.height=380;
        const ctx=c.getContext("2d");ctx.fillStyle="white";ctx.fillRect(0,0,c.width,c.height);
        const blank=await new Promise(r=>c.toBlob(r));
        ctx.fillStyle="black";
        for(let x=208;x<486;x+=40)ctx.fillRect(x,80,34,32);
        const page=await new Promise(r=>c.toBlob(r));
        ctx.fillRect(0,0,1,1);
        const changed=await new Promise(r=>c.toBlob(r));
        const files=[page,page,changed,blank];
        const snapshot={url:"https://fixture.invalid/chapter/20",title:"Repeated images",comic:true,
          items:files.map((_,i)=>({type:"image",src:"https://fixture.invalid/p.png?variant="+i,alt:String(i)}))};
        let calls=0;
        const device={nativeOCR:true,async call(){
          calls++;
          return {lines:[{text:"The last ferry is here.",confidence:.96,box:[208/840,80/380,274/840,32/380]}]};
        }};
        const options={artLanguage:"en"},doc=FerryLanguage.describe(snapshot,options);
        await FerryLanguage.analyze(snapshot,()=>{},()=>true,device,options,{page:doc,localBlob:p=>files[Number(p.alt)],
          ready:i=>{
            if(i===0){
              const row=doc.items[i].regions[0];
              row.text="Edited manually";row.translated="Changed";row.box[0]=0;
            }
          }});
        const second=doc.items[1].regions[0];
        const initial=calls;
        stored.clear();
        const one={...snapshot,items:snapshot.items.slice(0,1)},repair=FerryLanguage.describe(one,options);
        Object.assign(repair.items[0],{ocrReview:true,detailedRetry:true,digest:doc.items[0].digest});
        await FerryLanguage.analyze(one,()=>{},()=>true,device,options,{page:repair,localBlob:()=>page});
        const afterRepair=calls;
        const repeat=await FerryLanguage.analyze(one,()=>{},()=>true,device,options,{localBlob:()=>page});
        return {calls:initial,second,blank:doc.items[3].regions.length,keys:[...stored.keys()],
          repaired:repeat.items[0].regions[0]?.text,repeatCalls:calls-afterRepair};
      }finally{FerryData.read=read;FerryData.write=write;}
    })()`);
    assert.equal(cache.calls,2,"URL aliases and spacer pages do not repeat OCR; a byte change does.");
    assert.equal(cache.blank,0);
    assert.equal(cache.second.text,"The last ferry is here.");
    assert.ok(cache.second.box[0]>.2&&!cache.second.translated,"Cache hits have independent editable geometry and text.");
    assert.ok(cache.keys.every(key=>!key.includes("variant=")),"Recognition keys do not retain rotating media URLs.");
      assert.equal(cache.repaired,"The last ferry is here.");
      assert.equal(cache.repeatCalls,0,"Verified detailed repairs should be reused on identical pixels.");
    console.log("Repeated bytes, blank gutters and OCR cache isolation passed.");

    // Opt in to downloading the same pinned Japanese and Chinese language
    // packs as the app. No artwork is sent to any service.
    // Arial falls back to different glyphs on Linux. Await the bundled face
    // before painting tiny Latin replies, including punctuation and accents.
    const rubik=await browser.evaluate('document.fonts.load("bold 42px Rubik","¿Dónde? ¡Sí!").then(faces=>faces.length)');
    assert.ok(rubik,"The shipped Rubik face must be loaded before rendering OCR fixtures.");
    const languages=process.env.PANELFERRY_OCR_MODELS==="1"?["en","es","ja","zh","ko"]:["en","es"];
    for(const lang of languages){
      const generate=async lang=>{
        const [font,line,reply,sound]={
          en:["Rubik","Where is my sister?","No!","WHOOSH"],
          es:["Rubik","¿Dónde está mi hermana?","¿Yo?","¡PUM!"],
          ja:["Yu Gothic","妹はどこにいるの","いや","ドキ"],
          zh:["SimSun","我的妹妹在哪里","不要","哗啦"],
          ko:["Malgun Gothic","여동생이 어디에 있어요","아니","두근"]
        }[lang];
        const files=[];
        for(const [textSize,shortSize] of [[42,30],[32,16]]){
          const canvas=document.createElement("canvas");canvas.width=900;canvas.height=420;
          const ctx=canvas.getContext("2d");
          ctx.fillStyle="white";ctx.fillRect(0,0,canvas.width,canvas.height);
          ctx.fillStyle="black";ctx.textAlign="center";
          for(const [text,size,y] of [[line,textSize,90],[reply,shortSize,190],[sound,33,310]]){
            ctx.font="bold "+size+"px '"+font+"',sans-serif";ctx.fillText(text,450,y);
          }
          files.push(await new Promise(resolve=>canvas.toBlob(resolve)));
        }
        return {items:await window.scanFixture(lang,files),expected:[line,reply,sound]};
      };
      await browser.evaluate(`window.recognition=null;void (${generate})(${JSON.stringify(lang)})
        .then(result=>window.recognition=result).catch(error=>window.recognition={error:String(error)})`);
      const result=await browser.until("window.recognition",120000);
      assert.ok(!result.error,result.error);
      for(const item of result.items){
        assert.equal(item.ocr,"ready",lang+" recognition packs must be available.");
        assert.deepEqual(item.rows,result.expected,lang+" dialogue, short reply and sound");
      }
      console.log(lang+" OCR:",result.items.map(item=>item.rows.join(" / ")).join(" | "));
    }
    if(process.env.PANELFERRY_OCR_MODELS==="1"){
      const chapter=async lang=>{
        const [font,line,reply]={
          en:["Rubik","Where did my sister go?","Please wait for me!"],
          ja:["Yu Gothic","妹はどこにいるの","少し待って"],
          zh:["SimSun","我的妹妹在哪里","请等一下"]
        }[lang];
        const files=[],engines=[];
        const makeWorker=Tesseract.createWorker;
        Tesseract.createWorker=async(list,...args)=>{
          engines.push(list.map(r=>r.code).join("+"));return makeWorker(list,...args);
        };
        try{
          for(let i=0;i<4;i++){
            const column=lang!=="en"&&i>1,reverse=column&&i===3;
            const c=document.createElement("canvas");c.width=900;c.height=column?840:2250;
            const ctx=c.getContext("2d");ctx.textAlign="center";
            ctx.fillStyle=reverse?"#171717":"white";ctx.fillRect(0,0,c.width,c.height);
            ctx.fillStyle=reverse?"white":"#111";
            ctx.font="bold 42px '"+font+"',sans-serif";
            if(column){
              for(const [x,text] of [[660,line],[280,reply]]){
                for(let j=0;j<text.length;j++)ctx.fillText(text[j],x,120+56*j);
              }
            }else{
              const x=330+i*49;
              ctx.fillText(line,x,120);
              ctx.font="bold 29px '"+font+"',sans-serif";ctx.fillText(reply,x,380);
            }
            files.push(await new Promise(resolve=>c.toBlob(resolve)));
          }
          const snapshot={url:"https://fixture.invalid/chapter/auto-"+lang,title:"Automatic "+lang,comic:true,lang:"en",
            items:files.map((_,i)=>({type:"image",src:"https://fixture.invalid/"+lang+"/"+i+".png",alt:String(i)}))};
          const doc=await FerryLanguage.analyze(snapshot,()=>{},()=>true,{}, {},{localBlob:p=>files[Number(p.alt)]});
          return {expected:[line,reply],engines,items:doc.items.map(p=>p.regions.map(r=>r.text))};
        }finally{Tesseract.createWorker=makeWorker;}
      };
      for(const lang of ["en","ja","zh"]){
        await browser.evaluate(`window.chapter=null;void (${chapter})(${JSON.stringify(lang)})
          .then(result=>window.chapter=result).catch(error=>window.chapter={error:String(error)})`);
        const result=await browser.until("window.chapter",120000);
        assert.ok(!result.error,result.error);
        for(const row of result.items)assert.deepEqual(row,result.expected,lang+" automatic script on an English host");
        if(lang==="en")assert.ok(result.engines.every(code=>code==="eng+spa"),"Clear English skips cross-script retries.");
        else assert.equal(result.engines.filter(code=>code==="kor").length,1,"Do not repeat the starter model search.");
        console.log(lang+" automatic chapter:",result.items.length,"panels, workers:",result.engines.join(" / "));
      }
      // The reference font names are platform-specific. Check for the
      // actual face before testing a small/single-glyph outline match.
      const effects=await browser.evaluate(`(async()=>{
        const results=[];
        for(const [lang,font,words] of [["ja","Yu Gothic",["ドン","ドキ"]],["zh","SimSun",["砰","哗啦"]],
          ["ko","Malgun Gothic",["응","쾅"]],["es","Arial",["¡PUM!","¡UGH!"]]]){
          const face=new FontFace("fixture",'local("'+font+' Bold"),local("'+font+'")');
          if(!await face.load().then(()=>true,()=>false))continue;
          const c=document.createElement("canvas");c.width=900;c.height=560;
          const ctx=c.getContext("2d");ctx.fillStyle="white";ctx.fillRect(0,0,c.width,c.height);
          ctx.textAlign="center";
          for(const [i,text] of words.entries()){
            const size=(lang==="ko"?[14,28]:[52,42])[i];
            ctx.save();ctx.translate(450,90+100*i);ctx.font="bold "+size+"px '"+font+"',sans-serif";
            if(lang==="ko")ctx.fillStyle="black";
            else{
              ctx.rotate(.17);ctx.strokeStyle="#181819";ctx.lineWidth=7;ctx.lineJoin="round";
              ctx.strokeText(text,0,0);ctx.fillStyle="#f22";
            }
            ctx.fillText(text,0,0);ctx.restore();
          }
          const [item]=await scanFixture(lang,[await new Promise(r=>c.toBlob(r))]);
          results.push({lang,words,actual:item.rows});
        }
        return results;
      })()`);
      for(const {lang,words,actual} of effects)assert.deepEqual(actual,words,lang+" isolated and angled lettering");
      console.log("Additional isolated and tilted effects:",effects.map(r=>r.actual.join(" / ")).join(" | "));
    }
  }finally{await browser?.close();await server.close();}
}
