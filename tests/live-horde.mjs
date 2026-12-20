/* Optional public Horde checks use invented dialogue only. No reader credentials. */
import {readFileSync} from "node:fs";
import vm from "node:vm";
if(process.env.PANELFERRY_LIVE_HORDE!=="1"){
  console.log("Set PANELFERRY_LIVE_HORDE=1 to request synthetic translations from public volunteers.");
  process.exit(0);
}
const session=new AbortController();
const env=vm.createContext({setTimeout,clearTimeout,AbortController,fetch,
  FerryAccount:{aiSession:async()=>session.signal}});
for(const name of ["model-data","effects","dialogue","horde"]){
  vm.runInContext(readFileSync(new URL("../reader/"+name+".js",import.meta.url),"utf8"),env);
}
const horde=vm.runInContext("FerryHorde",env);
const samples=[
  ["ko","ru",["잠깐!","문을 열지 마!","왜?","쿵쿵!"]],
  ["ja","en",["待って！","ドアを開けないで！","どうして？","ドンドン！"]],
  ["es","ru",["¡Espera!","¡No abras la puerta!","¿Por qué?","¡PUM!"]],
  ["zh","en",["等等！","别开门！","为什么？","砰砰！"]],
  ["en","ru",["Wait!","Don't open the door!","Why?","Bang!"]]
];
for(const [from,to,texts] of samples){
  const start=Date.now(),positions=texts.map((_,i)=>i);
  const batch={from,to,texts,positions,dialogue:true,mode:"standard",
    context:texts.map((t,i)=>"["+i+"] "+t).join("\n")};
  try{
    const reply=await horde.translate(batch,session.signal);
    console.log(from,to,Date.now()-start,reply.primary?.id,JSON.stringify(reply.texts));
    if(reply.texts.length!==texts.length||!reply.texts.every(Boolean))process.exitCode=1;
  }catch(error){console.error(from,to,error.message);process.exitCode=1;}
}
