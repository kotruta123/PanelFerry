import assert from "node:assert/strict";
import fs from "node:fs";
import {createServer} from "node:http";
import vm from "node:vm";
import {chrome,openChromium} from "./chromium.mjs";

const env=vm.createContext({TextEncoder,Uint8Array,Uint8ClampedArray});
const reader=new URL("../reader/",import.meta.url);
for(const name of ["raster","panels","dialogue","lettering"]){
  vm.runInContext(fs.readFileSync(new URL(name+".js",reader),"utf8"),env);
}
const art=vm.runInContext("FerryLettering",env);
const dialog=vm.runInContext("FerryDialogue",env);
vm.runInContext(fs.readFileSync(new URL("paddle.js",reader),"utf8"),env);
const paddle=vm.runInContext("FerryPaddle",env);
assert.equal(dialog.clean("/あら、こんにちは","ja"),"あら、こんにちは");
assert.equal(dialog.clean("/home/abc","ja"),"/home/abc");
assert.equal(dialog.clean("•..a moment","en"),"… a moment");
assert.equal(dialog.clean("«.. ¿por qué?","es"),"… ¿por qué?");
assert.equal(dialog.clean("«.. ¿por qué?»","es"),"«.. ¿por qué?»");
{
  const replies=paddle.regions([
    {box:[.42,.4,.18,.03],text:"… 무슨 대회",confidence:.92},
    {box:[.46,.456,.15,.03],text:"… 오늘이야?",confidence:.96}
  ],900,1250);
  assert.equal(replies.length,2,"Keep separated replies in their own balloons.");
  const damaged=paddle.regions([
    {box:[.4,.4,.16,.03],text:"그3H,",confidence:.93},
    {box:[.4,.436,.20,.03],text:"오늘은 어때?",confidence:.96}
  ],900,1250);
  assert.ok(damaged.review&&damaged[0].incomplete);
  assert.equal(art.candidate(damaged[0],damaged,900,1250),null);
}
// Regression from a tall Korean chapter. Short reactions, repeated denials
// and detached consonants used to be dropped even at high confidence.
const koreanReplies=paddle.regions([
  {box:[.22,.05,.22,.047],text:"O?",confidence:.99,onPaper:true},
  {box:[.26,.22,.15,.025],text:"아니,",confidence:.99},
  {box:[.16,.244,.36,.025],text:"아니아니아니.",confidence:.96},
  {box:[.35,.52,.15,.016],text:"ㅅㅂ",confidence:.93},
  {box:[.21,.541,.42,.021],text:"그럼 그렇지!",confidence:.95}
],720,2500);
assert.deepEqual(Array.from(koreanReplies,r=>r.text),["ㅇ?","아니, 아니아니아니.","ㅅㅂ 그럼 그렇지!"]);
assert.equal(koreanReplies[2].ink.length,2);
assert.ok(koreanReplies.every(dialog.visible));
assert.equal(paddle.regions([{box:[.22,.05,.22,.047],text:"O?",confidence:.99,onPaper:true}],720,2500).length,0);
const angled=[
  {box:[.1,.10,.55,.10],text:"첫 번째",confidence:.95},
  {box:[.1,.13,.55,.15],text:"",confidence:0},
  {box:[.1,.19,.55,.15],text:"세 번째",confidence:.98}
];
const rescanned=paddle.reconcile(angled,[{...angled[1],text:"두 번째",confidence:.93},angled[2]]);
assert.deepEqual(Array.from(rescanned,r=>r.text),["첫 번째","두 번째","세 번째"]);
const scanWorker=vm.createContext({
  URL,self:{location:{href:"https://fixture.invalid/paddle-worker.js"}},importScripts(){},
  ort:{env:{wasm:{}},InferenceSession:{create:async()=>({})}},
  fetch:async()=>({text:async()=>""}),FerryPanels:vm.runInContext("FerryPanels",env)
});
vm.runInContext(fs.readFileSync(new URL("paddle-worker.js",reader),"utf8"),scanWorker);
const joined=scanWorker.baselines([[383,1515,193,80],[303,1516,120,76],[138,1515,180,80],[298,1452,119,82]]);
assert.deepEqual(Array.from(joined,b=>[...b]),[[138,1515,438,80],[298,1452,119,82]]);
const glowing=new Uint8ClampedArray(128*48*4);
for(let y=8;y<40;y++)for(let x=10;x<118;x++){
  const i=4*(y*128+x);
  if(x%12<4)glowing.fill(255,i,i+3);
}
assert.equal(scanWorker.glowingLine(glowing,128,[8,4,112,40]),false);
for(let y=8;y<40;y++)for(let x=10;x<118;x++){
  if(x%12>=4&&x%12<7)glowing[4*(y*128+x)+2]=160;
}
assert.equal(scanWorker.glowingLine(glowing,128,[8,4,112,40]),true);
// The detector sees the middle of a reaction, missing the first syllable and dots.
for(const paper of [0,255]){
  const sample=new Uint8ClampedArray(300*120*4).fill(paper);
  for(let i=3;i<sample.length;i+=4)sample[i]=255;
  const stroke=(x,y,w,h)=>{
    for(let b=y;b<y+h;b++)for(let a=x;a<x+w;a++){
      const p=(b*300+a)*4;
      sample.fill(255-paper,p,p+3);
    }
  };
  for(const x of [70,115]){
    stroke(x,44,20,4);stroke(x,45,4,21);stroke(x,62,20,4);
    for(let i=0;i<3;i++)stroke(x+23+i*7,62,4,4);
  }
  stroke(160,20,3,80);
  const print=scanWorker.printBounds(sample,300,120,112,39,29,32);
  assert.ok(print.box[0]<70&&print.box[0]+print.box[2]>=156&&print.box[0]+print.box[2]<160);
  assert.equal(scanWorker.restorePauses("으으",print),"으… 으…");
  sample.fill(paper);
  for(let i=3;i<sample.length;i+=4)sample[i]=255;
  for(let row=0;row<5;row++)for(let col=0;col<4;col++)stroke(80+col*20,10+row*21,14,15);
  const recovered=scanWorker.completeGroups([[112,91,46,22]],sample,300,120);
  assert.equal(recovered.length,5,"One detected word anchors the full group of clear lines.");
  sample.fill(paper);
  for(let i=3;i<sample.length;i+=4)sample[i]=255;
  for(const x of [70,77,84])stroke(x,62,4,4);
  stroke(92,43,16,24);stroke(112,62,4,4);
  const leading=scanWorker.printBounds(sample,300,120,70,39,47,32);
  assert.equal(scanWorker.restorePauses("네.",leading),"…네.");
  sample.fill(paper);
  for(let i=3;i<sample.length;i+=4)sample[i]=255;
  for(const x of [70,90,119,139,159,179]){
    stroke(x,43,18,4);stroke(x,43,4,24);stroke(x,63,18,4);
  }
  const spaced=scanWorker.printBounds(sample,300,120,65,39,137,32);
  assert.equal(scanWorker.restoreSpacing("천마백천광과",spaced),"천마 백천광과");
  assert.equal(scanWorker.restoreSpacing("천마 백천광과",spaced),"천마 백천광과");
}
const shadedRows=paddle.regions([
  {text:"없어",confidence:.95,box:[.18,.43,.17,.036]},
  {text:"아무것도",confidence:.99,box:[.16,.46,.217,.036]},
  {text:"o0000o",confidence:.51,box:[.20,.498,.11,.016]},
  {text:"왜?",confidence:.99,box:[.73,.65,.08,.031]}
],690,1600);
assert.deepEqual(Array.from(shadedRows,r=>r.text),["없어 아무것도…","왜?"]);
const smallPrint=Array.from({length:14},(_,i)=>({
  text:i%2?"h":"이하",confidence:.63,box:[.12+(i%4)*.078,.32+Math.floor(i/4)*.025,.064,.016]
}));
const smallReply={text:"어디야?",confidence:.97,box:[.16,.47,.12,.021],onPaper:true};
const pageText=paddle.regions([...smallPrint,smallReply],690,1600);
assert.deepEqual(Array.from(pageText,r=>r.text),["어디야?"],"Keep small speech separate from fragmented print on a prop.");
assert.equal(paddle.regions([{text:"이하",confidence:.99,box:[.12,.32,.064,.016]}],690,1600).length,1);
const dotsOnly=[{text:"••",confidence:.31,box:[.34,.63,.08,.01]}];
const shout={text:"하하하!",confidence:.90,box:[.07,.22,.63,.17],onPaper:true};
assert.equal(paddle.regions([shout],690,1600)[0].text,shout.text);
assert.equal(paddle.regions([{...shout,onPaper:false}],690,1600).length,0);
assert.equal(paddle.regions([{...shout,confidence:.62}],690,1600).length,0);
const laughter={text:"하하하.",confidence:.93,box:[.30,.75,.47,.098],onPaper:true};
assert.equal(paddle.regions([laughter],690,1600)[0].text,laughter.text);
assert.equal(paddle.regions([{...laughter,onPaper:false}],690,1600).length,0);
assert.equal(paddle.regions([{...laughter,confidence:.68}],690,1600).length,0);
assert.equal(dialog.sensible("… 네.",.89,true),true);
const display=[
  {text:"영혼을",confidence:.99,box:[.33,.047,.33,.057]},
  {text:"'찢었다.",confidence:.94,box:[.16,.106,.66,.114]}
];
assert.equal(paddle.regions(display,690,1600)[0].text,"영혼을 '찢었다.'");
assert.equal(paddle.regions(display.slice(1),690,1600).length,0,"Require a matching baseline for oversized display type.");
const glowingCaption=paddle.regions([
  {text:"만질(펄)수 있구나!",confidence:.85,box:[.05,.34,.90,.074]},
  {text:"기나!",confidence:.98,box:[.68,.35,.25,.05],effect:"illustrated"}
],690,1600);
assert.deepEqual(Array.from(glowingCaption,r=>r.text),["만질(팰) 수 있구나!"]);
const aside=paddle.regions([
  {text:"되는 주문이라니.",confidence:.99,box:[.28,.446,.46,.034]},
  {text:"누구 혼자만",confidence:.87,box:[.44,.50,.44,.064],outlined:true},
  {text:"좋아보이네",confidence:.98,box:[.55,.536,.23,.038],outlined:true}
],690,1600);
assert.deepEqual(Array.from(aside,r=>r.text),["되는 주문이라니.","누구 혼자만 좋아보이네"]);
const band=new Uint8ClampedArray(200*240*4).fill(255);
for(let y=42;y<103;y++)for(const x of [44,80,132])band.fill(0,4*(200*y+x),4*(200*y+x+12));
assert.equal(scanWorker.displayBands(band,200,240).length,1);
assert.equal(paddle.regions([{text:"신?",confidence:.99,box:[.18,.16,.63,.24],onPaper:true,display:true}],200,240)[0].text,"신?");
// A narrow white gutter separates the illustration from the enlarged
// question. Include the two dots and tolerate a gray antialiased crossbar.
const captionBand=new Uint8ClampedArray(400*320*4).fill(255);
const bar=(x,y,w,h,tone=0)=>{
  for(let row=y;row<y+h;row++)captionBand.fill(tone,4*(row*400+x),4*(row*400+x+w));
};
bar(0,0,400,60);
bar(0,60,2,260);
for(const x of [65,110,148,185])bar(x,68,15,72);
bar(65,92,135,2,145);
bar(244,121,10,10);bar(264,121,10,10);bar(295,72,16,60);
const headline=scanWorker.displayBands(captionBand,400,320);
assert.equal(headline.length,1);
assert.equal(headline[0][1],68);
assert.equal(scanWorker.displayPause(captionBand,400,headline[0],"아니겠지?"),"아니겠지…?");
bar(244,121,10,10,255);
assert.equal(scanWorker.displayPause(captionBand,400,headline[0],"아니겠지?"),"아니겠지?");
const singleBlock={text:"말",box:[.43,.34,.125,.134],confidence:.99,isolated:true,onPaper:true};
const isolated=paddle.regions([{text:"마",box:[.43,.34,.12,.065],confidence:.57},singleBlock],690,712);
assert.deepEqual(Array.from(isolated,r=>r.text),["말"]);
assert.ok(dialog.visible(isolated[0]));
assert.equal(paddle.regions([{...singleBlock,isolated:false}],690,712).length,0);
assert.equal(paddle.regions([{...singleBlock,confidence:.62}],690,712).length,0);
assert.equal(paddle.reconcile([singleBlock],[{...singleBlock,isolated:false,text:"마",confidence:1}])[0].text,"말");
const questionBlock={...singleBlock,text:"왜"};
const fullQuestion={text:"왜?",box:[.42,.33,.18,.15],confidence:.96,onPaper:true};
for(const [a,b] of [[questionBlock,fullQuestion],[fullQuestion,questionBlock]]){
  for(const rows of [[a,b],paddle.reconcile([a],[b])]){
    const result=paddle.regions(rows,690,712);
    assert.deepEqual(Array.from(result,r=>r.text),["왜?"]);
    assert.deepEqual([...result[0].box],fullQuestion.box,"The repair contains the detached question mark.");
  }
}
const endCard=["원작","작화","각색","제작"].map((text,i)=>({text,confidence:.99,box:[.71,i*.1,.18,.06]}));
assert.ok(paddle.regions(endCard,690,420).signature);
assert.equal(dialog.clean("물어보며 꽃아왔을 때나,","ko"),"물어보며 쫓아왔을 때나,");
assert.equal(dialog.clean("꽃아, 꽃아","ko"),"꽃아, 꽃아");
assert.ok(paddle.regions(dotsOnly,690,1600).rescan);
const reaction={text:"으… 으으… 으…",confidence:.92,box:[.22,.62,.40,.03]};
assert.equal(paddle.regions(paddle.reconcile(dotsOnly,[reaction]),690,1600)[0].text,reaction.text);
assert.equal(dialog.clean("15)세 이상 감상을 권장합니다","ko"),"15세 이상 감상을 권장합니다");
assert.equal(dialog.clean("15) 다음 장","ko"),"15) 다음 장");
assert.equal(dialog.clean("집 에서 기다릴 테니 까.문 앞에 있 는 꽃","ko"),"집에서 기다릴 테니까. 문 앞에 있는 꽃");
const credit={text:"견이",confidence:.99,box:[.70,.30,.18,.06]};
const contact=[{text:"@artist",confidence:.94,box:[.69,.37,.15,.03]},
  {text:"artist@example.org",confidence:.96,box:[.55,.41,.30,.03]}];
