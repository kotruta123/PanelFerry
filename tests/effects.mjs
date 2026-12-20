import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
import {chrome,openChromium} from "./chromium.mjs";
import {fixtureServer} from "./fixture-server.mjs";

// Keep the detector's actual pixel masks and vote logic. Only the neural
// line readings are supplied by the test. The browser suite tests painting.
class Silhouette {
  constructor(width,height){this.width=width;this.height=height;}
  getContext(){return this;}
  createImageData(w,h){return {data:new Uint8ClampedArray(4*w*h)};}
  putImageData({data}){this.pixels=data;}
}
const context=vm.createContext({
  OffscreenCanvas:Silhouette,
  FerryLanguage:{detect:(text,hint)=>hint},
  FerryData:{read:async(_,keys)=>{assert.equal(keys.length,0);return [];}},
  FerryAccount:{aiSession:async()=>new AbortController().signal},
  FerryCloudAI:{available:()=>true}
});
context.window=context;
for(const name of ["model-data","effects","dialogue","horde","device"]){
  vm.runInContext(readFileSync(new URL("../reader/"+name+".js",import.meta.url),"utf8"),context);
}
const {FerryEffects:effects,FerryHorde:horde,FerryDialogue:dialogue}=vm.runInContext(
  "({FerryEffects,FerryHorde,FerryDialogue})",context);
const sound=(source,target)=>horde.soundEffect(source,target,true);
const targetTags=vm.runInContext("Object.keys(FerryTargets)",context);
const families=("PUM バン BOOM WHAM CRASH CLANG ゴン THUD 嘭 啪 툭 コンコン カチッ SPLASH WHOOSH SWISH ドキ ドキドキ "+
  "THROB RUSTLE DRIP ザー RUMBLE BZZZ CREAK DINGDONG BEEP CLENCH TWITCH FLINCH UGH SIGH GASP GULP GLUG BLUB "+
  "PLOP SPLOP BLERGH MMM SNIFF チュッ STEP SHIVER ACHOO COUGH HICCUP GRRR MEOW WOOF CHIRP CRUNCH CRACK SLAM "+
  "BOING キラッ チリン ZZZ パチパチ").split(" ");
assert.equal(targetTags.length,20);
assert.equal(families.length,59);
for(const lang of targetTags){
  const script=({ja:/[\p{Script=Katakana}\p{Script=Hiragana}]/u,ko:/\p{Script=Hangul}/u,zh:/\p{Script=Han}/u,
    ar:/\p{Script=Arabic}/u,hi:/\p{Script=Devanagari}/u,th:/\p{Script=Thai}/u,ru:/\p{Script=Cyrillic}/u,
    uk:/\p{Script=Cyrillic}/u})[lang.split("-")[0]]||/\p{Script=Latin}/u;
  for(const word of families)assert.match(sound(word,lang),script,word+" → "+lang);
}
for(const [word,target,expected] of [
  ["SFX: click","de","Klick"],["[SFX: CLENCH]","fr","Serre"],["**Tap**","pl","Puk"],
  ["MEOW","vi","Meo"],["ワンワン","es","Guau-guau"],["멍멍","en","Woof woof"],["汪汪","ru","Гав-гав"],
  ["咳咳","ko","콜록콜록"],["¡ACHÍS!","ja","ハクション！"],["ニャーー","zh-Hant","喵"],
  ["¡PUM!","hi","धड़ाम!"],["SPLASH","th","ตูม!"],["ドキドキ","ar","دق دق"],
  ["Platsch!","es","¡CHOF!"],["म्याऊँ","ko","야옹"],["مياو","en","Meow"],
  ["Tchibum!","ru","Плеск!"],["كح","en","Cough"],["SFX: Vút","ja","ヒュッ"],
  ["反応","ru",undefined],["*tap the door*","uk",undefined],["SFX: A","pl",undefined]
])assert.equal(sound(word,target),expected,word+" → "+target);
assert.equal(effects.isSound("¡CRAC!"),true);
assert.equal(sound("¡CRAC!","ru"),"Треск!");
for(const word of ["GUAU","COF","CRACK","CRAC","¡Crac!","CRAC!","SNAP","SPARKLE","멍","ワン","咳","TAP","HIC","MIA","Serre","Grito","Clic"])
  assert.equal(effects.isSound(word),false,"Unmarked ambiguous word: "+word);
