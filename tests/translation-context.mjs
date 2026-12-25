import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";

// The phrase table and agreement passes are real. No chapter data or
// credentials leave this process; network and native model calls are fakes.
const memory=new Map(),session=new AbortController(),native=[],packs=[],requests=[];
const env=vm.createContext({
  AbortController,URL,console,clearTimeout,setInterval,clearInterval,
  setTimeout:(fn,ms)=>setTimeout(fn,ms).unref(),document:{hidden:false},
  FerryData:{
    read:async(_,keys)=>keys.map(key=>memory.get(key)),
    write:async(_,pairs)=>pairs.forEach(([key,value])=>memory.set(key,value))
  },
  FerryAccount:{profile:()=>({verified:true}),aiSession:async()=>session.signal,relayToken:async()=>"fixture"},
  FERRY_WEB_CONFIG:{aiOrigin:"https://fixture.invalid"},
  PanelHost:{compact:raw=>{
    const r=JSON.parse(raw);
    native.push(r);
    env.panelDeviceReply({id:r.id,texts:r.texts.map((line,i)=>"Пример "+(line.match(/\d+$/u)?.[0]??i)+".")});
  }},
  Worker:class {
    postMessage({id,pair,texts}){
      packs.push([pair,[...texts]]);
      queueMicrotask(()=>this.onmessage({data:{id,texts:texts.map(()=>pair.endsWith("-en")?"Tomorrow.":"Завтра.")}}));
    }
    terminate(){}
  }
});
env.window=env;
for(const name of ["model-data","effects","dialogue","linguistics","horde","cloud-ai","device","flow"])
  vm.runInContext(readFileSync(new URL("../reader/"+name+".js",import.meta.url),"utf8"),env);
const dialogue=vm.runInContext("FerryDialogue",env);
// Change only the local input of a complete countdown. Preserve durations,
// indirect questions, quoted text and ambiguous nouns without scene cues.
for(const [lang,text,expected,prior] of [
  ["ja","電車はあと9分で出るよ。","電車は9分後に出発するよ。"],
  ["ja","船はあと3時間で出る？","船はあと3時間で出る？"],
  ["ja","バスはあと7分で着く。","バスはあと7分で着く。"],
  ["zh","小陈，离开船还有21分钟。","小陈，船将在21分钟后离开。"],
  ["zh-Hant","離開船還有5分鐘！","船將在5分鐘後離開！"],
  ["zh","我离开船舱。","我离开船舱。"],
  ["zh","别把票给他！","不要把这张票给他！","开船了！"],
  ["zh","别把票给他！","别把票给他！","投票了。"],
  ["es","Pablo, faltan 17 minutos para medianoche.","Pablo, quedan 17 minutos hasta medianoche."],
  ["es","Faltan 3 minutos para mediodía.","quedan 3 minutos hasta mediodía."],
  ["es","¿Faltan 2 minutos para medianoche?","¿Faltan 2 minutos para medianoche?"],
  ["ko","막차를 놓치지 마!","마지막 버스를 놓치지 마!","버스 정류장은 어디야?"],
  ["ko","막차를 놓치지 마세요!","마지막 기차를 놓치지 마세요!","기차가 옵니다."],
  ["ko","막차를 놓치지 마!","막차를 놓치지 마!","기차역 버스 정류장"],
  ["ko","막차를 놓치지 마!","막차를 놓치지 마!"]
])assert.equal(dialogue.localInput(text,lang,prior),expected);
assert.equal(dialogue.localReply("¿Ni siquiera hasta medianoche?","es","ru"),"Даже до полуночи?");
assert.equal(dialogue.localReply("那应该交给谁？","zh","en"),"Then who should get it?");
assert.equal(dialogue.localReply("魔藥大賽？","zh-Hant","ru"),"Конкурс зелий?");
assert.equal(dialogue.localReply("…포션 대회가","ko","en"),"…Potion contest");
assert.equal(dialogue.localReply("대회","ko","en"),undefined);
const flow=vm.runInContext("FerryFlow",env);
const translate=async(lang,rows,to,engine="device",options={})=>{
  const regions=rows.map(row=>({lang,...(typeof row==="string"?{text:row}:row)}));
  const result=await env.FerryDevice.translate({lang,items:[{type:"image",regions}]},to,"",()=>{},()=>true,()=>true,
    {engine,...options});
  return Array.from(result.items[0].regions);
};
const lines=rows=>Array.from(rows,row=>row.translated);
const questions={
  ja:"どうして？",ko:"왜?",zh:"为什么？",en:"Why?",es:"¿Por qué?"
};
const expected={ja:"どうして？",ko:"왜?","zh-Hans":"为什么？","zh-Hant":"為什麼？",en:"Why?",es:"¿Por qué?",ru:"Почему?"};
let directions=0;
for(const [lang,text] of Object.entries(questions))for(const [to,answer] of Object.entries(expected)){
  if(lang===to)continue;
  for(const mode of ["device","portable"]){
    const [region]=await translate(lang,[text],to,mode);
    assert.equal(region.translated,answer,lang+" → "+to+" via "+mode);
    assert.equal(region.translationProvider,"Translation memory");
    directions++;
  }
}
assert.deepEqual(lines(await translate("en",["I'M ALL EARS.","COUNT ON ME!"],"es")),["Te escucho.","¡Cuenta conmigo!"]);
assert.deepEqual(lines(await translate("es",["¿QUÉ?","Cuenta conmigo.","¡Gracias!"],"ru")),["Что?","Положись на меня.","Спасибо!"]);
assert.deepEqual(lines(await translate("es",["… AH, ESTO.","No sólo da lástima, quizá sea algo ingenua…",
  "MÁS ALLÁ DE DAR LÁSTIMA, TAL VEZ SEA UN POCO TIERNO…"],"ru")),
  ["…А, вот это.","Пожалуй, она не только жалка, но и немного наивна…","Может, он не только жалок, но и немного мил…"]);
assert.equal(dialogue.localReply("Tal vez sea un poco tierno…","es","ru"),undefined);
assert.equal(dialogue.localReply("Ah, esto es distinto.","es","ru"),undefined);
assert.deepEqual(lines(await translate("ja",["大丈夫？","大丈夫。"],"ru")),["Ты в порядке?","Я в порядке."]);
assert.deepEqual(lines(await translate("ko",["괜찮아?" ,"괜찮아."],"en")),["Are you okay?","I’m okay."]);
assert.deepEqual(lines(await translate("zh",["你没事吧？","没事。"],"es")),["¿Estás bien?","Estoy bien."]);
for(const [lang,text,before] of [["ja","大丈夫。","手伝おうか？"],["ko","괜찮아.","도와줄까?"]]){
  assert.deepEqual(lines(await translate(lang,[text],"ru","portable",{neighbors:{before:[{text:before,lettering:true,lang}]}})),["Не надо."]);
  assert.equal(dialogue.localReply(text,lang,"ru"),undefined,"Do not guess a reply with no antecedent.");
}
for(const [lang,text,apology,thanks] of [
  ["ja","大丈夫です。","ごめんなさい。","ありがとうございます！"],
  ["ko","괜찮아요.","미안해요.","감사합니다!"],
  ["zh","没事。","对不起。","谢谢你！"],
  ["en","No problem.","I’m sorry.","Thanks!"],
  ["es","No hay problema.","Perdón.","¡Gracias!"]
]){
  for(const [before,answer] of [[apology,"Ничего страшного."],[thanks,"Не за что."]]){
    for(const mode of ["device","portable"]){
      assert.deepEqual(lines(await translate(lang,[text],"ru",mode,{neighbors:{before:[{text:before,lettering:true,lang}]}})),[answer]);
    }
  }
  assert.equal(dialogue.localReply(text,lang,"ru"),undefined);
  assert.equal(dialogue.localReply(text,lang,"ru",thanks+"?"),undefined);
  assert.equal(dialogue.localReply(text,lang,"ru","A said: "+apology),undefined);
}
assert.equal(dialogue.localReply("大丈夫ですか？","ja","ru","ありがとう！"),"Ты в порядке?");
assert.equal(dialogue.localReply("괜찮아요.","ko","ru","다쳤어요?"),"Я в порядке.");
assert.equal(dialogue.localReply("大丈夫です。","ja","ru","手伝いましょうか？"),"Не надо.");
assert.equal(dialogue.localReply("Wait for me!","en","es"),undefined);
assert.deepEqual(lines(await translate("en",[{text:"Thanks!",edited:true,translated:"Edited!"},"Why?"],"es","portable",{
  savedPhrases:[{source:"Why?",target:"es",translation:"Guardado"}]
})),["Edited!","Guardado"]);
assert.equal(native.length+packs.length,0);
console.log(directions+" source/target/mode combinations for short dialogue, idioms, contextual replies and manual edits passed without a model call.");

for(const text of ["谁？","え？","헉!","Huh?","¿Eh?","砰","ドキドキ","¡PUM!"])
  assert.equal(dialogue.sensible(text,.98,true),true,text);