assert.equal(paddle.regions([credit,...contact],690,1600).length,0,"A contact-card signature stays with the artist's details.");
assert.equal(paddle.regions([credit],690,1600).length,1,"Ordinary short dialogue is retained.");
assert.equal(dialog.changesKoreanQuestion("왜?","И что?","ru"),true);
assert.equal(dialog.changesKoreanQuestion("왜?","Почему?","ru"),false);
const panels=vm.runInContext("FerryPanels",env);
// Two vertical columns share a balloon. Reflow starts at the upper right
// and the OCR line maps back to all of the original ink, even on dark paper.
for(const paper of [0,255]){
  const width=320,height=300,pixels=new Uint8ClampedArray(width*height*4).fill(paper);
  for(let i=3;i<pixels.length;i+=4)pixels[i]=255;
  for(const left of [110,150])for(let n=0;n<5;n++){
    const top=50+n*38;
    for(let y=top;y<top+26;y++)for(let x=left;x<left+26;x++){
      if(x>=left+4&&x<left+22&&y>=top+4&&y<top+22&&left===110)continue;
      const start=(y*width+x)*4;
      pixels.fill(255-paper,start,start+3);
    }
  }
  const columns=panels.cjkSpots(pixels,width,height);
  assert.equal(columns.length,1);
  assert.equal(columns[0].letters,10);
  const row=columns[0].reflow,center=Math.floor(row.height/2);
  assert.equal(row.pixels[(center*row.width+center)*4],255-paper);
  assert.equal(row.pixels[(center*row.width+row.width/2+center)*4],paper);
  const packed=panels.sheet(pixels,width,height,columns,true);
  assert.deepEqual([...panels.locate([12,12,12+row.width,12+row.height],packed.mapping).box],[110,50,176,228]);
}
assert.equal(dialog.clean("私 の 妹 は どこ に いる の","ja"),"私の妹はどこにいるの");
assert.equal(dialog.clean("我 的 妹妹 在 哪里 呢","zh"),"我的妹妹在哪里呢");
for(const text of ["I","a","y","o"]){
  assert.ok(dialog.sensible(text,.96,true),"Keep a clear, cropped one-letter word: "+text);
  assert.equal(dialog.sensible(text,.94,true),false,"Reject uncertain single-letter OCR: "+text);
}
for(const text of ["in","it","is","of","to","es","de","un"]){
  assert.ok(dialog.sensible(text,.92,true),"Keep a clear short function word: "+text);
}
for(const [text,confidence] of [["啊",.97],["え",.97],["오",.97],["응",.92],["你好",.92],["いや",.92]]){
  assert.ok(dialog.sensible(text,confidence,true),"Keep a short reaction or reply: "+text);
}
assert.equal(dialog.sensible("啊",.95,true),false,"Single-glyph reactions need strong OCR confidence.");
const briefCjk=new Uint8ClampedArray(180*80*4).fill(255);
for(let i=3;i<briefCjk.length;i+=4)briefCjk[i]=255;
for(const left of [54,79])for(let y=31;y<47;y++)for(let x=left;x<left+12;x++){
  const i=(y*180+x)*4;
  briefCjk.fill(0,i,i+3);
}
const briefCrops=panels.cjkSpots(briefCjk,180,80);
assert.equal(briefCrops.length,1,"The CJK detector proposes a crop for a short two-character reply.");
assert.equal(briefCrops[0].letters,2);
// The holes of repeated black glyphs span the width of the line but only
// the top third of its height. Both OCR and repair must use the full ink.
function counterRow(coreHeight){
  const image=new Uint8ClampedArray(200*80*4).fill(255);
  for(let n=0;n<5;n++){
    const left=10+n*38;
    for(let y=10;y<66;y++)for(let x=left;x<left+26;x++){
      if(x>=left+4&&x<left+22&&y>=14&&y<14+coreHeight)continue;
      const pos=4*(y*200+x);
      image.fill(0,pos,pos+3);
    }
  }
  return panels.outlinedStrokes(image,200,80,[4,4,192,72],true);
}
assert.equal(counterRow(14),null);
assert.ok(counterRow(38));
const pause=new Uint8ClampedArray(690*64*4).fill(255);
for(let y=24;y<32;y++)for(let x=100;x<196;x++){
  if((x-100)%16<8)pause.fill(0,(690*y+x)*4,(690*y+x)*4+3);
}
assert.equal(panels.spots(pause,690,64,false,true).length,0,"A silent pause needs no OCR retry.");
for(let y=26;y<30;y++)for(let x=102;x<106;x++)pause.fill(255,(690*y+x)*4,(690*y+x)*4+3);
assert.equal(panels.spots(pause,690,64,false,true).length,1,"Check a row containing a hollow letter.");
const W=150,H=80,pixels=new Uint8ClampedArray(W*H*4);
for(let j=0;j<pixels.length;j+=4)pixels.set([255,248,237,255],j);
function paint(x,y,rgb){pixels.set([...rgb,255],(y*W+x)*4);}
for(let y=22;y<55;y++)for(let x=35;x<112;x++){
  if(y>40&&y<45)continue;
  if(x%12<5)paint(x,y,[150,31,35]);
}
paint(128,63,[19,59,94]);
const kept=pixels.slice();
const result=art.repair(pixels,W,H,[[30,19,84,40]]);
assert.ok(result);
assert.deepEqual([...result.rgba.slice((24*W+37)*4,(24*W+37)*4+4)],[255,248,237,255]);
assert.equal(result.rgba[(63*W+128)*4+3],0,"Artwork outside the dialogue was preserved.");
assert.deepEqual(pixels,kept);
// A weak JPEG fringe attached to the dark text should disappear, but
// an equally faint detail across a clean paper gap must remain.
const fringe=pixels.slice();
for(let y=25;y<34;y++)for(let x=41;x<=45;x++)fringe.set([243,234,223,255],(y*W+x)*4);
fringe.set([243,234,223,255],(26*W+32)*4);
const softened=art.repair(fringe,W,H,[[30,19,84,40]]);
assert.equal(softened.rgba[(26*W+44)*4+3],255);
assert.equal(softened.rgba[(26*W+32)*4+3],0);
for(let y=60;y<72;y++)for(let x=65;x<105;x++)if(x%9<3)paint(x,y,[16,9,10]);
assert.equal(art.repair(pixels,W,H,[[30,19,84,40]]),null,"Unrecognized lettering in the repair area must be preserved.");
pixels.set(kept);
const spots=panels.spots(pixels,W,H);
assert.ok(spots.some(spot=>spot.rect[0]<=36&&spot.rect[1]<=23&&spot.rows>=1));
for(let y=23;y<H-1;y++)paint(61,y,[56,14,12]);
paint(61,H-1,[56,14,12]);
assert.equal(art.repair(pixels,W,H,[[30,19,84,40]]),null,"The outline must remain when it runs into the dialogue.");
const shaded=new Uint8ClampedArray(W*H*4);
for(let y=0;y<H;y++)for(let x=0;x<W;x++){
  const blue=225-Math.floor(y*.9)+(y<35?16:0);
  shaded.set([blue-16,blue-9,blue,255],(y*W+x)*4);
}
const shading=shaded.slice();
for(let y=23;y<58;y++)for(let x=35;x<112;x++){
  if(y>38&&y<45||x%13>5)continue;
  shaded.set(x%13===0?[251,252,253,255]:[14,19,25,255],(y*W+x)*4);
}
const gradientRepair=art.repair(shaded,W,H,[[30,21,87,20],[30,43,87,18]]);
assert.ok(gradientRepair,"Outlined lettering can be replaced inside a translucent shaded bubble.");
assert.equal(gradientRepair.flat,false,"A varying background cannot use a solid-color fallback.");
for(const i of [(26*W+39)*4,(46*W+40)*4])assert.deepEqual(gradientRepair.rgba.slice(i,i+4),shading.slice(i,i+4));
assert.equal(gradientRepair.rgba[(35*W+20)*4+3],0,"The artwork outside the text is preserved.");
for(let y=10;y<70;y++)shaded.set([27,34,40,255],(y*W+16)*4);
assert.equal(art.repair(shaded,W,H,[[30,21,87,20],[30,43,87,18]]),null,"Artwork crossing the repair area prevents replacement.");
const night=new Uint8ClampedArray(W*H*4);
for(let y=0;y<H;y++)for(let x=0;x<W;x++){
  const distance=Math.abs(x-72);
  const paper=[y,6,6,255];
  const color=y<21||y>58?paper:distance<=4?[250,240,240,255]:distance<=12?[165,8,8,255]:paper;
  night.set(color,(y*W+x)*4);
}
const cleaned=art.repair(night,W,H,[[68,21,9,38]]);
assert.ok(cleaned);
assert.deepEqual([...cleaned.rgba.slice((37*W+84)*4,(37*W+84)*4+4)],[37,6,6,255],"Erase the glow around light strokes on shaded paper.");
assert.equal(cleaned.rgba[(37*W+106)*4+3],0,"Leave distant pixels transparent.");
for(const text of ["q","4","On","of","rrrrrr"])assert.equal(dialog.sensible(text,0.98,false),false);
assert.equal(dialog.sensible("Yes!",.93,false),true);
for(const text of ["¡Ven!","Voy","¿Y?","¿Él?","Tío","Ve","RUN!"])assert.ok(dialog.sensible(text,.95,true),text);
assert.equal(dialog.sensible("Ve",.58,true),false);
assert.equal(dialog.clean("| DON'T KNOW.","en"),"I DON'T KNOW.");
assert.equal(dialog.clean("¿El?","es"),"¿Él?");
assert.equal(dialog.clean("¿Tu hermana?","es"),"¿Tu hermana?");
assert.ok(dialog.equivalent("¡NO!","No!"));
assert.ok(!dialog.equivalent("¡NO!","No!",true),"The lettering must also replace inverted punctuation.");
assert.ok(dialog.sensible("부~우우우우~",.98,true));
assert.ok(!dialog.sensible("부~우우우우~",.58,true));
assert.equal(dialog.clean("이아이가혼자서 할수없다면","ko"),"이 아이가 혼자서 할 수 없다면");
assert.equal(dialog.clean("목숨을줄수없다면","ko"),"목숨을 줄 수 없다면");
assert.equal(dialog.clean("네 개 아닙니까기","ko"),"네 개 아닙니까?");
assert.equal(dialog.clean("무 당 산 (武當山)","ko"),"무당산 (武當山)");
const rows=[
  {text:"Me... vuelvo",confidence:.88,group:1,box:[.17,.15,.5,.11],cropped:true},
  {text:"loca.",confidence:.82,group:1,box:[.32,.27,.29,.10],cropped:true},
  {text:"4",confidence:.94,box:[.5,.78,.06,.05]},
  {text:"of",confidence:.94,box:[.6,.81,.07,.04]}
];
const a=dialog.finish(rows,700,1000,()=> "es");
assert.equal(a.length,1);
assert.equal(a[0].text,"Me… vuelvo loca.");
assert.equal(a[0].ink.length,2);
assert.deepEqual([...dialog.translationUnits("ME… ME VUELVO LOCA… MI… MI CUERPO… ¡NO ME OBEDECE…!", "es")],
  ["Me… me vuelvo loca…","Mi… mi cuerpo… ¡no me obedece…!"]);
assert.equal(dialog.promotion("Read Comic 18+ Online For Free"),true);
assert.equal(dialog.promotion("He reads a comic every night"),false);
assert.equal(dialog.needsLettering({text:"Sea",translated:"Sea",effect:"title"}),true);
assert.equal(dialog.needsLettering({text:"Sea",translated:"Sea"}),false);
assert.equal(dialog.promotionHeader([
  {text:"EXAMPLE.C0M",box:[.12,.04,.76,.06]},
  {text:"Read Manga Online in English Free!",box:[.2,.16,.6,.07]}
],930,1600),.23,"A zero in a scanned domain should not send the banner to the translator.");
assert.equal(dialog.promotionHeader([
  {text:"EXAMPLE.COM",box:[.12,.04,.76,.06]},
  {text:"Read Manga Online in English Free!",box:[.2,.16,.6,.07]}
],930,1600),.23,"A top promotional banner is recognized from its OCR copy without depending on a publisher hostname.");
assert.equal(dialog.promotionHeader([
  {text:"What are you looking at?",box:[.12,.04,.76,.06]}
],930,1600),0,"Ordinary chapter dialogue does not trigger promotional trimming.");
const stacked=[
  {text:"EXAMPLE.CLUB",box:[.42,.049,.32,.011]},
  {text:"VISÍTANOS",box:[.18,.14,.18,.009]},
  {text:"New chapters",box:[.16,.216,.27,.007]},
  {text:"I remember that day…",box:[.2,.316,.27,.012]}
];
assert.ok(Math.abs(dialog.promotionHeader(stacked,1080,4167)-.223)<1e-6);
assert.equal(dialog.promotionHeader(stacked.slice(1),1080,4167),0,"An invitation without an earlier domain is not a double banner.");

