// The guide and the sample chapter share one offline edition in every reading language.
window.FERRY_SAMPLE=(()=>{
  // Title, opening narration, two speech balloons, closing narration.
  const editions={
    "ja":["最後のフェリー","始発のフェリーが、港を離れようとしていた。","あの船、まだ間に合う？","走れば、きっと。","手紙を握りしめて、ミナは桟橋を駆け出した。"],
    "en":["The Last Ferry","The first ferry of the morning was about to leave the harbor.","Can we still catch that ferry?","If we run, I think so.","Mina clutched the letter and set off down the pier."],
    "ru":["Последний паром","Первый утренний паром вот-вот должен был отойти от причала.","Мы ещё успеем на тот паром?","Если побежим, думаю, успеем.","Мина крепко сжала письмо и побежала по причалу."],
    "es":["El último ferri","El primer ferri de la mañana estaba a punto de salir del puerto.","¿Todavía podemos alcanzar ese ferri?","Si corremos, creo que sí.","Mina apretó la carta en la mano y echó a correr por el muelle."],
    "ro":["Ultimul feribot","Primul feribot al dimineții era pe punctul de a părăsi portul.","Mai prindem feribotul acela?","Dacă alergăm, cred că da.","Mina a strâns scrisoarea în mână și a luat-o la fugă pe dig."],
    "fr":["Le dernier ferry","Le premier ferry du matin s’apprêtait à quitter le port.","On peut encore attraper ce ferry ?","Si on court, je pense que oui.","Mina serra la lettre dans sa main et s’élança sur la jetée."],
    "de":["Die letzte Fähre","Die erste Fähre des Morgens war kurz davor, den Hafen zu verlassen.","Schaffen wir es noch auf die Fähre da?","Wenn wir rennen, denke ich schon.","Mina umklammerte den Brief und rannte den Pier entlang."],
    "it":["L’ultimo traghetto","Il primo traghetto del mattino stava per lasciare il porto.","Facciamo ancora in tempo a prendere quel traghetto?","Se corriamo, credo di sì.","Mina strinse la lettera e si mise a correre lungo il molo."],
    "pt":["O último ferry","O primeiro ferry da manhã estava prestes a sair do porto.","Ainda conseguimos apanhar aquele ferry?","Se corrermos, acho que sim.","Mina apertou a carta na mão e desatou a correr pelo cais."],
    "ko":["마지막 페리","아침 첫 배가 막 항구를 떠나려던 참이었다.","저 배, 아직 탈 수 있을까?","뛰면 탈 수 있을 거야.","미나는 편지를 꼭 쥐고 부두를 달리기 시작했다."],
    "zh-Hans":["末班渡轮","清晨的第一班渡轮正要驶离码头。","还赶得上那艘船吗？","跑快点，应该能赶上。","米娜攥紧信，沿着码头跑了起来。"],
    "zh-Hant":["末班渡輪","清晨的第一班渡輪正要駛離碼頭。","還趕得上那艘船嗎？","跑快點，應該能趕上。","米娜緊握著信，沿著碼頭跑了起來。"],
    "uk":["Останній пором","Перший ранковий пором ось-ось мав відійти від причалу.","Ми ще встигнемо на той пором?","Якщо побіжимо, то так.","Міна міцно стиснула листа й побігла причалом."],
    "pl":["Ostatni prom","Pierwszy poranny prom miał właśnie odbić od brzegu.","Zdążymy jeszcze na ten prom?","Chyba tak, jeśli pobiegniemy.","Mina ścisnęła list w dłoni i ruszyła biegiem po pomoście."],
    "tr":["Son Vapur","Sabahın ilk vapuru iskeleden ayrılmak üzereydi.","O vapura hâlâ yetişebilir miyiz?","Koşarsak bence yetişiriz.","Mina mektubu sıkıca kavrayıp iskelede koşmaya başladı."],
    "ar":["العبّارة الأخيرة","كانت أول عبّارة في الصباح على وشك مغادرة الميناء.","هل سنلحق بتلك العبّارة؟","أظن ذلك، إن ركضنا.","قبضت مينا على الرسالة بقوة وانطلقت تركض على الرصيف."],
    "vi":["Chuyến phà cuối","Chuyến phà đầu tiên trong ngày sắp rời bến.","Mình còn kịp chuyến phà kia không?","Chạy thì chắc là kịp.","Mina nắm chặt lá thư rồi chạy dọc cầu tàu."],
    "th":["เรือข้ามฟากเที่ยวสุดท้าย","เรือข้ามฟากเที่ยวแรกของเช้าตรู่กำลังจะออกจากท่า","เรายังทันเรือลำนั้นไหม","ถ้าวิ่งก็น่าจะทันนะ","มีนากำจดหมายไว้แน่นแล้ววิ่งไปตามสะพานท่าเรือ"],
    "id":["Feri Terakhir","Feri pertama pagi itu sebentar lagi akan meninggalkan pelabuhan.","Kita masih bisa naik feri itu?","Kalau lari, kurasa bisa.","Mina menggenggam surat itu erat-erat lalu berlari menyusuri dermaga."],
    "hi":["आख़िरी फ़ेरी","सुबह की पहली फ़ेरी बंदरगाह से निकलने ही वाली थी।","क्या हम अभी भी वो फ़ेरी पकड़ सकते हैं?","दौड़ें तो शायद पकड़ लें।","मीना ने चिट्ठी कसकर पकड़ी और घाट पर दौड़ पड़ी।"],
  };
  const line=(i,box)=>({lang:"ja",text:editions.ja[i],...(box?{box,confidence:1}:{type:"text"})});
  const first=line(1),question=line(2,[0.06,0.1,0.27,0.045]),reply=line(3,[0.694,0.843,0.188,0.047]),last=line(4);
  const panel={type:"image",src:"assets/last-ferry.webp",width:1200,height:668,
    alt:"A courier with a letter watches a ferry leave the harbor at sunrise.",regions:[question,reply]};
  const sample={id:"sample-ferry",url:"panelferry:sample",title:editions.ja[0],lang:"ja",languages:["ja"],warnings:[],next:"",items:[first,panel,last]};
  for(const [language,lines] of Object.entries(editions)){
    sample["title_"+language]=lines[0];
    [first,question,reply,last].forEach((row,i)=>row[language]=lines[i+1]);
  }
  return sample;
})();
