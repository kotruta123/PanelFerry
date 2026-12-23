import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createServer} from "node:http";
import {openChromium} from "./chromium.mjs";

const page=readFileSync(new URL("../outputs/pages/testers/index.html",import.meta.url));
const requests=[];
const server=createServer((req,res)=>{
  requests.push(req.url);
  if(req.url!=="/testers/")return res.writeHead(404).end();
  res.writeHead(200,{"Content-Type":"text/html; charset=utf-8"}).end(page);
});
await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
const url="http://127.0.0.1:"+server.address().port+"/testers/";
const code="PF-T-12345678-ABCDEF00-12345678-ABCDEF00";
let browser;
try{
  browser=await openChromium(url+"#"+code);
  const {evaluate,until,call}=browser;
  await until("document.getElementById('code')?.textContent");
  assert.equal(await evaluate("document.getElementById('code').textContent"),code);
  assert.equal(await evaluate("document.getElementById('missing').hidden"),true);
  assert.equal(await evaluate("document.querySelector('a[href*=groups]').href"),"https://groups.google.com/g/panelferry-testers");
  const version=readFileSync(new URL("../android/app/build.gradle",import.meta.url),"utf8").match(/versionName '([0-9.]+)'/)[1];
  if(process.env.GITHUB_RUN_NUMBER)assert.equal(await evaluate("document.querySelector('#apk').href"),
    "https://github.com/kotruta123/PanelFerry/releases/download/v"+version+"-test."+process.env.GITHUB_RUN_NUMBER+"/PanelFerry-"+version+"-debug.apk");
  await call("Emulation.setDeviceMetricsOverride",{width:320,height:690,deviceScaleFactor:1,mobile:true});
  for(const lang of ["en","ru"]){
    await evaluate("if(document.documentElement.lang!=='"+lang+"')document.querySelector('#lang').click()");
    assert.equal(await evaluate("document.documentElement.lang"),lang);
    assert.equal(await evaluate("document.documentElement.scrollWidth <= innerWidth"),true);
    assert.equal(await evaluate("[...document.links].some(a=>a.href.includes('PF-T-'))"),false);
  }
  assert.ok(requests.every(path=>!path.includes(code)));
  await call("Page.navigate",{url:url+"#invalid"});
  await until("document.readyState==='complete' && document.querySelector('#invitation')?.hidden");
  assert.equal(await evaluate("document.getElementById('code').textContent"),"");
  console.log("Invite link passed mobile EN/RU, matching download, invalid code and fragment isolation checks.");
}finally{
  await browser?.close();
  server.closeAllConnections();
  await new Promise(resolve=>server.close(resolve));
}