assert.equal(dialogue.sensible("砰",.55,true),false);
const joined=dialogue.finish([
  {box:[.2,.1,.4,.05],text:"¡PUM!",confidence:.94,cropped:true},
  {box:[.2,.155,.4,.05],text:"¿Qué?",confidence:.97,cropped:true}
],700,1000,()=>"es");
assert.deepEqual(Array.from(joined,row=>row.text),["¡PUM!","¿Qué?"]);
assert.deepEqual(lines(await translate("es",Array.from(joined),"ru")),["БАХ!","Что?"]);
assert.equal(native.length,0);
assert.equal(dialogue.clean("¡ST DE TODOS MODOS VAMOS A VIVTR JUNTOS!","es"),"¡SI DE TODOS MODOS VAMOS A VIVIR JUNTOS!");
assert.equal(dialogue.clean("BUENO, ESTÁ BIEN… Sl ESO ES LO QUE QUIERE.","es"),"BUENO, ESTÁ BIEN… SI ESO ES LO QUE QUIERE.");
assert.equal(dialogue.clean("ST. PAUL","es"),"ST. PAUL");
assert.equal(dialogue.clean("SENORITA, ¿SENOR RUIZ?","es"),"SEÑORITA, ¿SEÑOR RUIZ?");

const chapter=Array.from({length:48},(_,i)=>"大城里的那个人 "+i);
for(let read=0;read<2;read++)assert.ok((await translate("zh-Hans",chapter,"ru")).every(row=>!row.translationIssue));
assert.deepEqual(native.map(r=>r.texts.length),[24,24]);
const pivot=["明天再见。","我们明天见。"];
for(let read=0;read<2;read++)assert.deepEqual(lines(await translate("zh-Hant",pivot,"ru","portable")),["Завтра.","Завтра."]);
assert.deepEqual(packs,[["zh-en",pivot],["en-ru",["Tomorrow."]]]);
console.log("Printed SFX stay separate from dialogue. 48 native lines took two batches; two identical English pivots required one decode. Re-reads hit the cache.");

const targets=[
  ["えっ？","えっ？","ja","es"],["Hello!","Hello!","en","es"],["Hello!","欢迎！","zh","ja"],
  ["What?","어디?","ko","zh-Hans"],["จริง","No","es","ko"],["Pourquoi�","Why?","en","fr"],
  ["He left.","¿Se fue?","es","en"]
];
for(const [value,text,lang,target] of targets)assert.equal(env.FerryDevice.usableDialogue(value,text,lang,target),false);
assert.equal(env.FerryDevice.usableDialogue("¡No!","No!","en","es"),true);
const spanish=["Ayer vi a Ana.","Se lo di.","Después vino Pedro.","Se lo di."];
const russian=["Вчера я видела Ану.","Я отдала это ей.","Потом пришёл Педро.","Я отдала это ему."];
env.fetch=async(_,options)=>{
  const request=JSON.parse(options.body);requests.push(request);
  return {ok:true,status:200,json:async()=>({texts:request.positions.map(position=>russian[position])})};
};
const longContext={chapter:"La cita",translationNotes:"Marta is narrating.",neighbors:{
  before:[{text:"A".repeat(2000),lang:"es",lettering:true}],after:[{text:"Z".repeat(2000),lang:"es",lettering:true}]
}};
for(let read=0;read<2;read++)assert.deepEqual(lines(await translate("es",spanish,"ru","ai",longContext)),russian);
assert.equal(requests.length,1);
assert.deepEqual(requests[0].positions,[0,1,2,3]);
assert.match(requests[0].context,/\[1\] Se lo di\.\n\[2\] Después vino Pedro\.\n\[3\] Se lo di\./u);
assert.ok(requests[0].context.length<=1600);
const retry=spanish.map((text,i)=>({text,...(i===3?{translationIssue:"retry"}:{translated:russian[i],translationProvider:"Context AI"})}));
assert.deepEqual(lines(await translate("es",retry,"ru","ai",{chapter:"Other context",retrying:true})),russian);
assert.deepEqual(requests.at(-1).positions,[3]);
assert.deepEqual(requests.at(-1).texts,["Se lo di."]);
console.log("Mock Context AI keeps identical Spanish lines separate by speaker and retries just one missing line in its original scene slot.");

// The same words can follow a female narrator, a male narrator or a new
// speaker. The genders in this fixture are explicit in the Spanish only.
const rows=[
  {text:"ESTOY SEGURA.",outlined:true},{text:"YO LO SABÍA.",outlined:true},
  {text:"YO LO SABÍA."},{text:"ESTOY SEGURO.",outlined:true},{text:"YO LO SABÍA.",outlined:true}
];
env.fetch=async(_,options)=>{
  const request=JSON.parse(options.body);requests.push(request);
  const texts=["Я был уверен.","Я знал.","Я знал.","Я была уверена.","Я знала."];
  return {ok:true,status:200,json:async()=>({texts})};
};
assert.deepEqual(lines(await translate("es",rows,"ru","ai")),["Я была уверена.","Я знала.","Я знал.","Я был уверен.","Я знал."]);
assert.match(requests.at(-1).context,/\[1\] \[speaker: female\] YO LO SABÍA\.\n\[2\] YO LO SABÍA\./u);
env.PanelHost.compact=raw=>{
  const r=JSON.parse(raw);native.push(r);
  env.panelDeviceReply({id:r.id,texts:r.texts.map(()=> "Я думал.")});
};
for(const [prior,answer] of [["Estoy cansada.","Я думала."],["Estoy cansado.","Я думал."],["Estoy cansada.","Я думала."]]){
  const neighbors={before:[{text:prior,lang:"es",caption:true,lettering:true}]};
  assert.deepEqual(lines(await translate("es",[{text:"Pensaba.",outlined:true}],"ru","device",{neighbors})),[answer]);
}
assert.equal(native.length,4,"The same caption should reuse the right voice, but not another narrator's cached form.");

for(const [line,expected] of [
  ["明日は晴れるかな","明日は晴れた天気になるかな"],["週末には晴れそう。","週末には晴れた天気になりそう。"],
  ["金曜の朝も晴れますか？","金曜の朝も晴れた天気になりますか？"],["昨日は晴れた。","昨日は晴れた天気になった。"],
  ["今日は気分が晴れる。","今日は気分が晴れる。"],["疑いが晴れる。","疑いが晴れる。"],
  ["明日は晴れた天気になるかな","明日は晴れた天気になるかな"],
  ["明日は晴れて卒業です。","明日は晴れて卒業です。"]
])assert.equal(dialogue.localInput(line,"ja"),expected);
const forecast="日曜日は晴れるでしょう。";
env.PanelHost.compact=raw=>{
  const r=JSON.parse(raw);native.push(r);
  env.panelDeviceReply({id:r.id,texts:["Интересно, будет ли это солнечно в воскресенье."]});
};
const [prediction]=await translate("ja",[forecast],"ru");
assert.equal(prediction.text,forecast);
assert.equal(prediction.translated,"Интересно, будет ли солнечно в воскресенье.");
assert.deepEqual(native.at(-1).texts,["日曜日は晴れた天気になるでしょう。"]);
await env.FerryDevice.translate({lang:"ja",items:[{type:"text",lang:"ja",text:"明日は晴れるかな"}]},
  "ru","",()=>{},()=>true,()=>true,{engine:"device"});
assert.deepEqual(native.at(-1).texts,["明日は晴れた天気になるかな"]);
env.PanelHost.compact=raw=>{
  const {id}=JSON.parse(raw);
  env.panelDeviceReply({id,texts:["Если все равно мы будем ждать, остальная часть нашей жизни ...!",
    "Если все равно вы хотите, я останусь!","Ну, все в порядке ... Если это то, что ты хочешь.",
    "Согласны, Господь Мужа?","Пусть Господь поможет."]});
};
assert.deepEqual(lines(await translate("es",["¡Si de todos modos vamos a esperar el resto de nuestras vidas…!",
  "¡Si de todos modos quiere, me quedo!","Bueno, está bien… Si eso es lo que quieres.",
  "¿De acuerdo, señor esposo?","Que el Señor nos ayude."],"ru","device",{fresh:true})),[
  "Всё равно мы будем ждать всю оставшуюся жизнь…!","Если все равно вы хотите, я останусь!",
  "Ладно, хорошо… Если ты этого хочешь.","Согласны, господин супруг?","Пусть Господь поможет."
]);

const balloons=["…AH, ESTO.","MÁS ALLÁ DE DAR LÁSTIMA, TAL VEZ SEA UN POCO TIERNO…","¿VERDAD, SEÑOR ESPOSO ZORRA?"];
env.fetch=async(_,options)=>{
  const request=JSON.parse(options.body);requests.push(request);
  const texts=["…А, вот оно что.","Мне его не только жалко. Он даже немного милый…","Правда, господин муж-лис."];
  return {ok:true,status:200,json:async()=>({texts})};
};
const recovered=await translate("es",balloons,"ru","ai");
assert.equal(requests.at(-1).texts.length,3);
assert.ok(recovered.every(row=>!row.translationIssue&&dialogue.needsLettering(row)));
assert.equal(recovered.at(-1).translated,"Правда, господин муж-лис?");

const story={title:"Encuentro",target:"ru",items:Array.from({length:18},(_,i)=>({
  type:"image",outputTarget:"ru",regions:[{lang:"es",text:i===2?"Me llamo Ángela.":i===17?"¡ÁNGELA!":"Una tarde "+i+" en la ciudad.",
    translated:i===2?"Меня зовут Анхела.":"Вечер "+i+" в городе."}]
}))};
const memoryAtEnd=flow.lineContext(story,17,story.items[17].regions[0]).chapter;
assert.match(memoryAtEnd,/Me llamo Ángela. → Меня зовут Анхела./u);
console.log("Spanish → Russian typed speaker cues, cache isolation, chapter introductions, and the sample caption/question pipeline passed with simulated drafts.");

