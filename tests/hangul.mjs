import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const src=new URL("../reader/",import.meta.url);
const data=fs.readFileSync(new URL("vendor/hangul-raster.bin",src));
const env=vm.createContext({fetch:async()=>({ok:true,arrayBuffer:async()=>data})});
const source=fs.readFileSync(new URL("hangul.js",src),"utf8");
const engine=vm.runInContext(source+"\nFerryHangul",env);
const width=110,height=57,canvas=new Uint8Array(width*height*4).fill(255);

function glyph(char,left,top){
  const step=2+24*24;
  for(let offset=2;offset+step<=data.length;offset+=step){
    if(data.readUInt16LE(offset)!==char.charCodeAt(0))continue;
    for(let y=0;y<24;y++)for(let x=0;x<24;x++){
      const pixel=((y+top)*width+x+left)*4, level=255-data[offset+2+y*24+x];
      canvas.fill(level,pixel,pixel+3);
    }
    return;
  }
  throw Error("The recognition table omits "+char);
}

glyph("뺐",11,15);
glyph("다",45,15);
const result=await engine.recover(canvas,width,height,[11,15,68,39],"다 :",null,.37);
assert.equal(result?.text,"뺐다:");
assert.ok(result.box[0]<=11&&result.box[2]>=68);
assert.equal(await engine.recover(canvas,width,height,[11,15,68,39],"뺐다~",null,.99),null);
assert.equal(await engine.recover(canvas,width,height,[11,15,68,39],"of",null,.92),null);
console.log("A short Hangul line can recover a missed syllable from the original pixels.");
canvas.fill(255);
glyph("떴",10,15);glyph("구",36,15);glyph("나",62,15);
for(let p=0;p<canvas.length;p+=4){
  const white=255-canvas[p];
  canvas.set([Math.max(85,white),white,white,255],p);
}
assert.equal(await engine.readSyllables(canvas,width,height,[10,15,76,24],true),"떴구나");
