import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import {existsSync,mkdtempSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";

export const chrome=[
  process.env.CHROME_PATH,
  join(process.env.ProgramFiles||"C:/Program Files","Google/Chrome/Application/chrome.exe"),
  join(process.env["ProgramFiles(x86)"]||"C:/Program Files (x86)","Microsoft/Edge/Application/msedge.exe"),
  "/usr/bin/google-chrome","/usr/bin/chromium","/usr/bin/chromium-browser",
].filter(Boolean).find(existsSync);
if(!chrome&&process.env.CHROME_PATH)throw Error("CHROME_PATH does not point to a browser.");

export async function openChromium(url){
  const profile=mkdtempSync(join(tmpdir(),"panel-ferry-chromium-"));
  const browser=spawn(chrome,["--headless","--disable-gpu","--disable-dev-shm-usage","--no-sandbox","--disable-background-timer-throttling",
    "--disable-renderer-backgrounding","--disable-backgrounding-occluded-windows","--no-first-run",
    "--no-default-browser-check","--window-size=920,800","--user-data-dir="+profile,"--remote-debugging-pipe","about:blank"],
    {stdio:["ignore","ignore","ignore","pipe","pipe"],windowsHide:true});
  const pending=new Map();
  let input="",serial=0,session;
  browser.stdio[4].setEncoding("utf8").on("data",part=>{
    input+=part;
    let stop=input.indexOf("\0");
    while(stop>=0){
      const reply=JSON.parse(input.slice(0,stop));
      pending.get(reply.id)?.(reply);
      input=input.slice(stop+1);
      stop=input.indexOf("\0");
    }
  });
  const closed=new Promise(resolve=>browser.once("close",resolve));
  for(const signal of ["error","exit"])browser.once(signal,()=>{
    for(const complete of pending.values())complete({error:{message:"Chromium exited"}});
  });
  async function close(){
    // Let Crashpad release its Windows profile lock before removing the directory.
    const force=setTimeout(()=>browser.kill(),2500);
    if(browser.exitCode===null&&browser.stdio[3].writable){
      call("Browser.close",{},null).catch(()=>browser.kill());
    }
    await closed;
    clearTimeout(force);
    rmSync(profile,{recursive:true,force:true,maxRetries:8});
  }
  function call(method,params={},sessionId=session){
    const id=++serial;
    return new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>{pending.delete(id);reject(Error("Chromium timed out on "+method));},method==="Target.createTarget"?30000:10000);
      pending.set(id,message=>{
        clearTimeout(timer);pending.delete(id);
        if(message.error)reject(Error(message.error.message));else resolve(message.result);
      });
      browser.stdio[3].write(JSON.stringify({id,method,params,sessionId:sessionId??undefined})+"\0");
    });
  }
  async function evaluate(expression){
    const result=await call("Runtime.evaluate",{expression,returnByValue:true,awaitPromise:true});
    assert.ok(!result.exceptionDetails,result.exceptionDetails?.exception?.description||result.exceptionDetails?.text);
    return result.result.value;
  }
  async function until(expression,timeout=8000){
    const deadline=Date.now()+timeout;
    while(Date.now()<deadline){
      const result=await evaluate(expression);
      if(result)return result;
      await new Promise(resolve=>setTimeout(resolve,50));
    }
    throw Error("Browser state not reached: "+expression);
  }
  try{
    const {targetId}=await call("Target.createTarget",{url:"about:blank"});
    ({sessionId:session}=await call("Target.attachToTarget",{targetId,flatten:true}));
    await call("Target.activateTarget",{targetId},null);
    await call("Page.navigate",{url});
    return {call,evaluate,until,close};
  }catch(error){
    await close();throw error;
  }
}
