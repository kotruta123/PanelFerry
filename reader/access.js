/* Storefront policy for a free launch. Set dailyFreeTranslations to a positive limit for a metered edition. */
const FerryAccess = (() => {
  const dailyFreeTranslations=0;
  const today=()=>{const d=new Date();return [d.getFullYear(),d.getMonth()+1,d.getDate()].join("-");};
  async function usage(key,commit) {
    const db=await openModels();return new Promise((ok,no)=>{
      const tx=db.transaction("data",commit?"readwrite":"readonly"),store=tx.objectStore("data"),req=store.get("reader-usage");
      let used=0,allowed=true;
      req.onsuccess=()=>{
        const stamp=today(),row=req.result?.date===stamp?req.result:{date:stamp,keys:[]};
        allowed=!key||row.keys.includes(key)||row.keys.length<dailyFreeTranslations;
        if(commit&&key&&allowed&&!row.keys.includes(key)){row.keys.push(key);store.put(row,"reader-usage");}
        used=row.keys.length;
      };
      tx.oncomplete=()=>ok({used,allowed});tx.onerror=()=>no(tx.error);tx.onabort=()=>no(tx.error);
    });
  }
  return {limit:dailyFreeTranslations,
    async check(key,owner,commit=false){
      if(owner||!dailyFreeTranslations)return;
      if(!(await usage(key,commit)).allowed)throw Error("Today’s free translations have been used. Saved chapters are still available. Owners can sign in under Settings.");
    }
  };
})();