console.log(families.length*targetTags.length+" effect/target pairs have the expected script, including repeated beats and explicit sound labels.");

// Use the reader's actual target tags, including both written Chinese forms.
const splash={en:"Splash!",ru:"Плеск!",es:"¡CHOF!",ja:"バシャッ",ko:"첨벙",
  "zh-Hans":"哗啦！","zh-Hant":"嘩啦！",ro:"Pleosc!"};
for(const source of ["SPLASH","CHOF","バシャッ","첨벙","哗啦","嘩啦"]){
  assert.ok(effects.isSound(source));
  for(const [target,expected] of Object.entries(splash)){
    assert.equal(sound(source,target),expected,source+" → "+target);
  }
}
for(const [source,target,expected] of [
  ["ﾊﾞｼｬｯ！","ru","Плеск!"],["ド キ　ド キ","ko","두근두근"],["ドーーン！","es","¡PUM!"],
  ["촤아악","ja","バシャッ"],["咔噠","es","Clic"],["扑通扑通","en","Thump thump"],
  ["TOC TOC","ru","Тук-тук"],["TAP-TAP-TAP-TAP","en","Tap tap tap tap"],
  ["¡PUM! ¡PUM!","ja","ドンドン！"],["砰！砰！砰！","es","¡PUM-PUM-PUM!"],
  ["WHOOOOSH","zh","嗖"],["쾅","en","BAM!"],["TWITCH","zh-Hant","抽動"],
  ["꿀꺽","ja","ゴクッ"],["SPLASH","it","Splash!"],["SPLASH","und",undefined],["¡PUM!","es","¡PUM!"],
  ["안","en",undefined],["THROB in my arm","ru",undefined],["CLENCH?","ru",undefined]
])assert.equal(sound(source,target),expected,source+" → "+target);

