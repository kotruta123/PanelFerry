// Confirm that Android foreground work keeps a chapter moving while the
// reader Activity is backgrounded. The optional --real pass uses the actual
// on-device scanner and translator with fresh, generated panels.
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {join} from "node:path";

const serial=process.argv[2];
assert.match(serial||"",/^emulator-\d+$/,"Specify an Android test emulator.");
const adbPath=process.env.ANDROID_HOME?join(process.env.ANDROID_HOME,"platform-tools",process.platform==="win32"?"adb.exe":"adb"):"adb";
const adb=(...args)=>execFileSync(adbPath,["-s",serial,...args],{encoding:"utf8",timeout:20000,windowsHide:true}).trim();
let pid,screenOff=false;
// Clear a previous test's stopped or foreground service so dumpsys below
// cannot mistake an old run for this one.
adb("shell","am","force-stop","studio.panelferry.reader");
adb("shell","am","start","-W","-n","studio.panelferry.reader/.ReaderActivity");
const launchDeadline=Date.now()+30000;
while(Date.now()<launchDeadline){
  try{pid=adb("shell","pidof","studio.panelferry.reader");if(pid)break;}catch{}
  await new Promise(resolve=>setTimeout(resolve,300));
}
assert.match(pid||"",/^\d+$/,"Open the debug reader first.");
const port=adb("forward","tcp:0","localabstract:webview_devtools_remote_"+pid);
let socket,serialNo=0;
async function evaluate(expression,timeout=20000){
  const id=++serialNo;
  return await new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(Error("Android lifecycle evaluation timed out: "+expression.slice(0,140))),timeout);
    const onMessage=event=>{
      const response=JSON.parse(event.data);
      if(response.id!==id)return;
      clearTimeout(timer);socket.removeEventListener("message",onMessage);
      if(response.error)reject(Error(response.error.message));
      else if(response.result?.exceptionDetails)reject(Error(response.result.exceptionDetails.exception?.description||response.result.exceptionDetails.text));
      else resolve(response.result?.result?.value);
    };
    socket.addEventListener("message",onMessage);
    socket.send(JSON.stringify({id,method:"Runtime.evaluate",params:{expression,awaitPromise:true,returnByValue:true}}));
  });
}
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
try{
  let reader;
  for(let deadline=Date.now()+30000;Date.now()<deadline&&!reader;){
    try{
      const tabs=await (await fetch(`http://127.0.0.1:${port}/json/list`,{signal:AbortSignal.timeout(2000)})).json();
      reader=tabs.find(tab=>tab.url==="https://appassets.androidplatform.net/index.html");
    }catch{}
    if(!reader)await sleep(250);
  }
  assert.ok(reader,"Debug reader WebView not ready.");
  const socketUrl=reader.webSocketDebuggerUrl.replace(/^ws:\/\/[^/]+/,`ws://127.0.0.1:${port}`);
  socket=new WebSocket(socketUrl);
  await new Promise((resolve,reject)=>{socket.onopen=resolve;socket.onerror=reject;});
  const readerDeadline=Date.now()+30000;
  while(Date.now()<readerDeadline){
    const ready=await evaluate("!!window.FerryLanguage&&typeof FerryDevice!==\"undefined\"&&typeof FerryFlow!==\"undefined\"");
    if(ready)break;
    await sleep(300);
  }
  assert.equal(await evaluate("!!window.FerryLanguage&&typeof FerryDevice!==\"undefined\"&&typeof FerryFlow!==\"undefined\""),true,"Reader modules did not finish loading.");
  await evaluate(`(async()=>{
    globalThis.__androidBackgroundOriginals={
      describe:FerryLanguage.describe,analyze:FerryLanguage.analyze,
      translate:FerryDevice.translate,read:FerryData.read,write:FerryData.write
    };
    const token="android-background-smoke-"+Date.now();
    FerryLanguage.describe=()=>({url:"https://fixture.invalid/background",title:"",id:token,recognition:990,
      comic:true,lang:"en",languages:["en"],artLanguages:[],items:[{type:"image",ocr:"pending",regions:[],hint:"en"}]});
    FerryLanguage.analyze=async(snapshot,progress,active,device,options,hooks)=>{
      await new Promise(resolve=>globalThis.__androidBackgroundOcr=()=>{
        if(active()){
          const item=hooks.page.items[0];item.ocr="ready";item.regions=[{text:"background check",lang:"en",box:[.2,.2,.5,.2]}];hooks.ready(0);
        }
        resolve();
      });
    };
    FerryDevice.translate=async subset=>{
      globalThis.__androidBackgroundCalls=(globalThis.__androidBackgroundCalls||0)+1;
      (globalThis.__androidBackgroundInputs||=[]).push({title:subset.title,items:subset.items.map(item=>({regions:item.regions?.map(row=>row.text),outputTarget:item.outputTarget}))});
      if(globalThis.__androidBackgroundCalls===1)return {engine:"Original where translation is unavailable",
        items:subset.items.map(it=>({...it,regions:it.regions.map(r=>({...r,translationIssue:"Network timed out."}))}))};
      await new Promise(resolve=>globalThis.__androidBackgroundTranslated=resolve);
      globalThis.__androidBackgroundTranslatedDone=true;
      return {engine:"On-device translation",items:subset.items.map(item=>({...item,
        regions:item.regions?.map(row=>({...row,translated:"фон проверен",translationIssue:""}))}))};
    };
    FerryData.read=async()=>[];FerryData.write=async()=>{};
    try{
      globalThis.__androidBackgroundFlow=await FerryFlow.create({}, {}, {},
        {token,recognition:990,titleDone:true});
      __androidBackgroundFlow.start();
      return token;
    }catch(error){
      const old=globalThis.__androidBackgroundOriginals;
      FerryLanguage.describe=old.describe;FerryLanguage.analyze=old.analyze;FerryDevice.translate=old.translate;
      FerryData.read=old.read;FerryData.write=old.write;delete globalThis.__androidBackgroundOriginals;throw error;
    }
  })()`);
  const serviceDeadline=Date.now()+30000;
  let service=false;
  while(Date.now()<serviceDeadline){
    const info=adb("shell","dumpsys","activity","services","studio.panelferry.reader");
    if(info.includes("TranslationService")){service=true;break;}
    await sleep(300);
  }
  assert.ok(service,"The translation foreground service did not start.");
  adb("shell","input","keyevent","3");
  await sleep(700);
  let status=await evaluate("globalThis.__androidBackgroundFlow?.status()",20000);
  const runningDeadline=Date.now()+15000;
  while(status&&!status.running&&Date.now()<runningDeadline){await sleep(400);status=await evaluate("globalThis.__androidBackgroundFlow?.status()",20000);}
  assert.equal(status.running,true,"The chapter stopped as soon as Android backgrounded the reader.");
  const protectedCPU=()=>adb("shell","dumpsys","power").split("\n")
    .some(line=>line.includes("PARTIAL_WAKE_LOCK")&&line.includes("PanelFerry:Chapter"));
  if(process.argv.includes("--real")){
    const lockDeadline=Date.now()+12000;
    while(!protectedCPU()&&Date.now()<lockDeadline)await sleep(300);
    assert.ok(protectedCPU(),"Android did not protect the background CPU work.");
  }
  // Force a lost JS timer. The active Android service should still be
  // able to advance a waiting chapter with its one-shot callback.
  assert.equal(await evaluate(`(async()=>{
    const saved=window.setTimeout;
    try{
      window.setTimeout=()=>0;
      return await new Promise(resolve=>FerryDevice.deadline(()=>resolve(document.hidden),500));
    }finally{window.setTimeout=saved;}
  })()`,10000),true,"A hidden reader must receive a native deadline without a JS timer.");
  assert.equal(status.target,"","The foreground service must start during scanning before target selection.");
  await evaluate('globalThis.__androidBackgroundFlow.select("ru","",{engine:"device"})');
  const ocrDeadline=Date.now()+30000;
  while(Date.now()<ocrDeadline&&await evaluate("typeof globalThis.__androidBackgroundOcr")!=="function")await sleep(400);
  assert.equal(await evaluate("typeof globalThis.__androidBackgroundOcr"),"function","OCR was not waiting for the simulated provider result.");
  await evaluate("globalThis.__androidBackgroundOcr()");
  const translationDeadline=Date.now()+30000;
  while(Date.now()<translationDeadline){
    if(await evaluate("typeof globalThis.__androidBackgroundTranslated")==="function")break;
    await sleep(250);
  }
  assert.equal(await evaluate("typeof globalThis.__androidBackgroundTranslated"),"function","Translation did not start while backgrounded.");
  await evaluate("globalThis.__androidBackgroundTranslated()");
  const completionDeadline=Date.now()+45000;
  do{
    await sleep(500);
    status=await evaluate("globalThis.__androidBackgroundFlow?.status()",10000);
  }while(!status?.complete&&Date.now()<completionDeadline);
  const bgProbe=await evaluate("({done:globalThis.__androidBackgroundTranslatedDone,ocr:globalThis.__androidBackgroundOcr!=null,translation:globalThis.__androidBackgroundTranslated!=null})");
  assert.equal(status.complete,true,"The synthetic scan and translation must finish before returning to the reader. "+JSON.stringify(status));
  assert.equal(status.ready,1);
  assert.equal(await evaluate("globalThis.__androidBackgroundCalls"),2,"A network failure should recover in the background.");
  if(process.argv.includes("--real")){
    const unlockDeadline=Date.now()+5000;
    while(protectedCPU()&&Date.now()<unlockDeadline)await sleep(300);
    assert.ok(!protectedCPU(),"The chapter CPU lock must be released on completion.");
  }
  assert.equal(bgProbe.done,true,"The mocked provider must finish while the app is backgrounded.");
  await evaluate(`(()=>{
    const flow=globalThis.__androidBackgroundFlow;
    flow?.dispose();delete globalThis.__androidBackgroundFlow;
    const old=globalThis.__androidBackgroundOriginals;
    FerryLanguage.describe=old.describe;FerryLanguage.analyze=old.analyze;FerryDevice.translate=old.translate;
    FerryData.read=old.read;FerryData.write=old.write;delete globalThis.__androidBackgroundOriginals;
    delete globalThis.__androidBackgroundOcr;delete globalThis.__androidBackgroundTranslated;
    delete globalThis.__androidBackgroundCalls;delete globalThis.__androidBackgroundInputs;delete globalThis.__androidBackgroundTranslatedDone;
  })()`);
  adb("shell","am","start","-W","-n","studio.panelferry.reader/.ReaderActivity");
  console.log("Android foreground-service smoke passed: the synthetic OCR and translation finished after switching to the home screen.");
  if(process.argv.includes("--real")){
    // Requires the English and Russian on-device packs on the test emulator.
    // Let the reader run uninterrupted in the background. No provider mocks
    // or injected completions after this point.
    const start=await evaluate(`(async()=>{
      const items=[],blobs={};
      for(let i=0;i<6;i++){
        const c=document.createElement("canvas");c.width=840;c.height=340;
        const ctx=c.getContext("2d");ctx.fillStyle="#d7e4ee";ctx.fillRect(0,0,840,340);
        ctx.fillStyle="white";ctx.beginPath();ctx.ellipse(420,165,391,130,0,0,Math.PI*2);ctx.fill();
        ctx.strokeStyle="#191919";ctx.lineWidth=3;ctx.stroke();
        ctx.font="bold 45px sans-serif";ctx.textAlign="center";ctx.fillStyle="#181818";
        ctx.fillText("We can go tomorrow.",420,156+i*3);
        // Keep a previous run's image digest out of this measurement.
        ctx.fillStyle="#"+Math.floor(Math.random()*16777216).toString(16).padStart(6,"0");
        ctx.fillRect(0,0,1,1);
        const src="https://fixture.invalid/real-"+i+".png";
        blobs[FerryLanguage.media(src,"https://fixture.invalid/chapter/real")]=await new Promise(resolve=>c.toBlob(resolve));
        items.push({type:"image",src});
      }
      const snapshot={url:"https://fixture.invalid/chapter/real",title:"Test "+Date.now(),comic:true,lang:"en",items};
      const flow=globalThis.__androidBackgroundFlow=await FerryFlow.create(snapshot,{artLanguage:"en"},{},null,blobs);
      flow.select("ru","",{engine:"device",fresh:true});
      return flow.status();
    })()`);
    assert.equal(start.panels,6);
    adb("shell","input","keyevent","3");
    if(process.argv.includes("--screen-off")){
      adb("shell","input","keyevent","223");
      screenOff=true;
    }
    const backgrounded=()=>!adb("shell","dumpsys","activity","activities").split("\n")
      .some(line=>/ResumedActivity.*studio\.panelferry\.reader/.test(line));
    await sleep(700);
    const initial=await evaluate("({hidden:document.hidden,...__androidBackgroundFlow.status()})");
    assert.ok(backgrounded()&&!initial.complete,JSON.stringify(initial));
    const deadline=Date.now()+150000;
    let final;
    do{
      await sleep(1000);
      final=await evaluate("({hidden:document.hidden,...__androidBackgroundFlow.status()})");
    }while(!final.complete&&!final.error&&Date.now()<deadline);
    assert.ok(backgrounded()&&final.complete&&final.ready===6,JSON.stringify(final));
    if(screenOff){
      const power=adb("shell","dumpsys","power");
      assert.match(power,/mWakefulness=(?:Asleep|Dozing)/);
      adb("shell","input","keyevent","224");
      screenOff=false;
      console.log("All six panels finished with the emulator screen off.");
    }
    assert.ok(final.scanned>initial.scanned&&final.ready>initial.ready);
    const texts=await evaluate("__androidBackgroundFlow.doc.items.map(i=>i.regions.map(r=>r.translated).join(' '))");
    assert.ok(texts.every(t=>/завтра/iu.test(t)),JSON.stringify(texts));
    await evaluate("__androidBackgroundFlow.forget()");
    adb("shell","am","start","-W","-n","studio.panelferry.reader/.ReaderActivity");
    console.log("Actual background OCR and translation passed",initial.scanned,"→",final.scanned,"scanned,",initial.ready,"→",final.ready,"translated");
  }
}finally{
  if(screenOff)adb("shell","input","keyevent","224");
  if(socket?.readyState===WebSocket.OPEN){
    try{await evaluate(`(()=>{
      globalThis.__androidBackgroundFlow?.dispose();delete globalThis.__androidBackgroundFlow;
      const old=globalThis.__androidBackgroundOriginals;if(!old)return;
      FerryLanguage.describe=old.describe;FerryLanguage.analyze=old.analyze;FerryDevice.translate=old.translate;
      FerryData.read=old.read;FerryData.write=old.write;delete globalThis.__androidBackgroundOriginals;
      delete globalThis.__androidBackgroundOcr;delete globalThis.__androidBackgroundTranslated;
      delete globalThis.__androidBackgroundCalls;delete globalThis.__androidBackgroundInputs;delete globalThis.__androidBackgroundTranslatedDone;
    })()`);}catch{}
  }
  if(socket)socket.close();
  try{adb("forward","--remove","tcp:"+port);}catch{}
}
