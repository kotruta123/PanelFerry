import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import {deflateRawSync} from "node:zlib";
const stored=new Map(),env=vm.createContext({ Blob,Date,Math,DataView,Uint8Array,TextDecoder,DecompressionStream,
  FerryData:{read:async(_,keys)=>keys.map(k=>stored.get(k)),write:async(_,entries)=>{entries.forEach(([key,value])=>value?stored.set(key,value):stored.delete(key));return true;}}});
const code=fs.readFileSync(new URL("../reader/import.js",import.meta.url),"utf8");
const importer=vm.runInContext(code+"\nFerryImports",env);
const image=number=>Buffer.from([137,80,78,71,13,10,26,10,0,0,0,number]);
const file=(name,data)=>Object.assign(new Blob([data]),{name});
function comic(entries) {
  const local=[],central=[];
  let cursor=0,centralBytes=0;
  for(const [name,data] of entries){
    const l=Buffer.alloc(30),c=Buffer.alloc(46),label=Buffer.from(name),compressed=deflateRawSync(data);
    l.writeUInt32LE(0x04034b50);l.writeUInt16LE(8,8);l.writeUInt32LE(compressed.length,18);
    l.writeUInt32LE(data.length,22);l.writeUInt16LE(label.length,26);
    c.writeUInt32LE(0x02014b50);c.writeUInt16LE(8,10);c.writeUInt32LE(compressed.length,20);
    c.writeUInt32LE(data.length,24);c.writeUInt16LE(label.length,28);c.writeUInt32LE(cursor,42);
    local.push(l,label,compressed);central.push(c,label);
    cursor+=l.length+label.length+compressed.length;centralBytes+=c.length+label.length;
  }
  const e=Buffer.alloc(22);e.writeUInt32LE(0x06054b50);e.writeUInt16LE(entries.length,8);e.writeUInt16LE(entries.length,10);
  e.writeUInt32LE(centralBytes,12);e.writeUInt32LE(cursor,16);return Buffer.concat([...local,...central,e]);
}
const archive=comic([["page10.png",image(10)],[".DS_Store",Buffer.alloc(4)],["page2.png",image(2)]]);
const snapshot=await importer.importFiles([file("chapter.cbz",archive)]);
assert.equal(snapshot.items.length,2);assert.equal(snapshot.title,"chapter");
const [a,b]=await Promise.all(snapshot.items.map(async it=>new Uint8Array(await (await importer.blob(it.localImage)).arrayBuffer()).at(-1)));
assert.equal(a,2);assert.equal(b,10);
await importer.remove(snapshot.items);assert.equal(stored.size,0);
await assert.rejects(importer.importFiles([file("picture.webp",image(1))]),/format did not match/);
await assert.rejects(importer.importFiles([file("bad.zip",Buffer.alloc(75))]),/could not be opened/);
console.log("Local import validated image signatures, extracted an ordinary compressed CBZ, preserved numeric page order and rejected an incomplete archive.");