// Draw the layout of the reported balloon using generated glyph blocks.
const width=930,height=600;
const artwork=new Uint8ClampedArray(width*height*4).fill(255);
function mark(left,top,w,h){
  for(let y=top;y<top+h;y++)for(let x=left;x<left+w;x++){
    artwork.fill(20,(y*width+x)*4,(y*width+x)*4+3);
  }
}
// Two short replies, one on white paper and one with reversed ink.
mark(25,40,13,20);mark(44,40,13,20);
mark(90,0,90,100);
for(let y=40;y<60;y++)for(const x of [115,134])artwork.fill(255,(y*width+x)*4,(y*width+x+13)*4);
const replies=panels.latinSpots(artwork,width,height);
assert.deepEqual(Array.from(replies,s=>s.inverted),[false,true]);
assert.ok(replies.every(s=>s.rect[0]<s.lines[0][0]-10),"Preserve room for leading punctuation.");
artwork.fill(255);
for(const [x,y,w,h] of [[86,61,19,23],[125,62,20,24],[150,61,19,25],[174,79,5,5],[183,79,5,5],[192,79,5,5],
  [98,97,19,24],[123,97,18,25],[164,98,9,17],[165,117,5,5],[144,116,4,4],[151,116,4,4],[158,116,4,4]]){
  mark(x,y,w,h);
}
const spot=panels.spots(artwork,width,height,false,true).find(s=>s.rows===2);
assert.ok(spot,"Light speech bubbles keep both printed lines in the same crop.");
assert.equal(spot.lines.length,2);
assert.equal(panels.missingLines(spot.lines,[spot.lines[0]]).length,1);
assert.equal(panels.missingLines(spot.lines,spot.lines).length,0);
const horizontalFragment=[...spot.lines[0]];
horizontalFragment[0]+=50;horizontalFragment[2]-=50;
assert.equal(panels.missingLines(spot.lines,[horizontalFragment,spot.lines[1]]).length,1);

const boxes=spot.lines.map(([x,y,w,h])=>[x/width,y/height,w/width,h/height]);
const korean=dialog.finish([
  {text:"스 , 슬 아 .…",box:boxes[0],confidence:.91,cropped:true,group:"crop0:2"},
  {text:"왔 어 .…?",box:boxes[1],confidence:.88,cropped:true,group:"crop0:2"},
  {text:"슬아...",box:[boxes[0][0]+.04,boxes[0][1],boxes[0][2]-.04,boxes[0][3]],confidence:.98,cropped:true,group:"crop1:0"}
],width,height,()=>"ko");
assert.equal(korean.length,1);
assert.equal(korean[0].text,"스, 슬아… 왔어…?");
assert.deepEqual([...dialog.translationUnits(korean[0].text,"ko")],["스, 슬아… 왔어…?"]);
const repeated=dialog.finish(boxes.map(box=>({text:"넣었다, 뺐다",box,confidence:.95,cropped:true,group:"crop0:2"})),width,height,()=>"ko");
assert.equal(repeated.length,1);
assert.deepEqual([...repeated[0].sourceLines],["넣었다, 뺐다","넣었다, 뺐다"]);
assert.deepEqual([...dialog.translationUnits(repeated[0].text,"ko",false,repeated[0].sourceLines)],["넣었다, 뺐다.","넣었다, 뺐다."]);
assert.deepEqual([...dialog.translationUnits(repeated[0].text,"ko",true,repeated[0].sourceLines)],["넣었다, 뺐다 넣었다, 뺐다"]);
assert.deepEqual([...dialog.translationUnits("왔어? 왔어!", "ko",false,["왔어?","왔어!"])],["왔어? 왔어!"]);
assert.deepEqual([...dialog.translationUnits("보고 싶었어~", "ko","ai")],["보고 싶었어~"]);
assert.deepEqual([...dialog.translationUnits("보고 싶었어~", "ko",false)],["보고 싶었어."]);
const choiceQuestion="둘 중 어느 쪽을 봤어요?…";
assert.equal(dialog.changesKoreanQuestion(choiceQuestion,"Did you see it?…","en"),true);
assert.equal(dialog.changesKoreanQuestion(choiceQuestion,"Она это видела?…","ru"),true);
assert.equal(dialog.changesKoreanQuestion(choiceQuestion,"Which one did you see?…","en"),false);
assert.equal(dialog.changesKoreanQuestion(choiceQuestion,"Ты на какую посмотрела?…","ru"),false);
assert.equal(dialog.changesKoreanQuestion(choiceQuestion,"Was it the first or the second one?…","en"),false);
assert.equal(dialog.changesKoreanQuestion("벌써 왔어?","Ты уже пришла?","ru"),false);
assert.equal(dialog.changesKoreanQuestion("뭐 좀 드시겠어요?","Would you like something to eat?","en"),false,
  "A polite offer with a bare indefinite remains a yes/no question.");
assert.equal(dialog.changesKoreanQuestion("몇 분만 기다려 주시겠어요?","Could you wait a few minutes?","en"),false);

