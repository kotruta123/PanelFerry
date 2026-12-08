/* Reading sessions and caches are separate from the existing shelf and language packs. */
const FerryData=(()=>{
  const fallback=new Map(),limits={phrases:6000,recognition:300};let opening,changes=0;
  function open(){
    if(!opening)opening=new Promise((resolve,reject)=>{
      const r=indexedDB.open("FerryReading21",1);
      r.onupgradeneeded=()=>{for(const name of ["phrases","recognition","session"]){const s=r.result.createObjectStore(name);s.createIndex("saved","saved");}};
      r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);
    });return opening;
  }
  async function read(name,keys){
    if(!keys.length)return [];
    try{const db=await open();return await new Promise((resolve,reject)=>{
      const tx=db.transaction(name),s=tx.objectStore(name),out=new Array(keys.length);
      keys.forEach((k,i)=>{const r=s.get(k);r.onsuccess=()=>out[i]=fallback.has(name+k)?fallback.get(name+k):r.result?.value;});
      tx.oncomplete=()=>resolve(out);tx.onerror=tx.onabort=()=>reject(tx.error);
    });}catch{return keys.map(k=>fallback.get(name+k));}
  }
  async function write(name,entries){
    if(!entries.length)return true;
    try{const db=await open();await new Promise((resolve,reject)=>{
      const tx=db.transaction(name,"readwrite"),s=tx.objectStore(name),now=Date.now();
      for(const [k,value] of entries)if(value==null)s.delete(k);else s.put({value,saved:now},k);
      if(limits[name]&&((changes+=entries.length)%40<entries.length)){const count=s.count();count.onsuccess=()=>{
        let extra=count.result-limits[name];if(extra<=0)return;const scan=s.index("saved").openCursor();
        scan.onsuccess=()=>{const cur=scan.result;if(cur&&extra-->0){cur.delete();cur.continue();}};
      };}
      tx.oncomplete=()=>{for(const [k] of entries)fallback.delete(name+k);resolve();};tx.onerror=tx.onabort=()=>reject(tx.error);
    });return true;}catch{for(const [k,v] of entries){if(v==null)fallback.delete(name+k);else fallback.set(name+k,v);}while(fallback.size>6500)fallback.delete(fallback.keys().next().value);return false;}
  }
  async function clearMemory(){for(const key of fallback.keys())if(key.startsWith("phrases")||key.startsWith("recognition"))fallback.delete(key);const db=await open();await new Promise((ok,no)=>{const tx=db.transaction(["phrases","recognition"],"readwrite");for(const n of ["phrases","recognition"])tx.objectStore(n).clear();tx.oncomplete=ok;tx.onerror=tx.onabort=()=>no(tx.error);});}
  return {read,write,clearMemory,getDraft:async()=>(await read("session",["last"]))[0],setDraft:value=>write("session",[["last",value]])};
})();