const supplemental=[
  ["ja","es",["君の話を","聞きたい。"],"Quiero escuchar | tu historia.",["Quiero escuchar","tu historia."]],
  ["zh-Hant","ko",["如果","今天下雨就回家。"],"오늘 비가 오면 | 집에 갈게.",["오늘 비가 오면","집에 갈게."]],
  ["en","ja",["We stayed because","it was raining."],"雨が降っていたから | 残った。",["雨が降っていたから","残った。"]],
  ["es","zh-Hans",["Te llamo porque","quiero hablar."],"我给你打电话 | 是想聊聊。",["我给你打电话","是想聊聊。"]],
  ["ko","es",["그걸 보고도","믿지 않았다."],"Incluso después de verlo | no lo creí.",["Incluso después de verlo","no lo creí."]]
];
let hordeCalls=0;
env.fetch=async(url,{body})=>{
  if(url.endsWith("/models"))return {ok:true,json:async()=>({data:[{id:"Qwen/Qwen4-35B-A3B",context_length:8192,top_provider:{max_completion_tokens:512}}]})};
  const {messages}=JSON.parse(body),data=JSON.parse(messages[1].content);
  const fixture=supplemental[hordeCalls++];
  assert.equal(Object.keys(data.lines).length,1);
  assert.equal(data.lines[0].toLowerCase(),fixture[2].join(" | ").toLowerCase());
  return {ok:true,json:async()=>({choices:[{finish_reason:"stop",message:{content:JSON.stringify({0:fixture[3]})}}]})};
};
for(const [lang,target,texts,,expected] of supplemental){
  assert.deepEqual(lines(await translate(lang,texts,target,"horde")),expected);
}
assert.equal(hordeCalls,5);
console.log("Five simulated AI Horde exchanges kept split sentences together and restored the translated bubble order.");

let entered,active=true;
const started=new Promise(resolve=>entered=resolve);
env.fetch=(_,options)=>new Promise((resolve,reject)=>{
  options.signal.addEventListener("abort",()=>reject(Error("Stopped.")),{once:true});
  entered();
});
const running=env.FerryDevice.translate({lang:"ko",items:[{type:"image",regions:[{lang:"ko",text:"서둘러요."}]}]},
  "en","",()=>{},()=>true,()=>active,{engine:"ai"});
await started;
active=false;
env.FerryDevice.cancel();
await assert.rejects(running,/Paused/u);
let calls=0;
env.fetch=async()=>++calls===1?{status:429,json:async()=>({error:"Reader limit."})}:
  {ok:true,status:200,json:async()=>({texts:["It’s okay."]})};
const beforeLogout=await translate("ja",["大丈夫です。"],"en","ai");
assert.equal(beforeLogout[0].translationIssue,"Reader limit.");
const assisted=await translate("ja",["大丈夫。"],"en","device",{contextAI:true,
  neighbors:{before:[{text:"手伝おうか？",lang:"ja",lettering:true}]}});
assert.equal(assisted[0].translated,"No, I’m good.");
assert.equal(assisted[0].aiIssue,"Reader limit.");
session.abort();
const nextSession=new AbortController();
env.FerryAccount.aiSession=async()=>nextSession.signal;
assert.deepEqual(lines(await translate("ja",["大丈夫です。"],"en","ai")),["It’s okay."]);
assert.equal(calls,2);
console.log("Pause aborts an in-flight cloud call, and a previous reader's quota cooldown does not block the next login.");

// Interleaved OCR languages should use one short request per language, not
// one per arbitrary group of eight DOM elements. Keep a full scene per lane.
const cloudCalls=[],waits=[];
env.setTimeout=(fn,ms)=>{
  if(ms>10000)waits.push(ms);
  return setTimeout(fn,ms);
};
const reply=texts=>({ok:true,status:200,json:async()=>({texts})});
const sourceLines={ja:"また明日",ko:"내일 봐",zh:"明天见",en:"See you tomorrow",es:"Hasta mañana"};
const mixed=Array.from({length:3},(_,n)=>Object.entries(sourceLines).map(([lang,line])=>({lang,text:line+" "+n+"."}))).flat();
env.fetch=async(_,options)=>{
  const body=JSON.parse(options.body);cloudCalls.push(body);
  return reply(body.texts.map((_,i)=>"До завтра "+i+"."));
};
const mixedResult=await translate("en",mixed,"ru","device",{contextAI:true,fresh:true});
assert.equal(cloudCalls.length,5);
assert.ok(cloudCalls.every(batch=>batch.texts.length===3&&batch.texts.every(t=>t.toLowerCase().startsWith(sourceLines[batch.from].toLowerCase()))));
assert.ok(waits.every(ms=>ms===15000)&&waits.length===5);
assert.ok(mixedResult.every((row,i)=>row.translated==="До завтра "+Math.floor(i/5)+"."));

let preview;
const order=[];
env.fetch=async(_,options)=>{
  const body=JSON.parse(options.body);
  order.push(body.dialogue?"scene":"title");
  if(!body.dialogue)assert.equal(preview,"See you tomorrow.");
  return reply([body.dialogue?"See you tomorrow.":"Farewell"]);
};
await env.FerryDevice.translate({lang:"es",title:"Despedida",items:[
  {type:"image",regions:[{lang:"es",text:"Hasta mañana."}]}
]},"en","",()=>{},()=>true,()=>true,{engine:"ai",fresh:true,
  preview:items=>{preview=items[0].regions[0].translated;order.push("preview");}});
assert.deepEqual(order,["scene","preview","title"]);
assert.equal(waits.at(-1),35000);
env.fetch=async()=>reply(Array(2).fill("It was the first time I had ever seen such a place."));
const copied=await translate("ja",["初めて見る場所だ。","それはどこにあるの？"],"en","ai");
assert.ok(copied.every(row=>row.translationIssue),"Reject adjacent long copied replies to different sources.");
const priorSession=env.FerryAccount.aiSession;
env.FerryAccount.aiSession=async()=>{throw Error("Offline token refresh");};
let posted=false;
env.fetch=async()=>{posted=true;throw Error("Unexpected request");};
const offlineAuto=await translate("zh",["谁？"],"es","device",{contextAI:true,fresh:true});
assert.equal(offlineAuto[0].translated,"¿Quién?");
assert.equal(posted,false);
await assert.rejects(translate("zh",["谁？"],"es","ai",{fresh:true}),/Offline token refresh/);
env.FerryAccount.aiSession=priorSession;
console.log("15 interleaved multilingual bubbles use five cloud batches. Early previews, copied-output checks and automatic-only offline fallback passed.");

let rolePrompt;
env.fetch=async(_,options)=>{
  const body=JSON.parse(options.body);
  rolePrompt=JSON.parse(body.messages[1].content);
  return {ok:true,json:async()=>({choices:[{finish_reason:"stop",message:{content:JSON.stringify({0:"Cuando…",1:"¡Ven aquí!"})}}]})};
};
const styles=await translate("en",[{text:"When",outlined:true},{text:"Come here!"}],"es","horde",{fresh:true});
assert.deepEqual(lines(styles),["Cuando…","¡Ven aquí!"]);
assert.match(rolePrompt.context,/Possible narration at positions: 0\./u);
assert.deepEqual(Object.values(rolePrompt.lines),["When","Come here!"],"Do not join a character's speech to a preceding caption.");

env.FerryLanguage.describe=snapshot=>structuredClone(snapshot);
const storyCalls=[];
env.fetch=async(_,options)=>{
  const body=JSON.parse(options.body);storyCalls.push(body);
  return reply(body.texts.map(text=>text==="A warm day"?"Un día cálido":"Una tarde "+text.match(/\d+/u)[0]+"."));
};
const prose={lang:"en",title:"A warm day",comic:false,items:Array.from({length:15},(_,i)=>({
  type:"text",lang:"en",text:"An evening "+i+"."
}))};
let finish;
const storyDone=new Promise(resolve=>finish=resolve);
const paragraphs=await flow.create(prose,{}, {finished:finish});
paragraphs.select("es","",{engine:"ai",fresh:true});
await storyDone;
assert.equal(paragraphs.status().ready,15);
assert.deepEqual(storyCalls.map(r=>r.texts.length),[8,8],"The heading takes a slot in the first prose batch.");
assert.match(storyCalls[1].context,/An evening 6\. → Una tarde 6\./u);
assert.ok(storyCalls.every(r=>r.context.length<=1600&&r.texts.join("").length<=1900));
const privateStory=structuredClone(story);
privateStory.items[2].regions[0].translationProvider="Saved translation";
privateStory.items[2].regions[0].translated="Personal note";
assert.doesNotMatch(flow.lineContext(privateStory,17,privateStory.items[17].regions[0]).chapter,/Personal note/u);