env.document={createElement(){return {getContext(){return {
  drawImage(_,x,y,w,h){this.area=[x,y,w,h];},
  getImageData(...rect){
    const [x,y,w,h]=this.area||rect,data=new Uint8ClampedArray(w*h*4);
    for(let row=0;row<h;row++){
      const start=((y+row)*width+x)*4;
      data.set(artwork.subarray(start,start+w*4),row*w*4);
    }
    return {data};
  }
};}};}};
const img={complete:true,naturalWidth:width,naturalHeight:height,src:"comic.png"};
const missed={text:"왔어…?",box:boxes[1],ink:[boxes[1]],confidence:.92,cropped:true};
const detectedFirst={text:"스, 슬아…",box:boxes[0],ink:[boxes[0]],confidence:.94,cropped:true};
assert.equal(art.inspect(img,missed,[missed]),null,"An omitted line beside the repair area prevents painting.");
assert.equal(art.inspect(img,missed,[detectedFirst,missed]),null,"A separately detected adjacent line cannot bypass the safety check.");
assert.ok(art.inspect(img,korean[0],korean),"A complete reread can safely replace both lines.");
const incomplete={...korean[0],incomplete:true};
assert.equal(art.inspect(img,incomplete,[incomplete]),null);
assert.equal(art.overlay(img,incomplete,[incomplete]),null,"A partial reading cannot paint a colored rectangle over the original.");
assert.equal(art.overlay(null,korean[0],korean),null,"A publisher fallback requires verified image pixels.");
const updated=artwork.slice();artwork.fill(255);img.src="replacement.png";
assert.equal(art.inspect(img,korean[0],korean),null,"Changing the decoded image invalidates the old repair.");
// The wide middle line reaches close to the rim. Sampling the same columns above
// and below it would copy the surrounding artwork over the two shorter lines.
const ovalLines=[[263,192,74,28],[210,226,180,28],[263,260,74,28]];
const relative=([x,y,w,h])=>[x/width,y/height,w/width,h/height];
// Native OCR returns a long middle line between two shorter ones. The
// corners of its combined rectangle fall beyond the curved balloon rim.
// Slanted strokes are generated directly to avoid platform font differences.
for(const scenario of ["white","translucent","tinted","crossing","neighbor"]){
  const paper=scenario==="tinted"?[236,193,160,255]:[255,255,255,scenario==="translucent"?140:255];
  for(let y=150;y<330;y++)for(let x=165;x<435;x++){
    const distance=((x-300)/104)**2+((y-240)/64)**2;
    artwork.set(distance<1?paper:distance<1.075?[18,18,18,255]:[65,92,118,255],(y*width+x)*4);
  }
  let inkPixels=0;
  for(const [x,y,w] of ovalLines)for(let col=x+4;col<x+w-6;col+=12){
    for(let dy=0;dy<18;dy++){
      const stroke=dy%8<2?8:2; // three crossbars on an inclined stem
      const start=(y+5+dy)*width+col-Math.floor(dy/8);
      for(let dx=0;dx<stroke;dx++)artwork.set([22,22,22,255],(start+dx)*4);
      inkPixels+=stroke;
    }
  }
  if(scenario==="crossing")for(let x=183;x<430;x++){
    const y=240+Math.floor((x-300)/8);
    artwork.set([18,18,18,255],(y*width+x)*4);
  }
  for(const [lang,text] of [["en","Could we catch that ferry?"],["ja","あの船、まだ間に合う？"]]){
    const row={text,lang,box:relative([210,192,180,96]),ink:ovalLines.map(relative),confidence:.97,cropped:true};
    const rows=[row];
    if(scenario==="neighbor")rows.push({box:relative([300,230,60,30])});
    const layer=art.inspect(img,row,rows);
    if(scenario!=="white"){
      assert.equal(layer,null,lang+": reject unsafe oval repair ("+scenario+").");
      continue;
    }
    assert.ok(layer,lang+": a white oval can be repaired even with artwork in its corners.");
    const left=Math.round(layer.box[0]*width),top=Math.round(layer.box[1]*height);
    let restored=0,preserved=0;
    for(let y=0;y<layer.h;y++)for(let x=0;x<layer.w;x++){
      const original=artwork[((top+y)*width+left+x)*4],i=(y*layer.w+x)*4;
      if(original===22&&layer.rgba[i+3]===255&&layer.rgba[i+1]>=245)restored++;
      if(original===18||original===65){
        assert.equal(layer.rgba[i+3],0,"Do not mask the rounded rim or the artwork beyond it.");
        preserved++;
      }
    }
    assert.equal(restored,inkPixels,"Completely remove all three slanted lines.");
    assert.ok(preserved>100,"The fixture must exercise the non-paper corners.");
  }
  artwork.fill(255);
}
// Black lettering on a translucent-looking wash. Its curved corners and
// the changing light behind the paper make a flat fill visibly incorrect.
for(const scenario of ["green","matched","unmatched","transparent","crossing","accent","missing"]){
  const lines=[[240,194,88,24],[184,225,199,24],[221,256,128,24]];
  for(let y=150;y<330;y++)for(let x=130;x<435;x++){
    const distance=((x-285)/134)**2+((y-237)/73)**2;
    const shade=Math.round(.36*(x-286)+5*Math.sin(.11*y));
    const paper=[193+shade,225+Math.round(.7*shade),184+shade,scenario==="transparent"?140:255];
    artwork.set(distance<1?paper:distance<1.075?[18,18,18,255]:[65,92,118,255],4*(y*width+x));
  }
  const paper=artwork.slice(),ink=[];
  for(const [x,y,w] of lines)for(let col=x+4;col<x+w-6;col+=12){
    for(let dy=0;dy<18;dy++)for(let dx=-1;dx<=3;dx++){
      const p=((y+3+dy)*width+col+dx-Math.round(dy*.22))*4;
      artwork.set(dx===-1||dx===3?[124,142,111,255]:[22,22,22,255],p);ink.push(p);
    }
  }
  if(scenario==="crossing")for(let x=145;x<430;x++)mark(x,232+Math.floor((x-280)/12),1,1);
  if(scenario==="accent")for(let x=202;x<211;x++)artwork.set([218,27,73,255],(234*width+x)*4);
  if(scenario==="missing")lines.pop();
  const row={text:"Could we catch that ferry?",lang:"en",box:relative([184,194,199,86]),
    ink:lines.map(relative),confidence:.97,cropped:true};
  if(scenario==="matched"||scenario==="unmatched"){
    row.confidence=.76;
    if(scenario==="matched")row.publisherLine=0;
    // A terminal dot clipped by the native detector, including an
    // antialiased edge connected only diagonally to the preceding row.
    for(let y=271;y<=273;y++)for(let x=349;x<=351;x++){
      if(y===273&&x!==350)continue;
      const p=4*(y*width+x);
      artwork.set(y===273?[122,145,116,255]:[22,22,22,255],p);ink.push(p);
    }
  }
  const layer=art.inspect(img,row,[row]);
  if(scenario==="green"||scenario==="matched"){
    assert.ok(layer&&!layer.flat&&layer.style?.italic,"Preserve the slant on varying paper.");
    const left=Math.round(layer.box[0]*width),top=Math.round(layer.box[1]*height);
    let error=0,worst=0;
    for(const p of ink){
      const x=p/4%width,y=Math.floor(p/4/width),i=((y-top)*layer.w+x-left)*4;
      assert.equal(layer.rgba[i+3],255,"Both stem and fringe must be covered.");
      for(let c=0;c<3;c++){
        const delta=Math.abs(layer.rgba[i+c]-paper[p+c]);
        error+=delta;worst=Math.max(worst,delta);
      }
    }
    assert.ok(worst<=4&&error/(3*ink.length)<1,"Restore the changing wash under the lettering.");
    assert.equal(layer.rgba[3],0,"Do not flatten the illustrated corners.");
  }else assert.equal(layer,null,"Decline unsafe lettering over "+scenario+" art.");
  artwork.fill(255);
}
// A partial ellipsis at a cloud-shaped edge can be completed using two
// matching dots. A lone mark or a taller stroke is not sufficient evidence.
for(const scenario of ["dots","single","stem"]){
  for(let y=150;y<330;y++)for(let x=130;x<435;x++){
    if(((x-268)/66)**2+((y-235)/35)**2>=1)artwork.set([181,124,73,255],4*(y*width+x));
  }
  for(let x=235;x<313;x+=16){mark(x,228,3,18);mark(x+3,228,7,3);mark(x+3,243,7,3);}
  for(const x of scenario==="single"?[210]:[210,217,224])mark(x,242,3,4);
  if(scenario==="stem")mark(210,220,1,25);
  const box=relative([217,211,119,36]);
  const row={text:"しまった",lang:"ja",box,ink:[box],confidence:.90,cropped:true};
  const layer=art.inspect(img,row,[row]);
  if(scenario==="dots"){
    assert.ok(layer?.textFrame);
    const left=Math.round(layer.box[0]*width),top=Math.round(layer.box[1]*height);
    for(const x of [211,218,225,236,300])assert.equal(layer.rgba[4*((243-top)*layer.w+x-left)+3],255);
    assert.ok((layer.textFrame[0]+layer.textFrame[2])*width<=311,"Keep the translation off the pointed end.");
  }else assert.equal(layer,null,"Do not infer punctuation from nearby artwork.");
  artwork.fill(255);
}
// Adjacent dialogue may share white paper without a visible dividing line.
// Only skip the missing-line veto if the other detection is complete.
{
  const rows=[140,177].map(y=>{
    for(let x=240;x<365;x+=16)mark(x,y,8,21);
    const box=relative([240,y,130,21]);
    return {box,ink:[box],text:"Hurry up!",lang:"en",confidence:.95,cropped:true};
  });
  assert.equal(art.inspect(img,rows[0],[rows[0]]),null);
  assert.equal(art.inspect(img,rows[0],[rows[0],{...rows[1],incomplete:true}]),null);
  assert.ok(art.inspect(img,rows[0],rows),"A detached recognized neighbor must not block a complete line.");
  assert.equal(art.inspect(img,rows[0],[rows[0],{...rows[1],confidence:.64}]),null,
    "A lone low-confidence line must not suppress the missing-line guard.");
  artwork.fill(255);
}
{
  const rows=[140,204].map(y=>{
    for(const t of [y,y+26])for(let x=240;x<365;x+=16)mark(x,t,8,19);
    return {box:relative([240,y,130,45]),ink:[y,y+26].map(t=>relative([240,t,130,19])),
      text:"Hurry up! We are late.",lang:"en",confidence:.66,cropped:true};
  });
  assert.equal(art.inspect(img,rows[0],[rows[0]]),null);
  assert.equal(art.inspect(img,rows[0],[rows[0],{...rows[1],uncertainBox:true}]),null);
  assert.ok(art.inspect(img,rows[0],rows),"Separate multiline blocks can have clear positions despite OCR uncertainty.");
  artwork.fill(255);
}
// Light narration over coloured paper and dark type on a shaded balloon:
// only the ink should change, with the original grain under the new line.
for(const light of [true,false]){
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const grain=(x*23+y*19)%31-15;
    const paper=light?[165,138,113]:[232,232,232];
    artwork.set([...paper.map(c=>c+grain),255],(y*width+x)*4);
  }
  for(let x=260;x<570;x+=28)for(let y=150;y<214;y++){
    const start=(y*width+x)*4;
    artwork.fill(light?255:5,start,start+4*10);
    for(let i=0;i<10;i++)artwork[start+i*4+3]=255;
  }
  const box=relative([258,148,322,68]);
  const row={text:"MÁS ALLÁ…",lang:"es",box,ink:[box],confidence:.95,cropped:true,glowing:light,paddle:!light};
  const layer=art.inspect(img,row,[row]);
  assert.ok(layer,"Textured paper should accept a confident line.");
  const left=Math.round(layer.box[0]*width),top=Math.round(layer.box[1]*height);
  const values=[];
  for(let y=158;y<201;y++){
    const at=((y-top)*layer.w+263-left)*4;
    assert.equal(layer.rgba[at+3],255);
    values.push(layer.rgba[at+1]);
  }
  assert.ok(Math.max(...values)-Math.min(...values)>12,"Avoid a flat stripe across paper with visible grain.");
  assert.equal(layer.rgba[3],0);
  assert.equal(layer.flat,false);
  artwork.fill(255);
}
// A nearby sleeve has a dark fill with no outline. It should neither
// enlarge the line nor become white paper during a wide caption retry.
{
  for(let y=145;y<234;y++)for(let x=385;x<450;x++){
    artwork.set([110,70,53,255],(y*width+x)*4);
  }
  for(let x=220;x<376;x+=14)mark(x,184,6,26);
  for(let x=244;x<338;x+=14)mark(x,151,6,24);
  const box=relative([217,149,164,65]);
  const region={text:"고마워요 친구",lang:"ko",paddle:true,cropped:true,box,confidence:.92,
    ink:[relative([241,149,103,30]),relative([217,182,164,32])]};
  const layer=art.inspect(img,region,[region]);
  assert.ok(layer);
  const left=Math.round(layer.box[0]*width),top=Math.round(layer.box[1]*height);
  assert.equal(layer.rgba[((190-top)*layer.w+375-left)*4+3],255);
  for(let y=184;y<=210;y++)for(let x=385;x<Math.min(450,left+layer.w);x++){
    assert.equal(layer.rgba[((y-top)*layer.w+x-left)*4+3],0,"Never erase the sleeve.");
  }
  artwork.fill(255);
}
// The detector clips the last narrow stem and punctuation of a tinted
// caption at the start of a new strip. Check the original ink, including y=0.
{
  for(let y=0;y<40;y++)for(let x=214;x<360;x++){
    if(x%16<5)artwork.set([141,88,36,255],(y*width+x)*4);
  }
  for(let y=0;y<40;y++)for(let x=367;x<405;x++){
    if(x<370||y>=35&&x%11<5)artwork.set([141,88,36,255],(y*width+x)*4);
  }
  const box=relative([210,0,151,46]);
  const region={...korean[0],paddle:true,box,ink:[box]};
  const layer=art.inspect(img,region,[region]);
  assert.ok(layer);
  const left=Math.round(layer.box[0]*width);
  for(const [x,y] of [[225,0],[368,13],[397,37]]){
    const at=(y*layer.w+x-left)*4;
    assert.ok(x<left+layer.w);
    assert.deepEqual([...layer.rgba.slice(at,at+4)],[255,255,255,255]);
  }
  assert.equal(layer.foreground,"#8d5824");
  artwork.fill(255);
}
// The detector ends before a detached dash on white paper. A tall stem
// at the same distance is not punctuation and must stay outside the mask.
for(const dash of [true,false]){
  for(let x=208;x<344;x+=19)mark(x,120,7,54);
  mark(375,dash?145:120,15,dash?5:54);
  const box=relative([207,118,143,58]);
  const region={text:"Bueno…",lang:"es",box,ink:[box],confidence:.95,cropped:true};
  const layer=art.inspect(img,region,[region]);
  assert.ok(layer);
  const x=380-Math.round(layer.box[0]*width),y=147-Math.round(layer.box[1]*height);
  assert.equal(x<layer.w&&layer.rgba[4*(y*layer.w+x)+3]===255,dash);
  artwork.fill(255);
}
// The bottom of the last row and its full stop lie below the OCR box.
{
  for(let x=208;x<344;x+=19)mark(x,120,7,60);
  for(let x=166;x<386;x+=19)mark(x,200,7,63);
  mark(390,255,8,7);
  const box=relative([187,113,179,139]);
  const ink=[[201,113,156,73],[187,200,179,52]].map(relative);
  const region={...korean[0],paddle:true,box,ink};
  const layer=art.inspect(img,region,[region]);
  assert.ok(layer);
  const left=Math.round(layer.box[0]*width),top=Math.round(layer.box[1]*height);
  for(const [x,y] of [[169,261],[377,261],[396,259]]){
    const at=((y-top)*layer.w+x-left)*4;
    assert.deepEqual([...layer.rgba.slice(at,at+4)],[255,255,255,255]);
  }
  artwork.fill(255);
}
// A two-line caption over pale art has a pink halo outside the dark glyphs.
// Both the core and the halo must disappear without an opaque rectangular edge.
{
  for(let y=100;y<422;y++)for(let x=130;x<580;x++){
    const row=(y-148)%120;
    const stroke=x>=236&&x<462&&x%32<10&&y>=148&&y<388;
    const color=stroke&&row>=24&&row<94?[90,15,32]:
      stroke&&row>=10&&row<108?[246,208,210]:x<355?[249,248,247]:[240,231,229];
    artwork.set([...color,255],(y*width+x)*4);
  }
  const box=relative([220,148,270,240]),ink=[[220,148,270,120],[220,268,270,120]].map(relative);
  const region={...korean[0],paddle:true,box,ink};
  const layer=art.inspect(img,region,[region]);
  assert.ok(layer);
  const left=Math.round(layer.box[0]*width),top=Math.round(layer.box[1]*height);
  for(const y of [158,194,278,314]){
    const at=((y-top)*layer.w+260-left)*4;
    assert.equal(layer.rgba[at+3],255);
    assert.ok(layer.rgba[at+1]>225);
  }
  assert.equal(layer.rgba[3],0);
  artwork.fill(255);
}
// A sloping gray balloon intrudes into the top left of a padded detection.
// Check the ink itself, since a nonempty canvas alone can still leave it visible.
{
  for(let y=116;y<320;y++)for(let x=112;x<500;x++){
    const letter=x>220&&x<385&&x%20<4&&y>=194&&y<236;
    const tone=letter?0:x+y<386?42:228;
    artwork.set([tone,tone,tone,255],(y*width+x)*4);
  }
  const box=relative([200,180,200,74]);
  const region={...korean[0],paddle:true,box,ink:[box]};
  const layer=art.inspect(img,region,[region]);
  assert.ok(layer);
  for(let x=222;x<385;x+=20){
    const pos=(213-Math.round(layer.box[1]*height))*layer.w+x-Math.round(layer.box[0]*width);
    assert.ok(layer.rgba[pos*4+3]>245&&layer.rgba[pos*4]>210,"All original strokes are covered with light paper.");
  }
  artwork.fill(255);
}
for(const paper of [238,42]){
  const outside=255-paper;
  for(let y=150;y<330;y++)for(let x=165;x<435;x++){
    const inside=((x-300)/107)**2+((y-240)/73)**2<1;
    const tone=inside?paper:outside;
    artwork.set([tone,tone,tone,255],(y*width+x)*4);
  }
  for(const [x,y,w] of ovalLines)for(let col=x+4;col<x+w-6;col+=12){
    for(let row=y+5;row<y+23;row++)for(let dx=0;dx<4;dx++){
      artwork.set([outside,outside,outside,255],(row*width+col+dx)*4);
    }
  }
  const region={...korean[0],paddle:true,box:relative([210,192,180,96]),ink:ovalLines.map(relative)};
  const layer=art.inspect(img,region,[region]);
  assert.ok(layer);
  const left=Math.round(layer.box[0]*width),top=Math.round(layer.box[1]*height);
  const offset=(x,y)=>((y-top)*layer.w+x-left)*4;
  for(const [x,y] of ovalLines){
    const at=offset(x+4,y+12);
    assert.deepEqual(Array.from(layer.rgba.slice(at,at+4)),[paper,paper,paper,255]);
  }
  assert.equal(layer.rgba[offset(210,197)+3],0,"The repair stops before the curved border.");
}
// A narrow point of a jagged balloon overlaps the left edge of an OCR box.
// The right margin is clear. A real band of shading reaches both margins.
for(const paper of [245,10]){
  const ink=255-paper,shade=paper>128?210:42;
  for(let y=150;y<350;y++)for(let x=240;x<500;x++){
    const rim=x<=306&&y>=224&&y<=229;
    const glyph=x>=315&&x<=425&&x%16<5&&y>=220&&y<280;
    const tone=rim||glyph?ink:y===242?shade:paper;
    artwork.set([tone,tone,tone,255],(y*width+x)*4);
  }
  const box=relative([300,210,140,80]);
  const region={...korean[0],paddle:true,box,ink:[box]};
  const frame=art.printedSeam(env.document.createElement("canvas").getContext("2d"),width,height,region);
  assert.ok(frame,"A one-sided border sample does not block the joined balloon.");
  assert.deepEqual([...frame.paper[226-frame.top]],[paper,paper,paper]);
  assert.deepEqual([...frame.paper[242-frame.top]],[shade,shade,shade]);
  assert.ok(frame.inset[226-frame.top]>306-frame.left);
  const layer=art.inspect(img,region,[region]);
  assert.ok(layer);
  const left=Math.round(layer.box[0]*width),top=Math.round(layer.box[1]*height);
  const at=x=>((226-top)*layer.w+x-left)*4;
  assert.equal(layer.rgba[at(306)+3],0,"The rim inside the padded box remains transparent.");
  assert.deepEqual([...layer.rgba.slice(at(320),at(320)+4)],[paper,paper,paper,255],
    "The repair uses the intact side of the balloon without streaking across the lettering.");
  for(let x=307;x<368;x++)artwork.set([ink,ink,ink,255],(226*width+x)*4);
  const touching={...region};
  assert.equal(art.inspect(img,touching,[touching]),null,"A rim crossing the words prevents partial erasure.");
}
// A bright strand of rain runs through the gap between outlined letters.
for(let y=150;y<350;y++)for(let x=240;x<500;x++){
  const shade=70+Math.floor((x-240)/5);
  const dx=Math.abs(x-(x<370?320:420));
  const outlined=dx<9&&y>=216&&y<274,core=dx<6&&y>=219&&y<271;
  const tone=core||x===370?255:outlined?0:shade;
  artwork.set([tone,tone,tone,255],(y*width+x)*4);
}
const rainBox=relative([300,210,140,80]);
const caption={...korean[0],paddle:true,box:rainBox,ink:[rainBox]};
const overRain=art.inspect(img,caption,[caption]);
assert.ok(overRain);
const rainOffset=x=>((245-Math.round(overRain.box[1]*height))*overRain.w+x-Math.round(overRain.box[0]*width))*4;
assert.equal(overRain.rgba[rainOffset(320)+3],255);
assert.equal(overRain.rgba[rainOffset(328)+3],255,"The black outline is covered along with the white core.");
assert.equal(overRain.rgba[rainOffset(370)+3],0,"An unoutlined bright stroke between letters survives the repair.");
artwork.set(updated);

