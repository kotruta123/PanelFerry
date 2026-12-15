/* First-run tour. Only Skip, Done or choosing an actual destination dismisses
   this version permanently. Opening Settings can replay it at any time. */
const FerryWelcome = (() => {
  const key="ferry-tour-v3-done";
  let requested=!/^#(?:account(?:-en|-ru)?|updates)$/.test(location.hash);
  try { if(localStorage.getItem(key)==="1")requested=false; } catch {}
  let tour;
  const t=(en,ru)=>FerryUI.language==="ru"?ru:en;
  const asset=name=>window.FERRY_ASSETS?.[name]||"assets/"+name;

  function home(main,{prefs,ic,optionPref}){
    if(!requested||tour||document.getElementById("modal").firstChild)return;
    requested=false;
    const guide=document.createElement("dialog");
    guide.id="ferryTour";
    guide.setAttribute("aria-labelledby","tourTitle");
    guide.setAttribute("aria-describedby","tourText");
    guide.setAttribute("aria-modal","true");
    const previous=document.activeElement;
    const sample=window.FERRY_SAMPLE;
    let step=0,source="link",tool="bookmark",signedIn=!!FerryAccount.profile();
    const tabs=(name,options,selected)=>'<div class="tour-tabs">'+options.map(([value,icon,label])=>
      '<button type="button" data-tour="'+name+'" data-choice="'+value+'" aria-pressed="'+(value===selected)+'">'+
      ic(icon)+label+'</button>').join("")+'</div>';
    const heading=title=>'<h2 id="tourTitle" tabindex="-1">'+title+'</h2>';
    const harbor='<div class="tour-harbor"><img alt="" width="720" height="520" src="'+asset("ferry-hero.svg")+'"></div>';

    function start(){
      return harbor+heading(t("Read manga in your language","Читайте мангу на своём языке"))+
        tabs("source",[["link","link",t("From a link","По ссылке")],["files","image",t("From your device","С устройства")]],source)+
        '<p id="tourText" aria-live="polite"></p><p class="tour-note">'+
        t("Offline translation is free. No account or daily chapter limit. Download the language packs once while online.",
          "Офлайн-перевод бесплатный: без регистрации и дневного лимита глав. Сначала загрузите языковые пакеты через интернет.")+'</p>';
    }
    function readerSetup(){
      const themes=[["system",t("System","Как на устройстве")],["paper",t("Light","Светлая")],["night",t("Dark","Тёмная")]];
      return '<div class="tour-preview"><article><strong></strong><p dir="auto"></p></article></div>'+
        heading(t("Language and theme","Язык и тема"))+
        '<p id="tourText"></p>'+
        '<label class="tour-target">'+t("Translation language","Язык перевода")+
        optionPref("target",Object.entries(FerryTargets).map(([code,item])=>[code,item.native]))+'</label>'+
        '<fieldset><legend>'+t("Appearance","Оформление")+'</legend><div class="tour-themes">'+themes.map(([value,label])=>
          '<label><input type="radio" name="tourTheme" data-setting="theme" value="'+value+'"'+(prefs.theme===value?' checked':'')+'>'+
          '<span>'+label+'</span></label>').join("")+'</div></fieldset>';
    }
    function dialogue(){
      return '<button type="button" class="tour-panel" data-tour="compare" aria-pressed="false">'+
        '<span class="tour-art"><img alt="" src="'+asset("last-ferry.webp")+'"></span>'+
        '<span class="tour-line"><span dir="auto"></span><strong></strong></span></button>'+
        heading(t("Check the dialogue","Сверьте перевод"))+
        '<p id="tourText">'+t("Tap this panel to compare the translation with the original. In your chapters, tap a speech bubble to check or edit its translation.",
          "Нажмите на кадр, чтобы сравнить перевод с оригиналом. При чтении нажмите на реплику, чтобы проверить или исправить её перевод.")+'</p>';
    }
    function tools(){
      return '<div class="tour-preview"><article class="tour-book"><img alt="" src="'+asset("ferry-hero.svg")+'">'+
        '<div><strong></strong><span></span></div><i></i></article></div>'+
        heading(t("Your chapters","Ваши главы"))+
        tabs("tool",[["bookmark","bookmark",t("Shelf","Полка")],["bell","bell",t("Updates","Обновления")],
          ["download","download",t("Share","Поделиться")]],tool)+'<p id="tourText" aria-live="polite"></p>';
    }
    function finishPage(){
      const text=signedIn
        ?t("Choose On-device to translate offline, or AI translation to use story context. AI needs the internet and includes up to two free chapters a day.",
          "Выберите «На устройстве» для офлайн-перевода или «Перевод с ИИ», чтобы учитывать сюжет. Для ИИ нужен интернет. Бесплатно доступны до двух глав в день.")
        :t("Translate offline without an account. Want more natural dialogue? Sign in to try AI translation with story context: up to two free chapters a day. AI needs the internet.",
          "Переводите офлайн без регистрации. Хотите более естественные диалоги? Войдите, чтобы попробовать перевод с ИИ, который учитывает сюжет: до двух глав в день бесплатно. Для ИИ нужен интернет.");
      return harbor+heading(t("Ready to read?","Начнём читать?"))+
        '<p id="tourText">'+text+'</p><div class="tour-actions">'+
        '<button type="button" data-do="sample">'+ic("book")+t("Try the sample chapter","Открыть пример главы")+'</button>'+
        (signedIn?"":'<button type="button" data-do="accountIn">'+ic("lock")+t("Sign in to use AI","Войти для перевода с ИИ")+'</button>')+'</div>';
    }
    const pages=[start,readerSetup,dialogue,tools,finishPage];

    function describeChoice(){
      let text;
      if(step===0){
        text=source==="link"?
          t("Paste a chapter link and tap Open page. Loading a website needs the internet. Choose a language and On-device to translate without signing in.",
            "Вставьте ссылку на главу и нажмите «Открыть страницу». Для загрузки сайта нужен интернет. Выберите язык и «На устройстве», чтобы перевести без входа."):
          t("Tap Open comic or images. Choose up to 100 images or one ZIP or CBZ file. Then choose a language and On-device. No sign-in needed.",
            "Нажмите «Открыть комикс или изображения». Выберите до 100 изображений или один архив ZIP или CBZ. Затем выберите язык и «На устройстве». Вход не нужен.");
      }else{
        const details={
          bookmark:[t("Bookmark","Закладка"),t("Tap the bookmark at the top of a chapter. Open Bookmarks on your Shelf to pick up where you left off.",
            "Нажмите на значок закладки вверху главы. Чтобы продолжить с того же места, откройте «Закладки» на вкладке «Полка».")],
          bell:[t("Follow series","Подписаться на серию"),t("Open a series in Library and tap Follow series. New chapters appear in Updates. You can turn on notifications in Settings.",
            "Откройте серию в библиотеке и нажмите «Подписаться на серию». Новые главы появятся в разделе «Обновления». В настройках можно включить уведомления.")],
          download:[t("Download or share","Скачать или поделиться"),t("Choose PDF to save the chapter with its artwork or TXT for just the text. Share the file only if you have permission.",
            "Выберите PDF, чтобы сохранить главу с иллюстрациями, или TXT, если нужен только текст. Делитесь файлом, если у вас есть разрешение.")]
        };
        const [label,description]=details[tool];
        guide.querySelector(".tour-book strong").textContent=sample["title_"+FerryUI.language];
        guide.querySelector(".tour-book span").textContent=label;
        guide.querySelector(".tour-book i").innerHTML=ic(tool);
        text=description;
      }
      guide.querySelector("#tourText").textContent=text;
      for(const button of guide.querySelectorAll("[data-choice]")){
        button.setAttribute("aria-pressed",String(button.dataset.choice===(step===0?source:tool)));
      }
    }

    function previewLanguage(target){
      return sample["title_"+target]?target:FerryUI.language;
    }
    function previewText(target){
      const language=previewLanguage(target);
      guide.querySelector("#tourText").textContent=target===language
        ?t("You can choose a different language for each chapter.","Для каждой главы можно выбрать свой язык.")
        :t("The sample is in English. Your chapters will use the language you chose.",
          "Пример показан на русском. Свои главы вы сможете читать на выбранном языке.");
      const article=guide.querySelector(".tour-preview article");
      article.lang=language;
      article.querySelector("strong").textContent=sample["title_"+language];
      article.querySelector("p").textContent=sample.items.find(item=>item.type==="text")[language];
    }
    function previewPanel(){
      const language=previewLanguage(prefs.target);
      const art=guide.querySelector(".tour-art"),image=art.querySelector("img");
      const regions=sample.items.find(item=>item.type==="image").regions.map(region=>({...region,translated:region[language]}));
      // Use the reader's bundled dialogue and export lettering. No network request or chapter reservation.
      function draw(){
        if(!image.isConnected)return;
        for(const region of regions){
          const repair=FerryLettering.artwork(image,region,regions);
          if(!repair)continue;
          const [x,y,w,h]=repair.box;
          Object.assign(repair.canvas.style,{left:x*100+"%",top:y*100+"%",width:w*100+"%",height:h*100+"%"});
          art.append(repair.canvas);
        }
      }
      if(image.complete&&image.naturalWidth)draw();
      else image.addEventListener("load",draw,{once:true});
      const toggle=guide.querySelector("[data-tour=compare]");
      function display(original){
        toggle.setAttribute("aria-pressed",String(original));
        const line=guide.querySelector(".tour-line span");
        line.lang=original?sample.lang:language;
        line.textContent=original?regions[0].text:regions[0].translated;
        guide.querySelector(".tour-line strong").textContent=original?t("See translation","Перевод"):t("See original","Оригинал");
      }
      display(false);
      toggle.addEventListener("click",()=>display(toggle.getAttribute("aria-pressed")!=="true"));
    }

    function render(focusSelector="#tourTitle"){
      const steps=pages.length;
      const progress=t("Step "+(step+1)+" of "+steps,"Шаг "+(step+1)+" из "+steps);
      guide.lang=FerryUI.language;
      guide.dataset.step=step;
      guide.innerHTML='<header><div class="tour-locales" role="group" aria-label="'+t("Interface language","Язык интерфейса")+'">'+
        ["en","ru"].map(lang=>'<button type="button" data-tour="locale" data-locale="'+lang+'" lang="'+lang+
          '" aria-pressed="'+(FerryUI.language===lang)+'">'+lang.toUpperCase()+'</button>').join("")+'</div>'+
        '<span class="tour-progress" aria-live="polite">'+progress+'<progress max="'+steps+'" value="'+(step+1)+'" aria-label="'+progress+'"></progress></span>'+
        '<button type="button" data-tour="skip">'+t("Skip","Пропустить")+'</button></header>'+
        '<div class="tour-content">'+pages[step]()+'</div><footer>'+
        (step?'<button type="button" data-tour="back">'+ic("back")+t("Back","Назад")+'</button>':"")+
        (step===steps-1?'<button type="button" class="tour-next" data-tour="done">'+(signedIn?t("Done","Готово"):t("Translate offline","Перевести офлайн"))+ic("check")+'</button>':
          '<button type="button" class="tour-next" data-tour="next">'+t("Next","Далее")+ic("arrow")+'</button>')+'</footer>';
      if(step===0||step===3)describeChoice();
      if(step===1)previewText(prefs.target);
      if(step===2)previewPanel();
      if(guide.open)guide.querySelector(focusSelector).focus({preventScroll:true});
    }

    function close(completed){
      if(!tour)return;
      if(completed)try{localStorage.setItem(key,"1");}catch{}
      window.removeEventListener("ferry-language",languageChanged);
      modals.disconnect();
      tour=null;
      guide.close();
      guide.remove();
      document.documentElement.classList.remove("tour-open");
      if(completed)(previous?.isConnected&&previous!==document.body?previous:main).focus({preventScroll:true});
    }
    function move(delta){
      const next=step+delta;
      if(next<0||next>=pages.length)return;
      step=next;
      render();
    }
    function languageChanged(){
      render('[data-locale="'+FerryUI.language+'"]');
    }
    guide.addEventListener("click",event=>{
      const button=event.target.closest("button");
      if(!button)return;
      if(button.dataset.do){close(true);return;}
      switch(button.dataset.tour){
        case "skip":case "done":close(true);break;
        case "back":move(-1);break;
        case "next":move(1);break;
        case "source":source=button.dataset.choice;describeChoice();break;
        case "tool":tool=button.dataset.choice;describeChoice();break;
        case "locale":document.querySelector('#uiLanguages [lang="'+button.dataset.locale+'"]').click();break;
      }
    });
    guide.addEventListener("change",event=>{
      if(event.target.dataset.setting==="target")previewText(event.target.value);
    });
    guide.addEventListener("keydown",event=>{
      if(event.key==="Tab"){
        const first=guide.querySelector("button"),last=guide.querySelector(".tour-next");
        if(document.activeElement===(event.shiftKey?first:last)){
          event.preventDefault();
          (event.shiftKey?last:first).focus();
        }
        return;
      }
      if(event.target.matches("input,select")||event.altKey||event.metaKey||event.ctrlKey)return;
      if(event.key==="ArrowLeft"||event.key==="ArrowRight"){
        event.preventDefault();
        move(event.key==="ArrowLeft"?-1:1);
      }
    });
    guide.addEventListener("cancel",event=>{
      event.preventDefault();
      close(true);
    });
    const modals=new MutationObserver(()=>close(false));
    modals.observe(document.getElementById("modal"),{childList:true});
    window.addEventListener("ferry-language",languageChanged);
    tour={
      leave:()=>close(false),
      back:()=>step?move(-1):close(true),
      update:()=>{
        if(signedIn===!!FerryAccount.profile())return;
        signedIn=!!FerryAccount.profile();
        if(step===pages.length-1)render();
      }
    };
    render();
    document.body.append(guide);
    document.documentElement.classList.add("tour-open");
    guide.showModal();
    guide.querySelector("#tourTitle").focus({preventScroll:true});
  }

  // Preference changes redraw Settings. Preserve expanded sections for this session.
  const expanded=new Set(["readingPreferences"]);
  function settings(main) {
    main.querySelector("#quickGuide").addEventListener("click",()=>{requested=true;});
    for(const section of main.querySelectorAll("details.settings-group")){
      section.open=expanded.has(section.id);
      section.addEventListener("toggle",()=>{
        if(!section.isConnected)return;
        if(section.open)expanded.add(section.id);
        else expanded.delete(section.id);
      });
    }
  }
  function back(){
    if(!tour)return false;
    tour.back();
    return true;
  }
  function replay(main,options){
    requested=true;
    home(main,options);
  }
  return {home,settings,back,replay,leave:()=>tour?.leave(),updateGuide:()=>tour?.update()};
})();
