/* The reader keeps its document scroller in both normal and immersive modes. */
const FerryFullscreen=(()=>{
  const root=document.documentElement;
  let reader, readAnchor, restoreAnchor, fit, native, active=false, concealing=0, transition=0;
  let requested=false, browserOwned=false, panelUpdate=0, latestAnchor=null;
  const currentFullscreen=()=>document.fullscreenElement||document.webkitFullscreenElement;
  const toolbar=()=>reader?.querySelector(".focus-toolbar");
  const interactive="button,a,input,textarea,select,[role=button],[contenteditable],summary";
  const modalOpen=()=>!!document.getElementById("modal")?.firstChild;

  function panels(){
    const imagePanels=[...reader.querySelectorAll(".read-piece:not([hidden])")].filter(item=>item.querySelector("img"));
    return imagePanels.length?imagePanels:[...reader.querySelectorAll(".read-piece:not([hidden])")];
  }

  function position(){
    const items=panels(),line=Math.min(96,innerHeight*.2)+1;
    let index=items.findIndex(item=>item.getBoundingClientRect().bottom>line);
    if(index<0&&items.length)index=items.length-1;
    return {items,index};
  }

  function updateProgress(){
    if(!active||panelUpdate||!reader)return;
    panelUpdate=requestAnimationFrame(()=>{
      panelUpdate=0;
      const controls=toolbar();
      if(!active||!controls)return;
      latestAnchor=readAnchor();
      if(controls.hidden)return;
      const {items,index}=position();
      const page=controls.querySelector("[data-focus-panel]");
      if(page){
        page.textContent=items.length?(index+1)+" / "+items.length:"Panels";
        page.setAttribute("aria-label",items.length?"Jump to panel. Panel "+(index+1)+" of "+items.length:"Jump to panel");
      }
      controls.querySelector('[data-do="focusPrev"]').disabled=index<=0;
      controls.querySelector('[data-do="focusNext"]').disabled=index<0||index>=items.length-1;
    });
  }

  function controls(show){
    const bar=toolbar();
    if(!active||!bar)return;
    clearTimeout(concealing);
    if(!show&&bar.contains(document.activeElement))reader.focus({preventScroll:true});
    bar.hidden=!show;
    if(show){
      updateProgress();
      concealing=setTimeout(()=>{
        if(!modalOpen()&&!bar.contains(document.activeElement))controls(false);
      },3200);
    }
  }

  function attach(el,config){
    reader=el;
    ({readAnchor,restoreAnchor,fit,native}=config);
    if(active)controls(true);
  }

  function preserve(anchor,sequence){
    if(sequence!==transition||!reader)return;
    if(anchor)restoreAnchor(anchor);
    else if(active)window.scrollTo(0,0);
    fit();
    updateProgress();
  }

  function set(on,keepPosition=true,anchor=keepPosition&&readAnchor?.()){
    const sequence=++transition;
    active=on;
    root.toggleAttribute("data-reader-fullscreen",on);
    clearTimeout(concealing);
    if(on){
      reader.focus({preventScroll:true});
      controls(true);
    }else if(toolbar())toolbar().hidden=true;
    if(keepPosition)preserve(anchor,sequence);
    return {anchor,sequence,keepPosition};
  }

  function afterResize(state){
    requestAnimationFrame(()=>requestAnimationFrame(()=>preserve(state.anchor,state.sequence)));
  }

  function platform(on,state){
    const nativeChange=native?.(on);
    if(nativeChange){
      if(state.keepPosition)Promise.resolve(nativeChange).then(()=>afterResize(state)).catch(()=>{});
      return;
    }
    if(on){
      if(currentFullscreen())return;
      const enter=root.requestFullscreen||root.webkitRequestFullscreen;
      if(!enter||document.fullscreenEnabled===false)return;
      requested=true;
      try{
        Promise.resolve(enter.call(root,{navigationUI:"hide"})).then(()=>{
          if(!active&&currentFullscreen()===root)exitBrowser();
          if(active)afterResize(state);
        }).catch(()=>{requested=false;});
      }catch{requested=false;}
    }else if(browserOwned||requested)exitBrowser();
  }

  function exitBrowser(){
    const exit=document.exitFullscreen||document.webkitExitFullscreen;
    if(currentFullscreen()===root)try{Promise.resolve(exit?.call(document)).catch(()=>{});}catch{}
  }

  function enter(){
    if(!reader||active)return;
    const state=set(true);
    platform(true,state);
  }

  function leave(keepPosition=true,anchor){
    if(!active)return false;
    const state=set(false,keepPosition,anchor);
    platform(false,state);
    if(keepPosition){
      afterResize(state);
      reader.querySelector('.reader-top [data-do="fullscreen"]')?.focus({preventScroll:true});
    }
    return true;
  }

  function fullscreenChanged(){
    if(requested&&currentFullscreen()===root){
      browserOwned=true;requested=false;
      if(!active)exitBrowser();
    }
    if(browserOwned&&!currentFullscreen()){
      browserOwned=false;
      if(active)leave(true,latestAnchor);
    }
  }

  function step(direction){
    if(!active)return;
    const {items,index}=position(),item=items[index+direction];
    if(!item)return;
    item.scrollIntoView({block:"start",behavior:"instant"});
    controls(true);
  }

  function key(event){
    if(!reader?.isConnected||modalOpen()||event.altKey||event.ctrlKey||event.metaKey||event.repeat||
      event.target?.closest?.("input,textarea,select,[contenteditable]"))return false;
    if(event.code==="KeyF"){active?leave():enter();return true;}
    if(!active)return false;
    if(event.key==="Escape")return leave();
    if(event.key==="ArrowLeft"||event.key==="ArrowRight"){step(event.key==="ArrowLeft"?-1:1);return true;}
    return false;
  }

  document.addEventListener("fullscreenchange",fullscreenChanged);
  document.addEventListener("webkitfullscreenchange",fullscreenChanged);
  document.addEventListener("click",event=>{
    if(!active||modalOpen()||!event.target.closest?.(".reading-content")||event.target.closest(interactive)||
      !event.isTrusted||event.detail>1||window.getSelection()?.toString())return;
    if((window.visualViewport?.scale||1)>1.05)return;
    const fraction=event.clientX/innerWidth;
    if(fraction>=.28&&fraction<=.72)controls(toolbar().hidden);
  });
  document.addEventListener("pointermove",event=>{
    if(active&&event.pointerType==="mouse"&&
      (event.clientY<24||event.clientY>innerHeight-34||event.target.closest?.(".focus-toolbar")))controls(true);
  },{passive:true});
  document.addEventListener("focusin",event=>{
    if(active&&event.target.closest?.(".focus-toolbar,[data-do=focusReveal]"))controls(true);
  });
  window.addEventListener("scroll",updateProgress,{passive:true});
  window.addEventListener("resize",updateProgress,{passive:true});

  return {attach,enter,leave,step,key,reveal:()=>controls(true),hide:()=>controls(false),get active(){return active;}};
})();