const sourceBlob=new Blob([artwork]);
const sheet=panels.sheet(artwork,width,height,[spot],true);
const first=spot.lines[0],offset=sheet.mapping[0];
const x0=offset.sx+first[0]-offset.x,y0=offset.sy+first[1]-offset.y;
const recognition={data:{blocks:[{paragraphs:[{lines:[{text:"스, 슬아…",confidence:95,bbox:{
  x0,y0,x1:x0+first[2],y1:y0+first[3]
}}]}]}]}};
const settings={artLanguage:"ko"};
const page={local:true,url:"https://fixture.invalid/chapter/7",lang:"en",items:[{type:"image",localImage:"balloon"}]};
let tookPortable=0,nativeCalls=0,portableReading=recognition;
const indexedDB={open(){
  const request={result:{createObjectStore(){},transaction(){
    const transaction={objectStore:()=>({get:()=>({result:undefined}),put:()=>({result:undefined})})};
    queueMicrotask(()=>transaction.oncomplete?.());return transaction;
  }}};
  queueMicrotask(()=>request.onupgradeneeded?.());queueMicrotask(()=>request.onsuccess?.());return request;
}};
const fullCanvas=()=>({getContext:()=>({
  drawImage(){},fillRect(){},getImageData:()=>({data:artwork}),
  createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),putImageData(){}
}),toDataURL:()=>"data:image/jpeg;base64,eA=="});
const scanEnv=vm.createContext({TextEncoder,URL,AbortController,crypto:globalThis.crypto||{},
  document:{baseURI:page.url,createElement:fullCanvas},
  setTimeout:(fn,ms)=>ms===45000?setTimeout(fn,ms).unref():setTimeout(fn,ms),clearTimeout,
  Image:class{complete=true;naturalWidth=width;naturalHeight=height;},
  indexedDB,FerryImports:{validKey:()=>true},FerryData:{read:async()=>[],write:async()=>{}},
  fetch:async()=>({ok:true,arrayBuffer:async()=>new ArrayBuffer(120000)}),
  Tesseract:{createWorker:async()=>({
    setParameters:async()=>{},recognize:async(_,options)=>{
      tookPortable++;
      return ["7","11"].includes(options.tessedit_pageseg_mode)?{data:{blocks:[]}}:portableReading;
    },terminate(){}
  })}
});
scanEnv.window=scanEnv;
for(const name of ["raster","panels","dialogue","hangul","linguistics"]){
  vm.runInContext(fs.readFileSync(new URL(name+".js",reader),"utf8"),scanEnv);
}
const detect=scanEnv.FerryLanguage.detect;
assert.equal(detect("Se lo di.","es"),"es");
for(const text of ["Gracias","Por favor","Te quiero"])assert.equal(detect(text,"en"),"es");
const spanish=dialog.finish([
  {...rows[0],text:"¿DÓNDE ESTÁ",group:"crop0:1"},
  {...rows[1],text:"MI HERMANA?",group:"crop0:1"}
],700,1000,detect,"en");
assert.deepEqual(Array.from(spanish,r=>[r.lang,r.text]),[["es","¿DÓNDE ESTÁ MI HERMANA?"]]);
const withoutPunctuation=dialog.finish([
  {...rows[0],text:"NO PUEDO",lang:"es",group:"crop0:2"},
  {...rows[1],text:"DECIR NADA",lang:"ca",group:"crop0:2"}
],700,1000,detect,"en");
assert.deepEqual(Array.from(withoutPunctuation,r=>[r.lang,r.text]),[["es","NO PUEDO DECIR NADA"]]);
assert.equal(dialog.spanishPanel([{text:"I have a new book.",confidence:.96}]),false);
assert.ok(dialog.sensible("UU… UUH…",.92,true));
const device={nativeOCR:true,call:async()=>{
  nativeCalls++;
  return {lines:nativeCalls===1?[{text:"왔어…?",confidence:.92,lang:"ko",box:boxes[1]}]:[]};
}};
const scanned=await scanEnv.FerryLanguage.analyze(page,()=>{},()=>true,device,settings,{localBlob:()=>sourceBlob});
assert.equal(nativeCalls,2,"A confident second line still triggers a targeted native recrop.");
assert.ok(tookPortable>0);
assert.equal(scanned.items[0].regions.length,1);
assert.equal(scanned.items[0].regions[0].text,"스, 슬아… 왔어…?");
assert.ok(!scanned.items[0].ocrReview);

const normalRows=[{text:"1?",confidence:.56,box:[.24,.14,.05,.06]},
  {text:"왜?",confidence:.98,box:[.61,.70,.08,.07]}];
const detailRows=[{text:"어?",confidence:.99,box:[.20,.13,.10,.08]},
  {text:"왜?",confidence:.86,box:[.61,.70,.08,.07]}];
for(const detailed of [false,true]){
  const passes=[];
  scanEnv.FerryPaddle={...paddle,scanner:()=>({
    async read(_,detail){passes.push(detail);return detail?detailRows:normalRows;},
    close(){}
  })};
  const recovered=await scanEnv.FerryLanguage.analyze(page,()=>{},()=>true,{},
    {...settings,ocrDetail:detailed?"detailed":"standard"},{localBlob:()=>sourceBlob});
  assert.deepEqual(passes,[detailed,!detailed]);
  assert.deepEqual(Array.from(recovered.items[0].regions,r=>r.text),["어?","왜?"]);
  assert.equal(recovered.items[0].ocrReview,false);
}
const mixedPanel={...page,title:"Chapter 7 RAW"};
const soundRow={text:"콰",box:[.06,.5,.28,.28],effect:"illustrated",graphic:{single:true},confidence:.99};
const latinLine={text:"There's no one there!",confidence:.98,box:[.28,.27,.39,.04]};
scanEnv.FerryPaddle={...paddle,scanner:()=>({
  read:async()=>[soundRow,latinLine,{...latinLine,box:soundRow.box,text:"Noise"}],close(){}
})};
const mixed=await scanEnv.FerryLanguage.analyze(mixedPanel,()=>{},()=>true,{}, {},{localBlob:()=>sourceBlob});
assert.deepEqual(Array.from(mixed.items[0].regions,r=>[r.text,r.lang]),[[latinLine.text,"en"],["콰","ko"]],
  "An isolated raw sound keeps nearby Latin dialogue and excludes overlapping guesses.");
delete scanEnv.FerryPaddle;

const missedBoth=await scanEnv.FerryLanguage.analyze(page,()=>{},()=>true,{nativeOCR:true,call:async()=>({lines:[]})},
  settings,{localBlob:()=>sourceBlob});
assert.ok(missedBoth.items[0].ocrReview,"An empty native result cannot certify a panel with unrecognized multiline lettering.");
assert.equal(missedBoth.items[0].regions[0].text,"스, 슬아…");

const retainedArtwork=artwork.slice();
portableReading={data:{blocks:[]}};
for(let i=0;i<artwork.length;i+=4)artwork.set([156,168,185,255],i);
for(let i=0;i<8;i++)mark(240+i*28,140,14,21);
const tinted=panels.spots(artwork,width,height,false,true);
assert.ok(tinted.some(spot=>spot.soft&&spot.rows===1&&spot.letters===8),"Gray-blue bubbles get a targeted OCR crop.");
const missedSingle=await scanEnv.FerryLanguage.analyze(page,()=>{},()=>true,{},
  settings,{localBlob:()=>sourceBlob});
assert.equal(missedSingle.items[0].regions.length,0);
assert.equal(missedSingle.items[0].ocrReview,true,"A strongly detected single line with no transcription needs a reread.");
for(let i=0;i<artwork.length;i+=4)artwork.set([156,168,185,255],i);
for(let i=0;i<9;i++)for(let y=0;y<35;y++)mark(240+i*21+Math.floor(y*.3),140+y,4,1);
const strokes=panels.spots(artwork,width,height,false,true);
assert.ok(strokes.some(s=>s.soft&&s.clearMargin&&s.letters>=6));
const hatching=await scanEnv.FerryLanguage.analyze(page,()=>{},()=>true,{},
  settings,{localBlob:()=>sourceBlob});
assert.equal(hatching.items[0].ocrReview,false,"Hatching with no crossbars is not evidence of missed dialogue.");
for(let i=0;i<artwork.length;i+=4)artwork.set([156,168,185,255],i);
const blank=await scanEnv.FerryLanguage.analyze(page,()=>{},()=>true,{},settings,{localBlob:()=>sourceBlob});
assert.equal(blank.items[0].ocrReview,false,"Flat gray-blue artwork does not trigger OCR review.");
artwork.set(retainedArtwork);portableReading=recognition;

const fallbackModels=[],createWorker=scanEnv.Tesseract.createWorker;
let automaticScript="ja";
scanEnv.Tesseract.createWorker=async models=>{
  const codes=models.map(model=>model.code);fallbackModels.push(codes);
  return {setParameters:async()=>{},recognize:async()=>({data:{blocks:
    automaticScript==="ja"&&codes.includes("jpn")?[{paragraphs:[{lines:[{
      text:"こんにちは",confidence:96,bbox:{x0:100,y0:25,x1:300,y1:75}
    }]}]}]:automaticScript==="zh"&&codes.includes("chi_sim")?[{paragraphs:[{lines:[{
      text:"汉字测试",confidence:96,bbox:{x0:100,y0:25,x1:300,y1:75}
    }]}]}]:[]
  }}),terminate(){}};
};
const unknownSnapshot={local:true,url:"https://fixture.invalid/unknown-chapter/",items:[
  {type:"image",localImage:"unknown-panel"}
]};
const unknownPage=scanEnv.FerryLanguage.describe(unknownSnapshot);
assert.equal(unknownPage.lang,"und");
const automaticJapanese=await scanEnv.FerryLanguage.analyze(unknownSnapshot,()=>{},()=>true,{nativeOCR:false},{},
  {page:unknownPage,localBlob:()=>sourceBlob});
assert.ok(fallbackModels.some(codes=>codes.includes("jpn")),"A browser without native OCR probes Japanese when the initial script-neutral pass finds no text.");
assert.ok(automaticJapanese.items[0].regions.some(region=>region.lang==="ja"&&region.text.includes("こんにちは")),
  "Japanese kana OCR is retained as an automatic browser-recognition result.");
automaticScript="zh";
const chineseSnapshot={...unknownSnapshot,url:"https://fixture.invalid/unknown-chapter-2/"};
const automaticChinese=await scanEnv.FerryLanguage.analyze(chineseSnapshot,()=>{},()=>true,{nativeOCR:false},{},
  {page:scanEnv.FerryLanguage.describe(chineseSnapshot),localBlob:()=>sourceBlob});
assert.ok(fallbackModels.some(codes=>codes.includes("chi_sim")),"An unclassified browser scan also probes simplified Chinese when Japanese kana is absent.");
assert.ok(automaticChinese.items[0].regions.some(region=>region.lang==="zh"&&region.text.includes("汉字测试")),
  "Chinese Han OCR is retained as an automatic browser-recognition result.");
scanEnv.Tesseract.createWorker=createWorker;

let current=true;
const cancelled=scanEnv.FerryLanguage.describe(page,settings);
const storyPage={url:"https://www.peppercarrot.com/es/webcomic/ep03_test.html",lang:"es",
  items:[{type:"image",src:"https://www.peppercarrot.com/img/nav.svg"},
    {type:"image",src:"https://www.peppercarrot.com/es_test_E03P01.jpg"},
    {type:"text",text:"Comentarios"}]};
const storyOnly=scanEnv.FerryLanguage.describe(storyPage,{scope:"auto"});
assert.equal(storyOnly.comic,true);
assert.equal(storyOnly.items.length,1);
assert.match(storyOnly.items[0].originalURL,/E03P01/);
assert.equal(scanEnv.FerryLanguage.describe(storyPage,{scope:"all"}).items.length,3);
await assert.rejects(scanEnv.FerryLanguage.analyze(page,()=>{},()=>current,
  {nativeOCR:true,call:async()=>{current=false;return {lines:[]};}},settings,
  {page:cancelled,localBlob:()=>sourceBlob}),/Paused/);
assert.equal(cancelled.items[0].width,0);
assert.equal(cancelled.items[0].height,0);
assert.equal(cancelled.items[0].ocr,"pending","A cancelled recognition run cannot publish stale state.");
console.log("Bubble grouping, fragment rejection, lettering repair, outline preservation, and atomic replacement passed.");

