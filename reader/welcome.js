const FerryWelcome = (() => {
  const key="ferry-guide-done";
  let done=false;
  try { done=localStorage.getItem(key)==="1"; } catch {}

  function setDone(value) {
    done=value;
    try { localStorage.setItem(key,value?"1":"0"); } catch {}
  }

  function updateGuide(main){
    const instructions=main.querySelector(".quick-guide p");
    if(!instructions)return;
    const signedIn=!!FerryAccount.profile();
    if(instructions.dataset.signedIn===String(signedIn))return;
    instructions.dataset.signedIn=String(signedIn);
    if(signedIn){
      instructions.textContent="Paste a link or import a comic. Choose a language, then tap a translated bubble to check the original.";
    }else{
      instructions.innerHTML='Open the sample or <button type="button" data-do="accountIn">sign in</button> '+
        'to translate a page or comic. Choose a language, then tap a bubble to see the original.';
    }
  }

  function home(main,{prefs,ic,optionPref}) {
    if(done)return;
    const hero=main.querySelector(".hero");
    const sample=hero.querySelector("[data-do=sample]");
    const guide=document.createElement("section");
    guide.className="quick-guide";
    guide.setAttribute("aria-labelledby","guide-title");
    guide.innerHTML='<h2 id="guide-title">'+ic("book")+'Your first chapter</h2><p></p>'+
      '<label>Translation language'+optionPref("target",Object.entries(FerryTargets).map(([k,v])=>[k,v.native]))+'</label>'+
      '<label>Appearance<select data-setting="theme"><option value="system">Device</option>'+
      '<option value="paper">Paper</option><option value="night">Night</option></select></label>'+
      '<button class="btn" type="button">'+ic("check")+'Done</button>';
    guide.querySelector("[data-setting=theme]").value=prefs.theme;
    function finish(){
      setDone(true);
      guide.remove();
      sample.removeEventListener("click",finish);
    }
    sample.addEventListener("click",finish);
    guide.querySelector(".btn").addEventListener("click",()=>{
      finish();
      sample.focus({preventScroll:true});
    });
    hero.after(guide);
    updateGuide(main);
  }

  // Preference changes redraw Settings. Preserve expanded sections for this session.
  const expanded=new Set(["readingPreferences"]);
  function settings(main) {
    main.querySelector("#quickGuide").addEventListener("click",()=>setDone(false));
    for (const section of main.querySelectorAll("details.settings-group")){
      section.open=expanded.has(section.id);
      section.addEventListener("toggle",()=>{
        if(!section.isConnected)return;
        if(section.open)expanded.add(section.id);
        else expanded.delete(section.id);
      });
    }
  }
  return {home,settings,updateGuide};
})();
