/* Optional reader tools are local to this device. They contain no account tokens. */
const FerryReaderTools=(()=>{
  const key="ferry-reader-tools-v1";
  const normalize=value=>String(value||"").normalize("NFC").replace(/\s+/gu," ").trim();
  const text=(value,size)=>typeof value==="string"?normalize(value).slice(0,size):"";
  const languageTag=value=>typeof value==="string"&&/^[a-z]{2,3}(?:-[A-Za-z]{4})?$/.test(value)?value:"";
  const language=value=>{
    const code=languageTag(value);
    return code&&typeof FerryTargets!=="undefined"&&Object.hasOwn(FerryTargets,code)?code:"";
  };
  function cleanPhrase(value){
    if(!value||typeof value!=="object")return null;
    const source=text(value.source,240),translation=text(value.translation,400),target=language(value.target);
    return source&&translation&&target?{source,translation,target}:null;
  }
  function cleanPreset(value){
    if(!value||typeof value!=="object"||!text(value.name,48))return null;
    return {name:text(value.name,48),target:language(value.target)||"en",
      engine:["device","portable","horde","ai"].includes(value.engine)?value.engine:"device",
      quality:value.quality==="quick"?"quick":"best",ocrDetail:value.ocrDetail==="detailed"?"detailed":"standard",
      artLanguage:languageTag(value.artLanguage),hordeMode:["fast","team","all"].includes(value.hordeMode)?value.hordeMode:"standard"};
  }
  let state={phrases:[],presets:[]};
  try{
    const raw=JSON.parse(localStorage.getItem(key)||"{}");
    state.phrases=(Array.isArray(raw.phrases)?raw.phrases:[]).slice(0,80).map(cleanPhrase).filter(Boolean);
    state.presets=(Array.isArray(raw.presets)?raw.presets:[]).slice(0,8).map(cleanPreset).filter(Boolean);
  }catch{}
  function commit(next){localStorage.setItem(key,JSON.stringify(next));state=next;}
  function savePhrase(value){
    const row=cleanPhrase(value);if(!row)throw Error("Enter the original phrase and its translation.");
    const phrases=state.phrases.filter(p=>p.source!==row.source||p.target!==row.target);
    if(phrases.length>=80)throw Error("You can save up to 80 phrases. Remove one before adding another.");
    commit({...state,phrases:[...phrases,row]});
  }
  function savePreset(value){
    const row=cleanPreset(value);if(!row)throw Error("Give this preset a name.");
    const presets=state.presets.filter(p=>p.name!==row.name);
    if(presets.length>=8)throw Error("You can save up to 8 presets. Remove one before adding another.");
    commit({...state,presets:[...presets,row]});
  }
  function lookup(phrases,target,source){
    const original=normalize(source);
    return phrases?.find(p=>p.target===target&&normalize(p.source)===original)?.translation||"";
  }
  return {normalize,lookup,savePhrase,savePreset,
    phrases:()=>state.phrases.map(p=>({...p})),presets:()=>state.presets.map(p=>({...p})),
    removePhrase:index=>commit({...state,phrases:state.phrases.filter((_,i)=>i!==index)}),
    removePreset:index=>commit({...state,presets:state.presets.filter((_,i)=>i!==index)})};
})();