let giveScan,deadline,submitted,done;
const stalled=new Promise(resolve=>giveScan=resolve),sent=new Promise(resolve=>submitted=resolve),complete=new Promise(resolve=>done=resolve);
env.FerryLanguage.analyze=async(_s,_p,active,_d,_o,hooks)=>{
  for(const [i,row] of hooks.page.items.entries()){
    if(i===1)await stalled;
    if(!active())return;
    row.ocr="ready";row.regions=[{lang:"en",text:"Panel "+i+"."}];hooks.ready(i);
  }
};
const sparseRequests=[];
env.fetch=async(_,options)=>{
  const body=JSON.parse(options.body);sparseRequests.push(body);
  submitted();
  return reply(body.texts.map(text=>"Viñeta "+text.match(/\d+/u)[0]+"."));
};
env.setTimeout=(fn,ms)=>{
  if(ms===750){deadline=fn;return;}
  return setTimeout(fn,ms);
};
const sparse=await flow.create({lang:"en",title:"",comic:true,items:[0,1].map(()=>({type:"image",ocr:"pending",regions:[]}))},
  {},{finished:done});
sparse.select("es","",{engine:"device",contextAI:true,fresh:true});
assert.equal(sparseRequests.length,0);
assert.equal(typeof deadline,"function");
deadline();
await sent;
assert.deepEqual(sparseRequests[0].texts,["Panel 0."]);
giveScan();await complete;
assert.equal(sparse.status().ready,2);
assert.equal(sparseRequests.length,2);
sparse.applyPermit({chapterKey:"previous"});
sparse.doc.items[1].regions[0].edited=true;
const preserved=sparse.doc.items[1].regions[0];
sparse.applyPermit({contextAI:false,cloudVision:false,chapterKey:undefined,cloudFallback:"Cloud AI is unavailable."});
assert.equal(sparse.header().options.chapterKey,undefined);
assert.equal(sparse.header().options.contextAI,false);
assert.equal(sparse.status().aiIssue,"Cloud AI is unavailable.");
assert.equal(sparse.doc.items[1].regions[0],preserved,"Local retry permits preserve prior manual edits.");
assert.equal(sparse.status().ready,2);
console.log("Cloud scheduling bounds the first OCR wait; mixed speaker roles, prose continuity, and private phrase isolation passed.");

const denseCalls=[];
env.fetch=async(_,options)=>{
  const body=JSON.parse(options.body);denseCalls.push(body);
  return reply(body.texts.map(text=>"La puerta "+text.match(/\d+/u)[0]+"."));
};
const dense=Array.from({length:11},(_,n)=>"The door "+n+".");
await translate("en",dense,"es","ai",{fresh:true,translationNotes:"The narrator is a child."});
assert.deepEqual(denseCalls.map(request=>request.texts.length),[8,3]);
assert.match(denseCalls[1].context,/The door 7\. → La puerta 7\./u);
assert.match(denseCalls[1].context,/The narrator is a child\./u);
assert.ok(denseCalls.every(request=>request.context.length<=1600));

// One supplementary Han character straddles the old 470-unit split.
const proseSource="夏".repeat(469)+"𠀋"+"海".repeat(300);
const chunks=[];
env.fetch=async(_,options)=>{
  const body=JSON.parse(options.body);chunks.push(...body.texts);
  return reply(body.texts.map((_,i)=>["天色已晚。","我们走吧。"][i]));
};
const longProse=await env.FerryDevice.translate({lang:"ja",items:[{type:"text",lang:"ja",text:proseSource}]},
  "zh-Hans","",()=>{},()=>true,()=>true,{engine:"ai",fresh:true});
assert.equal(chunks.join(""),proseSource);
assert.ok(chunks.every(part=>!/[\uD800-\uDFFF]/u.test(part)));
assert.equal(longProse.items[0].translated,"天色已晚。我们走吧。");

const chronology=[],cloud=vm.runInContext("FerryCloudAI",env),recover=cloud.recover;
cloud.recover=async()=>{chronology.push("image");return {};};
env.FerryLanguage.analyze=async(_s,_p,active,_d,_o,hooks)=>{
  const [good,missed]=hooks.page.items;
  assert.equal(good.ocr,"ready");
  assert.ok(active()&&missed.detailedRetry&&missed.ocr==="pending");
  Object.assign(missed,{ocr:"ready",ocrReview:false,regions:[{lang:"en",text:"Hurry up!"}]});
  hooks.ready(1);
};
env.fetch=async(_,options)=>{
  const body=JSON.parse(options.body);
  chronology.push(body.texts[0]);
  return reply([body.texts[0]==="Hurry up!"?"¡Date prisa!":"Se hace tarde."]);
};
let finishVision;
const visionDone=new Promise(resolve=>finishVision=resolve);
const deferredVision=await flow.create({lang:"en",title:"",comic:true,items:[
  {type:"image",ocr:"ready",regions:[{lang:"en",text:"It’s getting late."}]},
  {type:"image",ocr:"ready",ocrReview:true,regions:[]}
]},{},{finished:finishVision,image:async()=>({})});
deferredVision.select("es","",{engine:"ai",cloudVision:true,fresh:true});
await visionDone;
cloud.recover=recover;
assert.deepEqual(chronology,["It’s getting late.","image","Hurry up!"]);
assert.equal(deferredVision.status().ready,2);
console.log("Dense panels carry prior translated turns, CJK chunk boundaries remain intact, and later image review no longer blocks earlier speech.");

for(const [lang,source,to,missing,fixed,wrong] of [
  ["ja","誰？","es","Quién","¿Quién?","¿Dónde?"],["ko","언제?","ja","いつ","いつ？","なぜ？"],
  ["zh","哪里？","ko","어디","어디?","누구?"],["en","What?","zh-Hans","什么","什么？","为什么？"],
  ["es","¿Por qué?","en","Why","Why?","When?"]
]){
  env.fetch=async()=>reply([missing]);
  const [row]=await translate(lang,[source],to,"ai",{fresh:true});
  assert.equal(row.translated,fixed);
  assert.equal(env.FerryDevice.usableDialogue(wrong,source,lang,to),false);
}
assert.equal(env.FerryDevice.usableDialogue("What for?","¿Por qué?","es","en"),true,
  "Allow natural alternatives outside the exact standalone question vocabulary.");
console.log("Direct questions retain meaning and target punctuation across the five source languages.");

const whoAnswers={en:"Who?",es:"¿Quién?",ja:"誰？",ko:"누구?","zh-Hans":"谁？","zh-Hant":"誰？",
  ru:"Кто?",ro:"Cine?",de:"Wer?",fr:"Qui\u202f?",it:"Chi?",pt:"Quem?",uk:"Хто?",pl:"Kto?",
  tr:"Kim?",ar:"من؟",vi:"Ai?",th:"ใคร?",id:"Siapa?",hi:"कौन?"};
const small={
  ja:["誰？","ありがとう！","はい。","いいえ！","ごめん。","助けて！","急いで！","どこにいるの？"],
  ko:["누구?","고마워!","네.","아니!","미안.","살려 줘!","빨리!","어디 있어?"],
  zh:["谁？","谢谢！","是的。","不！","对不起。","救命！","快点！","你在哪儿？"],
  en:["Who?","Thanks!","Yes.","No!","Sorry.","Help!","Hurry!","Where are you?"],
  es:["¿Quién?","¡Gracias!","Sí.","¡No!","Lo siento.","¡Socorro!","¡Date prisa!","¿Dónde estás?"]
};
const exactModes=["device","portable"];
const savedNative=native.length,savedPacks=packs.length;
const installedTargets=vm.runInContext("Object.keys(FerryTargets)",env);
// Some tight OCR crops lose a question mark outside the character ink.
// The same word from a caption, weak read, or split line stays ambiguous.
const oneLine={cropped:true,confidence:.98,ink:[[.1,.2,.3,.04]]};
for(const [lang,text,answer] of [["ja","何","Что?"],["ja","誰ですか","Кто?"],["ko","누구","Кто?"],
  ["ko","뭐야","Что?"],["zh","什麼","Что?"],["es","¿Qué","Что?"]]){
  assert.equal(dialogue.localReply(text,lang,"ru","",oneLine),answer);
  for(const flags of [{display:true},{caption:true},{confidence:.85},{cropped:false},{ink:[...oneLine.ink,...oneLine.ink]},
    {seam:true},{incomplete:true},{unplaced:true}]){
    assert.equal(dialogue.localReply(text,lang,"ru","",{...oneLine,...flags}),undefined);
  }
}
assert.equal(dialogue.localReply("什么","zh","ru"),undefined);
assert.equal(dialogue.localReply("何","ja","ru","",{...oneLine,confidence:.96}),undefined);
assert.equal(dialogue.localReply("What","en","ru","",oneLine),undefined);
const noVision=dialogue.finish(["等等","什么","砰砰"].map((text,index)=>({
  text,box:[.15,.1+.25*index,.23,.04],confidence:index===2?.78:.97,cropped:true
})),720,1100,()=>"zh");
for(const mode of exactModes){
  const result=await translate("zh",noVision,"ru",mode);
  assert.deepEqual(lines(result),["Подожди","Что?","БАХ-БАХ!"]);
  assert.ok(result.every(row=>row.translationProvider==="Translation memory"));
}
let tinyCount=0;
for(const to of installedTargets){
  const first=to==="en"?"es":"en";
  const responses=to==="en"?["No hay problema.","es","Perdón.","Gracias."]:["No problem.","en","Sorry.","Thanks."];
  for(const cue of responses.slice(2)){
    const value=dialogue.localReply(responses[0],responses[1],to,cue);
    assert.ok(value&&env.FerryDevice.usableDialogue(value,responses[0],responses[1],to),to+" contextual response");
  }
  const targetLines=small[to]||small[first].map(text=>dialogue.localReply(text,first,to));
  assert.equal(targetLines[0],whoAnswers[to],to);
  env.fetch=async()=>reply([whoAnswers[to].replace(/[¿?？؟\u202f]/gu,"")]);
  const [restored]=await translate(first,[small[first][0]],to,"ai",{fresh:true});
  assert.equal(restored.translated,whoAnswers[to],"Restore a dropped question mark in "+to);
  for(const [lang,rows] of Object.entries(small)){
    if(lang===to)continue;
    for(const mode of exactModes){
      const result=await translate(lang,rows,to,mode);
      assert.deepEqual(lines(result),targetLines,lang+" → "+to+" via "+mode);
      assert.ok(result.every(row=>row.translationProvider==="Translation memory"&&!row.translationIssue));
      tinyCount+=result.length;
    }
  }
}
assert.equal(native.length,savedNative);
assert.equal(packs.length,savedPacks);
assert.equal(dialogue.localReply("네?","ko","en"),"Huh?");
assert.equal(dialogue.localReply("네.","ko","en"),"Yes.");
assert.equal(dialogue.localReply("¿Que?","es","ru"),"Что?");
assert.equal(dialogue.localReply("Si","es","en"),undefined);
assert.equal(dialogue.localReply("Para","es","en"),undefined);
assert.equal(dialogue.localReply("¡Para!","es","en"),"Stop!");
assert.equal(dialogue.localReply("My name is April.","en","it"),undefined);
for(const text of ["من؟","हाँ!","Ừ!","Où ?","ใคร?","Co?","لا","Tak!"])
  assert.equal(dialogue.sensible(text,.98,true),true,text);