// Tiny, mixed-language lettering. Keep the number of beats, distinguish
// swallowing from bubbling, and use target-language punctuation.
const tags=["en","es","ru","ja","ko","zh-Hans","zh-Hant"];
const tiny=[
  ["Glu Glu Glu","Glug glug glug","Glu-glu-glu","Буль-буль-буль","ゴクゴクゴク","꼴깍꼴깍꼴깍","咕噜咕噜咕噜","咕嚕咕嚕咕嚕"],
  ["Gulp Gulp","Gulp gulp","Glup-glup","Глоть-глоть","ゴクゴク","꿀꺽꿀꺽","咕咚咕咚","咕咚咕咚"],
  ["Blergh!","Blergh!","¡Puaj!","Буэ!","オエッ！","우웩!","呕！","嘔！"],
  ["SSSPlop","Sssplop","Chof","Шлёп","ベチャッ","철퍽","啪叽","啪嘰"],
  ["Mmm","Mmm","Mmm","М-м-м","んー","음","嗯","嗯"],
  ["toc","Tap","Toc","Тук","トン","툭","嗒","嗒"],
  ["Blub Blub","Blub blub","Blup-blup","Буль-буль","ブクブク","뽀글뽀글","咕嘟咕嘟","咕嘟咕嘟"],
  ["plof plof plof","Plop plop plop","Plof-plof-plof","Плюх-плюх-плюх","ポチャンポチャンポチャン","퐁당퐁당퐁당","噗通噗通噗通","噗通噗通噗通"]
];
for(const [source,...expected] of tiny){
  assert.ok(effects.isSound(source),source);
  assert.deepEqual(tags.map(target=>sound(source,target)),expected,source);
}
for(const [source,target,expected] of [
  ["¡Puaaaj!","en","Blergh!"],["BLEERRGH!","ru","Буэ!"],["Ssssplop…","ru","Шлёп…"],
  ["Mmmm…","ru","М-м-м…"],["Mmm mmm","es","Mmm-mmm"],["To C","ru",undefined],
  ["¡Plof! ¡plof! ¡plof!","en","Plop plop plop!"],["glu, glu glu","ja","ゴクゴクゴク"],
  ["glup… glup…","ko","꿀꺽꿀꺽…"],["ゴクゴクゴク","es","Glu-glu-glu"],
  ["뽀글뽀글","en","Blub blub"],["噗通、噗通","ru","Плюх-плюх"],["咕嚕咕嚕","en","Glug glug"]
])assert.equal(sound(source,target),expected,source);
for(const text of ["¡Sí!","¿No?","GO!","A","TAP","Click!","안","쏴","아","왜?","何","え？","好","嗯","TO ME","the bang","Glup?",
  "TOC","GLU","mm","¿Mmm?","음","嗯嗯","Mmm, I think so.","toc la puerta","I gulp","plof y plof","blub glub","G lu"]){
  assert.equal(effects.isSound(text),false,text+" must not be forced into the sound dictionary.");
  assert.equal(dialogue.isEffect({text,confidence:.99}),false);
}
assert.equal(dialogue.isEffect({text:"砰",confidence:.43}),false);
for(const [text,output] of [["砰砰","БАХ-БАХ!"],["砰。砰！","БАХ-БАХ!"],["쾅쾅","БАХ-БАХ!"],
  ["쿵쿵","БУМ-БУМ!"],["쿵 · 쿵 · 쿵!","БУМ-БУМ-БУМ!"],["ドキドキ","Тук-тук"],
  ["咚、咚","Тук-тук"],["두근 두근","Тук-тук"]]){
  assert.ok(effects.isRepeatedSound(text),text);
  assert.equal(sound(text,"ru"),output,text);
  assert.ok(dialogue.isEffect({text,confidence:.73,cropped:true}),text);
  assert.equal(dialogue.isEffect({text,confidence:.73,cropped:false}),false);
  assert.equal(dialogue.isEffect({text,confidence:.47,cropped:true}),false);
}
for(const text of ["광광","콩콩","쿵콩","쾅광","톡딱","砰咚","等等","嗯嗯","咔什","砰砰？","砰砰地响"]){
  assert.equal(effects.isRepeatedSound(text),false,text+" must not be inferred from similar-looking lettering");
  assert.equal(dialogue.isEffect({text,confidence:.76,cropped:true}),false);
}
assert.equal(sound("TAP","es"),"Toc","An actual drawn effect can use an ambiguous verb.");
for(const [effect,expected] of [["끼이이익..","Скрип…"],["쓰으윽","Шурх"],["쓰윽","Шурх"],["쿨-","Хр-р…"],
  ["드르렁-","Хр-р…"],["뻐억","Бах!"],["뻐어억!","Бах!"],["철컹","Лязг!"],["으윽, 으으윽…!","Ух-ух…!"]]){
  assert.ok(effects.isSound(effect),effect);
  assert.equal(sound(effect,"ru"),expected);
  for(const lang of targetTags)assert.ok(sound(effect,lang),effect+" → "+lang);
}
assert.ok(Object.isFrozen(effects.hangulWords()));
assert.equal(dialogue.isEffect({text:"움움웁!",cropped:true,confidence:.69}),true);
assert.equal(dialogue.isEffect({text:"움움웁!",confidence:.69}),false);
for(const word of ["쿨","꾸","턱"]){
  assert.ok(!effects.hangulWords().includes(word));
  assert.ok(effects.hangulWords(true).includes(word));
  assert.equal(effects.isSound(word),false);
}
for(const [input,ru] of [["쿠울","Хр-р…"],["읍!?","М-мф!?"],["으읍!?","М-мф!?"],["커억!!","Кх!!"],
  ["움움웁!","М-мф!"],["MMPH!","М-мф!"],["¡Mmmf!","М-мф!"],["むぐっ！","М-мф!"],["唔唔！","М-мф!"]]){
  assert.ok(effects.isSound(input),input);
  assert.equal(sound(input,"ru"),ru);
  for(const lang of targetTags)assert.ok(sound(input,lang),input+" → "+lang);
}
for(const text of ["읍","욱","읍 사무소","으읍 그래","Mmph, okay","으윽, 무슨 일이야?","쿨하게","철컹 소리","끼이이익?","쓰윽 웃었다","그걸로 내 죄를","합격♥"])
  assert.ok(!effects.isSound(text),text);

