/* Each guide window explains one task. All examples stay on this device. */
const FerryWelcome=(()=>{
  const key="ferry-tour-v4-done";
  let requested=!/^#(?:account(?:-en|-ru)?|updates)$/.test(location.hash),tour;
  try{if(localStorage.getItem(key)==="1")requested=false;}catch{}
  const t=(en,ru)=>FerryUI.language==="ru"?ru:en;
  const asset=name=>window.FERRY_ASSETS?.[name]||"assets/"+name;
  function home(main,{prefs,ic,optionPref}){
    if(!requested||tour||document.getElementById("modal").firstChild)return;
    requested=false;
    const guide=document.createElement("dialog"),previous=document.activeElement,sample=window.FERRY_SAMPLE;
    guide.id="ferryTour";
    guide.setAttribute("aria-labelledby","tourTitle");guide.setAttribute("aria-describedby","tourText");guide.setAttribute("aria-modal","true");
    let step=0,signedIn=!!FerryAccount.profile();
    const harbor=()=>'<div class="tour-harbor"><img alt="" width="720" height="520" src="'+asset("ferry-hero.svg")+'"></div>';
    const picture=icon=>'<div class="tour-symbol" aria-hidden="true">'+ic(icon)+'</div>';
    const note=(en,ru)=>'<p class="tour-note">'+t(en,ru)+'</p>';
    const preview=()=>'<div class="tour-preview"><article dir="auto"><strong></strong><p dir="auto"></p></article></div>';
    const themes=()=>'<fieldset><legend>'+t("Appearance","Оформление")+'</legend><div class="tour-themes">'+
      [["system",t("System","Как на устройстве")],["paper",t("Light","Светлая")],["night",t("Dark","Тёмная")]].map(([value,label])=>
        '<label><input type="radio" name="tourTheme" data-setting="theme" value="'+value+'"'+(prefs.theme===value?' checked':'')+'><span>'+label+'</span></label>').join("")+'</div></fieldset>';
    const pages=[
      {id:"welcome",title:()=>t("Read manga in your language","Читайте мангу на своём языке"),art:harbor,
        text:()=>t("Open a chapter, choose a language and read. This guide shows the main tools one step at a time.","Откройте главу, выберите язык и читайте. В этом руководстве каждый шаг посвящён одной функции."),
        extra:()=>note("Offline translation is free. No account or daily chapter limit.","Офлайн-перевод бесплатный, без регистрации и дневного лимита глав.")},
      {id:"link",icon:"link",title:()=>t("Open a chapter link","Откройте ссылку на главу"),
        text:()=>t("Paste a website or chapter link on the home screen and tap Open page. Loading a website needs the internet.","Вставьте ссылку на сайт или главу на главном экране и нажмите «Открыть страницу». Для загрузки сайта нужен интернет."),
        extra:()=>note("If a website cannot be imported, open your own images or a comic archive instead.","Если сайт не удалось загрузить, можно открыть свои изображения или архив комикса.")},
      {id:"files",icon:"image",title:()=>t("Open files from your device","Откройте файлы с устройства"),
        text:()=>t("Tap Open comic or images. Choose up to 100 PNG, JPEG or WebP images, or one ZIP or CBZ archive up to 72 MB.","Нажмите «Открыть комикс или изображения». Выберите до 100 изображений PNG, JPEG или WebP либо один архив ZIP или CBZ размером до 72 МБ."),
        extra:()=>note("Your originals stay on this device unless you enable cloud image recognition.","Оригиналы остаются на устройстве. Фрагменты отправляются в сеть только при включённом облачном распознавании.")},
      {id:"language",title:()=>t("Choose your reading language","Выберите язык чтения"),art:preview,
        text:()=>t("Choose a language below. You can change it for each chapter.","Выберите язык ниже. Для каждой главы можно выбрать свой язык."),
        extra:()=>'<label class="tour-target">'+t("Translation language","Язык перевода")+optionPref("target",Object.entries(FerryTargets).map(([code,item])=>[code,item.native]))+'</label>'},
      {id:"appearance",icon:"sun",title:()=>t("Make reading comfortable","Настройте удобное чтение"),
        text:()=>t("Choose a light or dark theme, or follow your device. You can change text size in Settings → Reading.","Выберите светлую или тёмную тему либо тему устройства. Размер текста можно изменить в разделе «Настройки → Чтение»."),extra:themes},
      {id:"offline",icon:"download",title:()=>t("Translate offline for free","Переводите офлайн бесплатно"),
        text:()=>t("Choose On-device or Offline language packs in Translation options. No sign-in or daily chapter limit applies.","В параметрах перевода выберите «На устройстве» или «Языковые пакеты». Вход в аккаунт не нужен, дневного лимита глав нет."),
        extra:()=>note("Download the required language packs once while online. Save a chapter offline to keep its artwork available without the internet.","Сначала загрузите нужные языковые пакеты через интернет. Сохраните главу офлайн, чтобы её изображения тоже были доступны без сети.")},
      {id:"ai",icon:"globe",title:()=>t("Sign in for AI translation","Войдите для перевода с ИИ"),
        text:()=>t("AI can use nearby dialogue and story context for a more natural translation. Sign in, then choose AI translation. AI needs the internet.","ИИ учитывает соседние реплики и сюжет, чтобы перевод звучал естественнее. Войдите и выберите «Перевод с ИИ». Для ИИ нужен интернет."),
        extra:()=>note("The free plan includes two AI chapters per UTC day. Repeating the same chapter that day counts once. Online AI receives the text and chapter notes you send.","На бесплатном тарифе доступны две главы с ИИ в сутки по UTC. Повторный перевод той же главы за эти сутки учитывается один раз. Онлайн-ИИ получает текст и заметки, которые вы отправляете.")},
      {id:"scan",icon:"scan",title:()=>t("Help the scanner read clearly","Помогите распознать текст"),
        text:()=>t("If words are missing, open Page details & source language and set Artwork language. Use Review sections and Retry remaining to check unfinished passages.","Если часть текста пропущена, откройте «Сведения о странице и язык оригинала» и укажите «Язык на изображениях». Проверьте фрагменты и нажмите «Перевести оставшееся»."),
        extra:()=>note("Use clear original images. Detailed recognition can recover more lettering, but takes longer on the first scan.","Используйте чёткие оригиналы. Детальное распознавание может найти больше текста, но первый запуск займёт больше времени.")},
      {id:"compare",title:()=>t("Check and edit dialogue","Проверьте и исправьте перевод"),
        art:()=>'<button type="button" class="tour-panel" data-tour="compare" aria-pressed="false"><span class="tour-art"><img alt="" width="1200" height="668" src="'+asset("last-ferry.webp")+'"></span><span class="tour-line"><span dir="auto" aria-live="polite"></span><strong></strong></span></button>',
        text:()=>t("Tap the example to compare it with the original. In a chapter, tap a speech bubble to check or edit its translation. You can apply a correction to matching lines.","Нажмите на пример, чтобы сравнить его с оригиналом. В главе нажмите на реплику, чтобы проверить или исправить перевод. Исправление можно применить к совпадающим репликам.")},
      {id:"bookmarks",icon:"bookmark",title:()=>t("Keep your place","Сохраните место чтения"),
        text:()=>t("Tap the bookmark at the top of a chapter. Open Shelf → Bookmarks to return to it. Reading progress is saved automatically on this device.","Нажмите на закладку вверху главы. Чтобы вернуться к ней, откройте «Полка → Закладки». Место чтения сохраняется на устройстве автоматически.")},
      {id:"updates",icon:"bell",title:()=>t("Follow new chapters","Следите за новыми главами"),
        text:()=>t("Open a series in Library and tap Follow series. New chapters appear in Updates. Turn on notifications in Settings if you want alerts.","Откройте серию в библиотеке и нажмите «Подписаться на серию». Новые главы появятся в разделе «Обновления». Уведомления можно включить в настройках.")},
      {id:"export",icon:"page",title:()=>t("Save or share a chapter","Сохраните главу или поделитесь ею"),
        text:()=>t("Choose Download or share. PDF includes the artwork. TXT contains only the translated text. Review any warnings before saving.","Нажмите «Скачать или поделиться». PDF содержит иллюстрации, TXT — только текст перевода. Перед сохранением проверьте предупреждения."),
        extra:()=>note("Share a chapter only if you have permission. Save offline keeps a separate copy inside Panel Ferry.","Делитесь главой, если у вас есть разрешение. Кнопка «Сохранить офлайн» оставляет отдельную копию внутри Panel Ferry.")},
      {id:"tools",icon:"settings",title:()=>t("More tools with an account","Больше инструментов с аккаунтом"),
        text:()=>t("Sign in to use AI, save translation presets and keep your own phrase translations. A verified account can also sync reading progress, bookmarks and followed catalog series.","Войдите, чтобы использовать ИИ, сохранять наборы настроек и свои переводы фраз. После подтверждения почты можно синхронизировать место чтения, закладки и подписки на серии из каталога."),
        extra:()=>note("Presets and saved phrases stay on this device. Find them in Settings → Reader tools. Offline translation remains available to guests.","Наборы настроек и переводы фраз хранятся на этом устройстве в разделе «Настройки → Инструменты читателя». Гостям по-прежнему доступен офлайн-перевод.")},
      {id:"finish",title:()=>t("Ready to read?","Начнём читать?"),art:harbor,
        text:()=>t("Translate offline without an account, or sign in for AI translation. AI needs the internet. You can replay this guide from Settings at any time.","Переводите офлайн без регистрации или войдите для перевода с ИИ. Для ИИ нужен интернет. Руководство можно снова открыть в настройках."),
        extra:()=>'<div class="tour-actions"><button type="button" data-do="sample">'+ic("book")+'<span>'+t("Try the sample chapter","Открыть пример главы")+'</span></button>'+(!signedIn?'<button type="button" data-do="accountIn">'+ic("lock")+'<span>'+t("Sign in to use AI","Войти для перевода с ИИ")+'</span></button>':"")+'</div>'}
    ];
    function previewLanguage(target=prefs.target){return sample["title_"+target]?target:FerryUI.language;}
    function previewText(target){
      const language=previewLanguage(target),article=guide.querySelector(".tour-preview article");article.lang=language;
      article.querySelector("strong").textContent=sample["title_"+language];article.querySelector("p").textContent=sample.items.find(item=>item.type==="text")[language];
    }
    function previewPanel(){
      // When reading Japanese, compare the original with the interface language.
      const language=previewLanguage()===sample.lang?FerryUI.language:previewLanguage();
      const art=guide.querySelector(".tour-art"),image=art.querySelector("img");
      const regions=sample.items.find(item=>item.type==="image").regions.map(region=>({...region,translated:region[language]}));
      function draw(){
        if(!image.isConnected||!image.naturalWidth)return;
        // Composite at source resolution before scaling. Independent fractional
        // CSS positions on a phone can expose ink underneath a transparent mask.
        const page=document.createElement("canvas");
        page.width=image.naturalWidth;page.height=image.naturalHeight;
        const ctx=page.getContext("2d");if(!ctx)return;
        ctx.drawImage(image,0,0);
        for(const region of regions){
          const repair=FerryLettering.artwork(image,region,regions);
          if(!repair)return;
          ctx.drawImage(repair.canvas,Math.round(repair.box[0]*page.width),Math.round(repair.box[1]*page.height));
        }
        art.append(page);
      }
      if(image.complete&&image.naturalWidth)draw();else image.addEventListener("load",draw,{once:true});
      const toggle=guide.querySelector("[data-tour=compare]");
      function display(original){
        toggle.setAttribute("aria-pressed",String(original));const line=guide.querySelector(".tour-line span");line.lang=original?sample.lang:language;
        line.textContent=regions.map(r=>original?r.text:r.translated).join("\n");
        guide.querySelector(".tour-line strong").textContent=original?t("See translation","Перевод"):t("See original","Оригинал");
      }
      display(false);toggle.addEventListener("click",()=>display(toggle.getAttribute("aria-pressed")!=="true"));
    }
    function render(focus="#tourTitle"){
      const page=pages[step],progress=t("Step "+(step+1)+" of "+pages.length,"Шаг "+(step+1)+" из "+pages.length);
      guide.lang=FerryUI.language;guide.dataset.page=page.id;guide.dataset.step=step;
      guide.innerHTML='<header><div class="tour-locales" role="group" aria-label="'+t("Interface language","Язык интерфейса")+'">'+
        ["en","ru"].map(language=>'<button type="button" data-tour="locale" data-locale="'+language+'" lang="'+language+'" aria-pressed="'+(FerryUI.language===language)+'">'+language.toUpperCase()+'</button>').join("")+'</div>'+
        '<button type="button" data-tour="skip">'+t("Skip","Пропустить")+'</button><span class="tour-progress" aria-live="polite">'+progress+'<progress max="'+pages.length+'" value="'+(step+1)+'" aria-label="'+progress+'"></progress></span></header>'+
        '<div class="tour-content">'+(page.art?.()||picture(page.icon))+'<h2 id="tourTitle" tabindex="-1">'+page.title()+'</h2><p id="tourText">'+page.text()+'</p>'+(page.extra?.()||"")+'</div><footer>'+
        (step?'<button type="button" data-tour="back">'+ic("back")+'<span>'+t("Back","Назад")+'</span></button>':'<span></span>')+
        '<button type="button" class="tour-next" data-tour="'+(step===pages.length-1?"done":"next")+'"><span>'+
        (step===pages.length-1?(signedIn?t("Done","Готово"):t("Translate offline","Перевести офлайн")):t("Next","Далее"))+'</span>'+ic(step===pages.length-1?"check":"arrow")+'</button></footer>';
      if(page.id==="language")previewText();if(page.id==="compare")previewPanel();if(guide.open)guide.querySelector(focus).focus({preventScroll:true});
    }
    function close(completed){
      if(!tour)return;if(completed)try{localStorage.setItem(key,"1");}catch{}
      window.removeEventListener("ferry-language",languageChanged);modals.disconnect();tour=null;guide.close();guide.remove();document.documentElement.classList.remove("tour-open");
      if(completed)(previous?.isConnected&&previous!==document.body?previous:main).focus({preventScroll:true});
    }
    function move(delta){const next=step+delta;if(next<0||next>=pages.length)return;step=next;render();}
    function languageChanged(){render('[data-locale="'+FerryUI.language+'"]');}
    guide.addEventListener("click",event=>{
      const button=event.target.closest("button");if(!button)return;if(button.dataset.do){close(true);return;}
      switch(button.dataset.tour){case "skip":case "done":close(true);break;case "back":move(-1);break;case "next":move(1);break;
        case "locale":document.querySelector('#uiLanguages [lang="'+button.dataset.locale+'"]').click();break;}
    });
    guide.addEventListener("change",event=>{if(event.target.dataset.setting==="target")previewText(event.target.value);});
    guide.addEventListener("keydown",event=>{
      if(event.key==="Tab"){
        const controls=[...guide.querySelectorAll('button,input,select,[tabindex="0"]')].filter(el=>!el.disabled&&el.getClientRects().length),first=controls[0],last=controls.at(-1);
        if(document.activeElement===(event.shiftKey?first:last)){event.preventDefault();(event.shiftKey?last:first)?.focus();}return;
      }
      if(event.target.matches("input,select")||event.altKey||event.metaKey||event.ctrlKey)return;
      if(event.key==="ArrowLeft"||event.key==="ArrowRight"){event.preventDefault();move(event.key==="ArrowLeft"?-1:1);}
    });
    guide.addEventListener("cancel",event=>{event.preventDefault();close(true);});
    const modals=new MutationObserver(()=>close(false));modals.observe(document.getElementById("modal"),{childList:true});window.addEventListener("ferry-language",languageChanged);
    tour={leave:()=>close(false),back:()=>step?move(-1):close(true),update:()=>{if(signedIn===!!FerryAccount.profile())return;signedIn=!!FerryAccount.profile();if(step===pages.length-1)render();}};
    render();document.body.append(guide);document.documentElement.classList.add("tour-open");guide.showModal();guide.querySelector("#tourTitle").focus({preventScroll:true});
  }
  const expanded=new Set(["readingPreferences"]);
  function settings(main){
    main.querySelector("#quickGuide").addEventListener("click",()=>{requested=true;});
    for(const section of main.querySelectorAll("details.settings-group")){section.open=expanded.has(section.id);section.addEventListener("toggle",()=>{if(section.isConnected){if(section.open)expanded.add(section.id);else expanded.delete(section.id);}});}
  }
  function back(){if(!tour)return false;tour.back();return true;}
  return {home,settings,back,replay:(main,options)=>{requested=true;home(main,options);},leave:()=>tour?.leave(),updateGuide:()=>tour?.update()};
})();