console.log(tinyCount+" exact short replies across all 20 targets and both offline modes needed no model call.");

const corrections=[
  {source:"One.",target:"ru",translation:"Общий вариант."},
  {source:"One.",target:"ru",sourceLang:"en",translation:"Первый вариант."},
  {source:"One.",target:"ru",sourceLang:"es",translation:"Второй вариант."},
  {source:"秘密",target:"ru",sourceLang:"zh",translation:"Секрет."},
  {source:"秘密",target:"ru",sourceLang:"zh-Hant",translation:"Тайна."},
  {source:"Secret heading",target:"ru",sourceLang:"en",translation:"Скрытое название"},
  {source:"Private phrase",target:"ru",sourceLang:"en",translation:"Личное выражение"}
];
const lookup=dialogue.savedLookup(corrections,"ru");
assert.equal(lookup("One.","en"),"Первый вариант.");
assert.equal(lookup("One.","es"),"Второй вариант.");
assert.equal(lookup("One.","it"),"Общий вариант.");
assert.equal(lookup("ONE.","en"),undefined);
assert.equal(lookup("One!","en"),undefined);
assert.equal(lookup("秘密","zh-Hans"),"Секрет.");
assert.equal(lookup("秘密","zh-Hant"),"Тайна.");
assert.equal(lookup("秘密","ja"),undefined);
assert.equal(dialogue.savedLookup(corrections,"es"),undefined);
const privateRequests=[];
env.fetch=async(_,options)=>{
  const body=JSON.parse(options.body);
  privateRequests.push(body);
  return reply(body.texts.map(()=>"Нам пора идти."));
};
const personalSpeech={lang:"en",title:"Secret heading",comic:true,items:[
  {type:"image",ocr:"ready",regions:[
    {lang:"en",text:"One."},{lang:"en",text:"Private phrase"},
    {lang:"en",text:"Manual original",translated:"Моя правка.",edited:true}
  ]},
  {type:"image",ocr:"ready",regions:[{lang:"en",text:"We should go."}]},
  {type:"image",ocr:"ready",regions:[{lang:"en",text:"Private phrase"}]}
]};
let finishPrivate;
const privateDone=new Promise(resolve=>finishPrivate=resolve);
const personal=await flow.create(personalSpeech,{}, {finished:finishPrivate});
personal.select("ru","",{engine:"ai",savedPhrases:corrections,fresh:true});
await privateDone;
assert.equal(personal.doc.translatedTitle,"Скрытое название");
assert.equal(personal.header().privateTitle,true);
assert.deepEqual(Array.from(personal.doc.items[0].regions,r=>r.translated),["Первый вариант.","Личное выражение","Моя правка."]);
assert.equal(privateRequests.length,1);
assert.deepEqual(privateRequests[0].texts,["We should go."]);
const retryContext=flow.lineContext(personal.doc,1,personal.doc.items[1].regions[0],corrections);
assert.doesNotMatch(JSON.stringify([privateRequests,retryContext]),/Private|Manual|One\.|Secret|Скрытое|правка|Личное|вариант/u);
console.log("Language-specific corrections override generic matches without putting private titles, saved phrases or edits into AI requests.");

for(const [lang,intro,returning] of [
  ["ja","私はミレナです。","今日は学校で先生がミレナを待っている。"],
  ["zh","我叫小铃。","今天老师说小铃在学校。"],
  ["fr","Je m’appelle Élodie.","où est élodie ?"],
  ["de","Ich heiße Mila.","wo ist mila?"],
  ["ru","Меня зовут Вера.","где вера?"],
  ["es","Me llamo Ana.","ya está aquí ana."],
  ["en","My name is Mei.","where is mei?"]
]){
  const rows=Array.from({length:24},(_,i)=>({type:"image",outputTarget:"ro",regions:[{
    lang,text:i===6?intro:i===23?returning:["今日の話です。","学校に行った。","先生と老师。"][i%3]+i,
    translated:i===6?"Numele meu este …":"Exemplu de context mai vechi. ".repeat(4)+i
  }]}));
  const reference={target:"ro",comic:true,items:rows};
  const scene=()=>flow.lineContext(reference,23,rows[23].regions[0]).chapter;
  assert.ok(scene().includes(intro+" → Numele meu este …"),lang+" introduction must precede incidental word overlaps");
  assert.ok(scene().length<=1050);
  rows[6].regions[0].edited=true;
  assert.ok(!scene().includes("Numele meu este"),"An edited introduction must not be used by a provider.");
}
console.log("Long scenes preserve name introductions across seven source languages, without including later manual corrections.");

const repeatedFrames=["Estoy cansada.","Yo lo sabía.","Yo lo sabía.","Yo lo sabía.",
  "Estoy cansado.","Yo lo sabía.","Yo lo sabía.","Yo lo sabía."].map(text=>({text,outlined:true}));
const fallbackCalls=[];
let positions;
env.fetch=async(_,options)=>{
  const body=JSON.parse(options.body);positions=body.positions;
  return reply(body.texts.map(()=>null));
};
env.PanelHost.compact=raw=>{
  const {id,texts}=JSON.parse(raw);
  fallbackCalls.push(texts);
  env.panelDeviceReply({id,texts:texts.map(text=>text.startsWith("Estoy")?"Я устал.":"Я знал.")});
};
const repeatedRows=await translate("es",repeatedFrames,"ru","device",{contextAI:true,fresh:true});
assert.deepEqual(positions,[0,1,2,3,4,5,6,7],"A contextual model still sees all eight positions.");
assert.deepEqual(fallbackCalls,[["Estoy cansada.","Yo lo sabía.","Estoy cansado."]]);
assert.deepEqual(lines(repeatedRows),["Я устала.","Я знала.","Я знала.","Я знала.","Я устал.","Я знал.","Я знал.","Я знал."]);
console.log("Eight separate AI positions needed three local fallback inputs and retained both narrators’ voices.");

const visionHit={box:[.12,.26,.38,.09],confidence:.96,text:"ドキドキ",translated:"ドキドキ",lang:"ja"};
assert.equal(cloud.mergePanel([], [visionHit],"ru").regions[0].translated,"Тук-тук");
const noDraft={...visionHit,text:"砰砰",lang:"zh",translated:undefined};
assert.equal(cloud.mergePanel([], [noDraft],"ru").regions[0].translated,"БАХ-БАХ!");
for(const flags of [{text:"等等"},{confidence:.85},{box:[.9,.9,.8,.25]},{translated:42}]){
  assert.equal(cloud.mergePanel([], [{...noDraft,...flags}],"ru").added,0);
}
assert.equal(cloud.mergePanel([{...noDraft,chapterTerm:true,translated:"Свой вариант"}],[noDraft],"ru").added,0);
assert.equal(cloud.mergePanel([], [{...visionHit,text:"¡PUM!",translated:"¡PUM!",lang:"es"}],"th").regions[0].translated,"ปัง!");
assert.equal(cloud.mergePanel([], [{...visionHit,text:"誰？",translated:"Quién"}],"es").regions[0].translated,"¿Quién?");
assert.equal(cloud.mergePanel([], [{...visionHit,text:"誰？",translated:"¿Dónde?"}],"es").added,0);
assert.equal(cloud.mergePanel([], [{...visionHit,confidence:.62}],"ru").added,0);
assert.equal(cloud.mergePanel([], [{...visionHit,text:"TAP",translated:"TAP",lang:"en"}],"ru").added,0);
const customEffect={...visionHit,translated:"Мой вариант",translationProvider:"Saved translation"};
assert.equal(cloud.mergePanel([customEffect],[visionHit],"ru").added,0);
console.log("Image review recovers only well-localized known sounds or unambiguous questions; weak and private matches stay untouched.");

