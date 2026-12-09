import assert from "node:assert/strict";
import {existsSync,mkdtempSync,readFileSync,rmSync} from "node:fs";
import {createServer} from "node:http";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {spawn} from "node:child_process";
const chrome=[
  process.env.CHROME_PATH,
  join(process.env.ProgramFiles||"C:/Program Files","Google/Chrome/Application/chrome.exe"),
  join(process.env["ProgramFiles(x86)"]||"C:/Program Files (x86)","Microsoft/Edge/Application/msedge.exe"),
  "/usr/bin/google-chrome","/usr/bin/chromium","/usr/bin/chromium-browser",
].filter(Boolean).find(existsSync);
if(!chrome){
  if(process.env.CHROME_PATH)throw Error("CHROME_PATH does not point to a browser.");
  console.log("Chromium fixture skipped. Set CHROME_PATH to run the browser import regression.");
  process.exit(0);
}
const reader=new URL("../reader/",import.meta.url);
const line="스, 슬아… 왔어…?";
const chapter=`<!doctype html><html lang="ko"><head><title>Illustrated chapter</title>
<script src="/unexpected.js"></script></head>
<body><nav>Menu</nav><article><p>${line}</p><figure><img src="/images/promo-banner.png" alt="Read Manga Online in English Free"><img src="/tracker.gif" data-src="art.png" width="240" height="930"><figcaption>Caption</figcaption></figure>
<div class="ad-container"><p>Sponsor copy</p><img src="/ad.png"></div><iframe src="/frame.html"></iframe>
<div class="toast-card" style="position: fixed"><p>Join InstaCams / Cam to Cam now!</p></div>
<p>Keep this dialogue about advertisements.</p><img src="https://cdn.ads.example/promo.png">
<img src="https://cdn.ads.example/a/allowed.png" width="250" height="300">
<p>End of chapter</p><a href="next.html" aria-label="NEXT"></a></article></body></html>`;
const fixture=`<!doctype html><meta charset="UTF-8"><script>window.FERRY_WEB_CONFIG={importOrigin:"https://fixture-relay.example"};</script><script src="/web-bridge.js"></script><script>
(async()=>{
  function check(ok,label){if(!ok)throw Error(label);}
  function capture(url,token,ads){return new Promise((resolve,reject)=>{
    window.panelCaptured=packet=>packet.error?reject(Error(packet.error)):resolve(packet);
    if(!FerryWeb.open(url,token,ads))reject(Error("Browser adapter did not open"));
  });}
  const url=location.origin+"/preview/chapter.html";
  const {snapshot,token}=await capture(url,"test",true);
  check(token==="test"&&snapshot.url===url,"capture token and source");
  check(snapshot.title==="Illustrated chapter"&&snapshot.lang==="ko","metadata");
  check(snapshot.next===location.origin+"/preview/next.html","same-origin next chapter");
  check(snapshot.blockedAds===3,"ad removal count");
  const texts=snapshot.items.filter(row=>row.type==="text").map(row=>row.text);
  check(JSON.stringify(texts)===JSON.stringify(["Menu",${JSON.stringify(line)},"Caption","Keep this dialogue about advertisements.","End of chapter"]),"reader text order");
  const images=snapshot.items.filter(row=>row.type==="image").map(row=>row.src);
  check(JSON.stringify(images)===JSON.stringify([location.origin+"/images/promo-banner.png",location.origin+"/preview/art.png","https://cdn.ads.example/a/allowed.png"]),"lazy image and network rule filtering");
  const promo=snapshot.items.find(row=>row.src===location.origin+"/images/promo-banner.png");
  check(promo?.promotion===true&&promo.secondary===true,"promotional logo is marked before OCR");
  check(!FerryWeb.address("http://127.0.0.1:1/private")&&!FerryWeb.address("https://10.0.0.1/a"),"same-origin loopback development boundary");
  const cover=FerryWeb.media("https://cdn-scissors.gigaviewer.com/cover.png","https://shonenjumpplus.com/");
  check(FerryWeb.isImportImage(cover),"allowlisted cover URL requires a browser Origin header");
  check(!FerryWeb.isImportImage("https://covers.example/v1/image"),"direct covers do not require relay CORS");
  const original=await capture(url,"unfiltered",false);
  check(original.snapshot.items.some(row=>row.text?.includes("Sponsor copy")),"ad opt-out");
  const direct=await capture(location.origin+"/test-image.png","picture",true);
  check(direct.snapshot.items.length===1&&direct.snapshot.items[0].type==="image","direct image");
  const picture=await FerryWeb.imageBlob(direct.snapshot.items[0].src);
  check(picture.type==="image/png"&&picture.size===8,"browser image read");
  const wrongImage=()=>FerryWeb.imageBlob(location.origin+"/preview/chapter.html");
  check(await wrongImage().then(()=>false,()=>true),"must reject HTML where an image is expected");
  if(${JSON.stringify(process.env.PANELFERRY_VERIFY_LIVE==="1")}){
    const raw="https://raw.githubusercontent.com/kotruta123/PanelFerry/main/";
    const liveText=(await capture(raw+"README.md","live-text",true)).snapshot;
    const liveImage=(await capture(raw+"reader/assets/last-ferry.webp","live-image",true)).snapshot;
    check(liveText.items.some(row=>row.text.includes("Panel Ferry")),"live CORS text");
    check(liveImage.items[0]?.type==="image","live CORS image");
  }
})().then(()=>fetch("/result",{method:"POST",body:"passed"})).catch(error=>fetch("/result",{method:"POST",body:error.message}));
</script>`;
const requests=[];
let resultReceived;
const server=createServer((req,res)=>{
  requests.push(req.url);
  const path=new URL(req.url,"http://127.0.0.1").pathname;
  if(path==="/result"&&req.method==="POST"){
    let text="";
    req.setEncoding("utf8").on("data",chunk=>text+=chunk).on("end",()=>{
      res.writeHead(204).end();resultReceived?.(text);
    });
    return;
  }
  const routes={
    "/":{type:"text/html; charset=utf-8",body:fixture},
    "/web-bridge.js":{type:"text/javascript",body:readFileSync(new URL("web-bridge.js",reader))},
    "/publisher-network.txt":{type:"text/plain",body:"+ads.example\n-cdn.ads.example/a/allowed"},
    "/publisher-blocklist.json":{type:"application/json",body:"[]"},
    "/preview/chapter.html":{type:"text/html; charset=utf-8",body:chapter},
    "/test-image.png":{type:"image/png",body:Buffer.from("89504e470d0a1a0a","hex")},
  };
  if(!routes[path]){res.writeHead(404).end();return;}
  const {type,body}=routes[path];
  res.writeHead(200,{"Content-Type":type});res.end(req.method==="HEAD"?null:body);
});
const profile=mkdtempSync(join(tmpdir(),"ferry-import-"));
try{
  await new Promise((resolve,reject)=>server.listen(0,"127.0.0.1",resolve).once("error",reject));
  const port=server.address().port;
  const result=await new Promise((resolve,reject)=>{
    const browser=spawn(chrome,["--headless","--disable-gpu","--no-sandbox","--no-first-run","--no-default-browser-check",
      "--user-data-dir="+profile,"http://127.0.0.1:"+port+"/"],
    {windowsHide:true});
    let stderr="",result,problem;
    const timeout=setTimeout(()=>{problem=Error("Chromium import fixture timed out");browser.kill();},29000);
    browser.stderr.on("data",s=>stderr+=s);
    resultReceived=value=>{result=value;browser.kill();};
    browser.on("error",error=>{problem=error;});
    browser.on("close",()=>{
      clearTimeout(timeout);
      if(problem||result===undefined)reject(problem||Error(stderr));
      else resolve(result);
    });
  });
  assert.equal(result,"passed");
  assert.deepEqual(requests.filter(path=>/\/(?:unexpected.js|tracker.gif|ad.png|frame.html|art.png)$/.test(path)),[],
    "Detached publisher HTML must not load publisher assets");
  console.log("Browser import retained text/image order, blocked ads before loading assets, honored opt-out, and opened a direct image.");
}finally{
  await new Promise(resolve=>server.close(resolve));
  rmSync(profile,{recursive:true,force:true,maxRetries:5});
}