if(chrome){
  const scripts=["vendor/tesseract.min.js","raster.js","panels.js","dialogue.js","hangul.js","linguistics.js","effects.js","tilt.js","lettering.js"];
  const assets=new Set([...scripts,"paddle.js","paddle-worker.js","handwriting.js","vendor/ort.wasm.min.js","vendor/ort-wasm-simd.wasm",
    "vendor/pp-det.onnx","vendor/pp-ko.onnx","vendor/pp-ko.dict","vendor/worker.min.js","vendor/tesseract-core-lstm.js",
    "vendor/tesseract-core-lstm.wasm","vendor/kor.traineddata","vendor/hangul-raster.bin"]);
  const html='<meta charset="utf-8">'+scripts.map(name=>'<script src="'+name+'"></script>').join("");
  const server=createServer((req,res)=>{
    const name=new URL(req.url,"http://127.0.0.1").pathname.slice(1);
    if(!name){res.writeHead(200,{"Content-Type":"text/html; charset=utf-8"}).end(html);return;}
    if(/^korean-panel-[12]\.png$/.test(name)){
      res.writeHead(200,{"Content-Type":"image/png"}).end(fs.readFileSync(new URL("../web/fixtures/"+name,import.meta.url)));
      return;
    }
    if(!assets.has(name)){res.writeHead(404).end();return;}
    const type=name.endsWith(".wasm")?"application/wasm":name.endsWith(".js")?"text/javascript; charset=utf-8":"application/octet-stream";
    res.writeHead(200,{"Content-Type":type}).end(fs.readFileSync(new URL(name,reader)));
  });
  await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
  let browser;
  try{
    browser=await openChromium("http://127.0.0.1:"+server.address().port+"/");
    await browser.until('!!window.FerryLanguage && document.readyState==="complete"');
    await browser.evaluate(`{
      window.FerryData={read:async()=>[],write:async()=>{}};
      window.FerryImports={validKey:()=>true};
      (async()=>{
        const files=await Promise.all([1,2].map(i=>fetch("korean-panel-"+i+".png").then(r=>r.blob())));
        const bitmap=await createImageBitmap(files[0]),canvas=document.createElement("canvas");
        canvas.width=bitmap.width;canvas.height=bitmap.height;
        const ctx=canvas.getContext("2d",{willReadFrequently:true});ctx.drawImage(bitmap,0,0);bitmap.close();
        const pixels=ctx.getImageData(0,0,canvas.width,canvas.height);
        for(let y=0;y<canvas.height;y++)for(let x=0;x<canvas.width;x++){
          const i=(y*canvas.width+x)*4;
          if(Math.min(pixels.data[i],pixels.data[i+1],pixels.data[i+2])<230)continue;
          const shade=Math.max(143,203-y*.18);
          pixels.data.set([shade,shade+7,shade+17,255],i);
        }
        ctx.putImageData(pixels,0,0);
        files.push(await new Promise(resolve=>canvas.toBlob(resolve)));
        const second=await createImageBitmap(files[1]);
        const halves=[];
        for(const offset of [848,-152]){
          const strip=document.createElement("canvas");strip.width=720;strip.height=1000;
          const draw=strip.getContext("2d");draw.fillStyle="black";draw.fillRect(0,0,720,1000);
          draw.drawImage(second,0,offset);
          files.push(await new Promise(resolve=>strip.toBlob(resolve)));
          strip.naturalWidth=720;strip.naturalHeight=1000;strip.complete=true;halves.push(strip);
        }
        second.close();
        const snapshot={title:"Fixture",local:true,lang:"ko",url:location.origin+"/chapter/1",
          items:files.map((_,i)=>({type:"image",localImage:String(i)}))};
        const scanned=await FerryLanguage.analyze(snapshot,()=>{},()=>true,{}, {artLanguage:"ko"}, {
          localBlob:panel=>files[Number(panel.localImage)]
        });
        const seam=scanned.items[3].regions.find(r=>r.seam);
        if(seam)seam.translated="Hurry! The last boat is leaving soon!";
        const pieces=halves.map((img,i)=>{
          const rows=FerryLettering.panelRegions(scanned.items,i+3);
          const row=rows.find(r=>r.seam);
          return row&&FerryLettering.patch(img,row,rows)?.box;
        });
        window.fixtureResult={items:scanned.items,pieces};
      })().catch(error=>{window.fixtureResult={error:error.message};});
    }`);
    const result=await browser.until("window.fixtureResult",60000);
    assert.ok(!result.error,result.error);
    const [first,second,gradient,top,bottom]=result.items;
    assert.equal(top.regions.find(row=>row.seam)?.text.replace(/[^가-힣]/gu,""),"서둘러마지막배가곧출발한대");
    assert.equal(bottom.regions.length,0,"The second strip must not retranslate a fragment of the joined balloon.");
    assert.ok(result.pieces.every(Boolean),"Both strips receive their slice of a single translated balloon.");
    assert.equal(result.pieces[0][1]+result.pieces[0][3],1);
    assert.equal(result.pieces[1][1],0);
    assert.equal(first.ocr,"ready");
    assert.equal(first.ocrReview,false);
    assert.deepEqual(first.regions.map(region=>region.text),["스, 슬아… 왔어…?"]);
    assert.equal(second.ocr,"ready");
    assert.equal(second.ocrReview,false);
    assert.equal(second.regions.map(region=>region.text).join(" ").replace(/[^가-힣]/gu,""),"서둘러마지막배가곧출발한대");
    assert.equal(gradient.ocr,"ready");
    assert.equal(gradient.ocrReview,false);
    assert.deepEqual(gradient.regions.map(region=>region.text.replace(/[^가-힣]/gu,"")),["스슬아왔어"]);
    console.log("Chromium and bundled Korean OCR recovered both printed lines in the original and gray-blue fixture.");
    async function ferryBalloon(src){
      const img=new Image();img.src=src;await img.decode();
      const {naturalWidth:w,naturalHeight:h}=img;
      const panel=document.createElement("canvas");panel.width=w;panel.height=h;
      const ctx=panel.getContext("2d",{willReadFrequently:true});
      ctx.drawImage(img,0,0);
      const original=ctx.getImageData(0,0,w,h).data;
      const box=(x,y,width,height)=>[x/w,y/h,width/w,height/h];
      // Actual native detector padding spans the shoulders of the balloon.
      const row={text:"서둘러. 마지막 배가 곧 출발한대!",lang:"ko",paddle:true,cropped:true,confidence:.9949,
        box:box(145,123,437,117),ink:[box(145,123,437,60),box(234,181,263,59)],
        translated:"Поторопись. Говорят, последний паром скоро отходит!"};
      const layer=FerryLettering.inspect(img,row,[row]);
      if(!layer)return {failed:"no layer"};
      const [x,y]=layer.box;
      const mask=document.createElement("canvas");mask.width=layer.w;mask.height=layer.h;
      mask.getContext("2d").putImageData(new ImageData(layer.rgba,layer.w,layer.h),0,0);
      ctx.drawImage(mask,Math.round(w*x),Math.round(h*y));
      const cleaned=ctx.getImageData(0,0,w,h).data;
      const exterior=i=>original[i]===23&&original[i+1]===43&&original[i+2]===45||
        original[i]===187&&original[i+1]===214&&original[i+2]===214;
      let ink=0,residue=0,stains=0,changed=0;
      for(let v=123;v<=240;v++)for(let u=136;u<=588;u++){
        const i=4*(w*v+u);
        if(exterior(i))continue;
        if(original[i+1]<210){
          ink++;
          if(cleaned[i+1]<235)residue++;
        }
        if(Math.min(cleaned[i],cleaned[i+1],cleaned[i+2])<235)stains++;
      }
      for(const text of [row.translated,"Hurry up. They say the last ferry leaves soon!"]){
        row.translated=text;
        const patch=FerryLettering.patch(img,row,[row]);
        if(!patch)return {failed:"no patch"};
        const tile=new Image();tile.src="data:image/png;base64,"+patch.data;await tile.decode();
        ctx.drawImage(img,0,0);
        ctx.drawImage(tile,Math.round(patch.box[0]*w),Math.round(patch.box[1]*h));
        const rendered=ctx.getImageData(0,0,w,h).data;
        for(let v=0;v<360;v++)for(let u=0;u<w;u++){
          const i=4*(w*v+u);
          if(!exterior(i))continue;
          if(Math.abs(original[i+1]-rendered[i+1])>3)changed++;
        }
      }
      return {ink,residue,stains,changed,frame:layer.textFrame||layer.frame,color:layer.background};
    }
    const repaired=await browser.evaluate("("+ferryBalloon.toString()+")('korean-panel-2.png')");
    assert.ok(!repaired.failed&&repaired.ink>10000,JSON.stringify(repaired));
    assert.equal(repaired.stains+repaired.residue,0,"The erasure should restore white paper, not the surrounding blue sky.");
    assert.equal(repaired.changed,0,"Keep translated text and source cleanup inside the oval, including the website patch.");
    assert.ok(repaired.frame[2]<.68,"The entire width of the panel is not available for lettering.");
    await browser.evaluate(`void(async()=>{
      const script=document.createElement("script");script.src="paddle.js";
      await new Promise(resolve=>{script.onload=resolve;document.head.append(script);});
      const image=new Image();image.src="korean-panel-2.png";await image.decode();
      const scanner=FerryPaddle.scanner();
      const rows=await scanner.read(image,false);scanner.close();
      const regions=FerryPaddle.regions(rows||[],image.naturalWidth,image.naturalHeight);
      window.paddleResult=regions.map(r=>r.text).join(" ")||"no detections";
    })()`);
    const neural=await browser.until("window.paddleResult",45000);
    assert.match(neural.replace(/[^가-힣]/gu,""),/마지막배가곧출발한대/u);
    const joinPixels=await browser.evaluate(`Promise.all(["gray","pale","glow"].map(async kind=>{
      const sheet=document.createElement("canvas");sheet.width=240;sheet.height=160;
      const ctx=sheet.getContext("2d");
      const shade=ctx.createLinearGradient(0,0,240,0);
      const [start,end]={gray:["#aaa","#eee"],pale:["#ccc","#fff"],glow:["#000","#222"]}[kind];
      shade.addColorStop(0,start);shade.addColorStop(1,end);
      ctx.fillStyle=shade;ctx.fillRect(0,0,240,160);
      const glowing=kind==="glow";
      ctx.fillStyle=glowing?"#fff":"#111";
      for(let x=72;x<180;x+=18)ctx.fillRect(x,64,5,32);
      // Only a magenta halo extends below the cut at the first stroke.
      if(glowing){
        ctx.fillStyle=shade;ctx.fillRect(72,80,5,16);
        ctx.fillStyle="#ae248f";ctx.fillRect(72,80,5,4);
      }
      const box=[.25,58/160,.5,44/160];
      const {left,top,w,h,...style}=FerryLettering.printedSeam(ctx,240,160,{box,ink:[box]});
      const upper=80-top,seam={...style,height:h,upper,width:240,nextHeight:80};
      const pixels=[];
      for(const lower of [false,true]){
        const half=document.createElement("canvas");
        half.width=half.naturalWidth=240;half.height=half.naturalHeight=80;half.complete=true;
        const draw=half.getContext("2d");draw.drawImage(sheet,0,lower?-80:0);
        const region={text:"어?",translated:"А?",seam,glowing,
          box:[left/240,lower?0:top/80,w/240,(lower?h-upper:upper)/80]};
        if(lower)region.continued=0;
        const patch=FerryLettering.patch(half,region,[region]);
        const img=new Image();img.src="data:image/png;base64,"+patch.data;await img.decode();
        draw.clearRect(0,0,240,80);draw.drawImage(img,0,0);
        const row=lower?0:upper-1;
        pixels.push([...draw.getImageData(74-left,row,1,1).data,draw.getImageData(1,row,1,1).data[3]]);
      }
      return {kind,pixels};
    }))`);
    for(const {kind,pixels} of joinPixels){
      const [min,max]={gray:[170,215],pale:[210,235],glow:[0,38]}[kind];
      for(const [red,,,alpha,edge] of pixels){
        assert.ok(red>=min&&red<=max,"The "+kind+" background continues through both sides of the cut.");
        assert.equal(alpha,255,"The "+kind+" repair completely hides the original stroke at the seam.");
        assert.equal(edge,0,"The untouched margin of a split balloon stays transparent.");
      }
    }
    const sound=await browser.evaluate(`(async()=>{
      const panel=document.createElement("canvas");
      panel.width=panel.naturalWidth=240;panel.height=panel.naturalHeight=120;panel.complete=true;
      const ctx=panel.getContext("2d");ctx.fillStyle="#301344";ctx.fillRect(0,0,240,120);
      ctx.strokeStyle="#fff";ctx.lineWidth=4;
      for(const x of [60,100,140])ctx.strokeRect(x,40,30,40);
      const data=ctx.getImageData(0,0,240,120).data;
      // The decoder should confirm the reading at two scales before erasing ink.
      const scan=(alternate,pixels=data)=>FerryEffects.detect(pixels,240,120,async(x,y,w,h,stretch)=>({
        text:stretch===1?"허억":alternate,confidence:.99
      }));
      const disagreement=await scan("하하");
      const rows=await scan("허억");
      ctx.fillStyle="#fff";ctx.fillRect(18,42,20,36);
      const fragment=await scan("허억",ctx.getImageData(0,0,240,120).data);
      ctx.fillStyle="#301344";ctx.fillRect(18,42,20,36);
      const duplicate={box:rows[0].box,text:"오독",confidence:.89};
      const regions=FerryPaddle.regions([...rows,duplicate],240,120);
      const effect=regions[0];
      effect.translated="Ух";
      const layer=FerryLettering.inspect(panel,effect,[effect]);
      const frame=FerryLettering.effectSeam(ctx,240,120,effect);
      const {strokes,top,left,w,h}=frame;
      const upper=60-top;
      const seam={width:240,height:h,upper,nextHeight:60,strokes,nextBox:[left/240,0,w/240,(h-upper)/60]};
      const joined={...effect,seam,box:[left/240,top/60,w/240,upper/60]};
      const items=[{regions:[joined]},{width:240,height:60,regions:[]}];
      const halves=[0,1].map(i=>{
        const half=document.createElement("canvas");
        half.width=half.naturalWidth=240;half.height=half.naturalHeight=60;half.complete=true;
        half.getContext("2d").drawImage(panel,0,-i*60);
        const rows=FerryLettering.panelRegions(items,i);
        return !!FerryLettering.patch(half,rows[0],rows);
      });
      // Sample the original stroke at (60, 45) before the replacement is drawn.
      const x=60-Math.round(240*layer.frame[0]),y=45-Math.round(120*layer.frame[1]);
      const index=4*(y*layer.w+x);
      return {
        halves,disagreement:disagreement.length,fragment:fragment.length,words:regions.map(row=>row.text),
        lifted:[...layer.rgba.slice(index,index+4)],corner:layer.rgba[3],
        painted:!!FerryLettering.patch(panel,effect,[effect])
      };
    })()`);
    assert.equal(sound.disagreement,0,"An ambiguous highlight must stay intact.");
    assert.equal(sound.fragment,0,"A bright fragment of a longer line should stay with its surrounding text.");
    assert.deepEqual(sound.halves,[true,true],"One illustrated word must paint through both halves of a cut.");
    assert.deepEqual(sound.words,["허억"],"The graphic should replace the duplicate horizontal OCR row.");
    assert.deepEqual(sound.lifted,[48,19,68,255],"The old stroke should be covered with the surrounding color.");
    assert.equal(sound.corner,0,"Art outside the stroke mask should stay transparent.");
    assert.equal(sound.painted,true);
    const brush=await browser.evaluate(`(async()=>{
      const panel=document.createElement("canvas");
      panel.width=panel.naturalWidth=400;panel.height=panel.naturalHeight=240;panel.complete=true;
      const ctx=panel.getContext("2d",{willReadFrequently:true});
      function artwork(printed){
        ctx.fillStyle=printed?"#fff":"#635d79";ctx.fillRect(0,0,400,240);
        if(!printed){
          ctx.fillStyle="#fff";ctx.fillRect(0,0,400,109);
          ctx.fillStyle="#111";ctx.fillRect(0,109,400,3);
        }
        for(let i=0;i<4;i++){
          const x=150+i*21,y=80+i*4;
          ctx.fillStyle="#fff";ctx.fillRect(x-3,y-3,13,61);
          ctx.fillStyle="#050505";ctx.fillRect(x,y,7,55);
        }
        return ctx.getImageData(0,0,400,240).data;
      }
      const data=artwork(false);
      let calls=0;
      const scan=async(x,y,w,h,stretch)=>({text:stretch===1.3?"저벅":"저박",confidence:.95});
      const rows=await FerryEffects.detect(data,400,240,scan);
      const cut=FerryEffects.crossesBrush(data,400,240);
      const uncertain=await FerryEffects.detect(data,400,240,async()=>({text:"저벅",confidence:++calls===1?.93:.4}));
      const duplicate={box:rows[0].box,text:"지법",confidence:.91};
      const regions=FerryPaddle.regions([...rows,duplicate],400,240);
      const word=regions[0];
      word.translated="Топ";
      const layer=FerryLettering.inspect(panel,word,regions);
      const color=y=>{
        const x=153-Math.round(400*layer.frame[0]);
        const top=Math.round(240*layer.frame[1]);
        const i=4*((y-top)*layer.w+x);
        return [...layer.rgba.slice(i,i+4)];
      };
      const painted=!!FerryLettering.patch(panel,word,regions);
      const print=await FerryEffects.detect(artwork(true),400,240,scan);
      return {
        cut,uncertain:uncertain.length,print:print.length,words:regions.map(r=>r.text),
        slope:layer.ink[0][4],top:color(85),rule:color(110),art:color(125),corner:layer.rgba[3],painted
      };
    })()`);
    assert.equal(brush.cut,true,"A black outlined effect spanning the join needs a combined read.");
    assert.equal(brush.uncertain,0,"A single confident reading cannot authorize painting over art.");
    assert.equal(brush.print,0,"Regular black print on white paper must stay with dialogue.");
    assert.deepEqual(brush.words,["저벅"],"The confirmed footstep replaces the overlapping dialogue guess.");
    assert.ok(brush.slope>.1,"The replacement should follow the original baseline.");
    assert.deepEqual(brush.top,[255,255,255,255]);
    assert.deepEqual(brush.rule,[17,17,17,255],"Restore the panel border through the old brushstroke.");
    assert.deepEqual(brush.art,[99,93,121,255]);
    assert.equal(brush.corner,0);
    assert.equal(brush.painted,true);
    const large=await browser.evaluate(`(async()=>{
      const panel=document.createElement("canvas");
      panel.width=panel.naturalWidth=400;panel.height=panel.naturalHeight=420;panel.complete=true;
      const ctx=panel.getContext("2d",{willReadFrequently:true});
      ctx.fillStyle="#fff";ctx.fillRect(0,0,400,420);
      ctx.fillStyle="#305893";ctx.fillRect(0,245,400,175);
      ctx.strokeStyle="#131313";ctx.lineWidth=1.5;
      ctx.beginPath();ctx.ellipse(200,150,100,75,0,0,2*Math.PI);ctx.stroke();
      const pen=(x,y,w,h)=>{
        ctx.fillStyle="#fff";ctx.fillRect(x-3,y-3,w+6,h+6);
        ctx.fillStyle="#050505";ctx.fillRect(x,y,w,h);
      };
      pen(176,125,17,23);pen(203,125,19,23);pen(185,156,32,20);
      pen(32,208,89,15);pen(32,262,90,16);pen(133,194,16,150);
      pen(102,208,16,70);pen(43,313,78,15);pen(77,290,13,35);
      ctx.fillStyle="#050505";ctx.fillRect(74,313,19,15);
      const pixels=ctx.getImageData(0,0,400,420).data;
      const scan=async(x,y,w,h,pitch,angle,source)=>({text:source?"콰":"말",confidence:.99});
      const rows=await FerryEffects.detect(pixels,400,420,scan);
      const regions=FerryPaddle.regions(rows,400,420);
      const output=regions.map(row=>{
        row.translated=row.effect?"CRASH":"Слово";
        const result=FerryLettering.artwork(panel,row,regions);
        return [row.text,!!row.graphic?.single,FerryDialogue.visible(row),!!result];
      });
      const weak=await FerryEffects.detect(pixels,400,420,async(x,y,w,h,pitch,angle,source)=>({
        text:source?(pitch===1.15?"콰":"아"):(pitch===1.25?"말":"마"),confidence:.99
      }));
      return {output,weak:weak.length};
    })()`);
    assert.deepEqual(large.output,[["말",false,true,true],["콰",true,true,true]],
      "A printed syllable and the adjacent outlined effect have their own lettering layers.");
    assert.equal(large.weak,0,"Different readings at two pitches cannot authorize either replacement.");
    const cover=await browser.evaluate(`(()=>{
      const panel=document.createElement("canvas");
      panel.width=panel.naturalWidth=400;panel.height=panel.naturalHeight=220;panel.complete=true;
      const ctx=panel.getContext("2d");
      ctx.fillStyle="#63171a";ctx.fillRect(0,0,400,220);
      ctx.fillStyle="#ebc296";
      for(const [x,y] of [[149,87],[189,79]]){
        ctx.fillRect(x,y,20,4);ctx.fillRect(x,y,4,19);ctx.fillRect(x,y+15,20,4);
      }
      const box=[151/400,78/220,60/400,29/220];
      const row={text:"성 경",confidence:.95,box,ink:[box],paddle:true,cropped:true,translated:"Библия"};
      const layer=FerryLettering.inspect(panel,row,[row]);
      const painted=!!FerryLettering.artwork(panel,row,[row]);
      ctx.fillStyle="#000";ctx.fillRect(178,60,3,80);
      return {angle:layer.angle,painted,corner:layer.rgba[3],blocked:!FerryLettering.inspect(panel,row,[row])?.print};
    })()`);
    assert.ok(cover.painted&&cover.angle<-.1&&cover.blocked);
    assert.equal(cover.corner,0,"A small slanted title preserves the cover beyond the lettering.");
    const print=await browser.evaluate(`(async()=>{
      const panel=document.createElement("canvas");
      panel.width=panel.naturalWidth=400;panel.height=panel.naturalHeight=220;panel.complete=true;
      const ctx=panel.getContext("2d",{willReadFrequently:true});
      ctx.fillStyle="#a6c4d2";ctx.fillRect(0,0,400,220);
      for(let i=0;i<5;i++){
        ctx.fillStyle="#391b21";ctx.fillRect(97+31*i,93-5*i,25,41);
        ctx.fillStyle="#ff5458";ctx.fillRect(100+31*i,96-5*i,19,35);
      }
      const pixels=ctx.getImageData(0,0,400,220).data;
      const read=confidence=>FerryTilt.readPrint(panel,pixels,"es",async()=>({text:"¡PUM!",confidence}));
      const uncertain=await read(45),rows=await read(93);
      const visible=FerryDialogue.finish(rows,400,220,()=>"es","es");
      const row=visible[0];row.translated="BANG!";
      return {uncertain:uncertain.length,words:visible.map(r=>r.text),slope:row.graphic.slope,
        painted:!!FerryLettering.artwork(panel,row,visible)};
    })()`);
    assert.equal(print.uncertain,0);
    assert.deepEqual(print.words,["¡PUM!"]);
    assert.ok(print.slope<-.1);
    assert.equal(print.painted,true);
    // Measure the mask itself, not just whether a replacement canvas exists.
    // A colored decoration lies between the last stem and the OCR box edge.
    const cleanup=await browser.evaluate(`(async()=>{
      const balloons=[],impacts=[];
      for(const [lang,text] of Object.entries({en:"Why?",es:"¿Por qué?",ja:"なんで？",ko:"왜?",zh:"为什么？"})){
        const panel=document.createElement("canvas");
        panel.width=panel.naturalWidth=720;panel.height=panel.naturalHeight=460;panel.complete=true;
        const ctx=panel.getContext("2d");ctx.fillStyle="#fff";ctx.fillRect(0,0,720,460);
        ctx.strokeStyle="#131313";ctx.lineWidth=3;ctx.strokeRect(126,156,312,110);
        ctx.fillStyle="#111";for(let x=162;x<382;x+=25)ctx.fillRect(x,187,7,48);
        ctx.fillStyle="#ed3264";ctx.fillRect(377,206,16,12);
        const box=[161/720,183/460,234/720,56/460];
        const row={text,lang,box,ink:[box],confidence:.99,cropped:true,paddle:lang==="ko",
          translated:"Мне показалось, что ты уже давно забыл моё имя. Неужели я ошибаюсь?"};
        const rows=[row],layer=FerryLettering.inspect(panel,row,rows);
        const left=Math.round(layer.box[0]*720),top=Math.round(layer.box[1]*460);
        let residue=0,painted=0;
        for(let y=187;y<235;y++)for(let x=162;x<394;x++){
          const i=4*((y-top)*layer.w+x-left);
          if(x>=377&&x<393&&y>=206&&y<218&&layer.rgba[i+3])painted++;
          if((x-162)%25<7&&x<370&&layer.rgba[i+3]<255)residue++;
        }
        const original=CanvasRenderingContext2D.prototype.measureText;
        const fonts=new Set();
        CanvasRenderingContext2D.prototype.measureText=function(t){fonts.add(this.font);return original.call(this,t);};
        let output;
        try{output=FerryLettering.artwork(panel,row,rows);}
        finally{CanvasRenderingContext2D.prototype.measureText=original;}
        const px=output.canvas.getContext("2d").getImageData(377-Math.round(output.box[0]*720),
          206-Math.round(output.box[1]*460),16,12).data;
        const overlap=px.some((value,i)=>i%4===3&&value);
        // A later pass can discover text at the same position, or correct
        // a neighboring box in place. Never reuse the previous erasure then.
        rows.push({box:[.80,.43,.075,.05]});
        const clear=!!FerryLettering.inspect(panel,row,rows);
        rows[1].box[0]=.33;
        const blocked=!FerryLettering.inspect(panel,row,rows);
        balloons.push({lang,painted,residue,overlap,sizes:fonts.size,clear,blocked});
      }
      for(const rim of [3,5,7]){
        const panel=document.createElement("canvas");
        panel.width=panel.naturalWidth=400;panel.height=panel.naturalHeight=220;panel.complete=true;
        const ctx=panel.getContext("2d");ctx.fillStyle="#a6c4d2";ctx.fillRect(0,0,400,220);
        for(let i=0;i<5;i++){
          ctx.fillStyle="#391b21";ctx.fillRect(100+34*i-rim,96-5*i-rim,19+rim*2,35+rim*2);
          ctx.fillStyle="#ff5458";ctx.fillRect(100+34*i,96-5*i,19,35);
        }
        const pixels=ctx.getImageData(0,0,400,220).data;
        const rows=await FerryTilt.readPrint(panel,pixels,"es",async()=>({text:"¡PUM!",confidence:95}));
        const layer=FerryLettering.inspect(panel,rows[0],rows);
        const left=Math.round(layer.box[0]*400),top=Math.round(layer.box[1]*220);
        let residue=0;
        for(let y=0;y<220;y++)for(let x=0;x<400;x++){
          const j=4*(y*400+x);
          if(pixels[j+1]>=190)continue;
          const i=4*((y-top)*layer.w+x-left),alpha=(layer.rgba[i+3]||0)/255;
          const restored=(layer.rgba[i+1]||0)*alpha+(1-alpha)*pixels[j+1];
          if(Math.abs(restored-196)>=15)residue++;
        }
        impacts.push({rim,residue});
      }
      return {balloons,impacts};
    })()`);
    for(const result of cleanup.balloons){
      assert.equal(result.painted+result.residue,0,result.lang+" repair changes only the lettering.");
      assert.equal(result.overlap,false,"Keep translated text off the decoration.");
      assert.ok(result.sizes>0&&result.sizes<=8,"Canvas lettering uses a bounded search.");
      assert.ok(result.clear&&result.blocked,"A refined box invalidates nearby cached repairs.");
    }
    for(const {rim,residue} of cleanup.impacts)assert.equal(residue,0,"Remove all "+rim+"px outline corners.");
    console.log("Five balloon scripts preserve decoration and revalidate geometry; all three impact rims clear completely.");
    // Display captions can span a white gutter from edge to edge. Reproduce
    // OCR padding across the next panel and a short isolated word within
    // the same line without depending on an installed Korean font.
    const headline=await browser.evaluate(`(async()=>{
      const sheet=document.createElement("canvas");sheet.width=690;sheet.height=430;
      const ctx=sheet.getContext("2d",{willReadFrequently:true});
      ctx.fillStyle="#fff";ctx.fillRect(0,0,690,430);
      ctx.fillStyle="#172645";ctx.fillRect(0,224,690,206);
      ctx.fillStyle="#171717";
      for(let x=17;x<672;x+=55){
        ctx.fillRect(x,80,8,105);ctx.fillRect(x+20,80,8,105);
        ctx.fillRect(x,103,34,8);ctx.fillRect(x,154,34,8);
      }
      ctx.fillRect(615,119,69,9);
      const img=new Image();img.src=sheet.toDataURL();await img.decode();
      const main=[6/690,57/430,684/690,174/430],part=[290/690,80/430,91/690,105/430];
      const row={text:"여기서 기다려",translated:"Подожди",lang:"ko",paddle:true,cropped:true,
        confidence:.95,box:main,ink:[main]};
      const isolated={...row,text:"서",isolated:true,box:part,ink:[part]};
      const blocked=!FerryLettering.inspect(img,isolated,[isolated]);
      const span=[13/690,78/430,672/690,109/430];
      const joined=FerryLettering.printedSeam(ctx,690,430,{...row,box:span,ink:[span]});
      const layer=FerryLettering.inspect(img,row,[row]);
      if(!layer)return {blocked,missing:true};
      const mask=document.createElement("canvas");mask.width=layer.w;mask.height=layer.h;
      mask.getContext("2d").putImageData(new ImageData(layer.rgba,layer.w),0,0);
      ctx.drawImage(mask,Math.round(layer.box[0]*690),Math.round(layer.box[1]*430));
      const pixels=ctx.getImageData(0,0,690,430).data;
      let residual=0,artwork=0;
      for(let y=0;y<430;y++)for(let x=0;x<690;x++){
        const green=pixels[4*(y*690+x)+1];
        if(y<224&&green<245)residual++;
        if(y>=224&&green!==38)artwork++;
      }
      const art=document.createElement("div"),button=document.createElement("button");
      art.className="art";art.style.width="690px";button.className="overlay";
      button.textContent=row.translated;button.dataset.line=mask.dataset.inkLine="0";
      art.append(img,mask,button);document.body.append(art);
      FerryLettering.fit(button,[row]);
      const size=parseInt(button.style.fontSize);
      art.remove();
      return {blocked,residual,artwork,size,cap:layer.style?.cap,joined:joined?.mask.style};
    })()`);
    assert.ok(headline.blocked&&!headline.missing,"Never replace one isolated syllable in a full caption.");
    assert.equal(headline.artwork+headline.residual,0,"Clear the final dark stroke and preserve the adjoining panel.");
    assert.ok(headline.size>40&&headline.size<=headline.cap,"Scale large source lettering past the ordinary CSS cap.");
    assert.ok(headline.joined?.display&&headline.joined.cap>90,
      "A strip boundary must not shrink a large caption to the ordinary dialogue cap.");
    const crossing=await browser.evaluate(`(async()=>{
      const sheet=document.createElement("canvas");sheet.width=420;sheet.height=340;
      const ctx=sheet.getContext("2d",{willReadFrequently:true});
      const rect=(color,x,y,w,h)=>{ctx.fillStyle=color;ctx.fillRect(x,y,w,h);};
      rect("#fff",0,0,420,340);rect("#000",0,210,420,130);rect("#1f236d",0,214,420,126);
      for(let i=0;i<8;i++){
        const x=60+i*27,y=93+i*9;
        rect("#fff",x-3,y-3,18,84);rect("#070707",x,y,12,78);
      }
      for(const x of [272,288]){rect("#fff",x-3,226,14,14);rect("#090909",x,229,8,8);}
      const data=ctx.getImageData(0,0,420,340).data;
      const scan=text=>FerryEffects.detect(data,420,340,async()=>({text,confidence:.95}));
      const [effect]=await scan("끼이이익");
      if(!effect?.graphic?.trailingDots)return null;
      const img=new Image();img.src=sheet.toDataURL();await img.decode();
      const row={...effect,ink:[effect.box],lang:"ko",paddle:true,cropped:true,translated:"СКРИП…"};
      const layer=FerryLettering.inspect(img,row,[row]);
      const mask=document.createElement("canvas");mask.width=layer.w;mask.height=layer.h;
      mask.getContext("2d").putImageData(new ImageData(layer.rgba,layer.w),0,0);
      ctx.drawImage(mask,Math.round(layer.box[0]*420),Math.round(layer.box[1]*340));
      const clean=ctx.getImageData(0,0,420,340).data;
      let worst=0;
      for(let i=0;i<clean.length;i+=4){
        const y=Math.floor(i/(4*420));
        worst=Math.max(worst,Math.abs(clean[i+1]-(y<210?255:y<214?0:35)));
      }
      return {text:effect.text,worst,falsePositive:(await scan("사람")).length};
    })()`);
    assert.equal(crossing?.text,"끼이이익…","Keep trailing points while reading the pitched sound.");
    assert.ok(crossing.worst<=2&&!crossing.falsePositive,"Restore the dark rule behind the sound without treating prose as an effect.");
    // Narrow blue fringes on dark ink are part of the text, not colored
    // illustrations. Use known pen widths and slants, not installed fonts.
    const credit=await browser.evaluate(`(async()=>{
      const c=document.createElement("canvas");c.width=580;c.height=360;
      const ctx=c.getContext("2d");
      ctx.fillStyle="#fff";ctx.fillRect(0,0,580,360);
      ctx.fillStyle="#d47e98";ctx.font="bold 33px sans-serif";
      for(const y of [110,154,198])ctx.fillText("KIRA",360,y);
      const box=[359/580,81/360,78/580,117/360];
      const row={box,lang:"ko",text:"원작 각색 그림",confidence:.98,paddle:true,cropped:true,
        ink:[81,125,169].map(y=>[359/580,y/360,78/580,29/360]),translated:"Автор Кира"};
      const read=async()=>{
        const img=new Image();img.src=c.toDataURL();await img.decode();
        return FerryLettering.inspect(img,row,[row]);
      };
      const layer=await read();
      if(!layer?.printedColour)return {error:"credit not placed"};
      const source=ctx.getImageData(0,0,580,360).data;
      let residue=0;
      for(let y=0;y<360;y++)for(let x=0;x<580;x++){
        if(source[(y*580+x)*4+1]>239)continue;
        const col=x-Math.round(layer.box[0]*580),line=y-Math.round(layer.box[1]*360);
        if(layer.rgba[4*(line*layer.w+col)+3]!==255)residue++;
      }
      ctx.fillRect(420,178,108,24);
      const title=await read();
      return {residue,rejected:!title};
    })()`);
    assert.deepEqual(credit,{residue:0,rejected:true},"Erase all pink type on white paper or leave the entire logo untouched.");
    const styles=await browser.evaluate(`(async()=>{
      const results=[];
      for(const italic of [false,true])for(const bold of [false,true]){
        const panel=document.createElement("canvas");
        panel.width=720;panel.height=460;
        const ctx=panel.getContext("2d");
        ctx.fillStyle="#fff";ctx.fillRect(0,0,720,460);
        ctx.strokeStyle="#181818";ctx.lineWidth=2;
        ctx.beginPath();ctx.ellipse(360,230,146,56,0,0,2*Math.PI);ctx.stroke();
        for(let x=282;x<=429;x+=13)for(let y=0;y<26;y++){
          const l=x-(italic?Math.round(.22*y):0);
          ctx.fillStyle="#39334a";ctx.fillRect(l,216+y,bold?5:2,1);
          ctx.fillStyle="#3c5986";ctx.fillRect(l-1,216+y,1,1);
        }
        const img=new Image();img.src=panel.toDataURL();await img.decode();
        const box=[272/720,214/460,164/720,30/460];
        const row={text:"WAIT HERE!",lang:"en",box,ink:[box],confidence:.99,cropped:true,translated:"If we run, I think so."};
        const rows=[row],layer=FerryLettering.inspect(img,row,rows);
        const painted=[],fill=CanvasRenderingContext2D.prototype.fillText;
        CanvasRenderingContext2D.prototype.fillText=function(text,...args){
          painted.push([text,this.font,this.fillStyle]);
          return fill.call(this,text,...args);
        };
        let output;
        try{output=FerryLettering.artwork(img,row,rows);}
        finally{CanvasRenderingContext2D.prototype.fillText=fill;}
        const art=document.createElement("div"),button=document.createElement("button"),mask=document.createElement("canvas");
        button.dataset.line=mask.dataset.inkLine="0";button.textContent=row.translated;
        art.style.cssText="position:relative;width:720px";
        button.style.cssText="position:absolute;line-height:1.1";
        art.append(img,mask,button);document.body.append(art);
        FerryLettering.fit(button,rows);
        const pixels=ctx.getImageData(Math.round(layer.box[0]*720),Math.round(layer.box[1]*460),layer.w,layer.h).data;
        let residue=0;
        for(let i=0;i<pixels.length;i+=4)if(pixels[i+1]<180&&layer.rgba[i+3]!==255)residue++;
        const corner=canvas=>canvas.getContext("2d").getImageData(0,0,1,1).data[3];
        const patch=FerryLettering.patch(img,row,rows),decoded=new Image();
        decoded.src="data:image/png;base64,"+patch.data;await decoded.decode();
        ctx.clearRect(0,0,720,460);ctx.drawImage(decoded,0,0);
        const x=Math.round((layer.box[0]-patch.box[0])*720),y=Math.round((layer.box[1]-patch.box[1])*460);
        const publisher=ctx.getImageData(x,y,1,1).data[3];
        results.push({italic,bold,residue,painted,alpha:[corner(mask),corner(output.canvas),publisher,corner(panel)],
          dom:[button.style.fontStyle,button.style.fontWeight,button.style.color]});
        art.remove();
      }
      return results;
    })()`);
    for(const {italic,bold,residue,painted,dom,alpha} of styles){
      assert.equal(residue,0,"No colored fragments of the original lettering survive.");
      assert.deepEqual(alpha,[255,0,255,0],"Only verified CSS-scaled crops are opaque; PDF and outer margins stay transparent.");
      assert.deepEqual(dom,[italic?"italic":"normal",bold?"700":"400","rgb(57, 51, 74)"]);
      assert.equal(painted.map(([line])=>line).join(" "),"If we run, I think so.");
      assert.notEqual(painted.at(-1)[0],"so.","Balance a short final line inside the oval.");
      for(const [,font,color] of painted){
        assert.equal(font.includes("italic"),italic);
        assert.equal(/bold|700/.test(font),bold);
        assert.equal(color,"#39334a");
      }
    }
    // Measure a real font at the native scale of a narrow panel. Compare
    // the erasure to clean paper, independently of the new text on top.
    const narrow=await browser.evaluate(`(async()=>{
      const results=[];
      for(const shadow of [false,true]){
        const c=document.createElement("canvas");c.width=340;c.height=132;
        const ctx=c.getContext("2d",{willReadFrequently:true});
        ctx.fillStyle="#91abb9";ctx.fillRect(0,0,c.width,c.height);
        ctx.fillStyle="#fff";ctx.strokeStyle="#13131c";ctx.lineWidth=3;
        ctx.beginPath();ctx.ellipse(170,66,147,51,0,0,Math.PI*2);ctx.fill();ctx.stroke();
        const base=ctx.getImageData(0,0,340,132).data;
        ctx.font="700 31px Arial, sans-serif";ctx.textAlign="center";ctx.textBaseline="middle";
        const text="WAIT!",m=ctx.measureText(text);
        ctx.save();ctx.fillStyle="#242836";
        if(shadow){
          ctx.shadowColor="rgba(33,22,55,.52)";ctx.shadowOffsetX=2;ctx.shadowOffsetY=3;ctx.shadowBlur=2;
        }
        ctx.fillText(text,170,66);ctx.restore();
        const img=new Image();img.src=c.toDataURL();await img.decode();
        const box=[(168-m.actualBoundingBoxLeft)/340,(64-m.actualBoundingBoxAscent)/132,
          (m.actualBoundingBoxLeft+m.actualBoundingBoxRight+4)/340,(m.actualBoundingBoxAscent+m.actualBoundingBoxDescent+4)/132];
        const row={box,ink:[box],text,translated:"STOP!",lang:"en",cropped:true,confidence:.99};
        const layer=FerryLettering.inspect(img,row,[row]);
        const mask=document.createElement("canvas");mask.width=layer.w;mask.height=layer.h;
        mask.getContext("2d").putImageData(new ImageData(layer.rgba,layer.w),0,0);
        ctx.drawImage(mask,Math.round(layer.box[0]*340),Math.round(layer.box[1]*132));
        const clean=ctx.getImageData(0,0,340,132).data;
        let worst=0;
        for(let i=0;i<base.length;i++)worst=Math.max(worst,Math.abs(clean[i]-base[i]));
        const output=FerryLettering.artwork(img,row,[row]),paint=output.canvas.getContext("2d");
        results.push({shadow:paint.shadowBlur>0,px:parseFloat(paint.font.match(/[0-9.]+px/)[0]),worst});
      }
      return results;
    })()`);
    assert.deepEqual(narrow.map(row=>row.shadow),[false,true]);
    assert.ok(narrow.every(row=>row.px>19&&row.worst<18),JSON.stringify(narrow));
    const tips=await browser.evaluate(`(()=>{
      const results=[];
      for(const color of ["#171717","#555555","#000d5a","#909090"]){
        const panel=document.createElement("canvas");
        panel.width=panel.naturalWidth=720;panel.height=panel.naturalHeight=460;panel.complete=true;
        const ctx=panel.getContext("2d",{willReadFrequently:true});
        ctx.fillStyle="#fff";ctx.fillRect(0,0,720,460);
        ctx.strokeStyle=color;ctx.lineWidth=2;
        ctx.beginPath();ctx.moveTo(173,125);ctx.lineTo(244,192);ctx.lineTo(281,121);ctx.stroke();
        const original=ctx.getImageData(170,120,120,73).data;
        ctx.fillStyle="#181818";
        for(let i=0;i<8;i++)ctx.fillRect(230+i*18,193,6,30);
        const box=[224/720,183/460,154/720,53/460];
        const row={text:"ANTES",lang:"es",box,ink:[box],confidence:.99,cropped:true,translated:"Минутку!"};
        const out=FerryLettering.artwork(panel,row,[row]);
        ctx.drawImage(out.canvas,Math.round(out.box[0]*720),Math.round(out.box[1]*460));
        const changed=ctx.getImageData(170,120,120,73).data;
        let worst=0;
        for(let i=0;i<original.length;i+=4){
          if(original[i+1]<255)worst=Math.max(worst,Math.abs(original[i+1]-changed[i+1]));
        }
        results.push(worst);
      }
      return results;
    })()`);
    assert.ok(tips.every(delta=>delta<=2),"Neither the erasure nor the replacement may obscure a pointed balloon tail.");
    console.log("Colored fringes erased; slant, weight, tint and pointed speech balloon tails preserved.");
  }finally{
    await browser?.close();
    await new Promise(resolve=>server.close(resolve));
  }
}
