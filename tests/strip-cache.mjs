import assert from "node:assert/strict";
import {fixtureServer} from "./fixture-server.mjs";
import {openChromium} from "./chromium.mjs";
const server=await fixtureServer();
let b;
try{
  b=await openChromium(server.url);
  await b.until("typeof FerryLanguage!=='undefined'");
  const samples=await b.evaluate("("+async function fixtures(){
    const panel=n=>new Promise(resolve=>{
      const c=document.createElement("canvas");c.width=400;c.height=800;
      const ctx=c.getContext("2d");ctx.fillStyle="white";ctx.fillRect(0,0,400,800);
      ctx.fillStyle="black";ctx.fillRect(0,0,n,15);
      c.toBlob(resolve);
    });
    const files=await Promise.all([1,2,3].map(panel));
    let panels=0,joined=0;
    FerryPaddle.scanner=()=>({
      read(img){
        if(img.naturalHeight===800){panels++;return [];}
        joined++;
        const first=img.getContext("2d").getImageData(2,220,1,1).data;
        return [{text:first[0]?"기다려!":"들어가!",box:[.2,.4,.6,.2],confidence:.99,onPaper:true}];
      },close(){}
    });
    FerryPanels.spots=()=>[{lines:[[80,180,240,80]]}];
    FerryLettering.printedSeam=()=>({left:75,top:175,w:250,h:90,inset:4});
    async function read(ids,offset=0){
      const items=ids.map((n,i)=>({type:"image",src:"https://example.org/"+i+".jpg",layout:{offset:i?offset:0}}));
      const doc=await FerryLanguage.analyze({url:"https://example.org/chapter",title:"A",lang:"ko",comic:true,items},
        ()=>{},()=>true,{}, {scope:"all",artLanguage:"ko"},{localBlob:(p,i)=>files[ids[i]]});
      return [doc.items[0].regions.map(r=>r.text),panels,joined];
    }
    return [await read([0,1]),await read([0,1]),await read([0,2]),await read([0,2],.1),
      await read([0,2]),await read([0])];
  }+")()");
  assert.deepEqual(samples,[
    [["기다려!"],2,1],[["기다려!"],2,1],[["들어가!"],3,2],[[],3,2],[["들어가!"],3,2],[[],3,2]
  ]);
  console.log("Continuous chapter: cached split line, replaced neighbor, offset change and standalone page passed.");
}finally{await b?.close();await server.close();}
