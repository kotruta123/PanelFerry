/* First-run tour. Only Skip, Done or choosing an actual destination dismisses
   this version permanently. Opening Settings can replay it at any time. */
const FerryWelcome = (() => {
  const key="ferry-tour-v2-done";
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
    const harbor='<div class="tour-harbor"><img alt="" src="'+asset("harbor.webp")+'"></div>';

    function start(){
      return harbor+heading(t("Panel Ferry: Manga Translator","Panel Ferry: Перевод манги"))+
        tabs("source",[["link","link",t("Chapter link","Ссылка на главу")],["files","image",t("Comic files","Файлы")]],source)+
        '<p id="tourText" aria-live="polite"></p>';
    }
    function readerSetup(){
      const themes=[["system",t("Device","Системная")],["paper",t("Paper","Бумага")],["night",t("Night","Ночь")]];
      return '<div class="tour-preview"><article><strong></strong><p dir="auto"></p></article></div>'+
        heading(t("Set up your reader","Настройте чтение"))+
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
        heading(t("Check a translation","Проверьте перевод"))+
        '<p id="tourText">'+t("Tap this panel to switch versions. While reading, tap a bubble to see the original or edit a line. Use Compare to view both versions together.",
          "Нажмите на кадр, чтобы сменить версию. При чтении нажмите на реплику, чтобы увидеть оригинал или исправить перевод. Кнопка «Сравнить» покажет обе версии.")+'</p>';
    }
    function tools(){
      return '<div class="tour-preview"><article class="tour-book"><img alt="" src="'+asset("harbor.webp")+'">'+
        '<div><strong></strong><span></span></div><i></i></article></div>'+
        heading(t("Keep your place","Продолжайте чтение"))+
        tabs("tool",[["bookmark","bookmark",t("Shelf","Полка")],["bell","bell",t("Updates","Новинки")],
          ["download","download",t("Share","Отправка")]],tool)+'<p id="tourText" aria-live="polite"></p>';
    }
    function finishPage(){
      const text=signedIn
        ?t("Open a chapter from the Reader tab, or try the sample to explore the controls.",
          "Откройте главу на вкладке «Чтение» или попробуйте пример, чтобы освоить управление.")
        :t("Try the sample in English or Russian as a guest. Sign in to translate two new chapters a day for free and sync your reading progress.",
          "Читайте пример на русском или английском без входа. Войдите, чтобы бесплатно переводить две новые главы в день и синхронизировать прогресс чтения.");
      return harbor+heading(t("Ready to read?","Начнём читать?"))+
        '<p id="tourText">'+text+'</p><div class="tour-actions">'+
        '<button type="button" data-do="sample">'+ic("book")+t("Try the sample chapter","Открыть пример главы")+'</button>'+
        (signedIn?"":'<button type="button" data-do="accountIn">'+ic("lock")+t("Sign in","Войти")+'</button>')+'</div>';
    }
    const pages=[start,readerSetup,dialogue,tools,finishPage];

    function describeChoice(){
      let text;
      if(step===0){
        text=source==="link"?
          t("Paste a chapter link and open the page. Choose a language to translate the dialogue inside the speech bubbles.",
            "Вставьте ссылку на главу и откройте страницу. Выберите язык, и перевод появится в речевых облачках."):
          t("Choose Import comic or images. Open up to 100 PNG, JPEG or WebP pages, or one ZIP or CBZ archive. Then choose a language.",
            "Нажмите «Импорт комикса или изображений». Откройте до 100 страниц PNG, JPEG или WebP либо один архив ZIP или CBZ. Выберите язык.");
      }else{
        const details={
          bookmark:[t("Bookmark","Закладка"),t("Tap the bookmark at the top of a chapter to keep it on your Shelf. The reader saves your position as you go.",
            "Нажмите на закладку вверху главы, чтобы сохранить её на полке. Приложение запомнит, где вы остановились.")],
          bell:[t("Follow series","Подписаться"),t("Open a series in Library and choose Follow series. Check Updates for new chapters and turn on alerts in Settings.",
            "Откройте серию в библиотеке и подпишитесь на неё. Следите за новыми главами в обновлениях и включите уведомления в настройках.")],
          download:[t("Download or share","Скачать или поделиться"),t("Choose Download or share in the reader, then pick a file format. Save the chapter to your device or share it if you have permission.",
            "Выберите «Скачать или поделиться» и укажите формат файла. Сохраните главу на устройстве или отправьте её, если у вас есть разрешение.")]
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
        ?t("Change these anytime in Settings.","Изменить выбор можно в настройках.")
        :t("This preview uses English. Your chosen language applies to your chapters.",
          "Пример показан на русском. Ваши главы будут переведены на выбранный язык.");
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
        (step===steps-1?'<button type="button" class="tour-next" data-tour="done">'+t("Done","Готово")+ic("check")+'</button>':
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