// A mixed-language scanlation: the site's hint is not necessarily the
// language of the sound. All models should skip requests for known effects.
const mixed=["THROB","¡UGH…!","CLENCH","TWITCH","하아","움찔","砰","ドキドキ","¡CHOF!",...tiny.map(row=>row[0])];
const hints=mixed.map((text,i)=>({text,box:[.2,.03+i*.055,.3,.028],lang:"es",confidence:.98}));
const regions=dialogue.finish(hints,800,1250,()=>"es","es");
assert.deepEqual(Array.from(regions,r=>r.text),mixed);
assert.ok(regions.every(dialogue.isEffect));
for(const engine of ["portable","device","horde","ai"]){
  const doc=await context.FerryDevice.translate({lang:"es",items:[{type:"image",regions:[
    ...regions,{...regions[0],edited:true,translated:"Manual"}
  ]}]},"ru","",()=>{},()=>assert.fail("Unexpected model download"),()=>true,{engine});
  const result=doc.items[0].regions;
  assert.deepEqual(Array.from(result,r=>r.translated),
    ["Тук","Ух…!","Сжать","Дёрг","Эх","Вздрог","БАХ!","Тук-тук","Плеск!",...tiny.map(row=>row[3]),"Manual"]);
  assert.ok(result.slice(0,-1).every(row=>row.translationProvider==="Translation memory"&&!row.translationIssue));
}
let sessionChecks=0,cacheReads=0;
context.FerryAccount.aiSession=async()=>{sessionChecks++;return new AbortController().signal;};
context.FerryData.read=async()=>{cacheReads++;return [];};
const allEffects={lang:"en",items:[{type:"image",regions:families.map(text=>({text,lang:"en",effect:"illustrated"}))}]};
let rendered=0;
for(const options of [{engine:"portable"},{engine:"device"},{engine:"device",contextAI:true},{engine:"horde"},{engine:"ai"}]){
  for(const lang of targetTags){
    const doc=await context.FerryDevice.translate(allEffects,lang,"",()=>{},()=>assert.fail("Unexpected download"),
      ()=>true,options);
    const output=doc.items[0].regions;
    assert.ok(output.every(row=>row.translationProvider==="Translation memory"&&!row.translationIssue));
    assert.deepEqual(Array.from(output,row=>row.translated),families.map(text=>sound(text,lang)));
    rendered+=output.length;
  }
}
assert.equal(sessionChecks,0);
assert.equal(cacheReads,0);
console.log(rendered+" illustrated effects across five translation modes: no session refresh, cache read or model call.");

// Small, isolated black strokes with a white outline on grey artwork. A
// matching full-page detection and two silhouette votes are all required.
const width=600,height=240,pixels=new Uint8ClampedArray(width*height*4);
function rectangle(x,y,w,h,tone){
  for(let row=y;row<y+h;row++)for(let col=x;col<x+w;col++){
    pixels.set([tone,tone,tone,255],4*(row*width+col));
  }
}
rectangle(0,0,width,height,108);
for(let col=200;col<=256;col+=14){
  rectangle(col-3,77,11,33,255);
  rectangle(col,80,5,27,5);
}
const box=[200/width,80/height,61/width,27/height];
async function scan(text,second=text,confidence=.97,rect=box){
  let calls=0;
  const rows=await effects.detect(pixels,width,height,async(x,y,w,h,pitch,angle,crop)=>{
    assert.ok(crop.pixels.includes(0)&&crop.pixels.includes(255));
    return {text:++calls===1?text:second,confidence:.99};
  },[{text,confidence,box:rect}]);
  return {rows,calls};
}
for(const text of ["THROB","¡PUM!","砰","ドキ","움찔","Mmm","toc","Blergh!"]){
  const {rows,calls}=await scan(text);
  assert.equal(calls,2,text);
  assert.equal(rows.length,1,text);
  assert.equal(rows[0].text,text);
  assert.equal(rows[0].effect,"illustrated");
  assert.equal(rows[0].graphic.count,5*5*27);
  assert.deepEqual(Array.from(rows[0].box),box);
}
assert.equal((await scan("THROB","TWITCH")).rows.length,0);
assert.equal((await scan("안")).calls,0);
assert.equal((await scan("THROB","THROB",.4)).calls,0);
assert.equal((await scan("THROB","THROB",.97,[.62,.75,.2,.2])).calls,0);
console.log("Multilingual sound lookup, local resolution across four engines, and guarded small-stroke recovery passed.");

