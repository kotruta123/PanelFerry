import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import {chrome,openChromium} from "./chromium.mjs";
import {fixtureServer} from "./fixture-server.mjs";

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

let owner="reader-one";
const local=vm.createContext({localStorage:context.localStorage,FerryAccount:{localNamespace:()=>owner}});
for(const name of ["model-data","reader-tools","dialogue"])
  vm.runInContext(fs.readFileSync(new URL("../reader/"+name+".js",import.meta.url),"utf8"),local);
const memory=vm.runInContext("FerryReaderTools",local),dialogue=vm.runInContext("FerryDialogue",local);
memory.savePhrase({source:"No",sourceLang:"es",target:"ru",translation:"Нет"});
memory.savePhrase({source:"No",sourceLang:"es",target:"ru",translation:"Не надо"});
assert.throws(()=>memory.savePhrase({source:"No",sourceLang:"en",target:"ru",translation:"Нет!"}),/80 phrases/);
const learned=memory.phrases();
assert.equal(learned.length,80);
const index=dialogue.savedLookup(learned,"ru");
for(const [text,from,expected] of [["No","es","Не надо"],["No","en",""],["no","es",""],["No!","es",""]]){
  assert.equal(memory.lookup(learned,"ru",text,from),expected);
  assert.equal(index(text,from)||"",expected);
}
assert.throws(()=>memory.savePhrase({source:"A".repeat(241),sourceLang:"es",target:"ru",translation:"Нет"}));
owner="reader-two";
assert.equal(memory.phrases().length,79);
memory.savePhrase({source:"好",sourceLang:"zh",target:"ru",translation:"Ладно"});
assert.equal(memory.lookup(memory.phrases(),"ru","好","zh-Hant"),"Ладно");
assert.equal(memory.lookup(memory.phrases(),"ru","好","ja"),"");
memory.removePhrase(79);
owner="reader-one";assert.equal(memory.phrases().length,80);
owner="";assert.equal(memory.phrases().length,79);
assert.throws(()=>memory.savePhrase({source:"Hi",sourceLang:"en",target:"ru",translation:"Привет"}));

if(chrome){
  const site=await fixtureServer();
  let browser;
  try{
    browser=await openChromium("about:blank");
    const {evaluate,until,call}=browser;
    await call("Network.enable");await call("Network.setBlockedURLs",{urls:["https://*"]});
    await call("Page.navigate",{url:site.url});
    const click=async selector=>{
      const el="document.querySelector("+JSON.stringify(selector)+")";
      await until(el+"?.disabled===false");await evaluate(el+".click()");
    };
    await click("[data-tour=skip]");
    await click("[data-do=sample]");await click("[data-do=target][data-val=ru]");
    await click(".overlay:not([hidden])");await click("[data-do=editLine]");
    assert.equal(await evaluate('!!document.querySelector("#rememberTranslation")'),false);
    await click("#modal [data-do=close]");
    await evaluate('window.profile={verified:true};FerryAccount.profile=()=>profile;FerryAccount.localNamespace=()=>"fixture";void 0');
    await click(".overlay:not([hidden])");await click("[data-do=editLine]");
    assert.equal(await evaluate('document.querySelector("#rememberTranslation").checked'),false);
    await evaluate('document.querySelector("#lineTarget").value="Успеем на паром?"');
    await click("#rememberTranslation");await click("#dialogueForm [type=submit]");
    await until('!document.querySelector("#dialogueForm")');
    assert.equal(await evaluate("FerryReaderTools.phrases().length"),1);
    await call("Page.reload");
    await until('document.readyState==="complete"&&!!document.querySelector("#openform")');
    await evaluate('FerryAccount.localNamespace=()=>"fixture";void 0');
    const result=await evaluate("("+async function nextChapter(){
      const region={text:FERRY_SAMPLE.items[1].regions[0].text,lang:"ja",confidence:1};
      const doc={lang:"ja",items:[{type:"image",regions:[region]}]};
      const result=await FerryDevice.translate(doc,"ru","",()=>{},()=>false,()=>true,
        {engine:"device",savedPhrases:FerryReaderTools.phrases()});
      return result.items[0].regions[0];
    }+")()");
    assert.equal(result.translated,"Успеем на паром?");
    assert.equal(result.translationProvider,"Saved translation");
  }finally{await browser?.close();await site.close();}
}

console.log("Reader tools preserve exact phrase matching, validate and bound saved data, and handle unavailable storage.");
