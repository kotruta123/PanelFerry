import assert from "node:assert/strict";
import {existsSync,mkdtempSync,readFileSync,rmSync} from "node:fs";
import {createServer} from "node:http";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {setTimeout as delay} from "node:timers/promises";
import {chrome,openChromium} from "./chromium.mjs";

if(!chrome){
  console.log("Set CHROME_PATH to run the chapter export regression.");
  process.exit(0);
}

const reader=new URL("../reader/",import.meta.url);
const mime={html:"text/html; charset=utf-8",css:"text/css",js:"text/javascript",png:"image/png",webp:"image/webp"};
const server=createServer((req,res)=>{
  const path=new URL(req.url,"http://localhost").pathname.slice(1)||"index.html";
  if(!/^[a-z0-9_-]+(?:\/[a-z0-9_-]+)*\.[a-z0-9]+$/i.test(path)){res.writeHead(404).end();return;}
  try{
    const bytes=readFileSync(new URL(path,reader));
    res.writeHead(200,{"Content-Type":mime[path.split(".").at(-1)]||"application/octet-stream"}).end(bytes);
  }catch{res.writeHead(404).end();}
});
await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
const downloads=mkdtempSync(join(tmpdir(),"ferry-chapter-"));
let browser;
try{
  browser=await openChromium("http://127.0.0.1:"+server.address().port+"/");
  const {evaluate,until,call}=browser;
  await call("Browser.setDownloadBehavior",{behavior:"allow",downloadPath:downloads},null);
  async function press(action){
    const query='document.querySelector("[data-do='+action+']")';
    await until(query+'?.disabled===false');
    await evaluate(query+'.click()');
  }
  await press("sample");
  await until('!!document.querySelector("[data-do=target][data-val=ru]")');
  await evaluate('document.querySelector("[data-do=target][data-val=ru]").click()');
  await until('document.querySelector(".reading-content .art > img")?.naturalWidth>0');
  // An expired source URL must not break export of an already displayed panel.
  await evaluate('window.FERRY_ASSETS={"last-ferry.webp":"assets/expired.webp"};');
  await evaluate('Object.defineProperties(navigator,{canShare:{value:()=>true},share:{value:async data=>{window.shared=data.files[0];}}});void 0');
  await press("exportChapter");
  await press("saveFile");
  const filename="Последний паром - ru.pdf";
  const path=join(downloads,filename);
  for(let i=0;i<100&&!existsSync(path);i++)await delay(50);
  const pdf=readFileSync(path).toString("latin1");
  assert.ok(pdf.startsWith("%PDF-1.4"));
  assert.match(pdf,/\/Type \/Pages \/Count 3 /,"Keep prose before and after the image.");
  const offset=Number(pdf.match(/startxref\n(\d+)\n%%EOF/)[1]);
  const xref=pdf.slice(offset).split("\n");
  assert.equal(xref[0],"xref");
  for(let i=1;i<Number(xref[1].split(" ")[1]);i++){
    const start=Number(xref[i+2].slice(0,10));
    assert.ok(pdf.startsWith(i+" 0 obj\n",start),"Incorrect byte offset for PDF object "+i);
  }
  const images=[...pdf.matchAll(/\/Subtype \/Image .*?\/Length (\d+) >>\nstream\n/g)];
  assert.equal(images.length,3);
  const art=images[1],start=art.index+art[0].length,end=start+Number(art[1]);
  assert.match(art[0],/\/Width 1200 \/Height 668 /);
  assert.ok(pdf.startsWith("\nendstream",end));

  await press("exportChapter");
  await press("shareFile");
  assert.deepEqual(await evaluate("[shared.name,shared.type,shared.size]"),[filename,"application/pdf",pdf.length]);
  const changes=await evaluate(`(async()=>{
    const page=await createImageBitmap(shared.slice(${start},${end},"image/jpeg"));
    const canvas=document.createElement("canvas");
    canvas.width=page.width;canvas.height=page.height;
    const ctx=canvas.getContext("2d",{willReadFrequently:true});
    ctx.drawImage(document.querySelector(".reading-content .art > img"),0,0);
    const before=ctx.getImageData(0,0,page.width,page.height).data;
    ctx.drawImage(page,0,0);
    const after=ctx.getImageData(0,0,page.width,page.height).data;
    return FERRY_SAMPLE.items[1].regions.map(({box:[x,y,w,h]})=>{
      let changed=0;
      for(let j=Math.round(y*page.height);j<(y+h)*page.height;j++){
        for(let i=Math.round(x*page.width);i<(x+w)*page.width;i++){
          const index=(j*page.width+i)*4;
          if(Math.abs(before[index]-after[index])>64)changed++;
        }
      }
      return changed;
    });
  })()`);
  assert.ok(changes.every(count=>count>500),"Both translated bubbles must be baked into the shared page.");

  // A correction must reach both formats even while the reader shows Original.
  await evaluate("window.previousPDF=shared; delete window.FERRY_ASSETS;");
  await press("line");
  await press("editLine");
  await evaluate(`document.querySelector("#lineTarget").value="Успеем на паром?";
    document.querySelector("#dialogueForm").requestSubmit()`);
  await until('!document.querySelector("#dialogueForm")');
  await evaluate('document.querySelector(".reader-top [data-do=mode][data-val=original]").click()');
  await until('document.querySelector(".reading-content .art > img")?.naturalWidth>0');
  await press("exportChapter");
  await until('!!document.querySelector("[data-do=saveFile]")');
  assert.equal(await evaluate('document.querySelector(".export-preview").textContent'),"Успеем на паром?");
  await press("shareFile");
  assert.equal(await evaluate("shared.type"),"application/pdf");
  assert.equal(await evaluate(`(async()=>{
    const updated=new Uint8Array(await shared.arrayBuffer()),old=new Uint8Array(await previousPDF.arrayBuffer());
    return updated.some((byte,i)=>byte!==old[i]);
  })()`),true,"The new PDF uses the edited dialogue.");
  await press("exportChapter");
  await until('!!document.querySelector("[data-do=saveFile]")');
  async function selectText(){
    await evaluate(`{
      const format=document.querySelector("#exportFormat");
      format.value="txt";
      format.dispatchEvent(new Event("change"));
    }`);
  }
  await selectText();
  await press("shareFile");
  assert.equal(await evaluate("shared.name"),"Последний паром - ru.txt");
  const transcript=await evaluate("shared.text()");
  assert.match(transcript,/Кадр 1\nУспеем на паром\?\nЕсли побежим, думаю, успеем\./);
  assert.doesNotMatch(transcript,/あの船|Мы ещё успеем/);

  await evaluate(`{
    window.exportTest=(items,blobs={},inFlight=false)=>FerryExport.open({doc:{title:"Chapter / One",target:"en",items},blobs,inFlight},{
      action:(name,label)=>'<button data-do="'+name+'">'+label+'</button>',
      dialog:(_,html)=>document.querySelector("#modal").innerHTML=html,
      toast:message=>{window.exportToast=message;},
      closeModal:()=>document.querySelector("#modal").replaceChildren(),
      getBlob:()=>null,panelBlob:async()=>null,hidePromotions:true
    });
  }`);
  await evaluate("exportTest([],{},true)");
  assert.match(await evaluate("exportToast"),/Finish translating/);
  await evaluate('exportTest([{type:"image",src:"missing"}])');
  assert.equal(await evaluate('!!document.querySelector("[data-do=saveFile]")'),false,"Never silently skip a lost panel.");
  await evaluate('exportTest([{type:"text",text:"Hola",translated:"Hola",lang:"es",translationIssue:"Unavailable"}])');
  assert.equal(await evaluate('!!document.querySelector("[data-do=saveFile]")'),false,"Do not label fallback originals as a translation.");
  await evaluate(`{
    window.blocked={type:"image",src:"stored",regions:[
      {text:"Necesito ayuda",translated:"Help me!",box:[0,0,.2,.1],lang:"es",confidence:1,edited:true},
      {text:"Falta",translated:"Falta",translationIssue:"Unavailable",lang:"es",confidence:1}
    ]};
    window.placed={...FERRY_SAMPLE.items[1],regions:FERRY_SAMPLE.items[1].regions.map(r=>({...r,translated:r.en}))};
  }`);
  await evaluate('exportTest([blocked])');
  assert.match(await evaluate('document.querySelector("#exportWarning").textContent'),/load all images/);
  assert.equal(await evaluate('document.querySelector("#exportFormat").value'),"txt");
  await evaluate('fetch("assets/last-ferry.webp").then(r=>r.blob()).then(blob=>{window.blobs={stored:blob};})');
  await evaluate("exportTest([blocked],blobs)");
  assert.match(await evaluate('document.querySelector("#exportWarning").textContent'),/placed safely/);
  await press("shareFile");
  assert.equal(await evaluate("shared.text()"),"Chapter / One\n\nPanel 1\nHelp me!");
  await evaluate('exportTest([{...blocked,regions:[{text:"toc",translated:"Knock!",lang:"es",effect:"sound",publisherLine:0,unplaced:true}]}],blobs)');
  assert.equal(await evaluate('document.querySelector("#exportFormat").value'),"pdf");
  assert.equal(await evaluate('document.querySelector(".export-preview").textContent'),"Knock!");
  await press("shareFile");
  assert.equal(await evaluate('shared.text().then(text=>text.match(/\\/Type\\s*\\/Page\\b/g)?.length)'),2,
    "Keep the art and put unlocated publisher labels on a separate page.");
  await evaluate(`exportTest([{type:"text",text:"Hola",translated:"Hello"},{...blocked,regions:blocked.regions.slice(1)}],blobs)`);
  assert.equal(await evaluate('document.querySelector("#exportFormat").value'),"txt",
    "A translated introduction alone must not qualify original artwork as a translated PDF.");
  await evaluate("exportTest([blocked,placed],blobs)");
  assert.equal(await evaluate('document.querySelector("#exportFormat").value'),"pdf");
  assert.equal(await evaluate('document.querySelector(".export-preview").textContent'),"Can we still catch that ferry?");
  assert.match(await evaluate('document.querySelector("#exportWarning").textContent'),/original lettering remains/);
  await press("shareFile");
  assert.equal(await evaluate('shared.text().then(text=>text.match(/\\/Type\\s*\\/Page\\b/g)?.length)'),3,
    "Keep an unplaceable translation after its panel when other artwork could be typeset.");
  await evaluate("exportTest([blocked,placed],blobs)");
  await selectText();
  assert.match(await evaluate('document.querySelector("#exportWarning").textContent'),/omits missing/);
  await press("shareFile");
  assert.match(await evaluate("shared.text()"),/Panel 1\nHelp me!\n\nPanel 2\nCan we still/);
  await evaluate('exportTest([{type:"text",text:"Hola",translated:"Hello"},{type:"image",promotion:true}])');
  await press("shareFile");
  assert.equal(await evaluate("shared.name"),"Chapter One - en.txt");
  assert.equal(await evaluate("shared.text()"),"Chapter / One\n\nHello");

  // A lost chunk must cancel the staged file. The same dialog can then retry.
  await evaluate(`{
    window.chunks=[];window.ops=[];window.fail=true;
    window.PanelHost={exportChapter(raw){
      const {id,op,key,offset,data,size}=JSON.parse(raw);
      ops.push(op);
      if(op==="begin"){chunks.length=0;window.expected=size;window.written=0;}
      let ok=op==="begin"||key==="token";
      if(op==="write"){
        const part=atob(data);
        ok=ok&&!window.fail&&offset===written&&part.length<=262144;
        if(ok){chunks.push(part);window.written+=part.length;}
        window.fail=false;
      }
      if(op==="save"||op==="share")ok=ok&&written===expected;
      panelDeviceReply({id,key:"token",ok});
    }};
  }`);
  await evaluate('exportTest([{type:"text",text:"original",translated:"声".repeat(220000)}])');
  await press("saveFile");
  await until('ops.at(-1)==="cancel"');
  assert.deepEqual(await evaluate("ops"),["begin","write","cancel"]);
  await press("shareFile");
  await until('ops.at(-1)==="share"&&!document.querySelector("#chapterExport")');
  assert.deepEqual(await evaluate("ops.slice(3)"),["begin","write","write","write","share"]);
  assert.equal(await evaluate('new TextDecoder().decode(Uint8Array.from(chunks.join(""),c=>c.charCodeAt(0)))==="Chapter / One\\n\\n"+"声".repeat(220000)'),true);

  await call("Page.enable");
  await call("Page.addScriptToEvaluateOnNewDocument",{source:`{
    window.sends=[];
    window.webkit={messageHandlers:{panel:{postMessage({kind,id,op,key,offset,data,size}){
      if(kind!=="exportChapter"){if(id)window.panelDeviceReply?.({id});return;}
      sends.push(op);
      if(op==="begin"){window.expected=size;window.written=0;}
      let ok=op==="begin"||key==="ios";
      if(op==="write"){ok=ok&&offset===written;written+=atob(data).length;}
      if(op==="save")ok=ok&&written===expected;
      panelDeviceReply({id,key:"ios",ok});
    }}}};
  }`});
  await call("Emulation.setDeviceMetricsOverride",{width:375,height:740,deviceScaleFactor:2,mobile:true});
  await call("Page.reload");
  await until("!!window.FerryDevice?.apple");
  await press("openRecord");
  await evaluate('document.querySelector("#uiLanguages [lang=ru]").click()');
  await press("exportChapter");
  await until('!!document.querySelector("[data-do=saveFile]")');
  assert.equal(await evaluate('document.querySelector("[data-do=saveFile]").textContent.trim()'),"Скачать");
  assert.equal(await evaluate('document.querySelector("[data-do=shareFile]").textContent.trim()'),"Поделиться");
  assert.equal(await evaluate('document.querySelector("#chapterExport").scrollWidth<=document.querySelector("#chapterExport").clientWidth'),true);
  await press("saveFile");
  await until('sends.at(-1)==="save"&&!document.querySelector("#chapterExport")');
  assert.equal(await evaluate("written===expected&&written>1000&&sends[0]==='begin'"),true);
  console.log("Translated PDF, edited dialogue, text transcript, partial chapters, Android retries and iOS bridge dispatch passed.");
}finally{
  server.close();
  await browser?.close();
  rmSync(downloads,{recursive:true,force:true,maxRetries:5});
}