// Each synthetic chapter has eight initial lines, then a later scene with
// two isolated name calls. Their spelling comes from the translated page,
// never a cross-chapter phrase or an embedded name list.
const panel=(text,lang,other={})=>({type:"image",ocr:"ready",regions:[{lang,text,confidence:.97,...other}]});
const introductions=[
  ["nl","Ik heet Luna.","LUNA","Луна"],
  ["sv","Jag heter Freja.","FREJA","Фрея"],
  ["da","Mit navn er Astrid.","ASTRID","Астрид"],
  ["cs","Jmenuji se Eliška.","ELIŠKA","Элишка"],
  ["fi","Nimeni on Aino.","AINO","Айно"],
  ["ja","僕はアキラと言います。","アキラ","Акира"],
  ["ko","난 지우라고 해요.","지우","Чиу"],
  ["zh","可以叫我月华。","月华","Юэхуа"],
  ["es","¡Hola! Me llamo Iris.","IRIS","Ирис"],
  ["ko","안녕하세요! 저는세라라고합니다.","세라","Сэра"],
  ["ja","こんにちは！ミソラと申します。","ミソラ","Мисора"],
  ["ja","私の名前はミソラです。","ミソラ","Мисора"],
  ["ko","제 이름은 세라입니다.","세라","Сэра"],
  ["zh","我叫晓云。","晓云","Сяоюнь"],
  ["en","My name is April.","APRIL","Эйприл"],
  ["es","Me llamo Luz.","LUZ","Лус"]
];
let retainedCalls=0,sceneRequests=0,freshRequests=0;
for(const [lang,intro,name,rendered] of introductions){
  const calls=[];
  env.fetch=async(_,options)=>{
    const body=JSON.parse(options.body);calls.push(body);
    return reply(body.texts.map((text,i)=>body.texts.length===2?
      (/[?？]/u.test(text)?"…"+rendered+"?":rendered+"!"):
      i===0?"Меня зовут "+rendered+".":"Событие номер "+(i-1)+"."));
  };
  const panels=[panel(intro,lang),...Array.from({length:7},(_,i)=>panel("Panel "+i+".",lang)),
    panel(name+"!",lang),panel("…"+name+"？",lang)];
  let release;
  const complete=new Promise(resolve=>release=resolve);
  const chapter=await flow.create({title:"",comic:true,lang,items:panels},{},{finished:release});
  chapter.select("ru","",{engine:"ai"});
  await complete;
  const names=chapter.doc.items.slice(-2).map(item=>item.regions[0]);
  assert.deepEqual(Array.from(names,row=>row.translated),[rendered+"!","…"+rendered+"?"],lang);
  assert.ok(names.every(row=>row.translationProvider==="Translation memory"&&row.chapterTerm));
  assert.equal(calls.length,1,lang+" additional model call for a previously introduced character");
  assert.equal(calls[0].texts.length,8);
  assert.ok(!JSON.stringify(calls).includes(rendered));
  assert.ok(!Object.hasOwn(chapter.header().options,"vocabulary"));
  sceneRequests+=calls.length;retainedCalls+=names.length;
  calls.length=0;
  const controlDone=new Promise(resolve=>release=resolve);
  const control=await flow.create({title:"",comic:true,lang,items:panels},{},{finished:release});
  control.select("ru","",{engine:"ai",fresh:true});
  await controlDone;
  freshRequests+=calls.length;
}
assert.equal(sceneRequests,introductions.length);
assert.equal(freshRequests,introductions.length*2);
assert.equal(retainedCalls,introductions.length*2);
const modelRow={translationProvider:"Context AI",translated:"Меня зовут Лус."};
const introduction=(other={})=>({...panel("Me llamo Luz.","es",{...modelRow,...other}),outputTarget:"ru"});
const callPanel=panel("¡LUZ!","es"),calling=callPanel.regions[0];
const recall=(items,row=calling,dict)=>dialogue.chapterVocabulary(items,items.length,[{type:"image",regions:[row]}],"ru",dict)?.recall(row,row.lang);
assert.equal(recall([introduction()]),"Лус!");
const changedIntro=introduction(),changedLine=changedIntro.regions[0];
assert.equal(recall([changedIntro]),"Лус!");
changedLine.text="Me llamo Luna.";
assert.equal(recall([changedIntro]),undefined);
changedLine.text="Me llamo Luz.";changedLine.translated="Меня зовут Люс.";
assert.equal(recall([changedIntro]),"Люс!");
changedLine.edited=true;
assert.equal(recall([changedIntro]),undefined,"A parse cache must not preserve trust after a manual edit.");
assert.equal(recall([introduction()],{...calling,text:"Mira la luz!"}),undefined,"No substitution inside prose.");
assert.equal(recall([introduction()],{...calling,lang:"en"}),undefined);
assert.equal(recall([introduction()],{...calling,confidence:.52}),undefined);
assert.equal(recall([introduction()],calling,dialogue.savedLookup([{source:"Me llamo Luz.",target:"ru",translation:"Личное."}],"ru")),undefined);
const diacriticIntroduction=introduction({
  text:"Me llamo Mădălina de la Cruz.",
  translated:"Меня зовут Мэдэлина де ла Крус."
});
assert.equal(recall([diacriticIntroduction],{...calling,text:"¡Mădălina de la Cruz!"}),"Мэдэлина де ла Крус!",
  "Learn multi-part names with diacritics and lowercase surname connectors.");
for(const flags of [{edited:true},{manual:true},{confidence:.61},{aiIssue:"rejected"},{incomplete:true},
  {translationIssue:"retry"},{translationProvider:"Saved translation"},{translationProvider:"Translation memory"},
  {translated:"Меня зовут Люси. Я здесь."},{translated:"Хорошо."}]){
  assert.equal(recall([introduction(flags)]),undefined,"Ignore doubtful evidence: "+JSON.stringify(flags));
}
assert.equal(recall([introduction(),introduction({translated:"Меня зовут Люс."})]),undefined,"Conflicting evidence must cancel reuse.");
assert.equal(recall([{...introduction(),outputTarget:"uk"}]),undefined);
const sign=(translated,digest)=>({...panel("Puerta Norte","es",{display:true,translationProvider:"On-device translation",translated}),
  digest,outputTarget:"ru"});
const labelRow={lang:"es",text:"Puerta Norte",confidence:.94,display:true};
const signs=[sign("Северные ворота","A"),sign("Северные ворота","B")];
assert.equal(recall(signs.slice(0,1),labelRow),undefined);
assert.equal(recall([signs[0],structuredClone(signs[0])],labelRow),undefined,"Two copies of the same image are not independent evidence.");
assert.equal(recall(signs,labelRow),"Северные ворота");
assert.equal(recall([...signs,sign("Ворота севера","C")],labelRow),undefined);
assert.equal(recall(signs,{...labelRow,display:false}),undefined);
const fieldRow={...labelRow,field:true,display:false};
const fields=structuredClone(signs);
for(const panel of fields)Object.assign(panel.regions[0],fieldRow);
assert.equal(recall(fields,fieldRow),"Северные ворота");
assert.equal(recall(signs,fieldRow),undefined,"Do not transfer sign meanings into form fields.");
assert.equal(recall(fields,labelRow),undefined);
let sameBatch=0;
env.fetch=async(_,options)=>{
  const body=JSON.parse(options.body);sameBatch++;
  assert.deepEqual(body.texts,["Me llamo Sol.","¡Sol!"]);
  return reply(["Меня зовут Соль.","Солнце!"]);
};
const sameScene=await env.FerryDevice.translate({comic:true,lang:"es",items:[panel("Me llamo Sol.","es"),panel("¡Sol!","es")]},
  "ru","",()=>{},()=>true,()=>true,{engine:"ai"});
assert.equal(sameBatch,1);
assert.equal(sameScene.items[1].regions[0].translated,"Соль!");
assert.equal(sameScene.items[1].regions[0].chapterTerm,true);
assert.ok(![...memory.values()].includes("Соль!"),"A chapter-specific name is not a global cache entry.");
console.log(introductions.length+" scenes used "+sceneRequests+" requests vs "+freshRequests+" fresh. "+retainedCalls+" name calls reused verified introductions.");

// Bad compact drafts from the Android fixture. Run through the actual device
// routing to check that the model still receives the unshortened addressee.
const koreanRepair=vm.runInContext("FerryHorde.localDialogue",env);
assert.equal(koreanRepair("되면 나한테 제일 먼저 전화해. 알지?","ru","","Я позвоню мне первым. Понял?"),
  "Как только сможешь, позвони сначала мне. Понял?");
