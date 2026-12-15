import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const source=fs.readFileSync(new URL("../reader/reader-tools.js",import.meta.url),"utf8");
const values=new Map();
let failWrites=false;
const context=vm.createContext({localStorage:{
  getItem:key=>values.get(key)||null,
  setItem:(key,value)=>{if(failWrites)throw Error("storage unavailable");values.set(key,value);},
}});
vm.runInContext(fs.readFileSync(new URL("../reader/model-data.js",import.meta.url),"utf8"),context);
vm.runInContext(source,context);
const tools=vm.runInContext("FerryReaderTools",context);
const key="ferry-reader-tools-v1";

assert.equal(tools.normalize("  e\u0301\n  phrase  "),"é phrase");
tools.savePhrase({source:"  안녕\n 친구! ",translation:"  Hello, friend! ",target:"en"});
assert.equal(tools.lookup(tools.phrases(),"en","안녕 친구!"),"Hello, friend!");
assert.equal(tools.lookup(tools.phrases(),"ru","안녕 친구!"),"");
assert.equal(tools.lookup(tools.phrases(),"en","안녕 친구"),"","Punctuation must match exactly.");
assert.equal(tools.lookup(tools.phrases(),"en","안녕 친구?"),"","Question marks must match exactly.");
assert.equal(tools.lookup(tools.phrases(),"en","안녕 친구! "),"Hello, friend!");
tools.savePhrase({source:"안녕 친구!",translation:"Hi!",target:"en"});
tools.savePhrase({source:"안녕 친구!",translation:"Привет!",target:"ru"});
assert.equal(tools.phrases().length,2,"Saving a duplicate source and target updates the saved phrase.");
assert.equal(tools.lookup(tools.phrases(),"en","안녕 친구!"),"Hi!");
assert.equal(tools.lookup(tools.phrases(),"ru","안녕 친구!"),"Привет!");
assert.throws(()=>tools.savePhrase({source:"  ",translation:"x",target:"en"}),/original phrase/u);
assert.throws(()=>tools.savePhrase({source:"x",translation:"y",target:"english"}),/original phrase/u);

tools.savePreset({name:"  Manga\n night ",target:"ru",engine:"ai",quality:"quick",ocrDetail:"detailed",artLanguage:"ja",hordeMode:"team"});
tools.savePreset({name:"Manga night",target:"xx",engine:"unknown",quality:"invalid",ocrDetail:"invalid",artLanguage:"not-a-language",hordeMode:"bad"});
assert.equal(tools.presets().length,1,"Saving a preset with the same normalized name replaces it.");
assert.deepEqual(JSON.parse(JSON.stringify(tools.presets()[0])),{
  name:"Manga night",target:"en",engine:"device",quality:"best",ocrDetail:"standard",artLanguage:"",hordeMode:"standard",
});
tools.savePreset({name:"  Manga night ",target:"ru",engine:"ai",quality:"quick",ocrDetail:"detailed",artLanguage:"ja",hordeMode:"team"});
assert.equal(tools.presets()[0].engine,"ai");
assert.equal(tools.presets()[0].hordeMode,"team");
assert.throws(()=>tools.savePreset({name:"\n  "}),/name/u);

for(let i=0;i<78;i++)tools.savePhrase({source:"phrase "+i,translation:"translation",target:"en"});
assert.equal(tools.phrases().length,80);
tools.savePhrase({source:"phrase 0",translation:"updated",target:"en"});
assert.equal(tools.lookup(tools.phrases(),"en","phrase 0"),"updated","Updating an entry works at capacity.");
assert.throws(()=>tools.savePhrase({source:"overflow",translation:"x",target:"en"}),/80 phrases/u);
tools.removePhrase(-1);
assert.equal(tools.phrases().length,80);
tools.removePhrase(0);
assert.equal(tools.phrases().length,79);

tools.removePreset(0);
for(let i=0;i<8;i++)tools.savePreset({name:"Preset "+i});
assert.equal(tools.presets().length,8);
tools.savePreset({name:"Preset 0",target:"ru"});
assert.equal(tools.presets().length,8,"Updating a preset works at capacity.");
assert.throws(()=>tools.savePreset({name:"Overflow"}),/8 presets/u);
tools.removePreset(7);
assert.equal(tools.presets().length,7);

failWrites=true;
assert.throws(()=>tools.savePhrase({source:"not saved",translation:"x",target:"en"}),/storage unavailable/u);
failWrites=false;
assert.equal(tools.lookup(tools.phrases(),"en","not saved"),"");

const broken=vm.createContext({localStorage:{getItem:()=>"{"}});
vm.runInContext(fs.readFileSync(new URL("../reader/model-data.js",import.meta.url),"utf8"),broken);
vm.runInContext(source,broken);
assert.deepEqual(JSON.parse(JSON.stringify(vm.runInContext("FerryReaderTools.phrases()",broken))),[]);
const blocked=vm.createContext({localStorage:{getItem:()=>{throw Error("private mode");}}});
vm.runInContext(fs.readFileSync(new URL("../reader/model-data.js",import.meta.url),"utf8"),blocked);
vm.runInContext(source,blocked);
assert.deepEqual(JSON.parse(JSON.stringify(vm.runInContext("FerryReaderTools.presets()",blocked))),[]);

console.log("Reader tools preserve exact phrase matching, validate and bound saved data, and handle unavailable storage.");