if(chrome){
  const fixture=await fixtureServer();
  let browser;
  try{
    browser=await openChromium(fixture.url);
    await browser.until('!!window.FerryLanguage && document.readyState==="complete"');
    const tilted=async()=>{
      const results=[];
      for(const light of [false,true]){
        const art=document.createElement("canvas");
        const w=art.width=art.naturalWidth=720,h=art.height=art.naturalHeight=460;
        art.complete=true;
        const ctx=art.getContext("2d",{willReadFrequently:true});
        ctx.fillStyle=light?"#562438":"#f6f6f6";
        ctx.fillRect(0,0,w,h);
        const noInk=await FerryEffects.readPrint(ctx.getImageData(0,0,w,h).data,w,h,()=>{throw Error("No ink");});
        ctx.save();ctx.translate(w/2,h/2);ctx.rotate(light?-.58:.42);
        ctx.fillStyle=light?"#fff":"#080808";
        for(let i=0;i<6;i++)ctx.fillRect(-95+i*34,-32,10,64);
        ctx.restore();
        const pixels=ctx.getImageData(0,0,w,h).data;
        let calls=0;
        const guess=async(crop,mode)=>{
          if(crop.width<=crop.height||!["7","13"].includes(mode))throw Error("Expected deskewed word");
          return {text:++calls===1?"THROB":"TWITCH",confidence:96};
        };
        const disagree=await FerryEffects.readPrint(pixels,w,h,async()=>({text:++calls===1?"CLENCH":"Unknown",confidence:96}));
        calls=0;
        const labels=await FerryEffects.readPrint(pixels,w,h,guess);
        const row=labels[0];
        if(!row)throw Error("Missing "+(light?"bright":"dark")+" slanted label");
        row.translated="Дёрг";
        const output=FerryLettering.artwork(art,row,labels);
        const corner=output?.canvas.getContext("2d").getImageData(0,0,1,1).data[3];
        results.push([noInk.length,disagree.length,calls,row.text,row.graphic.kind,Math.sign(row.graphic.angle),corner]);
      }
      return results;
    };
    const results=await browser.evaluate("("+tilted+")()");
    assert.deepEqual(results,[[0,0,3,"TWITCH","shadow",1,0],[0,0,3,"TWITCH","mist",-1,0]]);
    // A light stroke reaches into a neighboring heading and crosses a
    // panel rule. Both must survive the repair, including at the join.
    const crossing=await browser.evaluate(`(()=>{
      const art=document.createElement("canvas");
      const w=art.width=art.naturalWidth=400,h=art.height=art.naturalHeight=350;
      art.complete=true;
      const ctx=art.getContext("2d",{willReadFrequently:true});
      ctx.fillStyle="#666";ctx.fillRect(0,0,w,h);
      ctx.fillStyle="#dd2233";ctx.fillRect(0,95,w,44);
      ctx.fillStyle="#111";ctx.fillRect(0,146,w,2);
      ctx.fillStyle="#eee";
      for(const x of [165,201,237])ctx.fillRect(x,135,8,110);
      const box=[165/w,135/h,80/w,110/h];
      const row={text:"움찔",lang:"ko",effect:"illustrated",confidence:.98,cropped:true,box,ink:[box],
        graphic:{kind:"mist",angle:.24,width:w,count:8*110*3,seeds:[[4,10],[40,10],[76,10]],span:[80,110]}};
      const layer=FerryLettering.inspect(art,row,[row]);
      const read=(x,y)=>{
        const i=4*((y-Math.round(layer.box[1]*h))*layer.w+x-Math.round(layer.box[0]*w));
        return [layer.rgba[i+1],layer.rgba[i+3]];
      };
      return {heading:read(164,136),rule:read(170,146),ink:read(170,202)};
    })()`);
    assert.equal(crossing.heading[1],0,"Leave the adjacent heading transparent.");
    assert.deepEqual(crossing.rule,[17,255],"Continue the frame through the erased stroke.");
    assert.deepEqual(crossing.ink,[102,255],"Restore neutral paper behind the stroke.");
    console.log("Both lettering polarities deskew correctly; conflicting votes and unmarked pixels stay untouched.");
  }finally{await browser?.close();await fixture.close();}
}
