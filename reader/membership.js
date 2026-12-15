/* Account controls share the existing sign-in dialog. Only the server can
   grant access or issue a complimentary code. */
function FerryMembership({dialog,closeModal,action,esc,toast,screen,go,authDialog}){
  const access=FerryAccess;
  const t=(en,ru)=>FerryUI.language==="ru"?ru:en;
  const byId=id=>document.getElementById(id);
  const ios=!!window.webkit?.messageHandlers?.panel;
  const nativeAds=typeof window.PanelHost?.ads==="function";
  const date=ms=>new Date(ms).toLocaleDateString(t("en","ru"),{year:"numeric",month:"short",day:"numeric"});
  const primary=(id,label)=>action(id,label,"","btn primary");
  const adCall=op=>FerryDevice.call("ads",{op});
  const freeText=()=>t("Two new chapters per day. Retrying or changing languages on the same day uses the same slot. Resets at 00:00 UTC.",
    "Две новые главы в день. Повторный перевод и смена языка в тот же день не расходуют ещё одну попытку. Лимит обновляется в 00:00 UTC.");
  const plusText=()=>t("Unlimited chapters and no app ads. Online services have their own capacity limits.",
    "Без ограничения числа глав и без рекламы приложения. Доступность онлайн-сервисов зависит от нагрузки и их лимитов.");
  const reasons={
    spam:["Spam or automated misuse","Спам или автоматизированные запросы"],
    abuse:["Harassment or abuse","Травля или оскорбления"],
    fraud:["Fraud or misuse of codes","Мошенничество или злоупотребление кодами"],
    rights:["Rights violation","Нарушение авторских прав"],
    other:["Other rule violation","Другое нарушение правил"]
  };
  const reasonLabel=code=>t(...(Object.hasOwn(reasons,code)?reasons[code]:reasons.other));
  const readerRef=accountId=>accountId.slice(0,16).toUpperCase();
  let privacyRequired=false,lastAd="",hiddenPromo=false,checkingAds=false;
  async function checkPrivacy(){
    if(!nativeAds||checkingAds)return;
    checkingAds=true;
    try{
      const status=await adCall("status");
      privacyRequired=!!(status?.configured&&status.privacyRequired);
      render();
    }catch{}finally{checkingAds=false;}
  }
  function ads(){
    const plan=access.plan();
    const eligible=plan&&!plan.blocked&&!plan.plus&&FerryAccount.profile()&&!byId("modal").firstChild&&!byId("ferryTour")&&!document.hidden&&
      ["home","library","shelf"].includes(screen());
    if(nativeAds){
      const next=eligible?screen():"";
      if(lastAd===next)return;
      lastAd=next;
      const payload=next?{op:"show",eligible:true,screen:next}:{op:"hide"};
      FerryDevice.call("ads",payload).catch(()=>{if(lastAd===next)lastAd="";});
      return;
    }
    const promo=byId("planAd");
    if(!eligible||hiddenPromo||screen()!=="shelf"){promo?.remove();return;}
    if(promo)return;
    const aside=document.createElement("aside");
    aside.id="planAd";
    aside.innerHTML='<small>'+t("Ad · Panel Ferry Plus","Реклама · Panel Ferry Plus")+'</small><span>'+
      t("Read without a daily chapter limit.","Читайте без ограничения числа глав в день.")+'</span>'+
      action("planDismiss",t("Dismiss","Скрыть"),"","linkbtn");
    byId("main").append(aside);
  }
  function render(){
    ads();
    const user=FerryAccount.profile(),plan=access.plan();
    if(!plan?.admin&&byId("modal").querySelector("[data-admin]"))closeModal();
    const node=byId("membership");
    if(!node)return;
    const remove=byId("deleteControl");
    if(remove)remove.innerHTML=plan&&!plan.admin&&!plan.deletionProtected?action("accountDelete",t("Delete account","Удалить аккаунт"),"","linkbtn"):"";
    const privacy=privacyRequired?action("planPrivacy",t("Ad privacy choices","Настройки конфиденциальности рекламы"),"","linkbtn"):"";
    let heading="",detail="",meter="",buttons="";
    if(!user){
      heading=t("Free with an account","Бесплатно с аккаунтом");
      detail=t("Try the sample and read saved chapters as a guest. Sign in to translate two chapters a day.",
        "Гости могут читать пример и сохранённые главы. Войдите, чтобы переводить две главы в день.");
    }else if(!plan){
      heading=t("Check your plan","Проверить тариф");
      detail=t("Connect to see this account’s daily allowance and benefits.","Подключитесь к сети, чтобы проверить лимит и преимущества аккаунта.");
      buttons=action("planRefresh",t("Refresh","Обновить"));
    }else if(plan.blocked){
      heading=t("Translation suspended","Перевод приостановлен");
      detail=reasonLabel(plan.reason)+". "+t("Use your reader ID to request a review through the contact link in the rules. Manage any subscription separately in Google Play.",
        "Укажите свой код читателя при обращении по ссылке в правилах. Управление подпиской доступно в Google Play.");
      buttons=action("terms",t("Rules and appeals","Правила и обжалование"));
      if(access.android())buttons+=action("planManage",t("Manage in Google Play","Управление в Google Play"));
      buttons+=action("planRefresh",t("Refresh plan","Обновить тариф"),"","linkbtn");
    }else{
      heading=plan.plus?"Panel Ferry Plus"+(plan.admin?t(" · Admin"," · Администратор"):""):t("Free","Бесплатный тариф");
      if(plan.plus){
        detail=plusText();
        if(plan.expiresAt)detail+=" "+(plan.renewing?t("Renews on ","Продление "):t("Active through ","Действует до "))+date(plan.expiresAt)+".";
      }else{
        detail=freeText();
        meter='<div class="plan-usage"><strong>'+t("Chapters left today","Осталось глав сегодня")+'</strong><span>'+
          plan.remaining+' / '+plan.limit+'</span></div><div class="plan-meter" aria-hidden="true">'+
          [1,2].map(n=>'<i class="'+(plan.remaining>=n?'available':'')+'"></i>').join("")+'</div>';
        if(!user.verified)detail+=" "+t("Verify your email for Plus.","Подтвердите почту для доступа к Plus.");
      }
      if(plan.admin)buttons+=primary("planAdmin",t("Admin dashboard","Панель администратора"));
      if(access.android()&&plan.source==="google")buttons+=action("planManage",t("Manage in Google Play","Управление в Google Play"));
      if(access.android()&&user.verified&&plan.billingReady&&!plan.plus){
        buttons+=primary("planOffer",t("View Plus","О тарифе Plus"))+action("planRestore",t("Restore purchases","Восстановить покупки"));
      }
      if(!ios&&user.verified&&!plan.admin&&!plan.renewing)buttons+=action("planCode",t("Redeem a code","Активировать код"));
      buttons+=action("planRefresh",t("Refresh plan","Обновить тариф"),"","linkbtn");
    }
    const reference=plan&&!plan.admin?'<p class="reader-ref"><span>'+t("Reader ID","Код читателя")+
      '</span><code>'+esc(readerRef(plan.accountId))+'</code></p>':"";
    node.innerHTML='<div class="plan-summary"><strong>'+esc(heading)+'</strong>'+meter+
      '<p class="muted small">'+esc(detail)+'</p>'+reference+'</div><div class="actions">'+buttons+privacy+'</div>';
  }
  function message(code){
    switch(code){
      case "SIGN_IN":return t("Sign in again to check this account.","Войдите снова для проверки аккаунта.");
      case "VERIFY_EMAIL":return t("Verify your email first.","Сначала подтвердите почту.");
      case "BLOCKED":return t("Translation suspended. See Reading plan for the reason and review process.","Перевод приостановлен. Причина и порядок обжалования указаны в разделе «Тариф».");
      case "READER_NOT_FOUND":return t("Reader unavailable. Refresh the list.","Читатель недоступен. Обновите список.");
      case "ADMIN_PROTECTED":return t("Administrator accounts are protected.","Аккаунт администратора защищён.");
      case "FORBIDDEN":return t("This action requires administrator access.","Требуется доступ администратора.");
      case "DAILY_LIMIT":return t("Both chapters have been used today. Try again after 00:00 UTC or continue a chapter you already started today.",
        "Сегодня вы использовали обе главы. Повторите после 00:00 UTC или продолжите начатую сегодня главу.");
      case "INVALID_CODE":case "CODE_UNAVAILABLE":return t("This code is invalid or already used.","Код недействителен или уже использован.");
      case "PLAY_RENEWING":return t("Your Google Play subscription already renews automatically.","В Google Play уже включено автопродление подписки.");
      case "PURCHASE_PENDING":case "pending":return t("Payment pending. Access starts after Google Play confirms payment.","Ожидаем подтверждения оплаты в Google Play.");
      case "PURCHASE_MISMATCH":case "account":return t("Sign in with the account used for the purchase.","Войдите в аккаунт, с которого оформлена подписка.");
      case "PURCHASE_INACTIVE":case "none":return t("No active purchase found.","Активных покупок нет.");
      case "busy":return t("A store request is in progress.","Дождитесь ответа магазина.");
      case "unavailable":case "PLAY_UNAVAILABLE":return t("Google Play is unavailable. Try again later.","Google Play сейчас недоступен. Повторите позже.");
      case "MISSING_IMAGE":return t("Import the missing artwork again.","Импортируйте недостающие изображения ещё раз.");
      default:return t("Couldn’t check your plan. Check your connection and try again.","Не удалось проверить тариф. Проверьте подключение и повторите.");
    }
  }
  async function permit(doc,background=false){
    const origin=screen();
    try{return await access.claim(doc);}
    catch(e){
      if(screen()!==origin)return null;
      if(background){toast(message(e.code));return null;}
      if(e.code==="SIGN_IN")authDialog("signIn");
      else if(byId("modal").firstChild)toast(message(e.code));
      else dialog(e.code==="DAILY_LIMIT"?t("Daily limit reached","Дневной лимит исчерпан"):t("Reading plan","Тариф"),
        '<p>'+esc(message(e.code))+'</p><div class="actions">'+primary("planOpen",t("Reading plan","Тариф"))+action("close",t("Close","Закрыть"))+'</div>');
      return null;
    }
  }
  function showAdmin(result){
    if(!result.admin||!access.plan()?.admin)return;
    const labels=[
      ["chaptersToday",t("Chapters today","Глав сегодня")],["readersToday",t("Readers today","Читателей сегодня")],
      ["activeSubscriptions",t("Store subscriptions","Подписок в магазине")],["activeGifts",t("Active gifts","Активных подарков")],
      ["availableCodes",t("Unused codes","Свободных кодов")],["redeemedCodes",t("Redeemed codes","Активировано кодов")]
    ];
    const stats=labels.map(([key,label])=>'<div><strong>'+esc(result.stats[key])+'</strong><small>'+label+'</small></div>').join("");
    const list=result.codes.map(row=>{
      const state=row.redeemedAt?t("Used","Использован"):row.revokedAt?t("Revoked","Отозван"):
        '<button class="linkbtn" data-do="planRevoke" data-id="'+esc(row.id)+'">'+t("Revoke","Отозвать")+'</button>';
      return '<li><span>…'+esc(row.hint)+' · '+esc(row.months)+t(" mo"," мес.")+'<small>'+date(row.createdAt)+'</small></span>'+state+'</li>';
    }).join("");
    const issue='<label class="field" for="planMonths">'+t("Give free Plus access","Подарить доступ к Plus")+'</label>'+
      '<div class="plan-create"><select id="planMonths">'+[1,3,6].map(m=>'<option value="'+m+'">'+m+' '+
      t(m===1?"month":"months",m===1?"месяц":m===3?"месяца":"месяцев")+'</option>').join("")+'</select>'+
      primary("planIssue",t("Create code","Создать код"))+'</div>';
    const gift=result.code?'<p>'+t("Copy this one-time code now. The term starts on redemption.","Скопируйте одноразовый код сейчас. Срок начнётся при активации.")+
      '</p><input id="issuedCode" aria-label="'+t("New code","Новый код")+'" readonly value="'+esc(result.code)+'"><div class="actions">'+
      primary("planCopy",t("Copy code","Скопировать"))+action("planAdmin",t("Done","Готово"))+'</div>':"";
    const readers=action("planReaders",t("Manage readers","Управление читателями")+" · "+
      (result.stats.blockedReaders||0)+t(" blocked"," заблокировано"),"","btn full");
    dialog(t("Admin dashboard","Панель администратора"),'<div data-admin>'+ (gift||readers+'<div class="plan-stats">'+stats+'</div>'+issue)+
      '<p id="planError" role="alert" class="error"></p>'+(list?'<h3>'+t("Recent codes","Последние коды")+'</h3><ul class="plan-codes">'+list+'</ul>':"")+'</div>');
  }
  function showReaders(readers,filter){
    const rows=readers.map(row=>{
      const state=row.blocked?reasonLabel(row.reason)+" · "+date(row.blockedAt):
        t("Last active ","Активность ")+date(row.lastSeenAt);
      const change=row.admin?t("Admin","Администратор"):
        '<button class="linkbtn" data-moderate="'+(row.blocked?"unblock":"block")+'" data-reader="'+esc(row.accountId)+'">'+
          (row.blocked?t("Unblock","Разблокировать"):t("Block","Блокировать"))+'</button>';
      return '<li><div><code>'+esc(readerRef(row.accountId))+'</code><small>'+esc(state)+'</small></div>'+change+'</li>';
    }).join("");
    const search='<form id="readerSearch" data-admin><label class="field" for="readerQuery">'+t("Reader ID or prefix","Код читателя или начало кода")+
      '</label><div class="plan-create"><input id="readerQuery" maxlength="64" pattern="[a-fA-F0-9]*" autocomplete="off" spellcheck="false" value="'+esc(filter.query)+'">'+
      '<button class="btn" type="submit">'+t("Search","Найти")+'</button></div><label class="reader-filter">'+
      '<input type="checkbox" id="blockedOnly" '+(filter.blockedOnly?"checked":"")+'>'+t("Blocked only","Только заблокированные")+'</label></form>';
    dialog(t("Manage readers","Управление читателями"),search+'<p class="error" id="planError" role="alert"></p>'+
      '<p class="small muted">'+(rows?t("Up to 50 recent readers","До 50 недавних читателей"):t("No matching readers","Читателей не найдено"))+
      '</p><ul class="plan-codes">'+rows+'</ul>'+action("planAdmin",t("Back to dashboard","К панели администратора")));
    const form=byId("readerSearch");
    const submit=form.querySelector("button");
    form.onsubmit=async event=>{
      event.preventDefault();
      if(submit.disabled)return;
      submit.disabled=true;
      const criteria={query:byId("readerQuery").value.trim(),blockedOnly:byId("blockedOnly").checked};
      try{
        const result=await access.request({op:"readers",...criteria});
        if(form.isConnected&&access.plan()?.admin)showReaders(result.readers,criteria);
      }catch(e){if(form.isConnected)byId("planError").textContent=message(e.code);}
      finally{submit.disabled=false;}
    };
    byId("blockedOnly").onchange=()=>form.requestSubmit();
    for(const button of byId("modal").querySelectorAll("[data-reader]")){
      button.onclick=()=>confirmReader(button.dataset.reader,button.dataset.moderate==="block",filter);
    }
  }
  function confirmReader(accountId,block,filter){
    const title=block?t("Block this reader?","Заблокировать читателя?"):t("Restore access?","Восстановить доступ?");
    const reason=block?'<label class="field" for="blockReason">'+t("Rule violated","Нарушение")+'</label><select required id="blockReason">'+
      '<option value="">'+t("Select a reason","Выберите причину")+'</option>'+
      Object.keys(reasons).map(key=>'<option value="'+key+'">'+reasonLabel(key)+'</option>').join("")+'</select>':"";
    const details=block?t("This suspends new translations and code redemption. Google Play billing continues until canceled.",
      "Новые переводы и активация кодов будут приостановлены. Подписка в Google Play продлевается до отмены."):
      t("The reader can use their plan again.","Читатель снова сможет пользоваться тарифом.");
    dialog(title,'<form id="moderateReader" data-admin><code>'+esc(readerRef(accountId))+'</code><p>'+details+'</p>'+reason+
      '<p id="planError" class="error" role="alert"></p><div class="actions"><button type="submit" class="btn primary">'+
      (block?t("Block","Заблокировать"):t("Unblock","Разблокировать"))+'</button><button type="button" class="btn">'+t("Cancel","Отмена")+'</button></div></form>');
    const form=byId("moderateReader");
    async function submit(op){
      const buttons=form.querySelectorAll("button");
      if(buttons[0].disabled)return;
      for(const button of buttons)button.disabled=true;
      try{
        const response=await access.request({op,accountId,reason:byId("blockReason")?.value,...filter});
        if(form.isConnected&&access.plan()?.admin)showReaders(response.readers,filter);
      }catch(e){if(form.isConnected)byId("planError").textContent=message(e.code);}
      finally{for(const button of buttons)button.disabled=false;}
    }
    form.onsubmit=event=>{event.preventDefault();submit(block?"block":"unblock");};
    form.querySelector('[type=button]').onclick=()=>submit("readers");
  }
  function offer(price){
    const amount=esc(price)+t("/month"," в месяц");
    dialog("Panel Ferry Plus",'<p>'+plusText()+'</p><p><strong>'+amount+'</strong> · '+
      t("Automatically renews monthly until canceled. Cancel anytime in Google Play. Access continues until the end of the paid period.",
        "Подписка продлевается автоматически каждый месяц до отмены. Отменить можно в Google Play в любое время. Доступ сохранится до конца оплаченного периода.")+
      '</p><div class="actions">'+primary("planBuy",t("Subscribe for ","Оформить за ")+price+t("/month"," в месяц"))+action("close",t("Cancel","Отмена"))+'</div>');
  }
  async function handle(id,button){
    if(button.disabled)return;
    button.disabled=true;
    const inDialog=byId("modal").contains(button);
    const sameView=()=>button.isConnected&&byId("modal").contains(button)===inDialog;
    try{
      if(id==="planOpen"){go("settings");byId("plan")?.scrollIntoView();return;}
      if(id==="planRefresh"){await access.refresh(true);return;}
      if(id==="planDismiss"){hiddenPromo=true;ads();return;}
      if(id==="planPrivacy"){await adCall("privacy");await checkPrivacy();return;}
      if(id==="planManage"){await access.manage();return;}
      if(id==="planOffer"){
        const offerDetails=await access.product();
        if(!offerDetails?.price||offerDetails.period!=="P1M")throw {code:"PLAY_UNAVAILABLE"};
        if(screen()==="settings"&&!byId("modal").firstChild&&access.plan()?.plus===false)offer(offerDetails.price);
        return;
      }
      if(id==="planBuy"||id==="planRestore"){
        const result=id==="planBuy"?await access.purchase():await access.restore();
        if(result?.plus){if(inDialog&&sameView())closeModal();toast(t("Plus is active.","Plus активирован."));}
        return;
      }
      if(id==="planCode"&&!ios){
        dialog(t("Redeem a code","Активировать код"),'<label for="giftCode" class="field">'+t("Complimentary Plus code","Подарочный код Plus")+
          '</label><input id="giftCode" autocomplete="off" maxlength="80" spellcheck="false"><p id="planError" role="alert" class="error"></p>'+
          primary("planRedeem",t("Redeem","Активировать")));
        byId("giftCode").focus();
        return;
      }
      if(id==="planRedeem"&&!ios){
        const result=await access.request({op:"redeem",code:byId("giftCode").value.trim()});
        if(sameView()&&result.plus){closeModal();toast(t("Plus is active.","Plus активирован."));}
        return;
      }
      if(!access.plan()?.admin)return;
      if(id==="planReaders"){
        const result=await access.request({op:"readers"});
        if(sameView()&&access.plan()?.admin)showReaders(result.readers,{query:"",blockedOnly:false});
        return;
      }
      if(id==="planCopy"){
        byId("issuedCode").select();
        try{await navigator.clipboard.writeText(byId("issuedCode").value);toast(t("Copied","Скопировано"));}
        catch{toast(t("Copy the selected code.","Скопируйте выделенный код."));}
        return;
      }
      if(id==="planRevoke"){
        const key=button.dataset.id;
        dialog(t("Revoke this code?","Отозвать этот код?"),'<p data-admin>'+t("This unused code will stop working.","Этот код больше нельзя будет активировать.")+
          '</p><div class="actions">'+primary("planConfirm",t("Revoke","Отозвать"))+action("planAdmin",t("Cancel","Отмена"))+'</div>');
        byId("modal").querySelector('[data-do="planConfirm"]').dataset.id=key;
        return;
      }
      let request={op:"admin"};
      if(id==="planIssue"){
        const months=Number(byId("planMonths").value);
        if(Number(button.dataset.months)!==months){
          button.dataset.months=String(months);
          button.dataset.request=Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,"0")).join("");
        }
        request={op:"create",months,requestId:button.dataset.request};
      }
      if(id==="planConfirm")request={op:"revoke",id:button.dataset.id};
      const response=await access.request(request);
      if(inDialog?sameView():screen()==="settings"&&!byId("modal").firstChild)showAdmin(response);
    }catch(e){
      if(e.code==="cancelled")return;
      const output=byId("planError");
      if(output&&sameView())output.textContent=message(e.code);
      else toast(message(e.code));
    }finally{button.disabled=false;}
  }
  function refresh(){
    if(document.hidden){ads();return;}
    access.refresh().catch(()=>{});
    if(screen()==="settings")checkPrivacy();
    ads();
  }
  access.subscribe(render);
  window.addEventListener("ferry-language",()=>{byId("planAd")?.remove();render();});
  window.addEventListener("online",refresh);
  document.addEventListener("visibilitychange",refresh);
  new MutationObserver(ads).observe(byId("modal"),{childList:true});
  new MutationObserver(ads).observe(document.documentElement,{attributeFilter:["class"]});
  return {render,refresh,handle,ads,permit};
}