assert.equal(koreanRepair("내게 전화해.","en","","I will call myself."),"Call me.");
assert.equal(koreanRepair("내게 전화해.","en","","Give me a call."),"Give me a call.");
assert.equal(koreanRepair("내가 먼저 전화할게.","en","","I will call myself."),"I will call myself.");
const originalCompact=env.PanelHost.compact;
const arrival="스,슬아 왔어?",departure="서둘러. 마지막 배가 곧 출발한대!";
for(const [to,wrong,expected] of [
  ["ru",["Ты пришел, ты?","Спешите. Последний корабль скоро придет!"],
    ["С-Сыль-а, ты уже здесь?","Поторопись. Говорят, последний паром скоро отходит!"]],
  ["en",["Did you come, are you?","Hurry up. The last ship will come soon!"],
    ["S-Seul-a, you’re here?","Hurry up. They say the last ferry leaves soon!"]]
]){
  let calls=0;
  env.PanelHost.compact=raw=>{
    const r=JSON.parse(raw);calls++;
    assert.deepEqual(r.texts,[arrival,departure]);
    env.panelDeviceReply({id:r.id,texts:wrong});
  };
  const source=[{text:arrival,sourceLines:["스,슬아","왔어?"]},
    {text:departure,sourceLines:["서둘러. 마지막 배가","곧 출발한대!"]}];
  const out=await translate("ko",source,to,"device",{fresh:true});
  assert.deepEqual(lines(out),expected);
  assert.equal(calls,1);
  assert.ok(out.every(row=>row.translationProvider==="On-device translation"));
  const fromCache=await translate("ko",source,to);
  assert.deepEqual(lines(fromCache),expected);
  assert.equal(calls,1);
  const edits=await translate("ko",[{...source[0],edited:true,translated:wrong[0]},source[1]],to,
    "device",{savedPhrases:[{source:departure,sourceLang:"ko",target:to,translation:wrong[1]}]});
  assert.deepEqual(lines(edits),wrong);
  const prose=await env.FerryDevice.translate({lang:"ko",items:[arrival,departure].map(text=>({text,lang:"ko",type:"text"}))},
    to,"",()=>{},()=>true,()=>true,{engine:"device",fresh:true});
  assert.deepEqual(Array.from(prose.items,r=>r.translated),wrong,"Only spoken dialogue can use vocative repair.");
  assert.equal(calls,2);
}
env.PanelHost.compact=originalCompact;
for(const [text,lang,draft,expected] of [
  ["스, 슬아... 왔어...?", "ru","Ты пришла?","С-Сыль-а… ты уже здесь…?"],
  ["미, 민준아… 도착했어요…?!","en","Did you arrive?","M-Min-jun-a… you’re here…?!"],
  ["소, 소라야 벌써 왔어?","en","Have you come?","S-So-ra-ya, you’re here already?"],
  ["하, 하늘아 왔니？","ru","Ты пришёл?","Х-Ханыль-а, ты уже здесь?"],
  ["첫 기차는 잠시 후 출발한다고 해요.","en","The first train arrives shortly.","They say the first train leaves soon."],
  ["서두르세요! 다음 비행기는 곧 출발할 거래요!","ru","Следующий самолёт скоро прилетит!","Поторопитесь! Говорят, следующий самолёт скоро вылетает!"],
  ["버스가 금방 출발한대요…","ru","Автобус скоро приедет…","Говорят, автобус скоро отправляется…"],
  ["배가 곧 출발한대.","en","The ship is coming soon.","They say the ship leaves soon."],
  ["다음 열차가 출발한다고 합니다!","ru","Следующий поезд прибывает!","Говорят, следующий поезд отходит!"]
]){
  assert.equal(koreanRepair(text,lang,""),undefined,"Preserve raw input for the model.");
  assert.equal(koreanRepair(text,lang,"",draft),expected);
}
for(const [text,lang,draft] of [
  [arrival,"ru","С-Сэуль-а… ты пришла?"],
  [arrival,"en","Seul-ah, you made it?"],
  ["스, 민준아 왔어?","en","Did you come?"],
  ["미, 민준야 왔니?","ru","Ты пришёл?"],
  ["지, 지수아 왔니?","ru","Ты пришла?"],
  ["어, 엄마야 왔니?","en","You’re here?"],
  ["소, 소라야 안 왔어?","en","You came?"],
  ["소, 소라야 왔어.","ru","Ты уже здесь."],
  [departure,"en","Hurry! The last ferry is about to leave."],
  [departure,"ru","Скорее! Говорят, скоро отойдёт последний паром!"],
  ["기차가 곧 도착한대!","en","The train is arriving soon!"],
  ["버스가 곧 출발하지 않는대.","ru","Автобус не приедет."],
  ["배가 출발한대?","ru","Корабль придёт?"],
  ["버스가 출발한대.","en","The bus leaves when the train arrives."],
  ["선생님이 출발한대.","en","The teacher is coming."],
  ["배가 출발했대.","en","The ship has arrived."]
])assert.equal(koreanRepair(text,lang,"",draft),draft,text);
console.log("Korean compact dialogue retains stammered names and reported departures; valid drafts, edits, prose, arrivals and negations remain untouched.");

const travelPage={lang:"ko",title:"마지막 배 · Travel Comics",items:[
  {type:"text",lang:"ko",text:"마지막 배",level:1},
  {type:"text",lang:"ko",text:"폭풍이 오기 전에 부두에서 만나기로 했다."},
  {type:"text",lang:"ko",text:"두 사람은 마지막 배에 올랐다."}
]};
const translateTravel=(to,options,doc=travelPage)=>env.FerryDevice.translate(doc,to,"",()=>{},()=>true,()=>true,options);
const expectedTravel=["Последний паром","Договорились встретиться на причале до начала шторма.","Они оба сели на последний паром."];
for(const engine of ["device","portable"]){
  const d=await translateTravel("ru",{engine,fresh:true});
  assert.equal(d.translatedTitle,expectedTravel[0]);
  assert.deepEqual(lines(d.items),expectedTravel);
  const en=await translateTravel("en",{engine,fresh:true});
  assert.deepEqual(lines(en.items),["The last ferry","The plan was to meet at the pier before the storm hit.",
    "The two of them boarded the last ferry."]);
}
assert.equal(dialogue.localNarration("첫 기차","ru","",true),"Первый поезд");
assert.equal(dialogue.localNarration("우리는 첫 버스에 탔다.","ru",""),"Мы сели в первый автобус.");
assert.equal(dialogue.localNarration("눈이 오기 전에 공원에서 만나기로 했다.","en",""),"The plan was to meet at the park before it started snowing.");
assert.equal(dialogue.localNarration("우리도 마지막 배에 탔다.","ru",""),undefined);
assert.equal(dialogue.localNarration("마지막 배","ru","과수원의 나무",true),undefined);
assert.equal(dialogue.localNarration("마지막 배 · Chapter 12","ru","마지막 배\n선착장",true),undefined);
assert.equal(dialogue.localNarration("두 사람은 마지막 배에 오르지 않았다.","ru",""),undefined);
assert.equal(dialogue.localNarration("비가 오기 전에 역에서 만나기로 했다.","es",""),undefined);
env.fetch=async(_,options)=>reply(JSON.parse(options.body).texts.map(()=>"Корабль уже у причала."));
const assistedKorean={engine:"device",contextAI:true,fresh:true};
const onlineTravel=await translateTravel("ru",assistedKorean);
assert.ok(onlineTravel.items.every(r=>r.translationProvider==="Context AI"));
const onlineDialog=await translate("ko",[departure],"ru","device",assistedKorean);
assert.equal(onlineDialog[0].translationProvider,"Context AI");
assert.equal(onlineDialog[0].translated,"Корабль уже у причала.");
env.FerryAccount.aiSession=async()=>{throw Error("Offline test");};
env.PanelHost.compact=raw=>{
  const r=JSON.parse(raw);
  assert.deepEqual(r.texts,[departure]);
  env.panelDeviceReply({id:r.id,texts:["Спешите. Последний корабль скоро придет!"]});
};
const fallbackTravel=await translateTravel("ru",assistedKorean);
assert.deepEqual(lines(fallbackTravel.items),expectedTravel);
const fallbackDialog=await translate("ko",[departure],"ru","device",assistedKorean);
assert.match(fallbackDialog[0].translated,/отходит!/u);
assert.ok(fallbackDialog[0].aiIssue);
env.PanelHost.compact=originalCompact;
env.FerryAccount.aiSession=priorSession;
console.log("Transit narration and complete spoken lines use scene evidence in both local routes and during automatic fallback.");

// The same failure shapes occur in balloons and in text-only narration:
// dropped negatives, isolated bound nouns and a question across two boxes.
const speechFixture=["힘 빼! 움직이지 마!","으윽, 으으윽…!","죄를 지으면 벌을 받는다",
  "그래야 공평하다고,","그래야 정의롭다고…","그 벌이라는 게 고작…","그걸로 내 죄를","용서받을 수 있을까?","합격♥"];
const expectedSpeech=["Расслабься! Не двигайся!","Ух-ух…!","За грех полагается наказание",
  "Только так будет справедливо,","только так восторжествует справедливость…","И всё наказание — всего лишь…",
  "Неужели этого хватит,","чтобы мне простили грехи?","Зачёт♥"];
