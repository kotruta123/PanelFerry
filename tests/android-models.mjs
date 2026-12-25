// Run against our debug APK on a test emulator, with the reader open.
// Node 20: node --experimental-websocket tests/android-models.mjs emulator-5554
// --translate additionally installs missing ML Kit packs on that emulator.
// --small tests short signs and reactions in both OCR modes, without a model mock.
// --public adds five public Pepper & Carrot images without a transcript.
import {execFileSync} from "node:child_process";
import {join} from "node:path";
import assert from "node:assert/strict";

const serial=process.argv[2];
assert.match(serial||"",/^emulator-\d+$/,"Specify an Android test emulator.");
const adbPath=process.env.ANDROID_HOME?join(process.env.ANDROID_HOME,"platform-tools",process.platform==="win32"?"adb.exe":"adb"):"adb";
const adb=(...args)=>execFileSync(adbPath,["-s",serial,...args],{encoding:"utf8",timeout:12000,windowsHide:true}).trim();
const pid=adb("shell","pidof","studio.panelferry.reader");
assert.match(pid,/^\d+$/,"Open the debug reader first.");
const port=adb("forward","tcp:0","localabstract:webview_devtools_remote_"+pid);
let socket,serialNo=0;
const samples=[
  ["ja","明日は晴れるかな","どうして？","ドキドキ"],
  ["ko","오늘은 좋은 날이야","왜?","두근두근"],
  ["zh","明天我们一起去吧","为什么？","砰砰"],
  ["en","We can go tomorrow.","Why?","BOOM!"],
  ["es","Podemos ir mañana.","¿Por qué?","¡PUM!"]
];
async function evaluate(fn,args,ms=60000){
  const id=++serialNo;
  const expression="("+fn.toString()+")(..."+JSON.stringify(args)+")";
  const result=await new Promise((ok,no)=>{
    const timer=setTimeout(()=>no(Error("Device timed out on "+fn.name)),ms);
    socket.onmessage=event=>{
      const response=JSON.parse(event.data);
      if(response.id!==id)return;
      clearTimeout(timer);
      if(response.error)no(Error(response.error.message));else ok(response.result);
    };
    socket.send(JSON.stringify({id,method:"Runtime.evaluate",params:{expression,awaitPromise:true,returnByValue:true}}));
  });
  if(result.exceptionDetails)throw Error(result.exceptionDetails.exception?.description||result.exceptionDetails.text);
  return result.result.value;
}
async function small(lang,words,ocrDetail){
  const c=document.createElement("canvas");c.width=720;c.height=460;
  const ctx=c.getContext("2d");ctx.textAlign="center";ctx.fillStyle="#a6c1ce";ctx.fillRect(0,0,c.width,c.height);
  for(const [j,text] of words.entries()){
    const x=[180,480,330][j],y=72+j*140,px=[24,17,28][j];
    ctx.fillStyle="#fff";ctx.beginPath();ctx.ellipse(x,y,121,54,0,0,2*Math.PI);ctx.fill();
    ctx.strokeStyle="#141421";ctx.lineWidth=3;ctx.stroke();
    ctx.font="bold "+px+"px sans-serif";ctx.fillStyle="#181824";ctx.fillText(text,x,y+px*.35);
  }
  const bin=await new Promise(r=>c.toBlob(r));
  const snapshot={url:"https://fixture.invalid/"+lang,lang,title:"Generated balloons "+Date.now(),comic:true,
    items:[{type:"image",src:"https://fixture.invalid/test.png"}]};
  async function read(){
    const start=performance.now();
    const doc=await FerryLanguage.analyze(snapshot,()=>{},()=>true,FerryDevice,{artLanguage:lang,ocrDetail},{localBlob:()=>bin});
    return {ms:Math.round(performance.now()-start),regions:doc.items[0].regions.map(r=>r.text)};
  }
  return {lang,ocrDetail,first:await read(),again:await read()};
}
async function scan(lang,sentence,question,sound,full){
  const c=document.createElement("canvas");c.width=840;c.height=640;
  const ctx=c.getContext("2d");ctx.textAlign="center";ctx.fillStyle="#ece7df";ctx.fillRect(0,0,840,640);
  for(const [text,x,y,px,rx] of [[sentence,420,130,54,387],[question,258,358,32,176],[sound,592,528,45,193]]){
    ctx.fillStyle="white";ctx.beginPath();ctx.ellipse(x,y,rx,86,0,0,2*Math.PI);ctx.fill();
    ctx.strokeStyle="#151515";ctx.lineWidth=3;ctx.stroke();
    ctx.fillStyle="#111";ctx.font="bold "+px+"px sans-serif";ctx.fillText(text,x,y+px*.35);
  }
  const start=performance.now();
  const native=await FerryDevice.call("vision",{script:lang,image:c.toDataURL().split(",")[1]});
  const blob=await new Promise(ok=>c.toBlob(ok));
  const doc=await FerryLanguage.analyze({url:"https://fixture.invalid/chapter/"+lang,title:"Reading test "+Date.now(),comic:true,
    lang,items:[{type:"image",src:"https://fixture.invalid/"+lang+".png"}]},()=>{},()=>true,FerryDevice,
    {artLanguage:lang,ocrDetail:"standard"},{localBlob:()=>blob});
  const rows=doc.items[0].regions;
  const started=performance.now();
  const short=await FerryDevice.translate({lang,items:[{type:"image",regions:[
    {lang,text:question,confidence:.99},{lang,text:sound,effect:"illustrated",confidence:.99}]}]},"ru","",()=>{},()=>true,()=>true,
    {engine:"device",fresh:true});
  const result={lang,native:native.lines?.map(x=>x.text)||native.error,regions:rows.map(r=>r.text),
    scanMs:Math.round(started-start),short:short.items[0].regions.map(r=>r.translated),shortMs:Math.round(performance.now()-started)};
  if(full){
    const before=performance.now();
    const edition=await FerryDevice.translate({lang,items:doc.items},"ru","",()=>{},()=>true,()=>true,
      {engine:"device",fresh:true});
    const translated=edition.items[0].regions;
    result.translationMs=Math.round(performance.now()-before);
    result.output=translated.map(r=>r.translated);
    result.engine=edition.engine;
    const img=new Image();img.src=c.toDataURL();await img.decode();
    result.paint=translated.map(row=>!!FerryLettering.artwork(img,row,translated));
  }
  return result;
}
try{
  const tabs=await (await fetch("http://127.0.0.1:"+port+"/json/list")).json();
  const reader=tabs.find(tab=>tab.url==="https://appassets.androidplatform.net/index.html");
  assert.ok(reader,"Debug reader WebView not ready.");
  socket=new WebSocket(reader.webSocketDebuggerUrl);
  await new Promise((ok,no)=>{socket.onopen=ok;socket.onerror=no;});
  // A cold launch reports the WebView URL before the bundled reader scripts
  // have been parsed. Wait for the app, not an arbitrary sleep after install.
  await evaluate(async function ready(){
    const deadline=performance.now()+30000;
    while(!window.FerryLanguage||typeof FerryDevice==="undefined"||typeof FerryLettering==="undefined"||
          typeof FerryChapters==="undefined"){
      if(performance.now()>deadline)throw Error("Reader modules failed to initialize.");
      await new Promise(ok=>setTimeout(ok,100));
    }
  },[]);
  const errors=[];
  const full=process.argv.includes("--translate");
  const normalize=text=>text.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]/gu,"");
  if(process.argv.includes("--public")){
    for(const edition of ["en","es","ja","cn","kr"]){
      const lang=({cn:"zh",kr:"ko"})[edition]||edition;
      const ep="ep03_The-secret-ingredients",site="https://www.peppercarrot.com/";
      const url=site+edition+"/webcomic/"+ep+".html";
      const src=site+"0_sources/"+ep+"/low-res/"+edition+"_Pepper-and-Carrot_by-David-Revoy_E03P02.jpg";
      const response=await fetch(src,{redirect:"error",signal:AbortSignal.timeout(20000)});
      assert.ok(response.ok&&response.headers.get("content-type")?.startsWith("image/jpeg"));
      const data=Buffer.from(await response.arrayBuffer()).toString("base64");
      const result=await evaluate(async function publisher(lang,url,src,bytes,translate){
        const blob=new Blob([Uint8Array.from(atob(bytes),a=>a.charCodeAt(0))],{type:"image/jpeg"});
        const snapshot={lang,url,title:"Image-only test "+Date.now(),comic:true,items:[{type:"image",src}]};
        const start=performance.now();
        const doc=await FerryLanguage.analyze(snapshot,()=>{},()=>true,FerryDevice,{artLanguage:lang},{localBlob:()=>blob});
        const before=performance.now(),item=doc.items[0];
        const summary={lang,status:item.ocr,scanMs:Math.round(before-start),count:item.regions.length,
          partial:item.regions.filter(r=>r.incomplete).length};
        if(lang==="zh"){
          summary.name=item.regions.some(r=>!r.incomplete&&r.text.includes("藏红花小姐"));
          summary.longLine=item.regions.some(r=>!r.incomplete&&r.text.includes("老板早晨好")&&r.text.includes("品质最好"));
        }
        if(lang==="ko"){
          summary.separate=item.regions.some(r=>r.text.includes("후추잖아")&&!r.text.includes("그래"))&&
            item.regions.some(r=>!r.incomplete&&r.text.startsWith("그래,"));
        }
        if(!translate)return summary;
        const output=await FerryDevice.translate({lang,items:doc.items},"ru","",()=>{},()=>true,()=>true,{engine:"device"});
        const rows=output.items[0].regions;
        summary.translationMs=Math.round(performance.now()-before);
        summary.russian=rows.filter(r=>/[а-яё]/iu.test(r.translated||"")).length;
        const img=new Image();img.src=URL.createObjectURL(blob);
        try{
          await img.decode();
          summary.eligible=rows.filter(r=>FerryLettering.artwork(img,r,rows)).length;
        }finally{URL.revokeObjectURL(img.src);}
        return summary;
      },[lang,url,src,data,full],270000);
      console.log("Public image",JSON.stringify(result));
      assert.equal(result.status,"ready");
      assert.ok(result.count>0);
      if(lang==="zh")assert.ok(result.name,"The second line lost its final name.");
      if(lang==="zh")assert.ok(result.longLine,"The weak multiline caption needs both confirmed readings.");
      if(lang==="ko")assert.ok(result.separate,"Do not combine the two touching balloons or drop the short reply.");
      if(full)assert.ok(result.russian>0&&result.eligible>0);
    }
  }
  if(process.argv.includes("--small")){
    const balloons={ja:["待って","何？","ドン"],ko:["잠깐","뭐야","쾅쾅"],zh:["等等","什么","砰砰"],
      en:["Wait!","Why?","BOOM!"],es:["¡Oye!","¿Yo?","¡PUM!"]};
    for(const mode of ["standard","detailed"])for(const [lang,words] of Object.entries(balloons)){
      const {first,again}=await evaluate(small,[lang,words,mode],120000);
      console.log(mode,lang,first.regions.join(" | "),first.ms+"ms",again.ms+"ms cached");
      assert.deepEqual(first.regions,again.regions);
      assert.deepEqual(first.regions.map(normalize).sort(),words.map(normalize).sort());
    }
  }
  for(const sample of samples){
    const result=await evaluate(scan,[...sample,full],full?270000:120000);
    console.log(JSON.stringify(result));
    const recognized=normalize(result.regions.join(" "));
    for(const text of sample.slice(1))if(!recognized.includes(normalize(text)))errors.push("Missing: "+text);
    if(result.short.some(text=>!/[а-яё]/iu.test(text)))errors.push("Local line in "+sample[0]);
    if(full){
      if(!result.output.every(text=>/[а-яё]/iu.test(text)))errors.push("Translation: "+sample[0]);
      if(!result.paint.every(Boolean))errors.push("Lettering: "+sample[0]);
      if(sample[0]==="ja"&&!result.output[0]?.includes("солнечно"))errors.push("Lost the forecast.");
    }
  }
  // Exercise the same downloaded packs in the opposite direction. A change of
  // script alone is not a quality check: keep a concrete noun in each result.
  if(full)for(const [to,word] of [["ja",/電車|列車/],["ko",/기차|열차/],["zh-Hans",/车/],["en",/train/i],["es",/tren/i]]){
    const result=await evaluate(async to=>{
      const doc={lang:"ru",items:[{type:"image",regions:[{lang:"ru",text:"Где мой поезд?",confidence:.97}]}]};
      const edition=await FerryDevice.translate(doc,to,"",()=>{},()=>true,()=>true,{engine:"device",fresh:true});
      return {to,output:edition.items[0].regions[0].translated,engine:edition.engine};
    },[to],220000);
    console.log(JSON.stringify(result));
    if(!word.test(result.output)||!/[?？]/u.test(result.output))errors.push("Reverse translation: "+to);
  }
  if(full){
    // Real ML Kit packs on a test emulator, with a controlled online reply.
    // Keep the network blocked at the provider boundary. Never touch an account.
    const checks=await evaluate(async()=>{
      const session=new AbortController(),saved=FerryAccount.aiSession;
      const original=FerryHorde.translate,cloud=FerryCloudAI.translate,available=FerryCloudAI.available;
      const result=[];
      const page={lang:"en",comic:true,items:[{type:"image",regions:[
        {lang:"en",text:"The train leaves tomorrow.",confidence:1}
      ]}]};
      const run=options=>FerryDevice.translate(page,"ru","",()=>{},()=>false,()=>true,{fresh:true,...options});
      try{
        FerryAccount.aiSession=async()=>session.signal;
        FerryCloudAI.available=()=>true;
        for(const engine of ["horde","ai"]){
          const start=performance.now();
          let preview,resolve;
          const delayed=new Promise(done=>resolve=done);
          const timer=setTimeout(()=>resolve({texts:["Поезд уходит завтра."]}),12000);
          FerryHorde.translate=FerryCloudAI.translate=()=>delayed;
          const edition=await run({engine,finishOffline:true,preview:items=>{
            const r=items[0].regions[0];
            if(r.translationProvider!=="On-device preview")return;
            preview={text:r.translated,ms:Math.round(performance.now()-start)};
            resolve({texts:["Поезд уходит завтра."]});
          }});
          clearTimeout(timer);
          const row=edition.items[0].regions[0];
          result.push({engine,preview,text:row.translated,provider:row.translationProvider});
        }
        page.items[0].regions[0].text="The train leaves tomorrow. Take your ticket.";
        const checked=await run({engine:"device",localMode:"checked"});
        result.push({engine:"checked",text:checked.items[0].regions[0].translated});
        const adaptive=await run({engine:"device",localMode:"adaptive"});
        result.push({engine:"adaptive",text:adaptive.items[0].regions[0].translated});
        return result;
      }finally{
        FerryAccount.aiSession=saved;FerryHorde.translate=original;
        FerryCloudAI.translate=cloud;FerryCloudAI.available=available;
      }
    },[],60000);
    console.log("Installed models and simulated online replies",JSON.stringify(checks));
    for(const entry of checks.slice(0,2)){
      assert.match(entry.preview?.text||"",/поезд/iu);
      assert.equal(entry.text,"Поезд уходит завтра.");
      assert.equal(entry.provider,entry.engine==="ai"?"Context AI":"AI Horde");
    }
    assert.match(checks[2].text,/поезд/iu);
    assert.match(checks[2].text,/билет/iu);
    assert.match(checks[3].text,/поезд/iu);
    assert.match(checks[3].text,/билет/iu);
  }
  assert.deepEqual(errors,[]);
}finally{
  socket?.close();adb("forward","--remove","tcp:"+port);
}
