// Confirm that Android foreground work keeps a chapter moving while the
// reader Activity is backgrounded. The chapter and provider are synthetic.
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {join} from "node:path";

const serial=process.argv[2];
assert.match(serial||"",/^emulator-\d+$/,"Specify an Android test emulator.");
const adbPath=process.env.ANDROID_HOME?join(process.env.ANDROID_HOME,"platform-tools",process.platform==="win32"?"adb.exe":"adb"):"adb";
const adb=(...args)=>execFileSync(adbPath,["-s",serial,...args],{encoding:"utf8",timeout:20000,windowsHide:true}).trim();
let pid;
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
  const tabs=await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  const reader=tabs.find(tab=>tab.url==="https://appassets.androidplatform.net/index.html");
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
      await new Promise(resolve=>globalThis.__androidBackgroundTranslated=resolve);
      globalThis.__androidBackgroundTranslatedDone=true;
      return {engine:"On-device translation",items:subset.items.map(item=>({...item,
        regions:item.regions?.map(row=>({...row,translated:"фон проверен"}))}))};
    };
    FerryData.read=async()=>[];FerryData.write=async()=>{};
    try{
      globalThis.__androidBackgroundFlow=await FerryFlow.create({}, {}, {},
        {token,recognition:990,titleDone:true,target:"ru",options:{engine:"device"}});
      __androidBackgroundFlow.select("ru","",{engine:"device"});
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
  assert.equal(status.complete,true,"The synthetic scan and translation must finish before returning to the reader.");
  assert.equal(status.ready,1);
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
}finally{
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
