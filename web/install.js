if("serviceWorker" in navigator){
  const service=navigator.serviceWorker;
  let current=service.controller;
  service.addEventListener("controllerchange",()=>{
    if(current&&current!==service.controller&&!document.querySelector("#readerUpdate")){
      const update=document.createElement("button");
      update.id="readerUpdate";
      update.className="btn primary";
      update.textContent="Reader updated · Reload";
      update.addEventListener("click",()=>location.reload());
      document.querySelector(".mast-inner")?.append(update);
    }
    current=service.controller;
  });
  service.register("offline-worker.js",{updateViaCache:"none"}).catch(()=>{});
}
