/* Official publisher directories. Bundled entries are starting points; chapter lists refresh online. */
const FerrySources=(()=>{
  const providers=[],titles=[];
  function add(id,name,type,home,index,rows){
    const source={id,name,type,home,index:new URL(index,home).href};providers.push(source);
    for(const [title,original,path,seed] of rows){
      const url=new URL(path,home).href;titles.push({id:url,source:id,title,original,url,seed:seed?{name:seed,url}:null});
    }
  }
  add("webtoon","WEBTOON","webtoon","https://www.webtoons.com","/en/originals",[
    ["Tower of God","SIU","/en/fantasy/tower-of-god/list?title_no=95"],
    ["Omniscient Reader","","/en/action/omniscient-reader/list?title_no=2154"],
    ["unOrdinary","uru-chan","/en/super-hero/unordinary/list?title_no=679"],
    ["Lore Olympus","Rachel Smythe","/en/romance/lore-olympus/list?title_no=1320"],
    ["Noblesse","","/en/action/noblesse/list?title_no=87"],
    ["Eleceed","","/en/action/eleceed/list?title_no=1571"],
    ["The Greatest Estate Developer","","/en/fantasy/the-greatest-estate-developer/list?title_no=3596"],
    ["Space Boy","Stephen McCranie","/en/sf/space-boy/list?title_no=400"],
    ["Cursed Princess Club","","/en/comedy/cursed-princess-club/list?title_no=1537"]]);
  add("naver","NAVER WEBTOON","naver","https://comic.naver.com","/webtoon",[
    ["Omniscient Reader (Korean)","전지적 독자 시점","/webtoon/list?titleId=747269"],
    ["Eleceed (Korean)","일렉시드","/webtoon/list?titleId=717481"],
    ["Nano Machine (Korean)","나노마신","/webtoon/list?titleId=747271"],
    ["Manager Kim (Korean)","김부장","/webtoon/list?titleId=783053"],
    ["Parenting Diary (Korean)","육아일기","/webtoon/list?titleId=812354"],
    ["Star of the Third Grade (Korean)","별이삼샵","/webtoon/list?titleId=737628"],
    ["Lucky Beach (Korean)","럭키비치","/webtoon/list?titleId=852498"]
  ]);
  function manga(id,name,host,rows){add(id,name,"manga","https://"+host,"/",rows.map(([a,b,c,d])=>[a,b,"/episode/"+c,d||"Chapter 1"]));}
  manga("jump","Shōnen Jump+","shonenjumpplus.com",[
    ["SPY×FAMILY","遠藤達哉","10834108156648240735"],["Dandadan","ダンダダン","3269632237310729754"],
    ["Kaiju No. 8","怪獣８号","13933686331674116123"],["Red Cat Ramen","ラーメン赤猫","3269754496804659304"]]);
  manga("young","Tonari no Young Jump","tonarinoyj.jp",[
    ["One-Punch Man","ワンパンマン","13932016480028985383"],["The Days of Diamond","ダイヤモンドの功罪","4855956445056488441"],["Dogsred","ドッグスレッド","4856001361539329011"]]);
  manga("days","Comic Days","comic-days.com",[
    ["Skip and Loafer","スキップとローファー","10834108156642600786"],["Blue Period","ブルーピリオド","13932016480029559862"]]);
  manga("bunch","Kurage Bunch","kuragebunch.com",[
    ["The Way of the Househusband","極主夫道","10834108156629370790"],["Girls’ Last Tour","少女終末旅行","10834108156628843815"]]);
  manga("gardo","Comic Gardo","comic-gardo.com",[
    ["Campfire Cooking in Another World","とんでもスキルで異世界放浪メシ","3269754496561209623"],["Sui’s Great Adventure","スイの大冒険","3269754496561202479"]]);
  manga("sunday","Sunday Webry","www.sunday-webry.com",[
    ["Frieren: Beyond Journey’s End","葬送のフリーレン","3269754496548997914","Chapters 1–2"],["Sleepy Princess in the Demon Castle","魔王城でおやすみ","3269754496548997890","Night 1"]]);
  manga("zenon","Zenon Plus","comic-zenon.com",[
    ["Record of Ragnarok","終末のワルキューレ","3269754496757270350","Chapter 1, part 3"],["Wakakozake","ワカコ酒","10834108156688950516"]]);
  manga("mag","MAGCOMI","magcomi.com",[
    ["Amanchu!","あまんちゅ！","10834108156770191669"],["Fukafuka Dungeon","ふかふかダンジョン攻略記","10834108156766403708"]]);
  add("pepper","Pepper&Carrot","pepper","https://www.peppercarrot.com","/0_sources/episodes.json",[["Pepper&Carrot","David Revoy","/en/webcomic/ep01_Potion-of-Flight.html","Episode 1 · The Potion of Flight"]]);
  add("xkcd","xkcd","xkcd","https://xkcd.com","/archive/",[["xkcd","Randall Munroe","/1/","1 · Barrel – Part 1"]]);
  return {providers,titles};
})();