const noInference=native.length+packs.length;
for(const mode of ["device","portable"]){
  const rows=speechFixture.map(text=>({text,confidence:.98,cropped:true}));
  assert.deepEqual(lines(await translate("ko",rows,"ru",mode)),expectedSpeech);
  const splitAnswer=await translate("ko",["용서받을 수 있을까?"],"en",mode,
    {neighbors:{before:[{text:"이걸로 우리 실수를",lang:"ko",lettering:true}]}});
  assert.deepEqual(lines(splitAnswer),["for our mistakes to be forgiven?"]);
  for(const [lang,text] of [["ja","動くな！"],["ko","움직이지 마!"],["zh","别动！"],["en","Don’t move!"],["es","¡No te muevas!"]]){
    assert.deepEqual(lines(await translate(lang,[text],"ru",mode)),["Не двигайся!"]);
  }
}
assert.equal(native.length+packs.length,noInference);
for(const [lang,intro,name,rendered] of [
  ["ja","ミソラと呼んでください。","ミソラ","Мисора"],
  ["ko","저는 세라라고 합니다.","세라","Сэра"],
  ["zh","请叫我晓云。","晓云","Сяоюнь"],
  ["en","Please call me June.","JUNE","Джун"],
  ["es","Llámame Alma.","ALMA","Альма"]
]){
  const page={...panel(intro,lang,{...modelRow,translated:"Зовите меня "+rendered+"."}),outputTarget:"ru"};
  const call={...calling,text:name+"!",lang};
  assert.equal(recall([page],call),rendered+"!");
  const fillers=Array.from({length:15},(_,i)=>({...panel("Next scene "+i,"en",
    {...modelRow,translated:"Следующая сцена "+i+"…".repeat(150)}),outputTarget:"ru"}));
  const book={comic:true,target:"ru",items:[fillers[0],fillers[1],page,...fillers.slice(2),{type:"image",regions:[call]}]};
  const onlineWindow=()=>flow.lineContext(book,book.items.length-1,call).chapter;
  assert.ok(onlineWindow().includes(intro+" → Зовите меня "+rendered+"."),lang+" alias lost in long scene");
  page.regions[0].manual=true;
  assert.ok(!onlineWindow().includes(intro),lang+" personal correction must stay private");
  assert.equal(recall([page],call),undefined);
  assert.equal(env.FerryDevice.usableDialogue("Двигай, двигай, двигай, двигай!",intro,lang,"ru"),false);
}
assert.equal(env.FerryDevice.usableDialogue("Беги, беги, беги, беги!","Run, run, run, run!","en","ru"),true);
assert.equal(dialogue.localNarration("종건교도소 - 1","ru","",true),"Тюрьма «Чонгон» - 1");
assert.equal(koreanRepair("왔으면 호적부터 까야할 거 아냐","ru",""),"Для начала представься, а?");
assert.equal(koreanRepair("신상부터 까봐!","en",""),"Tell us about yourself!");
assert.equal(koreanRepair("호적을 보지 마","ru",""),undefined);
assert.equal(koreanRepair("존속 살인입니다","ru","죄명은…\n존속 살인입니다\n아버지와 어머니를"),"Убийство родителей.");
assert.equal(koreanRepair("사기입니다","en",""),undefined);
assert.equal(koreanRepair("사기입니다","en","혐의는?"),"Fraud.");
assert.equal(dialogue.localNarration("한빛고등학교 - 3","en","",true),"Hanbit High School - 3");
assert.equal(dialogue.localNarration("종합병원","ru","",true),undefined);
assert.equal(dialogue.localNarration("교도소로 간다.","ru","",true),undefined);
assert.equal(dialogue.localNarration("한빛고등학교","ru","",false),undefined);
for(const text of ["게","내","그 벌이라는 게","그걸로 내 죄를","용서받을 수 있을까?","죄를 지으면 벌을 받지 않는다","움직이지 말라고?"])
  assert.equal(koreanRepair(text,"ru",""),undefined,text);
console.log("Nine linked Korean utterances, five-language negative commands and scoped character aliases passed without local inference.");
for(const [lang,text] of [["ja","動くな！"],["ko","움직이지 마!"],["zh","别动！"],["en","Don’t move!"],["es","¡No te muevas!"]]){
  env.fetch=async()=>reply(["Двигайся!"]);
  assert.deepEqual(lines(await translate(lang,[text],"ru","ai",{fresh:true})),["Не двигайся!"]);
  env.fetch=async()=>reply(["Замри!"]);
  assert.deepEqual(lines(await translate(lang,[text],"ru","ai",{fresh:true})),["Замри!"]);
}
assert.equal(dialogue.localReply("합격","ko","ru","",{display:true,confidence:1}),"Зачёт");

// Keep separate short turns inside the same speech balloon. The compact
// model can lose the opening command, even when both sentences were read.
const multiActs={ja:"待って！どうして？",ko:"잠깐만! 왜?",zh:"等等！为什么？",en:"Wait! Why?",es:"¡Espera! ¿Por qué?"};
const beforeTurns=native.length+packs.length;
for(const [lang,text] of Object.entries(multiActs)){
  assert.equal(dialogue.translationUnits(text,lang).length,2);
  assert.equal(dialogue.translationUnits(text,lang,"ai").length,1,"Keep one contextual cloud position.");
  for(const mode of ["device","portable"]){
    const [row]=await translate(lang,[text],"ru",mode);
    assert.equal(row.translated,"Подожди! Почему?",lang);
    assert.equal(row.text,text,"The OCR evidence is immutable.");
  }
}
const firstCue="나는 그렇게 배웠다",lockedUp="이곳에 갇히는 거라면";
const longWait="이 방에서 20년간 살아야 하는 거라면",willing="기꺼이 받을 수 있다";
const callsAndCaptions=["아무것도 없네 통과",firstCue,lockedUp,longWait,willing,"합격? 뭐가 합격이라는 거지?","점호 끝! 일동 취침한다!"];
for(const mode of ["device","portable"]){
  const expected=["Всё чисто. Проходи.","Так меня учили","Если меня запрут здесь,",
    "если мне придётся прожить в этой комнате 20 лет,","я с готовностью это приму",
    "Зачёт? Что значит «зачёт»?","Перекличка окончена! Всем спать!"];
  assert.deepEqual(lines(await translate("ko",callsAndCaptions,"ru",mode)),expected);
  const later=await translate("ko",[longWait,willing],"en",mode,{neighbors:{before:[
    {text:firstCue,lang:"ko",lettering:true},{text:lockedUp,lang:"ko",lettering:true}
  ]}});
  assert.deepEqual(lines(later),["if I have to live in this room for 20 years,","I’ll gladly accept it"]);
}
assert.equal(native.length+packs.length,beforeTurns);
for(const extra of ["그는 그렇게 생각했다","너는 어떻게 생각해?","그녀는 말했다.","어서 와!","우리도 기다린다."]){
  assert.equal(koreanRepair(longWait,"ru",[firstCue,extra,longWait].join("\n")),undefined,extra);
}
assert.equal(koreanRepair(longWait,"ru",longWait),undefined,"No inferred narrator without a cue.");
assert.equal(koreanRepair(willing,"ru",firstCue+"\n"+willing),undefined,"Accepting requires an adjacent conditional.");
for(const [n,unit] of [[1,"год"],[2,"года"],[11,"лет"],[21,"год"],[24,"года"]]){
  const text="집에서 "+n+"년 동안 기다려야 하는 것이라면";
  assert.equal(koreanRepair(text,"ru",firstCue+"\n"+text),"Если мне придётся ждать дома "+n+" "+unit+",");
}
assert.equal(koreanRepair("훈련 종료! 전원 해산!","en",""),"Training is over! Dismissed!");
assert.equal(koreanRepair("문제없어. 다음!","ru",""),"Всё в порядке. Следующий!");
assert.equal(koreanRepair("취소? 뭐가 취소라는 거야?","ru",""),"Отменено? Что значит «отменено»?");
assert.equal(koreanRepair("합격? 뭐가 취소라는 거야?","ru",""),undefined);
for(const text of ['He said “Stop! Why?”','What…? Who?','Dr. Miller! Why?','Wait! It isn’t over','S-Seul… are you here?'])
  assert.equal(dialogue.translationUnits(text,"en").length,1,text);
let modelTurns=[];
env.PanelHost.compact=raw=>{
  const request=JSON.parse(raw);modelTurns=request.texts;
  env.panelDeviceReply({id:request.id,texts:["За воротами кто-то есть?"]});
};
assert.deepEqual(lines(await translate("en",["Wait! Is someone behind the gate?"],"ru","device",{fresh:true})),
  ["Подожди! За воротами кто-то есть?"]);
assert.deepEqual(modelTurns,["Is someone behind the gate?"]);
env.PanelHost.compact=originalCompact;
console.log("Compact speech keeps both turns across five languages. Narration uses only a recent first-person cue, with Russian duration agreement and speaker resets.");
const nameCallouts=["힘빼! 움직이지 매","다음! 왕오혁! 나와!","이름은 왕오혁, 22세…","성명 김지수, 21살."];
for(const mode of ["device","portable"])assert.deepEqual(lines(await translate("ko",nameCallouts,"ru",mode)),
  ["Расслабься! Не двигайся!","Следующий! Ван Охёк! Выйдите вперёд!","Имя — Ван Охёк, 22 года…","Имя — Ким Джису, 21 год."]);
assert.equal(koreanRepair("다음! 김지수! 나와!","en",""),"Next! Kim Ji-su! Step forward!");
assert.equal(koreanRepair("이름은 사과다, 12살.","ru",""),undefined);
assert.equal(dialogue.clean("움직이지 매니저","ko"),"움직이지 매니저");
assert.equal(dialogue.clean("움직이지 매!","ko"),"움직이지 마!");
assert.equal(env.FerryDevice.usableDialogue("Двигай, двигайся, двигай, двигайте!",nameCallouts[0],"ko","ru"),false);
assert.equal(env.FerryDevice.usableDialogue("Двигай, двигайся, двигай, двигайте!","가 가 가 가!","ko","ru"),true);
