/* Optional public Horde checks use invented dialogue only. No reader credentials. */
import {readFileSync} from "node:fs";
import vm from "node:vm";
if(process.env.PANELFERRY_LIVE_HORDE!=="1"){
  console.log("Set PANELFERRY_LIVE_HORDE=1 to request synthetic translations from public volunteers.");
  process.exit(0);
}
const session=new AbortController();
let requests=0;
const env=vm.createContext({setTimeout,clearTimeout,AbortController,URL,console,
  document:{hidden:false},navigator:{},fetch:(url,options)=>{
    if(url.endsWith("/chat/completions"))requests++;
    return fetch(url,options);
  },FerryData:{read:async(_,keys)=>keys.map(()=>null),write:async()=>{}},
  FerryLanguage:{detect:()=>"und",describe:doc=>structuredClone(doc)},FerryAccount:{aiSession:async()=>session.signal}});
env.window=env;
for(const name of ["model-data","effects","dialogue","horde","device","flow"]){
  vm.runInContext(readFileSync(new URL("../reader/"+name+".js",import.meta.url),"utf8"),env);
}
const samples=[
  ["ko","ru",["잠깐!","문을 열지 마!","왜?","쿵쿵!"]],
  ["ja","en",["待って！","ドアを開けないで！","どうして？","ドンドン！"]],
  ["es","ru",["¡Espera!","¡No abras la puerta!","¿Por qué?","¡PUM!"]],
  ["zh","en",["等等！","别开门！","为什么？","砰砰！"]],
  ["en","ru",["Wait!","Don't open the door!","Why?","Bang!"]]
];
// Additional four-line scenes check the original role of a number, a
// prohibition and the question that follows it. Allow words for numbers.
if(process.argv.includes("--extended"))samples.push(
  ["ja","ru",["ミナ、電車はあと12分で出るよ。","赤いボタンは押さないで。","じゃあ、青いほうを押すの？","カチッ"],
    [/(?:через|остал[оа-я]+)\s+(?:12|двенадцать)\s+мин/iu,/красн/iu,/син|голуб/iu,/щ[её]л/iu]],
  ["ko","en",["지호야, 7번 승강장으로 와.","막차를 놓치지 마!","내 우산 못 봤어?","철컥"],
    [/\b(?:7|7th|seven|seventh)\b/iu,/last (?:train|bus|ride)/iu,/umbrella/iu,/cl[ai]ck|snap/iu]],
  ["es","ru",["Lucía, faltan 15 minutos para medianoche.","No le prestes a Leo mi bicicleta.","¿Ni siquiera hasta mañana?","¡CRAC!"],
    [/(?:15|пятнадцать)\s+мин/iu,/велосипед/iu,/завтра/iu,/хруст|тр[её]ск/iu]],
  ["zh","en",["小林，离开船还有8分钟。","别把票给我哥哥。","那要交给谁？","咚咚！"],
    [/\b(?:8|eight) min/iu,/ticket/iu,/who/iu,/thump|knock|bang/iu]]
);
for(const [from,to,texts,checks] of samples){
  const start=Date.now();requests=0;
  const chapter={title:"",lang:from,comic:true,items:[{type:"image",ocr:"ready",
    regions:texts.map((text,i)=>({text,lang:from,confidence:1,box:[.2,.1+i*.2,.4,.1]}))}]};
  let flow,timeout;
  try{
    let done,fail;
    const completed=new Promise((resolve,reject)=>{done=resolve;fail=reject;});
    flow=await vm.runInContext("FerryFlow",env).create(chapter,{},{
      finished:done,status:()=>{const status=flow?.status();if(status?.error)fail(Error(status.error));}
    });
    timeout=setTimeout(()=>fail(Error("Chapter exceeded the live test deadline.")),300000);
    flow.select(to,"",{engine:"horde",hordeMode:"standard",fresh:true});
    await completed;
    const rows=flow.doc.items[0].regions;
    const output=rows.map(row=>row.translated);
    console.log(from,to,Date.now()-start,requests,Array.from(new Set(rows.map(r=>r.translationModel||r.translationProvider))).join(","),
      JSON.stringify(output),flow.status().issue||"");
    if(!requests||rows.length!==texts.length||rows.some(r=>r.translationIssue||!r.translated||r.translated===r.text)||
      checks?.some((check,i)=>!check.test(output[i]))||
      !(to==="ru"?/не|нельзя|запрещ/iu:/not|never|don['’]t|keep|leave/iu).test(output[1])||
      !/[?？]/u.test(output[2]))process.exitCode=1;
  }catch(error){console.error(from,to,error.message);process.exitCode=1;}
  finally{clearTimeout(timeout);flow?.dispose();}
}
