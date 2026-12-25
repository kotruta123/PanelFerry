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
    const source=normalize(value.source),translation=normalize(value.translation),target=language(value.target);
    if(typeof value.source!=="string"||typeof value.translation!=="string"||!source||!translation||
        source.length>240||translation.length>400||!target)return null;
    const sourceLang=languageTag(value.sourceLang);
    if(value.sourceLang&&(!sourceLang||sourceLang==="und"))return null;
    return {source,translation,target,...(sourceLang?{sourceLang}:{})};
  }
  function cleanPreset(value){
    if(!value||typeof value!=="object"||!text(value.name,48))return null;
    return {name:text(value.name,48),target:language(value.target)||"en",
      engine:["device","portable","horde","ai"].includes(value.engine)?value.engine:"device",
      ...(["adaptive","checked"].includes(value.localMode)?{localMode:value.localMode}:{}),
      ...(value.finishOffline==="off"?{finishOffline:"off"}:{}),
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
  // Keep the existing device-wide phrases and presets. New corrections have
  // their own local dictionary, never shared between verified readers.
  const personalKey=()=>{
    const owner=typeof FerryAccount!=="undefined"&&FerryAccount.localNamespace?.();
    return owner?key+":"+owner:"";
  };
  function personal(storage=personalKey()){
    if(!storage)return [];
    try{
      const rows=JSON.parse(localStorage.getItem(storage)||"[]");
      if(Array.isArray(rows))return rows.slice(0,80).map(cleanPhrase).filter(p=>p?.sourceLang);
    }catch{}
    return [];
  }
  const phrases=()=>[...state.phrases.map(p=>({...p})),...personal()];
  function removePhrase(index){
    if(index<state.phrases.length)return commit({...state,phrases:state.phrases.filter((_,i)=>i!==index)});
    const storage=personalKey();
    if(storage)localStorage.setItem(storage,JSON.stringify(personal(storage).filter((_,i)=>i!==index-state.phrases.length)));
  }
  function savePhrase(value){
    const row=cleanPhrase(value);if(!row)throw Error("Enter the original phrase and its translation.");
    const storage=personalKey(),privateRows=personal(storage);
    if(row.sourceLang&&!storage)throw Error("Sign in to use reader tools");
    const rows=row.sourceLang?privateRows:state.phrases;
    const index=rows.findIndex(p=>p.source===row.source&&p.target===row.target&&p.sourceLang===row.sourceLang);
    if(index<0&&state.phrases.length+privateRows.length>=80)throw Error("You can save up to 80 phrases. Remove one before adding another.");
    const next=rows.slice();next[index<0?rows.length:index]=row;
    if(row.sourceLang)localStorage.setItem(storage,JSON.stringify(next));
    else commit({...state,phrases:next});
  }
  function savePreset(value){
    const row=cleanPreset(value);if(!row)throw Error("Give this preset a name.");
    const presets=state.presets.filter(p=>p.name!==row.name);
    if(presets.length>=8)throw Error("You can save up to 8 presets. Remove one before adding another.");
    commit({...state,presets:[...presets,row]});
  }
  function lookup(phrases,target,source,sourceLang=""){
    const original=normalize(source),matches=phrases?.filter(p=>p.target===target&&normalize(p.source)===original)||[];
    return (matches.find(p=>p.sourceLang===sourceLang)||matches.find(p=>p.sourceLang===sourceLang.split("-")[0])||
      matches.find(p=>!p.sourceLang))?.translation||"";
  }
  return {normalize,lookup,savePhrase,savePreset,phrases,removePhrase,
    presets:()=>state.presets.map(p=>({...p})),
    removePreset:index=>commit({...state,presets:state.presets.filter((_,i)=>i!==index)})};
})();
