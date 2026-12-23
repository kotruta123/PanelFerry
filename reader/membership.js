/* Account controls share the existing sign-in dialog. Only the server can
   grant access or issue a complimentary code. */
function FerryMembership({dialog,closeModal,action,esc,toast,screen,go,authDialog,cloudFirst}){
  const access=FerryAccess;
  const byId=id=>document.getElementById(id);
  const ios=!!window.webkit?.messageHandlers?.panel;
  const nativeAds=typeof window.PanelHost?.ads==="function";
  const date=ms=>new Date(ms).toLocaleDateString(FerryUI.language,{year:"numeric",month:"short",day:"numeric"});
  const dateLabel=ms=>'<time data-plan-date="'+Number(ms)+'">'+date(ms)+'</time>';
  const primary=(id,label)=>action(id,label,"","btn primary");
  const adCall=op=>FerryDevice.call("ads",{op});
  const freeText="Translate up to two chapters a day with online AI. Each chapter counts once a day, even if you retry it or change languages. The limit resets at 00:00 UTC.";
  const plusText="Translate with online AI without a daily chapter limit or ads in the app. Online services may still limit requests.";
  const reasons={
    spam:"Spam or abuse of automated tools",
    abuse:"Harassment or abuse",
    fraud:"Fraud or misuse of gift codes",
    rights:"Copyright or other rights violation",
    other:"Other rule violation"
  };
  const reasonLabel=code=>Object.hasOwn(reasons,code)?reasons[code]:reasons.other;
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
    const eligible=plan?.source==="free"&&!plan.blocked&&!plan.plus&&!plan.tester&&!plan.admin&&FerryAccount.profile()&&!byId("modal").firstChild&&!byId("ferryTour")&&!document.hidden&&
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
    aside.innerHTML='<small>Ad · Panel Ferry Plus</small><span>Translate more than two chapters a day with online AI.</span>'+
      action("planDismiss","Dismiss","","linkbtn");
    byId("main").append(aside);
  }
  function render(){
    ads();
    const user=FerryAccount.profile(),plan=access.plan();
    if(!plan?.admin&&byId("modal").querySelector("[data-admin]"))closeModal();
    const node=byId("membership");
    if(!node)return;
    const remove=byId("deleteControl");
    if(remove)remove.innerHTML=plan&&!plan.admin&&!plan.deletionProtected?action("accountDelete","Delete account","","linkbtn"):"";
    const privacy=privacyRequired?action("planPrivacy","Ad privacy choices","","linkbtn"):"";
    let heading="",detail="",meter="",buttons="";
    if(!user){
      heading="Free offline translation";
      detail="Translate offline for free without an account or daily chapter limit. Sign in for AI translation with story context: up to two free chapters a day. AI needs the internet.";
    }else if(!plan){
      heading="Plan status";
      detail="Connect to the internet to see your plan and how many chapters you have left today.";
      buttons=action("planRefresh","Refresh");
    }else if(plan.blocked){
      heading="Online AI translation blocked";
      detail='<strong>'+reasonLabel(plan.reason)+'</strong><br>To appeal, copy your reader ID and follow the support link in the rules. Any Google Play subscription continues until you cancel it.';
      buttons=action("terms","Rules and appeals");
      if(access.android())buttons+=action("planManage","Manage in Google Play");
      buttons+=action("planRefresh","Refresh status","","linkbtn");
    }else{
      const testing=plan.tester&&!plan.admin;
      if(testing){
        heading="Tester access";
        detail="No app ads or daily Panel Ferry limits on chapters and Cloud AI during testing. Providers may still limit requests.";
        if(plan.renewing)detail+="<br>Your existing Google Play subscription still renews.";
      }else if(plan.plus){
        heading=plan.admin?"Panel Ferry Plus · Admin":"Panel Ferry Plus";
        detail=plusText;
        if(plan.expiresAt)detail+="<br>"+(plan.renewing?"Renews on ":"Access ends on ")+dateLabel(plan.expiresAt);
      }else{
        heading="Free plan";
        detail=freeText;
        meter='<div class="plan-usage"><strong>Chapters left today</strong><span>'+
          plan.remaining+' / '+plan.limit+'</span></div><div class="plan-meter" aria-hidden="true">'+
          [1,2].map(n=>'<i class="'+(plan.remaining>=n?'available':'')+'"></i>').join("")+'</div>';
        if(!user.verified)detail+="<br>Verify your email to use Plus.";
      }
      if(plan.admin)buttons+=primary("planAdmin","Admin dashboard");
      if(access.android()&&(plan.source==="google"||plan.hasPlay))buttons+=action("planManage","Manage in Google Play");
      if(access.android()&&user.verified&&plan.billingReady&&!plan.plus&&!testing){
        buttons+=primary("planOffer","View Plus details")+action("planRestore","Restore purchases");
      }
      if(!ios&&user.verified&&!plan.admin&&!testing)buttons+=action("planCode","Redeem a code");
      buttons+=action("planRefresh","Refresh status","","linkbtn");
    }
    const reference=plan&&!plan.admin?'<p class="reader-ref"><span>Reader ID</span><code>'+esc(readerRef(plan.accountId))+'</code></p>':"";
    node.innerHTML='<div class="plan-summary"><strong>'+esc(heading)+'</strong>'+meter+
      '<p class="muted small">'+detail+'</p>'+reference+'</div><div class="actions">'+buttons+privacy+'</div>';
  }
  function message(code){
    switch(code){
      case "SIGN_IN":return "Sign in to use AI translation. Offline translation needs no account.";
      case "VERIFY_EMAIL":return "Verify your email first.";
      case "BLOCKED":return "Online AI translation is blocked. Offline translation is still available. Open Settings → Reading plan to see why and how to appeal.";
      case "READER_NOT_FOUND":return "Reader not found. Refresh the list and try again.";
      case "ADMIN_PROTECTED":return "The admin account cannot be blocked or deleted.";
      case "FORBIDDEN":return "Only the admin can do this.";
      case "DAILY_LIMIT":return "You’ve started two chapters with online AI today. Retry either one, translate offline or start another after 00:00 UTC.";
      case "INVALID_CODE":return "This gift code is invalid or has already been used.";
      case "CODE_UNAVAILABLE":return "This code is no longer available. Refresh the list of codes.";
      case "LIMIT":return "Too many attempts. Try again in 10 minutes.";
      case "PLAY_RENEWING":return "Check your subscription in Google Play before using a gift code. Automatic renewal or a payment issue can prevent activation.";
      case "PURCHASE_PENDING":case "pending":return "Plus will start once Google Play confirms your payment.";
      case "PURCHASE_MISMATCH":case "account":return "Use the same Panel Ferry and Google Play accounts you used to subscribe.";
      case "PURCHASE_INACTIVE":case "none":return "No active Plus subscription was found in Google Play.";
      case "busy":return "Please wait for Google Play to respond.";
      case "unavailable":case "PLAY_UNAVAILABLE":return "Google Play is unavailable. Try again later.";
      case "MISSING_IMAGE":return "Some images are missing. Import the chapter again.";
      default:return "Couldn’t check your plan. Check your internet connection and try again.";
    }
  }
  async function permit(doc,options,background=false){
    const origin=screen();
    const automatic=options?.engine==="device"&&options.contextAI===true&&FerryAccount.profile()?.verified===true;
    // On-device fallback never carries a stale chapter reservation or permits
    // an image upload, even for an interrupted chapter or background queue.
    const local=cloudFallback=>({contextAI:false,cloudVision:false,chapterKey:undefined,cloudFallback});
    try{
      if(access.offline(options))return {};
      if(access.plan()?.blocked)throw Object.assign(Error("BLOCKED"),{code:"BLOCKED"});
      if(automatic){
        if(cloudFirst?.()===false)return local("");
        if(globalThis.navigator?.onLine===false||globalThis.FerryDevice?.contextReady?.()===false)
          return local("Cloud AI is unavailable.");
      }
      const chapterKey=await access.claim(doc);
      if(automatic&&cloudFirst?.()===false)return local("");
      return {chapterKey};
    }catch(e){
      if(screen()!==origin)return null;
      if(automatic&&!access.plan()?.blocked&&FerryAccount.profile()?.verified===true){
        if(e.code==="DAILY_LIMIT")return local("The daily Cloud AI allowance has been reached.");
        if(["UNAVAILABLE","OFFLINE","LIMIT"].includes(e.code)||e.status===429||e.status>=500)
          return local("Cloud AI is unavailable.");
      }
      if(background){toast(message(e.code));return null;}
      if(e.code==="SIGN_IN")authDialog("signIn");
      else if(byId("modal").firstChild)toast(message(e.code));
      else dialog(e.code==="DAILY_LIMIT"?"Daily limit reached":"Reading plan",
        '<p>'+esc(message(e.code))+'</p><div class="actions">'+primary("planOpen","Reading plan")+action("close","Close")+'</div>');
      return null;
    }
  }
  const duration=months=>months===1?"1 month":months+" months";
  function showAdmin(result){
    if(!result.admin||!access.plan()?.admin)return;
    const labels=[
      ["chaptersToday","Chapters started today"],["readersToday","Readers using AI today"],
      ["activeSubscriptions","Google Play subscribers"],["activeGifts","Active Plus gifts"],
      ["availableCodes","Unused codes"],["redeemedCodes","Redeemed codes"]
    ];
    const stats=labels.map(([key,label])=>'<div><strong>'+esc(result.stats[key])+'</strong><small>'+label+'</small></div>').join("");
    const list=result.codes.map(row=>{
      const state=row.redeemedAt?"Used":row.revokedAt?"Revoked":
        '<button class="linkbtn" data-do="planRevoke" data-id="'+esc(row.id)+'">Revoke</button>';
      return '<li><span>…'+esc(row.hint)+' · '+esc(duration(row.months))+'<small>'+dateLabel(row.createdAt)+'</small></span>'+state+'</li>';
    }).join("");
    const issue='<label class="field" for="planMonths">How long should the Plus gift last?</label>'+
      '<div class="plan-create"><select id="planMonths">'+[1,3,6].map(m=>'<option value="'+m+'">'+duration(m)+'</option>').join("")+'</select>'+
      primary("planIssue","Create code")+'</div>';
    const gift=result.code?'<p>Copy the code before closing this window. One reader can use it once.</p>'+
      '<input id="issuedCode" aria-label="New Plus gift code" readonly value="'+esc(result.code)+'"><div class="actions">'+
      primary("planCopy","Copy code")+action("planAdmin","Done")+'</div>':"";
    const readers=action("planReaders","Manage readers","","btn full")+
      '<small>Blocked · '+esc(result.stats.blockedReaders||0)+'</small>';
    dialog("Admin dashboard",'<div data-admin>'+ (gift||readers+'<div class="plan-stats">'+stats+'</div>'+issue)+
      '<p id="planError" role="alert" class="error"></p>'+(list?'<h3>Gift codes</h3><ul class="plan-codes">'+list+'</ul>':"")+'</div>');
  }
  function showReaders(readers,filter){
    const rows=readers.map(row=>{
      const lastActive=row.lastSeenAt?"Last active · "+dateLabel(row.lastSeenAt):"";
      const state=row.blocked?reasonLabel(row.reason)+" · "+dateLabel(row.blockedAt):lastActive;
      const change=row.admin?"Admin":
        '<button class="linkbtn" data-moderate="'+(row.blocked?"unblock":"block")+'" data-reader="'+esc(row.accountId)+'">'+
          (row.blocked?"Unblock":"Block")+'</button>';
      return '<li><div><code>'+esc(readerRef(row.accountId))+'</code><small>'+state+'</small></div>'+change+'</li>';
    }).join("");
    const search='<form id="readerSearch" data-admin><label class="field" for="readerQuery">Enter a reader ID or its first few characters</label>'+
      '<div class="plan-create"><input id="readerQuery" maxlength="64" pattern="[a-fA-F0-9]*" autocomplete="off" spellcheck="false" value="'+esc(filter.query)+'">'+
      '<button class="btn" type="submit">Search</button></div><label class="reader-filter">'+
      '<input type="checkbox" id="blockedOnly" '+(filter.blockedOnly?"checked":"")+'>Show blocked readers only</label></form>';
    dialog("Manage readers",search+'<p class="error" id="planError" role="alert"></p>'+
      '<p class="small muted">'+(rows?"Showing up to 50 readers, most recent first.":"No readers found.")+
      '</p><ul class="plan-codes">'+rows+'</ul>'+action("planAdmin","Back to dashboard"));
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
    const title=block?"Block this reader?":"Unblock this reader?";
    const reason=block?'<label class="field" for="blockReason">Reason for blocking</label><select required id="blockReason">'+
      '<option value="">Select a reason</option>'+
      Object.keys(reasons).map(key=>'<option value="'+key+'">'+reasonLabel(key)+'</option>').join("")+'</select>':"";
    const details=block?"This reader will lose access to online AI translation and gift codes. Offline translation stays available. Any Google Play subscription continues until canceled.":
      "This reader will be able to use their plan again.";
    dialog(title,'<form id="moderateReader" data-admin><code>'+esc(readerRef(accountId))+'</code><p>'+details+'</p>'+reason+
      '<p id="planError" class="error" role="alert"></p><div class="actions"><button type="submit" class="btn primary">'+
      (block?"Block":"Unblock")+'</button><button type="button" class="btn">Cancel</button></div></form>');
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
  function updatePrice(){
    const label=byId("planPrice");
    if(!label)return;
    const price=label.dataset.price;
    const russian=FerryUI.language==="ru";
    label.textContent=price+(russian?" в месяц":"/month");
    byId("modal").querySelector('[data-do="planBuy"]').textContent=(russian?"Подписаться за ":"Subscribe for ")+label.textContent;
  }
  function offer(price){
    dialog("Panel Ferry Plus",'<p>'+plusText+'</p><p><strong id="planPrice" data-price="'+esc(price)+'"></strong></p>'+
      '<p>Your subscription renews automatically every month. Cancel anytime in Google Play. You’ll keep Plus until the end of the paid period.</p>'+
      '<div class="actions">'+primary("planBuy","")+action("close","Cancel")+'</div>');
    updatePrice();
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
        if(result?.plus){if(inDialog&&sameView())closeModal();toast("Plus is active.");}
        return;
      }
      if(id==="planCode"&&!ios){
        dialog("Redeem a code",'<label for="giftCode" class="field">Plus gift code or tester invitation</label>'+
          '<input id="giftCode" autocomplete="off" maxlength="80" spellcheck="false"><p id="planError" role="alert" class="error"></p>'+
          primary("planRedeem","Redeem"));
        byId("giftCode").focus();
        return;
      }
      if(id==="planRedeem"&&!ios){
        const result=await access.request({op:"redeem",code:byId("giftCode").value.trim()});
        if(sameView()&&result.plus){closeModal();toast(result.tester?"Tester access is active.":"Plus is active.");}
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
        try{await navigator.clipboard.writeText(byId("issuedCode").value);toast("Gift code copied.");}
        catch{toast("Copy the selected code.");}
        return;
      }
      if(id==="planRevoke"){
        const key=button.dataset.id;
        dialog("Revoke this code?",'<p data-admin>Once revoked, this gift code can’t be used.</p>'+
          '<div class="actions">'+primary("planConfirm","Revoke")+action("planAdmin","Cancel")+'</div>');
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
  window.addEventListener("ferry-language",()=>{
    for(const node of document.querySelectorAll("time[data-plan-date]"))node.textContent=date(Number(node.dataset.planDate));
    updatePrice();
  });
  window.addEventListener("online",refresh);
  document.addEventListener("visibilitychange",refresh);
  new MutationObserver(ads).observe(byId("modal"),{childList:true});
  new MutationObserver(ads).observe(document.documentElement,{attributeFilter:["class"]});
  return {render,refresh,handle,ads,permit};
}
