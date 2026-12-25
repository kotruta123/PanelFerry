// Pictorial sound effects can be wider than speech, sharply sloped,
// surrounded by a glow, or printed as gradient-filled outlines.
const FerryEffects=(()=>{
  // Share one lookup between the detector and all translation engines.
  // First column: distinctive, standalone lettering. Second: also words,
  // names or instructions, so require visual evidence of a drawn effect.
  // Remaining columns, in display order below, are complete: never silently
  // substitute an English word when the requested script is unavailable.
  const targets=new Map(["en","ru","es","ja","ko","zh","ro","zh-Hant",
    "fr","de","it","pt","uk","pl","tr","ar","vi","th","id","hi"].map((lang,i)=>[lang,i]));
  targets.set("zh-Hans",targets.get("zh"));
  const sounds=new Map(),localized=new Map();
  const soundKey=stem=>stem.toUpperCase().replace(/[\s・·‐‑–—-]+/gu,"");
  for(const [distinct,drawn,...words] of [
    ["PUM BAM ドン ドーン 砰 쾅 쿵 БАХ","BANG BUM 咚","BANG!","БАХ!","¡PUM!","ドン！","쾅","砰！","Bum!","砰！","BOUM!","BUMM!","BAM!","BUM!","БАХ!","ŁUP!","GÜM!","بوم!","RẦM!","ปัง!","DOR!","धड़ाम!"],
    ["バン","","Bang!","Бах!","¡PUM!","バン！","탕","砰！","Bum!","砰！","Pan!","Peng!","Bang!","Pá!","Бах!","Bęc!","Pat!","طاخ!","Đoàng!","ปัง!","Dor!","धाँय!"],
    ["BOOM 轰 轟 쿠궁 БУМ","ボン","Boom!","Бум!","¡BUM!","ドーン！","쿠궁","轰！","Bum!","轟！","Boum!","Bumm!","Bum!","Bum!","Бум!","Bum!","Güm!","بوم!","Bùm!","ตูม!","Duar!","धमाका!"],
    ["WHAM ドカ ドカッ 퍽 퍼억 빠악 뻐억 뻑","ZAS","Wham!","Бах!","¡ZAS!","ドカッ","퍽","砰！","Poc!","砰！","Paf!","Wumm!","Sbam!","Pá!","Гуп!","Łubudu!","Pat!","بام!","Bốp!","ผัวะ!","Bam!","धड़ाम!"],
    ["CRASH ガシャン ガシャーン 哐 콰앙 ガシャッ ДЗЫННЬ","ГРОХОТ","Crash!","Грохот!","¡CRASH!","ガシャーン","콰앙","哐！","Bum!","哐！","Patatras!","Krach!","Crash!","Cabrum!","Гуркіт!","Łomot!","Gümbür!","تحطّم!","Choang!","โครม!","Brak!","धड़ाम!"],
    ["CLANG ガシャ 咣","ガン","Clang!","Лязг!","¡CLANG!","ガン！","쨍","咣！","Zăng!","咣！","Clang!","Klang!","Clang!","Clang!","Брязь!","Brzdęk!","Çın!","طنين!","Keng!","เคร้ง!","Klang!","टन!"],
    ["ゴン BONK","","Bonk!","Тук!","¡PON!","ゴン","콩","咚！","Poc!","咚！","Poc!","Klonk!","Toc!","Toc!","Тук!","Puk!","Tak!","طَق!","Cốp!","โป๊ก!","Tok!","ठक!"],
    ["THUD ドサ ドサッ 털썩 쿵덕","БУХ","Thud","Бух","Pum","ドサッ","털썩","咚","Buf","咚","Boum","Dumpf","Tonf","Tump","Гуп","Łup","Küt","دُق","Bịch","ตุบ","Buk","धप्प"],
    ["嘭 ポン","POP","Pop!","Хлоп!","¡POP!","ポン！","뻥","嘭！","Poc!","嘭！","Pop!","Plopp!","Pop!","Poc!","Хлоп!","Pyk!","Pof!","بُف!","Bốp!","ป๊อบ!","Pop!","पॉप!"],
    ["啪 パシッ 찰싹","SMACK","Smack!","Хлоп!","¡PLAS!","パシッ","찰싹","啪！","Pleosc!","啪！","Clac!","Klatsch!","Ciak!","Pá!","Лясь!","Plask!","Şak!","طاخ!","Chát!","เพียะ!","Plak!","चटाक!"],
    ["툭 탁 톡","TAP TOC トン ТУК","Tap","Тук","Toc","トン","툭","嗒","Toc","嗒","Toc","Tipp","Toc","Toc","Тук","Puk","Tık","طق","Cộc","ก๊อก","Tok","ठक"],
    ["コンコン 똑똑 KNOCKKNOCK","","Knock knock","Тук-тук","Toc-toc","コンコン","똑똑","咚咚","Cioc-cioc","咚咚","Toc toc","Klopf klopf","Toc toc","Toc toc","Тук-тук","Puk puk","Tak tak","طق طق","Cốc cốc","ก๊อก ๆ","Tok tok","ठक-ठक"],
    ["カチッ 咔 咔哒 咔噠 딸깍 찰칵 덜컥 ЩЁЛК КЛАЦ 철컥","CLICK CLIC CLAC カチ","Click","Щёлк","Clic","カチッ","딸깍","咔哒","Clic","咔噠","Clic","Klick","Clic","Clic","Клац","Klik","Çıt","تك","Tách","คลิก","Klik","क्लिक"],
    ["SPLASH CHOF バシャ バシャッ 哗啦 嘩啦 풍덩 첨벙 철썩 철벅 철퍽 찰박 찰빡 첨벅 파샥 촤악 ПЛЕСК","CHAPOTEO CHAPOTEÓ","Splash!","Плеск!","¡CHOF!","バシャッ","첨벙","哗啦！","Pleosc!","嘩啦！","Plouf!","Platsch!","Splash!","Tchibum!","Хлюп!","Plusk!","Şap!","طرطشة!","Tõm!","ตูม!","Byur!","छपाक!"],
    ["WHOOSH SWOOSH ビュン ヒュッ 嗖 휙 휘익 훅 ВЖУХ 휘리릭 스아아","FIU","Whoosh","Вжух","Fiu","ヒュッ","휙","嗖","Vâj","嗖","Froush","Wusch","Fiu","Vupt","Фух","Świst","Vın","فوووش","Vút","ฟิ้ว","Wus","सूँ"],
    ["SWISH シュッ スッ 唰 슥 스윽 쓰윽 쓱","","Swish","Шурх","Fiu","シュッ","스윽","唰","Fâș","唰","Frou","Schwupp","Frush","Fiu","Шурх","Szu","Hış","وشّ","Xoẹt","ฟึ่บ","Sret","सर्र"],
    ["ドキ ドキッ 두근","THUMP","Thump","Тук","Toc","ドキッ","두근","扑通","Tup","撲通","Boum","Poch","Tum","Tum","Тук","Łup","Küt","دق","Thịch","ตึก","Dug","धक"],
    ["ドキドキ ドクドク 扑通扑通 撲通撲通 咚咚 두근두근","THUMPTHUMP","Thump thump","Тук-тук","Toc-toc","ドキドキ","두근두근","扑通扑通","Tup-tup","撲通撲通","Boum boum","Poch poch","Tum tum","Tum tum","Тук-тук","Łup łup","Küt küt","دق دق","Thình thịch","ตึกตัก","Dag dig dug","धक-धक"],
    ["ズキッ ズキン 지끈","THROB","Throb","Тук","Pum","ズキッ","지끈","怦","Tup","怦","Élancement","Poch","Pulsazione","Pulsar","Пульс","Puls","Zonk","خفقان","Nhói","ตุบ","Nyut","धक"],
    ["カサカサ ガサガサ 沙沙 사각사각 부스럭 바스락 사락 ШУРХ 주섬","RUSTLE RASRAS","Rustle","Шурх","Ras-ras","カサカサ","부스럭","沙沙","Fâș","沙沙","Frou-frou","Raschel","Fruscio","Frufru","Шурх","Szelest","Hışırtı","حفيف","Sột soạt","สวบ","Keresek","सरसर"],
    ["滴答 ポタッ 뚝 주르륵 주룩","DRIP PLOC КАП","Drip","Кап-кап","Ploc","ポタッ","뚝","滴答","Pic","滴答","Ploc","Tropf","Plin","Plic","Крап","Kap","Şıp","تقطير","Tí tách","ติ๋ง","Tes","टप"],
    ["ザア ザー ザーッ 쏴아","SHHH ШШШ","SHHH","ШШШ","Shhh","ザーッ","쏴아","哗哗","Șșș","嘩嘩","CHHH","SCHHH","SSSH","CHUUU","ШШШ","SZZZ","ŞŞŞ","ششش","RÀO","ซ่า","SYUU","श्श्श"],
    ["ゴゴ ゴゴゴ ゴゴゴゴ 轰隆 轟隆 쿠우우","RUMBLE","Rumble","Гул","Brrrum","ゴゴゴ","쿠우우","轰隆","Brrrum","轟隆","Grondement","Grollen","Rombo","Rugido","Гуркіт","Dudnienie","Gürültü","دويّ","Ầm ầm","ครืน","Gemuruh","गड़गड़"],
    ["BZZ BZZZ ブーン 嗡嗡 우우웅","BUZZ","Bzzz","Вж-ж","Bzzz","ブーン","우우웅","嗡嗡","Bzzz","嗡嗡","Bzzz","Surr","Bzzz","Bzzz","Дз-з","Bzzz","Vızz","ززز","Vo ve","หึ่ง","Ngung","भन्न"],
    ["ギシッ 吱呀 끼익","CREAK СКРИП","Creak","Скрип","Ñic","ギシッ","끼익","吱呀","Scârț","吱呀","Crîîc","Knarr","Cigolio","Nhec","Рип","Skrzyp","Gıcır","صرير","Kẽo kẹt","เอี๊ยด","Kriit","चर्र"],
    ["DINGDONG ピンポン 叮咚 딩동","","Ding-dong","Динь-дон","Din don","ピンポン","딩동","叮咚","Ding-dong","叮咚","Ding-dong","Dingdong","Din don","Dim-dom","Дзень-дзень","Dzyń-dzyń","Ding dong","دينغ دونغ","Kính coong","ติ๊งต่อง","Ding dong","टिंग-टॉन्ग"],
    ["ピッ 삐삐 삐","BEEP BIP","Beep","Пип","Bip","ピッ","삐","哔","Bip","嗶","Bip","Piep","Bip","Bipe","Піп","Pip","Bip","بيب","Bíp","ปี๊บ","Bip","बीप"],
    ["ギュッ ぎゅっ 꾸욱 꾹 꽈악 攥紧 攥緊","CLENCH 꾸","Clench","Сжать","Aprieta","ギュッ","꾹","攥紧","Strânge","攥緊","Serre","Ballt","Stringe","Aperta","Стиск","Zacisk","Sık","قبضة","Siết","กำ","Genggam","कस"],
    ["ガシッ 덥석","GRAB 턱","Grab","Хвать","Agarra","ガシッ","덥석","一把抓","Înșfacă","一把抓","Attrape","Pack","Afferra","Agarra","Хап","Łap","Yakala","أمسك","Chộp","หมับ","Sambar","झपट"],
    ["ピクッ ピク 씰룩","TWITCH","Twitch","Дёрг","Tic","ピクッ","씰룩","抽动","Tic","抽動","Tressaille","Zuck","Tic","Tique","Сіп","Drgnienie","Seğirme","رعشة","Giật","กระตุก","Kedut","फड़क"],
    ["ビクッ 움찔 一颤 一顫","FLINCH","Flinch","Вздрог","Respingo","ビクッ","움찔","一颤","Tresare","一顫","Sursaute","Schreck","Sussulto","Sobressalto","Здриг","Wzdryg","İrkilme","فزعة","Giật mình","สะดุ้ง","Tersentak","झटका"],
    ["UGH ハァッ 으윽 윽","","Ugh","Ух","Uf","うっ","윽","呃","Uf","呃","Argh","Uff","Ugh","Argh","Ух","Uch","Of","أف","Hự","อึก","Aduh","उफ़"],
    ["하아 ハァ はぁ","SIGH SUSPIRO","Sigh","Эх","Uf","はぁ","하아","唉","Of","唉","Pfff","Seufz","Sospiro","Suspiro","Ех","Ech","Of","آه","Haiz","เฮ้อ","Hah","आह"],
    ["ハッ 헉 허억","GASP","Gasp","Ах","Ah","ハッ","헉","嘶","Ah","嘶","Ah","Keuch","Ah","Ah","Ах","Ach","Ah","شهقة","Hả","เฮือก","Hah","हाय"],
    ["GULP GLUP ゴクッ 咕咚 꿀꺽 ГЛОТЬ","","Gulp","Глоть","Glup","ゴクッ","꿀꺽","咕咚","Glup","咕咚","Gloups","Schluck","Gulp","Glup","Ковть","Gul","Yutkun","بلع","Ực","เอื๊อก","Glek","गटक"],
    ["GLUG ゴク 꼴깍 咕噜 咕嚕","GLU","Glug","Буль","Glu","ゴク","꼴깍","咕噜","Glu","咕嚕","Glou","Gluck","Glu","Glu","Буль","Gul","Lık","قرقرة","Ực","อึก","Gluk","गट"],
    ["BLUB BLUP ブク 뽀글 咕嘟 БУЛЬ","","Blub","Буль","Blup","ブク","뽀글","咕嘟","Bulbuc","咕嘟","Bloup","Blubb","Blub","Blub","Буль","Bul","Fok","بقبقة","Ùng ục","ปุด","Blub","बुलबुल"],
    ["PLOP PLOF ポチャン ぽちゃん 퐁당 噗通 ПЛЮХ","","Plop","Плюх","Plof","ポチャン","퐁당","噗通","Pleosc","噗通","Plouf","Plumps","Pluf","Ploc","Плюх","Plum","Plop","بلوب","Tõm","จ๋อม","Plung","छप"],
    ["SPLOP ベチャッ 啪叽 啪嘰 ШЛЁП","","Sssplop","Шлёп","Chof","ベチャッ","철퍽","啪叽","Pleosc","啪嘰","Floc","Klatsch","Splaf","Tchof","Ляп","Plask","Şap","بلش","Bẹp","แผละ","Plak","पचाक"],
    ["BLERGH BLEARGH BLEGH PUAJ PUAG オエッ 우웩 БУЭ","呕 嘔","Blergh","Буэ","Puaj","オエッ","우웩","呕","Bleah","嘔","Beurk","Bäh","Bleah","Eca","Бе","Ble","Öğk","يع","Oẹ","แหวะ","Huek","उबक"],
    ["MMM МММ","","Mmm","М-м-м","Mmm","んー","음","嗯","Mmm","嗯","Mmm","Mmm","Mmm","Hmm","М-м-м","Mmm","Mmm","ممم","Ừm","อืม","Hmm","हम्म"],
    ["MMPH MMMF むぐっ ムグッ 唔唔 으읍 움움웁","읍 웁 唔","Mmph","М-мф","Mmmf","むぐっ","으읍","唔唔","Mmf","唔唔","Mmf","Mmpf","Mmf","Mmf","М-мф","Mmf","Mmf","ممف","Ưm","อื้อ","Mmf","म्म्फ़"],
    ["GACK ACKK 커억 크억 カハッ","욱 ACK","Gack","Кх","Arg","カハッ","커억","呃","Gâh","呃","Argh","Ack","Agh","Argh","Кх","Agh","Öf","آخ","Khặc","อั่ก","Akh","आह"],
    ["SNIFF クンクン 킁","ШМЫГ","Sniff","Шмыг","Snif","クンクン","킁","吸吸","Smârc","吸吸","Snif","Schnief","Sniff","Snif","Шморг","Chlip","Fıs","شمّ","Khụt khịt","ฟุด","Endus","सूँ"],
    ["チュッ 啵 츄 츕 ЧМОК 츄읍","MWAH MUAC CHUP","Mwah","Чмок","Muac","チュッ","츄","啵","Pup","啵","Smack","Schmatz","Smack","Muá","Цьом","Cmok","Muck","مواه","Chụt","จุ๊บ","Muah","मुआ"],
    ["저벅 터벅 뚜벅 コツッ","STEP ТОП","Step","Топ","Toc","コツッ","저벅","嗒","Toc","嗒","Toc","Tapp","Toc","Toc","Туп","Tup","Tak","خطوة","Cộp","ตึก","Tap","टप"],
    ["부르르 덜덜 ブルブル","SHIVER BRRR","Shiver","Бр-р","Brrr","ブルブル","부르르","哆嗦","Brrr","哆嗦","Brrr","Brrr","Brrr","Brrr","Бр-р","Brrr","Brrr","بررر","Brrr","บรื๋อ","Brrr","ब्र्र"],
    ["ACHOO ATCHOO ACHÍS ACHIS ATCHÍS ハクション くしゃみ 에취 재채기 阿嚏 АПЧХИ","","Achoo!","Апчхи!","¡Achís!","ハクション！","에취","阿嚏！","Hapciu!","阿嚏！","Atchoum!","Hatschi!","Etciù!","Atchim!","Апчхи!","Apsik!","Hapşu!","آتشو!","Hắt xì!","ฮัดชิ้ว!","Hatsyi!","आछू!"],
    ["COUGH ゴホ ゴホッ ケホッ 콜록 켁켁 КХЕ","COF 咳","Cough","Кхе","Cof","ゴホッ","콜록","咳","Tuse","咳","Kof","Hust","Coff","Cof","Кхе","Khe","Öhö","كح","Khụ","แค่ก","Uhuk","खों"],
    ["HICCUP ヒック 딸꾹 呃逆","HIC HIP ИК","Hic","Ик","Hip","ヒック","딸꾹","嗝","Hâc","嗝","Hic","Hicks","Hic","Hic","Гик","Czk","Hık","هق","Nấc","ฮึก","Hik","हिक"],
    ["GRRR GRRRR ガルル 으르렁 으르릉 ГРРР","GROWL GRR","Grrr","Гр-р","Grrr","ガルル","으르렁","呼噜","Grrr","呼嚕","Grrr","Grrr","Grrr","Grrr","Гр-р","Wrrr","Hırrr","غررر","Gừ","กรร","Grrr","गर्र"],
    ["MEOW MIAOW MIAU ニャー にゃー 야옹 喵 МЯУ MIAOU MIAO MIAUW","MEO","Meow","Мяу","Miau","ニャー","야옹","喵","Miau","喵","Miaou","Miau","Miao","Miau","Няв","Miau","Miyav","مياو","Meo","เมี้ยว","Meong","म्याऊँ"],
    ["WOOF ARF ГАВ","GUAU ワン 멍 汪","Woof","Гав","Guau","ワン","멍","汪","Ham","汪","Ouaf","Wuff","Bau","Au","Гав","Hau","Hav","هو","Gâu","โฮ่ง","Guk","भौं"],
    ["CHIRP ピヨ チュン 짹 ЧИКЧИРИК","PIO PÍO 啾","Chirp","Чирик","Pío","チュン","짹","啾","Cip","啾","Cui","Piep","Cip","Piu","Цвірінь","Ćwir","Cik","زقزقة","Chíp","จิ๊บ","Cit","चूँ"],
    ["CRUNCH バリッ ボリッ 우두둑 콰악 咔嚓 ХРУСТ","CROC","Crunch","Хруст","Croc","バリッ","우두둑","咔嚓","Cranț","咔嚓","Croc","Knusper","Croc","Croc","Хрусь","Chrup","Kıtır","قرمشة","Rộp","กร๊วบ","Kres","कुर्र"],
    ["パキッ ミシッ 뿌직 빠직 우둑 咔啪","CRACK SNAP CRAC ТРЕСК","Crack!","Треск!","¡Crac!","パキッ！","우둑","咔啪！","Trosc!","咔啪！","Crac!","Knack!","Crac!","Crac!","Трісь!","Trzask!","Çat!","طَق!","Rắc!","เป๊าะ!","Krak!","चटाक!"],
    ["SLAM バタン バタンッ 쾅당 ХЛОП","PORTAZO","Slam!","Хлоп!","¡PAM!","バタン！","쾅","砰！","Tronc!","砰！","Clac!","Rums!","Sbam!","Bam!","Гуп!","Trzask!","Güm!","بام!","Rầm!","ปัง!","Brak!","धड़ाम!"],
    ["BOING BOIING ボヨン ポヨン 뿅","BÓING","Boing!","Прыг!","¡Boing!","ボヨン！","뿅","弹！","Boing!","彈！","Boing!","Boing!","Boing!","Boing!","Плиг!","Hop!","Zıp!","بوينغ!","Boong!","ดึ๋ง!","Boing!","टन्न!"],
    ["キラッ キラキラ 반짝 闪闪 閃閃","SPARKLE DESTELLO БЛЕСК","Sparkle","Блеск","Brillo","キラッ","반짝","闪","Sclipire","閃","Éclat","Glitzer","Brillìo","Brilho","Блиск","Błysk","Parıltı","بريق","Lấp lánh","วิบวับ","Kilau","चमक"],
    ["チリン ちりん 딸랑 叮铃 叮鈴 ДЗЫНЬ","JINGLE TINTÍN","Jingle","Дзынь","Tilín","チリン","딸랑","叮铃","Zdrang","叮鈴","Ding","Kling","Din","Trim","Дзень","Dzyń","Çın","رنين","Leng keng","กรุ๊งกริ๊ง","Kring","छन"],
    ["ZZZ ZZZZ グーグー ぐうぐう 쿨쿨 ХРР","SNORE ZZZZZ 쿨","Zzz","Хр-р","Zzz","グーグー","쿨쿨","呼噜","Sforăit","呼嚕","Zzz","Schnarch","Zzz","Zzz","Хр-р","Chrr","Hrr","شخير","Khò khò","คร่อก","Zzz","खर्र"],
    ["パチパチ 짝짝 啪啪啪","CLAP APLAUSOS АПЛОДИСМЕНТЫ","Clap clap","Хлоп-хлоп","Plas plas","パチパチ","짝짝","啪啪","Clap clap","啪啪","Clap clap","Klatsch klatsch","Clap clap","Palmas","Плеск-плеск","Klap klap","Şak şak","تصفيق","Bộp bộp","แปะ ๆ","Prok prok","ताली"]
  ]){
    for(const key of distinct.split(" "))sounds.set(key,{words,distinct:true});
    if(drawn)for(const key of drawn.split(" "))sounds.set(key,{words,distinct:false});
    // A translated edition is often itself the next input. Reverse only
    // unique renderings and require drawn ink: e.g. French "Serre" also
    // means a greenhouse, and "Boum" can denote several different impacts.
    for(const word of words){
      const key=soundKey(word.normalize("NFKC").replace(/^¡|!+$/gu,""));
      if(key.length<2)continue;
      if(localized.has(key)&&localized.get(key)!==words)localized.set(key,null);
      else localized.set(key,words);
    }
  }
  for(const [key,words] of localized)if(words&&!sounds.has(key))sounds.set(key,{words,drawnOnly:true});
  localized.clear();
  // Strict visual matching needs the same vocabulary as translation, not
  // a broader set of similar-looking Korean syllables. Keep noun/verb
  // homographs separate unless a painted sound has been confirmed.
  const hangulBank=[false,true].map(drawn=>Object.freeze([...new Set([
    ...Array.from(sounds).filter(([word,entry])=>/^[가-힣]{1,6}$/u.test(word)&&(entry.distinct||drawn&&!entry.drawnOnly)).map(([word])=>word),
    "끼이익","끼이이익","쓰으윽","뻐어억"
  ])]));
  const hangulWords=(drawn=false)=>hangulBank[drawn?1:0];
  for(const [source,aliases] of [
    ["PUM","BAMM BOUMM ドオン"],["WHAM","POW KAPOW バキッ"],["BOOM","KABOOM CABRUM バゴーン"],
    ["SPLASH","PLOUF PLATSCH TCHIBUM BYUR PLUSK छपाक"],["WHOOSH","WUSCH VUPT วืด"],
    ["ACHOO","HATSCHI ATCHOUM ETCIÙ ATCHIM APSIK हाच्छी"],["MEOW","MIYAV MEONG म्याऊँ مياو"],
    ["CRUNCH","CHRUP"],["WOOF","WUFF OUAF"],["CLANG","철컹"],["ZZZ","드르렁"]
  ])for(const alias of aliases.split(" "))sounds.set(soundKey(alias),sounds.get(source));
  // Only successful dictionary matches enter this short-lived cache: no
  // arbitrary dialogue or OCR misses are retained. The confidence test is
  // still applied independently for each occurrence on a page.
  const recent=new Map();
  function soundMatch(text,drawn){
    if(typeof text!=="string"||!text||text.length>48)return;
    const key=(drawn?"1":"0")+text;
    const cached=recent.get(key);
    if(cached)return cached;
    const result=parseSound(text,drawn);
    if(result){
      if(recent.size>=192)recent.delete(recent.keys().next().value);
      recent.set(key,result);
    }
    return result;
  }
  function parseSound(text,drawn){
    // Keep the original OCR for review. Only fold width, spacing, and
    // lengthened forms on the allowlist; never match inside a sentence.
    let raw=text.normalize("NFKC").trim();
    // Text layers sometimes include explicit sound labels or asterisks.
    // Treat only the complete enclosed token as drawn, never a sentence.
    const marked=raw.match(/^(?:\*{1,2}\s*([^*]+?)\s*\*{1,2}|\[?\s*(?:SFX|SE)\s*:\s*([^\]]+?)\s*\]?)([!.]*)$/iu);
    if(marked){raw=(marked[1]||marked[2])+marked[3];drawn=true;}
    // Both Spanish exclamation marks and all capitals distinguish the
    // complete printed impact from the noun or an address to a person.
    if(/^¡CRAC(?:[ -]CRAC){0,3}!{1,3}$/u.test(raw))drawn=true;
    // Grunts may alternate between clipped and drawn-out forms on one
    // baseline. Never consume a following word as part of the reaction.
    if(/^(?:으{0,6}윽|으{1,6}억)(?:[.!…,\s]+(?:으{0,6}윽|으{1,6}억)){0,3}[.!…]*$/u.test(raw))
      return {words:sounds.get("UGH").words,beats:raw.match(/[윽억]/gu).length,ending:raw.match(/[.!…]+$/u)?.[0]||""};
    if(/^(?:쿨|드르렁)\s*[-‐‑–—~]{1,3}$/u.test(raw))return {words:sounds.get("쿨쿨").words,beats:1,ending:"…"};
    if(/^쿠우{0,6}울[.~-]*$/u.test(raw))return {words:sounds.get("쿨쿨").words,beats:1,ending:"…"};
    // A clipped 읍 can be a town, and 욱 can be part of a name. Only a
    // complete exclamation or independently detected effect is a vocalization.
    const muffled=/^(?:[¡¿]?(?:M{2,6}(?:PH|F)|[ムむ][グぐ][ッっ]|唔{1,4}|으{0,5}읍|움{0,5}웁))([!?]{1,4})$/iu.exec(raw);
    if(muffled)return {words:sounds.get("MMPH").words,beats:1,ending:muffled[1]};
    const ending=raw.match(/[.!~。]+$/u)?.[0]||"";
    const stem=raw.slice(0,raw.length-ending.length).replace(/^¡+/u,"").trim();
    // Keep an elongated hum separate from spaced beats. Do not assign
    // Chinese 嗯嗯 or Korean 음 to this row: they can be spoken replies.
    if(/^[mм]{3,8}(?:[\s.!,·‐‑–—-]+[mм]{3,8}){0,3}$/iu.test(stem))
      return {words:sounds.get("MMM").words,beats:stem.match(/[mм]+/giu).length,ending};
    if(!stem||!drawn&&/\p{Script=Latin}\s+\p{Script=Latin}/u.test(stem)&&
       !/^(?:ding\s+dong|(\p{L}+)(?:[\s.!¡,・·‐‑–—-]+\1){1,5})$/iu.test(stem))return;
    let key=soundKey(stem)
      .replace(/^끼이{1,8}익$/u,"끼익").replace(/^([쓰스])으{1,8}윽$/u,"$1윽")
      .replace(/^([뻐퍼])어{1,8}억$/u,"$1억").replace(/^꾸우{1,8}욱$/u,"꾸욱")
      .replace(/^ドー+ン$/u,"ドーン").replace(/^콰아+앙$/u,"콰앙").replace(/^촤아+악$/u,"촤악")
      .replace(/^쏴아+$/u,"쏴아").replace(/^WHOO+SH$/u,"WHOOSH").replace(/^BOO+M$/u,"BOOM")
      .replace(/^S+PLOP$/u,"SPLOP").replace(/^BLE+R+GH+$/u,"BLERGH").replace(/^PUA+J$/u,"PUAJ")
      .replace(/^ME+O+W+$/u,"MEOW").replace(/^MIA+U+$/u,"MIAU").replace(/^ニャー+$/u,"ニャー")
      .replace(/^ACHO{2,}$/u,"ACHOO").replace(/^BOI+NG$/u,"BOING").replace(/^ZZZ+$/u,"ZZZ");
    // Punctuated beats should select the same entry as continuous lettering
    // (e.g. 咚、咚 and 咚咚). Do not fuse unlike words or ignore questions.
    const separated=key.match(/^([\p{Script=Han}\p{Script=Hangul}\p{Script=Katakana}ー]{1,6}?)(?:[.!。・,、]+\1){1,5}$/u);
    if(separated)key=key.replace(/[.!。・,、]/gu,"");
    let hit=sounds.get(key),beats=1;
    if(!hit){
      // Repeated beats must be the same complete word, not just similar OCR.
      const repeated=key.match(/^((?:\p{L}\p{M}*){1,10}?)(?:[.!¡,、。]*\1){1,5}$/u);
      if(!repeated)return;
      beats=key.replace(/[.!¡,、。]/gu,"").length/repeated[1].length;
      key=repeated[1];
      hit=sounds.get(key);
    }
    // A standalone action label in capitals is common on fan-lettered art.
    // Do not steal commands like "Tap!" or "Click!" from the dialogue model.
    // Lowercase "toc" and "glu" are common Spanish sounds. Bare TOC and
    // GLU can be abbreviations, so require a beat, punctuation or drawn ink.
    if((key==="TOC"||key==="GLU")&&beats===1&&/\s/u.test(stem))return;
    const tiny=/^(?:toc|glu)$/iu.test(stem)&&(stem!==key||ending.includes("!"));
    if(!hit||!drawn&&hit.drawnOnly||!drawn&&!hit.distinct&&beats===1&&!tiny&&!/^(?:THROB|CLENCH|TWITCH|FLINCH|BANG)$/u.test(stem))return;
    return {words:hit.words,beats,ending};
  }
  const isSound=text=>!!soundMatch(text,false);
  // Two or more exact, distinctive East Asian beats are stronger evidence
  // than a single low-confidence glyph. Do not repair a similar-looking OCR
  // guess (e.g. 광광 or 콩콩) or treat repeated spoken words as sound effects.
  function isRepeatedSound(text){
    if(typeof text!=="string"||text.length<2||text.length>24||!isSound(text))return false;
    const value=text.normalize("NFKC").replace(/[\s.!~。・,、·‐‑–—-]+/gu,"");
    const beat=value.match(/^([\p{Script=Han}\p{Script=Hangul}\p{Script=Katakana}ー]{1,5}?)\1{1,5}$/u)?.[1];
    return !!beat&&!!(sounds.get(beat)?.distinct||sounds.get(value)?.distinct);
  }
  function soundEffect(text,to){
    const index=targets.get(to);
    if(index===undefined)return;
    const match=soundMatch(text,true);
    if(!match)return;
    if(to==="ja"&&/[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(text)||
       to==="ko"&&/\p{Script=Hangul}/u.test(text)||to==="ru"&&/\p{Script=Cyrillic}/u.test(text))return text;
    const {words,beats,ending}=match,word=words[index];
    if(!word)return;
    if(beats===1&&!ending)return word;
    const east=to==="ja"||to==="ko"||to.startsWith("zh");
    const base=beats>1&&word==="ゴクッ"?"ゴク":word.replace(/^¡|[!！]$/gu,"");
    const repeated=base.toUpperCase()===base?base:base.toLowerCase();
    const join=east?"":/^(?:en|fr|de|it|pt|pl|tr|ar|vi|th)$/u.test(to)?" ":"-";
    const suffix=ending.replace(/\.{2,}/gu,"…").replace(/!{3,}/gu,"!!")||word.match(/[!！]$/u)?.[0]||"";
    const mark=east&&to!=="ko"?suffix.replace(/!/gu,"！").replace(/\?/gu,"？"):suffix;
    const opener=to==="es"?(mark.includes("?")?"¿":"")+(mark.includes("!")?"¡":""):"";
    return opener+base+(join+repeated).repeat(beats-1)+mark;
  }

  // Identify stroke cores. Fine contour lines are too narrow to support
  // a bright stroke on at least three sides at normal panel scale.
  function cores(data,w,h,kind,scale){
    const map=new Uint8Array(w*h),d=Math.max(1,Math.round(scale*.0035));
    const bright=i=>data[i]>200&&data[i+1]>153&&data[i+2]>155;
    const pink=i=>data[i]>180&&data[i]-data[i+1]>86&&data[i+2]-data[i+1]>13;
    for(let y=d;y<h-d;y++)for(let x=d;x<w-d;x++){
      const p=y*w+x,i=p*4;
      const r=data[i],g=data[i+1],b=data[i+2];
      if(kind==="neon"){
        if(r<228||g<181||b<195)continue;
        if(bright(i-d*4)+bright(i+d*4)+bright(i-d*w*4)+bright(i+d*w*4)<3)continue;
      }else if(kind==="ruby"){
        if(r<225||g<170||b<175)continue;
        const n=Math.min(x,w-1-x,y,h-1-y,d*4);
        if(!pink(i+4*n)&&!pink(i-4*n)&&!pink(i+w*4*n)&&!pink(i-w*4*n))continue;
      }else if(kind==="ink"){
        if(r<186||r-g<92||b-g<17||g>116)continue;
      }else if(kind==="dark"){
        if(r>125||g>76||r-b<8||r-g<4)continue;
      }else if(kind==="blue"){
        if(b<38||b-r<33||g-r<6||b>162||r>67||g>117)continue;
      }else if(kind==="violet"){
        if(r-g<17||b-g<18||b<39||g>105||r-b>25)continue;
      }else if(r<150||g<132||b<126||Math.max(r,g,b)-Math.min(r,g,b)>75)continue;
      map[p]=1;
    }
    return map;
  }

  function mark(map,w,queue,start,label){
    let l=start%w,r=l,t=Math.floor(start/w),b=t,count=1;
    map[start]=label;queue[0]=start;
    for(let j=0;j<count;j++){
      const i=queue[j],x=i%w,y=Math.floor(i/w);
      l=Math.min(l,x);r=Math.max(r,x);b=Math.max(b,y);
      for(let row=i-w;row<=i+w;row+=w)for(let k=row-1;k<=row+1;k++){
        if(map[k]===1){map[k]=label;queue[count++]=k;}
      }
    }
    return {l,t,r,b,count};
  }

  // Group adjacent strokes without requiring a horizontal baseline.
  function candidates(mask,w,kind,queue,scale=w){
    const groups=[],narrow=[],gap=scale*.034,verticalGap=kind==="edge"?0:gap;
    let label=2;
    const small=kind==="dark";
    const minArea=scale*scale*({ruby:.0006,dark:.00011,neon:.0006,ink:.002,edge:.002}[kind]||.00045);
    const minSide=scale*(small?.018:.043),minHeight=scale*(small?.022:.05);
    for(let start=0;start<mask.length;start++){
      if(mask[start]!==1)continue;
      let {l,t,r,b,count}=mark(mask,w,queue,start,label);
      const a=r-l+1,d=b-t+1;
      if(count<minArea||count>a*d*(kind==="edge"?.25:.62)||a<minSide||d<minHeight||a>scale*.72||d>scale*1.25){
        // A detached vowel and ellipsis can each be smaller than a whole glyph.
        if(kind==="neon"&&label<250&&a>=scale*.012&&d>=scale*.015&&a<scale*.05&&d<scale*.2&&count>=scale*scale*.00012){
          narrow.push({l,t,r,b,parts:[label++]});
        }else for(let i=0;i<count;i++)mask[queue[i]]=0;
        continue;
      }
      if(label>=252)break;
      const parts=[label++];
      if(kind!=="ink")for(let i=groups.length-1;i>=0;i--){
        const other=groups[i];
        if(l>other.r+gap||r<other.l-gap||t>other.b+verticalGap||b<other.t-verticalGap)continue;
        if(Math.max(r,other.r)-Math.min(l,other.l)>.81*scale)continue;
        l=Math.min(l,other.l);r=Math.max(r,other.r);
        t=Math.min(t,other.t);b=Math.max(b,other.b);
        parts.push(...other.parts);
        groups.splice(i,1);
      }
      groups.push({l,t,r,b,parts});
    }
    // Recover thin vertical strokes only along an established baseline.
    const pieces=narrow.length?narrow.concat(groups).sort((a,b)=>a.l-b.l):[];
    if(pieces.length)groups.sort((a,b)=>a.l-b.l);
    for(const word of groups){
      const height=word.b-word.t+1;
      if(!pieces.length||word.parts.length<2||word.r-word.l<1.35*height)continue;
      const middle=(word.t+word.b)/2;
      for(const next of pieces){
        if(next.l<=word.l||next.r-word.l>scale*.81||next.l-word.r>height*.5||next.b-next.t>height*1.6)continue;
        if(Math.abs((next.t+next.b)/2-middle)>height*.36)continue;
        word.r=Math.max(word.r,next.r);word.t=Math.min(word.t,next.t);word.b=Math.max(word.b,next.b);
        word.parts.push(...next.parts);
      }
    }
    return groups.filter(({l,t,r,b})=>r-l>scale*.09&&b-t>scale*.06);
  }
  function descriptor(mask,w,{l,t,r,b,parts}){
    const a=r-l+1,d=b-t+1;
    const grid=new Uint32Array(160);
    let count=0;
    for(let y=t;y<=b;y++)for(let x=l;x<=r;x++){
      if(!parts.includes(mask[y*w+x]))continue;
      grid[Math.floor((y-t)*10/d)*16+Math.floor((x-l)*16/a)]++;
      count++;
    }
    const density=count/(a*d);
    const vector=Array.from(grid,n=>Math.min(3,Math.round(n*160/count)));
    return {aspect:a/d,density,vector};
  }

  // Normalized 16 x 10 stroke densities handle heavily stretched lettering
  // where isolated syllables are unreadable to the horizontal decoder.
  const shapes=[
    ["움찔…!","mist",.32,.70,"0233331000000000332003300000000033000330000000002332331000000000012210000000000000001233203310000023333001121002033213330012100100000221300100000000002320000000"],
    ["하아…","mist",.45,.84,"0000210000000000000230000130000000031000132000001233332033000000312333013011100002311303332220000322313200222212011001200300221000000000132222100000000000010000"],
    ["쫑알","repeat",0,1.11,"0000000000100300123331001213031111213210300303100232211031210200110210000111222000022220011122001222210001221000002222100220122101200210002221000022210000000000"],
    ["쫑알","repeat",0,1.26,"0122222000000000001213100022001002322320121212100102200030120322000210001220120022322210111111000132100001113100210030003232100012221001200000000000000022321000"],
    ["빙글","rim",-0.11,0.88,"0000000000001132300001110123323121000213031102202200031200000300131232210000120003211230000122000312322002233200022113302222310000002120012320000000310000231000"],
    ["우웅","rim",-0.12,1.23,"0000000000133320001222000120002201211231020000020200002112000011110000111321121022000120023332201332320002323100012222201101331012223000001112002000000000221000"],
    ["퍽","rim",-0.25,0.66,"0000112222333100123322212321102222200001310003101200002210112100220002200122100022001310013100001321232012100000122111113220000000222211220000000010000110000000"],
    ["퍽퍽","rim",0.56,0.7,"0123333311000000331113103100000031013023100000003003003100000000233313200001221012222310332231120000100030031220000000003031120000000000322231000000000012111000"],
    ["꺄르르","rim",0.39,1.03,"0013012000000000033333200000000032233220012000001030231133300012012122331300233202111011310321300100000322111200000000023201322100000012000023100000000000012000"],
    ["스윽","rim",0.24,0.77,"0000013200000000000023100000000000033000000232100023331001310132013101311300001302201222231001210233221013333200210000002333331000000001223331000000000011011000"],
    ["흐응","rim",0.25,0.67,"0000120000000000000131222000000000133331000111001331001200221132221000210210000303212210031001210122332202333220023212000122321011000000021123200000000000032100"],
    ["두근","rim",0.22,0.91,"0000123320000000001321000000000000310000000012330220000002332230030123203210130013331121000022000322331000003100132120001233210020000002330230000000000003210000"],
    ["두근","rim",0.22,0.97,"0000023333100000000031000000000000031000000000000032001002233333013333302211132002311221000031002333321000031000100010122332000000000223111000000000001333100000"],
    ["두근","rim",-0.16,1.2,"0000000000001233001233310233333100311110321003200210000000000300030000000000120012011100000021001333210001233300131112113321000012333111022231003100100000210000"],
    ["짜","rim",-0.18,0.7,"0000000011223000000001223232102100023333213101300232212202200210222001311200122210000232320022210000121232213000000013022002200000002202100200000000110100000000"],
    ["안","rim",0.12,0.65,"0001233221000011001221112320013001210000013202101310000000221312220000000021332132000000022130002321000122021000133233321001000001222102211223100000000022110000"],
    ["스으으","rim",0.4,0.74,"0013000000000000013000000000000003200001220000001333202212200110230021300020323312332130030210033310003333130012100000133103333100000020000033310000000000022000"],
    ["끄응","rim",0.16,0.96,"0002202100133320013323310120002223123120021000023102102003100012000210200231122000021011102322220000123100023320000131000031132200120000000021210000000000002210"],
    ["히잉","rim",0.12,1.31,"0002000000000000000200100012100100122312013232020023310202000321033112121100022033000221200012200200023022012110030021202333133002331010011021200010000000013100"],
    ["빡","rim",-0.13,0.8,"1000001000021021220001210012112012100122002202110220002212211221012101222220210000222222022120000022002222121100001222211112220000021001221020000000002100001000"],
    ["통","rim",-0.22,0.57,"0000000112223222000012211100000000131001122210000123222111000000122100111222100023222232121221001222123222100000122211222221000010001211121000000001222110000000"],
    ["출렁","rim",0.32,0.74,"0000001200000000000012321000000012333210000000001003320000000110002101310023331201323321331031211122332110221230001332001312121000001000022122300000000000032200"],
    ["크흠","rim",0.17,0.99,"0000012310012000001232320013112113321130013333101101331223100210012103002100021001001210221121000023221002222100221000012222210010000001122220000000000002210000"],
    ["끄응","rim",0.27,0.81,"0000231120000000012333332001221023203212002211322002202102100003000300200300002100020122033222100012321001233320022100001322320000000000101113000000000000322000"],
    ["꾸욱","rim",0.24,0.87,"0000132011000000013333233100000032103212200111000001200300321232000310110210000300011222131000210123231002333310021000000133331000000000121233100000000001210200"],
    ["슥","rim",-0.18,0.52,"0000000001223200000000023321000000001233210000000001332232210000000332000112321000133100000001210011122223333320232211112222210000123222212310000010000001200000"],
    ["움찔","rim",0.29,0.85,"0023332000000000021000220000000021000021000000002311221000112210023332212333311223223312113211201132210003231200001100002220310000000000122331000000000001321000"],
    ["척","rim",-0.1,0.65,"0000000001310000000000001310000000000001333320220000223332110130012332330001232032101332100133000000132223113100000023000002320000002201232232000000012110012000"],
    ["찰","rim",-0.1,0.51,"0000000001310000000000001311101000000012333311300001233321000311123211320000232121000332220131000000230011132100000022011222320000001022222320000000000123220000"],
    ["칵","rim",0.16,0.55,"0000000011232010000011223332013001233221132003102321000132002312100012322001322000122112000220001320003100130000000001200122220000000112321130000000121000021000"],
    ["우웅","rim",0.25,0.63,"0023332000000000022000320013332112000011012000232200012002000002133222001300012101232220033332101222300001233210200000001311331000000000001213000000000000232000"],
    ["우우웅","rim",0.36,0.8,"0133200000000000020021033300000021002021012023312201212000221003133211301202000212321033311311202100002331023331000001100003231000000000000022200000000000003200"],
    ["슥","rim",-0.21,0.77,"0000000000122332000000012332110000000233320000000000233113320000000233000013310000011110000023102333333333332100011222222221100002111111331000000000001210000000"],
    ["주섬","rim",0.35,0.89,"0000123330000000012333110000000033123000000100010013321001310013002101200310002100212232231003300233220032232120110000003000133000000000300233200000000000132100"],
    ["스륵","rim",0.22,0.95,"0001310000000000001310000000000100310000000123320333210023333320031012122133310013001221022100000123210023232200221000000332310000000001222330000000000022111000"],
    ["끄응","rim",0.34,0.86,"0001232011000000023333333100000032103212100222100002201201310123000300110300000300012232132101210132100001333321010000000123321000000000020123200000000000032200"],
    ["부르르","rim",0.25,1.1,"2000020000000000310003000000000013123202333200000321313212200011023222013202333302332013212201301100000233212200000000221003220000000000000233200000000000121000"],
    ["휘익","rim",0.45,0.79,"0000210000000000000222221000000001233320300000002233312120000000032332130122100102333232120132120222212120001230110000012000221000000001332213200000000001121200"],
    ["우우웅","rim",0.68,0.55,"0033333310000000131000031000000023211221000000000233332222210000332111131013100000000032122100000000002333211221000001100003100300000000000333310000000000012330"],
    ["부글","rim",0.15,0.97,"0120000010000000013000012000000001300123012233330133323122111310003122300000310000322220000210001332311112231000100010233331000000000003321000000000000232000000"],
    ["꾹","rim",-0.15,0.82,"0000011222300000012233223311223232210003322123100000002200003100000001300002200000000310001311000000122233322100002221111322100000001222212200000001210000200000"],
    ["하아","rim",0.23,0.98,"0000300000000000000210231100000000033310300000000133233031000000233000323112100222000123022133210310131221000332023330003000133000100001311222100000000033310100"],
    ["궁시렁","rim",0.42,0.96,"0001331000000000133232000000000010003001101000000013301300300000333310310120001002330233330133330110022001331332000000000012213000000000000323300000000000002320"],
    ["덜컹","rim",0.23,0.96,"0012333110000000012100030000000003000023000000002100013100012220301220301332331233321231101221303102332012230310000033101020120000000000001232000000000000322000"],
    ["킁","rim",-0.14,0.57,"0000000001122332000112233322331001332211012320000000012222320000000232100230000000010000123100000011233322210000232112333310000010002211220000000001332100000000"],
    ["비적","rim",0.21,0.95,"1000003130000000300001221000000022000213000000102301331200123322133313211333101203113231312202300332100001332310011000000210120000000000021233000000000001102000"],
    ["쭈우","rim",0.29,1.05,"0000011230000000000233231000000002323221000122212102321000221023001323310110000300213011130000210021332103212210013212000233222112000000012221000000000012100000"],
    ["우욱","rim",0.33,0.91,"0013333100000000012000130000000012000012001223212300122002210023133332201200001201333210320002202210100023333320000000000233321000000000221223000000000002101100"],
    ["쫘","rim",-0.18,1.1,"0000011122222010001222222221102122211122121001201000022121000210000022232000121200012022221022210002112101112100000102222222200001122221101210000211000000010000"],
    ["아","rim",-0.12,1.09,"0000223211000011001232222310012001310000022102200210000000221310220000000022232222000000002123203200000002122000322100112103100022323232101300000122211000010000"],
    ["악","rim",0.16,0.94,"0001223221000021002221112220012002200000013102101200000000222222220000000021321032000000021220003231111221121000123232211122320000111122221121000000011000011000"],
    ["꼴","rim",-0.13,0.64,"0000011233200000122332223322233221100013221123100000003200012000000002200003100000000112211222000011222222222000002112222223100000001122222000000000001222100000"],
    ["깍","rim",0.13,0.8,"0000012230000000001233332122213013321133333302202100023111311311000013000210332100002200130130000000300011032000000110000113330000000022322131000000001000011000"],
    ["크","rim",-0.28,0.72,"0000000000012332000000012333332000001233321331000133321012331000031001232231000000023310033000000022000013331000000012333100000001332101100000003210000000000000"],
    ["으으으","rim",0.37,1.41,"0023330000000000022003000000000012000200021000002100210132320000332321020011023213332111002021031320002333202002300000023200323100000012000023200000001000012000"],
    ["푸쉬~","shine",0.19,2.28,"2333320000000000203000000000000001230003000000000312002101012000023301321100321202332302200003000232020230100030232001323122010000201220301311000000001010000000"],
    ["으으…","shine",0.07,1.85,"0221010000000000020221200000000002033021000000001102302121010000032330322223320022113333221212103123101222232210121232210000113100000000000001120000000000000031"],
    ["꼬옥","dye",0.15,1.79,"0001330011023200013222233122020022003322212002101001200303001300000211110201311000010310013323110000020100033133000002300023133100001310003031200000210000000010"],
    ["척","dye",0.14,0.93,"0000000001331000000000133200000000122333333310000011013332110022001333312221231003310030111320002000002001310000000000222333300000000000132000000000000020000000"],
    ["밤","chalk",-0.19,0.84,"0021000002101320023100003301320013200013301321111312323311332100213101321321000020001220320111001012210032233100000000001033000000000000023000000000000031000000"],
    ["두","dye",-0.16,0.79,"0011222233333220333333321100000011101300000000000000320000001000000031002232101100003133311222100000332123330000000012331031000000002210012000000000000002000000"],
    ["파","chalk",-0.18,1.09,"0000000011100310000002321000330000133311200130000331320310031111320130230013320000033031003300000003113120300000000202330030000000000330001000000000130000000000"],
    ["바","chalk",0.05,1.16,"0200000000130000230000023032000032000003203100013100001311302210310000230333200031012233033000003123103103100000331000300310000021000030030000000000022002000000"],
    ["박","chalk",0.16,0.92,"1200000010130000230000023032000032000003113001103100002302322100310122320330000032320031031021003200002003032000210000200233300000000000022031000000000001001200"],
    ["타","chalk",-0.22,1.09,"0000000001032000000001332013000000133310003312212332000000333100103213310231000000332000033000000033000213100000002302300300000000133300010000000003300000000000"],
    ["저벅","dye",0.22,1.38,"0001333021000000023333013000000031033013021010010032322303003022022030211333222003001030310313000000002022303220000000001102331000000000001012000000000000002000"],
    ["졸졸","chalk",0.46,1.08,"1222333210000000003330031000000013112120000000001012233100001100000233112233331200033200133201300000000220112200000000010122331000000000003331000000000000331000"],
    ["탁","dye",-0.12,1.04,"0000000012000210000001231000130000013310000022000133201220223100231133201320301110013000203131330000310013213232000022023002203100001323001100200000033000000000"],
    ["크흑…","chalk",0.29,1.11,"0133321121000000011112311200000001123222000220000122231012221000322111323222220000000021101311000000003111231000000003322112310000000011232223310000000032000012"],
    ["툭툭","chalk",0.48,0.99,"2333333210000000023332000000000003233320000000000331000001222210000000001131211100000000023233000000000003333320000000000333333000000000002333300000000000001200"],
    ["슥","dye",-0.19,0.73,"0000000023000000000000022000000000000133000000000000132230000000000132332210000000222333332112110223333232211231010122211122122002221012210003001000120000000200"],
    ["퍼억","dye",-0.3,0.93,"0000001111023000001233210023000023332032013112102023132113331000003133123312000000213321323100000002311133200000001200132130000000000021002000000000001000100000"],
    ["럭","chalk",0.23,0.72,"0001122233210011222111022100123100112221000132000233100111232000013100111231001003201110131123311333210133223200011000232013200000000010001100000000000001000000"],
    ["버","chalk",-0.22,0.67,"0000000000000132230000000231033033000000132023103300000033013200330012213333310033232101320230002330000030033000032000013002100000200232000110000000210000000000"],
    ["휙","chalk",0.32,0.92,"0000000021000000000000130012210000000232321000000000232220000200002312311300212113103200330132112000312331331232000012233203313000000013102202200000000000100200"],
    ["꺌","dye",0.25,0.96,"0000023320000020012321320011022022000332233123010000132113113310000031003223100000003000332213200000100012333300000000002222110000000000003132000000000000320000"],
    ["으르릉","dye",-0.11,1.16,"0000000022310000233123322331000033322311133300003331032211321000131002200011000010000000122211100000000012221332000000001131133200000000210002310001200000000110"],
    ["두","dye",-0.16,0.79,"2223333333333221233223211000000000003200000000000001310000010000000223122321000000033332112222100003321233300000000123210310000000121000210000000000000020000000"],
    ["둥","dye",-0.21,0.63,"2222232322222111111122000000000000002100000000000002201122210000000223211122111000012222123122200001110013322222000000022233222100000003122222100000000123321000"],
    ["화들짝","dye",0.41,1.21,"0001200000000000002321000000000013321020000000001332122100000000023223322100000001311021302232100100013331033332000002333011333100000013200033310000001100000100"],
    ["척","dye",0.14,0.76,"0000000220000000000001210110001000001312321002100000232310012100001221311222200002201312222300222100222222212330000213332232121000000122222312000000000111100100"],
    ["씰룩","chalk",-0.04,1.03,"0021000000000000012130300012310003030120222132002232030012322210303103201333322211112330023232311001332012022020000013000000000000000110000000000000000111000000"],
    ["씰룩","chalk",0.22,1.15,"0000220000000000000221201000000000211201200000000222201201222320121221300111132010200221123222100012333003333321000132200223222200013100211322200000000000000200"],
    ["우우","dye",0.4,0.84,"0001320000000000002312200000000003300130000000003333322110133000221333100231220000331000330013100320000333332211000000012133310000000000133100000000000032000000"],
    ["쿠","chalk",-0.23,0.9,"0000011223333330012333322123320033210000023300000000000013201111000000013333200000000133333000000002332023100000003310003200000000100001300000000000000100000000"],
    ["쿠","chalk",-0.33,0.8,"0000000122233320001233332223310033321000023300000000023323201111000132103333200000000023333100000000233103200000001321002300000000110000210000000000000010000000"],
    ["쿠우우","dye",0.56,0.73,"0000133100000000000132210000000001333200000000003302113100000000000033130000000000013332100000000000330023300010000000033331233000000000320233310000000000003200"],
    ["빠","chalk",-0.17,0.89,"0013100000000000013200032013002102300033013203200220023003203200021013223303311112223212302321001101201311310000221210100320000011121100000000000022100000000000"],
    ["꽈악","chalk",0.15,0.97,"0001111120000000112112021111111011102012120131200002022221221212002022132220111000222033211321200000202221210110000212321131210000000022231100000000000013100000"],
    ["움찔","dye",0.25,1.31,"0022100001220021022021002131103013002100023311202102201013220210302212002131123112132011211122210222223100122121211210200000221000211210000021000003100000000000"],
    ["타","chalk",-0.21,1.24,"0000000001033000000000232003100000013320003301210233100000333300333200110133100000333320023000000033100003300000003300000310000000110000030000000000000002000000"],
    ["쿵","dye",-0.24,0.78,"0000000011222332000122332212331013321100013310000000000013211110000000123321100000023323310000000232000323200000000000232022000000001331012310000000232222100000"],
    ["털썩","edge",0.24,1.02,"0100111200000000222210210000000211232220010200212102121022121110322113211212131022222203231113100132212131112110022310100121220001100000000030000000000000003000"],
    ["깨물","ruby",0.28,1,"0000003120000000000011230000000002232233000012301203031201321130302103210031231120300221001332210000000012233330000000000222232200000000003232100000000000320000"],
    ["웅성","violet",0,1.42,"1213100000001100300310000000310030221100130131003222100032313100122300003310310021133300333133320020031030022113020003100012001302001100003100310111000000121100"],
    ["크히히히…","neon",0,4.9,"0000010110020000000102112102000002122231230200001311223123020000011312312302000013022232222220222201021111020000033112211202000032000201100200000000010110010000"],
    ["주섬","violet",-.1,1.23,"0012222000000000032231000000000200132332000200120031012220311231003223000333213023101300210210300000210020012331000031000031003000001000003112200000000000232100"],
    ["허억","neon",0.39,1.25,"0000000310000000001000030000000001302113000003000133303300000300133233220000130032301021033132010032301131132123000100013010133100000000221131300000000000011020"],
    ["씨익","edge",0.45,0.87,"0011000230000000012223122000000002121222001200232322223212002222313201302000132000200120212323320000000003333312000000000221122000000000000132000000000000032000"],
    ["크크","dark",0,1.39,"0123333000000000331000200001232111223310023100200310000000122220000133100020002113310011000222103101233001310132013210300102221103100020001200110000002000000010"],
    ["주섬","violet",-0.13,1.29,"0000010000000030001320000000003023332210003002302022222211323020003002210323102101212300030001330121030011012203130003001013000300000300000222220000010000003100"],
    ["딸깍","violet",0.18,1.71,"0000022000000000001112200000000023310232000000301300023000023230020132110132323102132133232122200131132211332212000020210020123300000000000013210000000000002010"],
    ["스아아","neon",0.69,0.76,"0023000000000000003122100000000001012000000000003333000001000000100003332320000000003303233000000000322121000000000000000001313200000000003232320000000000312210"],
    ["후우","neon",0.61,0.73,"0001300000000000000220001000000000033221000000001222233100000000021000030001100021000131132223302333332230000130122231003333333210003000122230000000000110013000"],
    ["터벅","blue",0.21,1.23,"0000001000000000000110200001111002320231010232103322112113231200032210211323021112222022232232321121002222222222011000110211112000000000000020200000000000001110"],
    ["터벅","blue",0.21,1.27,"0000001100000000000010120000101001221132010032303321231203133130023210120332323002231002033322330230000203123222010000000022003100000000000000200000000000000010"],
    ["스으","neon",0.39,1.11,"0003100000000000003331000000000002333330000000001300012000000000300000000023000010000000333330000000000130232033000000023332331000000000123100000000001320000000"],
    ["끼익","violet",0.54,1.24,"0002003000000000033333300000000021323310000000000033130000100000011102222230000000000310330000000000032323200000000000223310000000000000121330000000000000002332"],
    ["허억","violet",0,1.47,"0020000100000010012010030000003002330023012123301333331203133030330012021200303003000303120030330210210203332203003320000012200300000000000000120000000000000001"],
    ["허억","neon",0.64,0.74,"0032000003000000003331012300000023311232230000000320003023000000003332100100003000000001333323300000000300030230000000033222123300000000112200330000000000000030"],
    ["스멀","neon",-0.34,1,"0000000000001300000000000010330000000000233323000020000332302300023331013322330003111200323133121300012100331220220121000013300001310000000200003200000000000000"],
    ["스윽","neon",0.48,.91,"0002300000000000000333300000000000310121000000000230002211333000010122001302302213310000233322103000000013323330000000013232023000000000000003100000000000000300"],
    ["업","ink",.3,.55,"0000000000002320000000000002203000011110001300302120111332112110303100003000320030200002300032101112222322000302000000022221330300000000312133130000000012322122"],
    ["터","ink",-0.3,.63,"0000000000001220000000000000202100000000000210020001112222122002111111221132110231120121122103210001212231230132000033112330003300001333310000130000023100000003"],
    ["빠악","edge",0.54,.58,"0000000121000000100001022000000022122023211100003221223320000110311000333000212111111001221133100000000212133212000000002222232100000000021133100000000000003332"]
  ];
  // The same signatures are used for every crop and panel in a chapter.
  // Decode them once, not twice per cell for every candidate stroke group.
  const signatures=new Map();
  for(const [text,kind,angle,ratio,digits] of shapes){
    if(!signatures.has(kind))signatures.set(kind,[]);
    signatures.get(kind).push({text,angle,ratio,template:Uint8Array.from(digits,Number)});
  }
  function classify({aspect,vector},kind){
    let best;
    for(const {text,angle,ratio,template} of signatures.get(kind)||[]){
      if(Math.abs(aspect/ratio-1)>.18)continue;
      let error=0,sum=0;
      for(let i=0;i<vector.length;i++){
        error+=Math.abs(vector[i]-template[i]);
        sum+=vector[i]+template[i];
      }
      const score=1-error/sum;
      if(score>=.72&&(!best||score>best.confidence))best={text,angle,confidence:score};
    }
    return best;
  }

  // A glow should be distinct from the art on both ends. White paper
  // inside a hollow letter, and a fragment inside a longer line, fail here.
  function isolated(data,w,{l,t,r,b}){
    const margin=Math.ceil((b-t+1)*.65);
    for(const [left,right] of [[Math.max(0,l-margin),l],[r+1,Math.min(w,r+1+margin)]]){
      if(right-left<margin*.35)return false;
      let bright=0;
      for(let y=t;y<=b;y++)for(let x=left;x<right;x++){
        const p=4*(y*w+x);
        if(data[p]>212&&data[p+1]>168&&data[p+2]>174)bright++;
      }
      if(bright>(b-t+1)*(right-left)*.04)return false;
    }
    return true;
  }
  // Decode previously unseen luminous glyphs on a clean white background.
  // Agreement at two pitches helps reject bright highlights in the artwork.
  async function decode(mask,w,region,readLine){
    const {l,t,r,b,parts}=region;
    const width=r-l+1,height=b-t+1;
    const source=new OffscreenCanvas(width,height),ctx=source.getContext("2d");
    const image=ctx.createImageData(width,height);
    image.data.fill(255);
    for(let y=t;y<=b;y++)for(let x=l;x<=r;x++){
      if(!parts.includes(mask[y*w+x]))continue;
      const i=4*((y-t)*width+x-l);
      image.data.fill(0,i,i+3);
    }
    ctx.putImageData(image,0,0);
    const pitch=region.rim&&width<height*1.4?1.35:1;
    const first=await readLine(0,0,width,height,pitch,0,source);
    if(first.confidence<.91||!/^[가-힣]{2,5}[.!…]*$/u.test(first.text)&&!isSound(first.text))return;
    const single=(first.text.match(/\p{L}/gu)||[]).length===1;
    if(single&&first.confidence<.95)return;
    const second=await readLine(0,0,width,height,pitch*1.3,0,source);
    if(second.confidence>=(single?.94:.86)&&first.text===second.text)return {...first,angle:0};
  }

  function nearInk(kind,red,green,blue){
    if(kind==="neon")return Math.min(red,green,blue)>180&&blue>198||
      red>145&&green>105&&blue>204&&blue-red>17&&red-green>9;
    if(kind==="ruby")return red>212&&green>174&&blue>180;
    if(kind==="blue")return blue-red>28&&green-red>7&&blue<186&&red<88&&green<152;
    if(kind==="ink")return red>98&&red-green>94&&green<30&&blue-green>15;
    return Math.max(red,green,blue)<44||red-green>9&&blue-green>10&&green<144;
  }

  // Detection uses strict cores to reject contours in the artwork. Recover
  // connected tips of brush strokes and dark ends of color gradients before
  // masking. Keep just the matching strokes, even when a panel is reloaded.
  function expand(data,w,h,kind,map,group,width){
    const {l,t,r,b,parts}=group;
    const queue=[],pad=Math.ceil(width*.10);
    const left=Math.max(1,l-pad),top=Math.max(1,t-pad);
    const right=Math.min(w-2,r+pad),bottom=Math.min(h-2,b+pad);
    const out=new Uint8Array(w*h);
    for(let y=t;y<=b;y++)for(let x=l;x<=r;x++){
      const i=y*w+x;
      if(parts.includes(map[i])){queue.push(i);out[i]=1;}
    }
    let x1=l,y1=t,x2=r,y2=b;
    if(kind==="neon"&&parts.length>=2){
      // A violet aura may be brighter than the thin final strokes. Seed
      // their tips only inside an existing cluster of luminous letters.
      for(let y=t;y<=b;y++)for(let x=l;x<=r;x++){
        const i=y*w+x,p=4*i;
        if(!out[i]&&data[p]>199&&data[p+1]>166&&data[p+2]>235){
          out[i]=1;queue.push(i);
        }
      }
    }
    if(["neon","blue","violet","ink","ruby"].includes(kind)){
      for(let j=0;j<queue.length;j++){
        const p=queue[j];
        for(let row=p-w;row<=p+w;row+=w)for(let q=row-1;q<=row+1;q++){
          if(out[q])continue;
          const i=4*q;
          if(!nearInk(kind,data[i],data[i+1],data[i+2]))continue;
          const x=q%w,y=Math.floor(q/w);
          if(x<left||x>right||y<top||y>bottom)continue;
          x1=Math.min(x,x1);x2=Math.max(x,x2);
          y1=Math.min(y,y1);y2=Math.max(y,y2);
          queue.push(q);out[q]=1;
        }
      }
    }
    return {out,x1,y1,x2,y2};
  }

  function darkInk(data,w,h){
    const map=new Uint8Array(w*h);
    for(let i=0;i<map.length;i++){
      const p=4*i;
      if(data[p]<95&&data[p+1]<95&&data[p+2]<95)map[i]=1;
    }
    // Keep neighboring rows separate in the connected component scan.
    for(let i=0;i<map.length;i+=w)map[i]=map[i+w-1]=0;
    return map;
  }

  // A black brushstroke in a sound effect sits inside a narrow white rim.
  // Distinguish it from ordinary black print on white paper by sampling
  // both the immediate perimeter and the artwork just outside the rim.
  function brushGroups(data,w,h,queue){
    const map=darkInk(data,w,h),groups=[];
    const d=Math.max(2,Math.round(w*.004)),rim=Math.round(w*.012);
    const gap=Math.round(w*.037);
    const bright=i=>data[4*i]>201&&data[4*i+1]>201&&data[4*i+2]>201;
    const steps=[1,-1,w,-w];
    const bounds=[];
    let label=2;
    for(let start=0;start<map.length;start++){
      if(map[start]!==1)continue;
      let {l,t,r,b,count}=mark(map,w,queue,start,label);
      const a=r-l+1,c=b-t+1;
      let edge=0,light=0,dark=0,colored=0;
      // Avoid merging in the ruler or hairline at a cut panel edge.
      const wideStroke=c>w*.22&&a>w*.12&&count>a*c*.15;
      if((l>1||wideStroke)&&r<w-2&&t>0&&b<h-1&&count>w*w*.00012&&a>w*.008&&c>w*.012&&a<w*.60&&c<w*.60){
        for(let j=0;j<count;j++){
          const i=queue[j],p=i*4;
          if(Math.max(data[p],data[p+1],data[p+2])-Math.min(data[p],data[p+1],data[p+2])>16)colored++;
          for(const s of steps){
            if(map[i+s]===label)continue;
            edge++;
            if(bright(i+d*s)){
              light++;
              if(!bright(i+rim*s)&&!map[i+rim*s])dark++;
            }
          }
        }
      }
      // A thin oval can surround the printed word and touch a giant
      // sound below it. Keep the balloon rim out of both stroke groups.
      const thinOutline=Math.max(a,c)>w*.12&&count<a*c*.055&&count<Math.max(a,c)*w*.009;
      // Motion blur can turn the white outline into grey at a horizontal
      // stroke. Keep only solid, neutral candidates for a paired-shape
      // check below; never treat a weak outline alone as a sound.
      const soft=edge&&light<edge*.58&&light>=edge*.24&&colored<count*.07&&
        count>w*w*.0014&&a>w*.04&&c>w*.04;
      if(!edge||thinOutline||!soft&&light/edge<.58||colored>count*.25){
        for(let j=0;j<count;j++)map[queue[j]]=0;
        continue;
      }
      bounds[label]=[l,t,r,b,start,count];
      const parts=[label++];
      let blurred=!!soft;
      if(label>250)break;
      for(let j=groups.length-1;j>=0;j--){
        const other=groups[j];
        if(l>other.r+gap||r<other.l-gap||t>other.b+gap||b<other.t-gap)continue;
        const overlap=Math.min(r,other.r)-Math.max(l,other.l);
        // A wide row of small printed dialogue can sit just above the top
        // stroke of an impact. Keep the two baselines independent.
        if(t>other.b&&b-t>w*.28&&other.b-other.t<w*.17&&other.r-other.l>w*.36&&other.parts.length>=5)continue;
        if(Math.max(b-t,other.b-other.t)>w*.28&&Math.min(b-t,other.b-other.t)<w*.17&&
           (t>other.b||b<other.t)&&overlap<.32*Math.min(r-l,other.r-other.l))continue;
        if(Math.max(r,other.r)-Math.min(l,other.l)>.82*w)continue;
        l=Math.min(l,other.l);r=Math.max(r,other.r);t=Math.min(t,other.t);b=Math.max(b,other.b);
        parts.push(...other.parts);
        blurred||=other.blurred;
        edge+=other.edge;light+=other.light;dark+=other.dark;
        groups.splice(j,1);
      }
      groups.push({l,t,r,b,parts,edge,light,dark,blurred});
    }
    const repeated=groups.filter(g=>g.parts.length>=12&&g.parts.length<=48&&g.parts.length%4===0&&
      g.light>g.edge*.75&&g.dark<g.edge*.20&&g.r-g.l<w*.58&&g.b-g.t<w*.52);
    const isolated=groups.filter(g=>g.parts.length>=2&&g.parts.length<=6&&g.dark<g.edge*.02&&g.light>g.edge*.93&&
      g.b-g.t>w*.075&&g.b-g.t<w*.20&&g.r-g.l>(g.b-g.t)*.72&&g.r-g.l<(g.b-g.t)*1.12);
    const small=[];
    function matchingImpact(g){
      const a=g.r-g.l,c=g.b-g.t;
      if(g.parts.length<4||g.parts.length>10||c<w*.18||c>w*.45||a<c*.9||a>c*2||
        g.light<g.edge*.42||g.dark<g.edge*.10)return false;
      // Compare the individual strokes, normalized to the whole word.
      // Two different sizes of the same impact can share a panel.
      return groups.some(other=>{
        const x=other.r-other.l,y=other.b-other.t;
        if(other===g||!other.blurred||other.parts.length!==g.parts.length||
           Math.abs(x/a-y/c)>.09||x<a*.65||x>a*1.55)return false;
        return g.parts.every((id,i)=>{
          const p=bounds[id],q=bounds[other.parts[i]];
          return Math.abs((p[0]-g.l)/a-(q[0]-other.l)/x)<.06&&Math.abs((p[1]-g.t)/c-(q[1]-other.t)/y)<.06&&
            Math.abs((p[2]-p[0])/a-(q[2]-q[0])/x)<.07&&Math.abs((p[3]-p[1])/c-(q[3]-q[1])/y)<.07;
        });
      });
    }
    return {map,bounds,repeated,isolated,small,groups:groups.filter(g=>{
      const a=g.r-g.l+1,c=g.b-g.t+1;
      if(g.blurred)return matchingImpact(g);
      // Large effects can straddle the transition from a white gutter to
      // a painting, leaving a visible outline only below the panel edge.
      if(a>w*.45&&a<=w*.82&&c>w*.26&&c<w*.55&&g.parts.length>=4&&g.parts.length<=16&&
         g.light>g.edge*.90&&g.dark>g.edge*.01&&g.dark<g.edge*.4){
        const pad=Math.ceil(w*.018);
        const paper=y=>bright(y*w+pad)&&bright((y+1)*w-pad-1);
        if(g.t>pad&&g.b<h-pad&&paper(g.t-pad)&&paper(g.t)&&!paper(g.b)){
          g.crossing=true;
          return true;
        }
      }
      const large=c>w*.26&&a>c*.75&&a<c*1.24&&g.parts.length<=6;
      if(g.parts.length<2||g.parts.length>18||a>=w*.68||c>=w*.5||a<=c*.62||
         g.dark<=g.edge*(c>w*.24?.055:.16)||g.dark>=g.edge*(large?.85:.56)||g.light<=g.edge*.79)return false;
      if(a>w*.085&&c>w*.07&&a<c*3.1)return true;
      if(a>w*.045&&c>w*.035&&c<w*.14&&a<c*6)small.push(g);
      return false;
    })};
  }

  // Only submit a joined strip to neural OCR when an outlined word
  // actually spans the join. Ordinary panel edges need no extra read.
  function crossesBrush(data,w,h){
    const {map,bounds,groups}=brushGroups(data,w,h,new Int32Array(w*h));
    return groups.some(g=>g.t<h/2-3&&g.b>=h/2-1&&brushWord(g,map,w,bounds));
  }

  function brushWord(group,map,w,bounds){
    const {l,t,r,b,parts}=group;
    const a=r-l+1,c=b-t+1;
    let left=0,right=0,nl=0,nr=0,count=0;
    for(let y=t;y<=b;y++)for(let x=l;x<=r;x++){
      if(!parts.includes(map[y*w+x]))continue;
      count++;
      if(x<l+.38*a){left+=y;nl++;}
      if(x>r-.38*a){right+=y;nr++;}
    }
    if(!nl||!nr||count<a*c*.13||count>a*c*.43)return;
    const angle=Math.atan((right/nr-left/nl)/(.62*a));
    // Three small diagonal taps after a longer cry count as an ellipsis.
    const dots=parts.map(k=>bounds[k]).filter(([x,y,u,v])=>
      x>l+a*.46&&y>t+c*.62&&u-x<c*.20&&v-y<c*.24);
    const ellipsis=dots.length===3&&a<c*1.35;
    // On wide pitched sound effects a pair of square trailing dots can
    // decode as another syllable. Keep them in the mask but not the OCR.
    const tail=group.crossing&&dots.length===2&&dots.every(([x,y,u,v])=>
      x>l+a*.84&&y>t+c*.80&&u-x<c*.10&&v-y<c*.10);
    const readWidth=ellipsis||tail?Math.min(...dots.map(p=>p[0]))-l+(tail?-1:Math.round(.08*c)):a;
    return {...group,count,angle,ellipsis,tail,readWidth};
  }

  // On hand lettering the horizontal recognizer can mistake a shared
  // vowel or consonant for its neighbor. Only repair known sound forms
  // when the original has a confirmed white outline.
  function brushText(text,ellipsis){
    const word=text.replace(/\s+/gu,"");
    if(ellipsis&&/^(?:슥|슬|즉)[.…]*$/u.test(word))return "슥…";
    if(/^힐[쯤꿈끔폼]$/u.test(word))return "힐끔";
    if(/^[멤멍멈]칫$/u.test(word))return "멈칫";
    if(/^저[박벽백]$/u.test(word))return "저벅";
    if(word==="초악")return "촤악";
    if(word==="성금")return "성큼";
    return word;
  }

  async function decodeBrush(map,w,word,readLine){
    const {l,t,b,parts,angle,readWidth:a,ellipsis}=word;
    const c=b-t+1;
    const crop=new OffscreenCanvas(a,c),ctx=crop.getContext("2d");
    const pixels=ctx.createImageData(a,c);
    pixels.data.fill(255);
    for(let y=t;y<=b;y++)for(let x=l;x<l+a;x++){
      if(!parts.includes(map[y*w+x]))continue;
      const i=4*((y-t)*a+x-l);
      pixels.data.fill(0,i,i+3);
    }
    ctx.putImageData(pixels,0,0);
    // A tall single syllable often loses its rightmost vowel in a tight
    // horizontal crop. Check padded silhouettes at two pitches and verify
    // uncertain agreements against the independent Hangul raster model.
    if(!ellipsis&&c>w*.24&&a>c*.74&&a<c*1.25&&parts.length<=6){
      const padded=(pad,pitch)=>readLine(-a*pad,-c*pad,a*(1+2*pad),c*(1+2*pad),pitch,0,crop);
      const one=await padded(.1,1.15);
      if(/^[가-힣]$/u.test(one.text)&&one.confidence>=.48){
        const two=await padded(.15,1.05);
        if(two.text===one.text&&two.confidence>=.48){
          const strong=Math.min(one.confidence,two.confidence)>=.89;
          const matched=!strong&&typeof FerryHangul!=="undefined"&&await FerryHangul.matchBrush(crop,one.text);
          if(strong||matched>=.77)return {text:one.text,angle,confidence:strong?one.confidence:matched,single:true};
        }
      }
    }
    const votes=new Map();
    const settings=word.crossing&&angle>.31?[[1.3,.24],[1.5,.24],[1.8,.24]]:
      ellipsis?[[2.1,0],[2.25,0],[2.6,0]]:[[1.3,0],[1.7,0],[1.7,-.17],[1.3,-.17]];
    if(w<500&&!ellipsis)settings.push([1.3,0,true],[1.7,0,true],[2.1,0,true]);
    for(const [stretch,rotation,small] of settings){
      const width=Math.round(a+c*(small?.1:ellipsis||angle>.15?.2:Math.abs(rotation)*.27));
      const height=Math.round(small?c*.93:c-Math.abs(rotation)*a*.6);
      const reading=await readLine((a-width)/2,(c-height)/2,width,height,stretch,rotation,crop);
      const text=brushText(reading.text,ellipsis);
      const hangul=/^[가-힣]{1,5}[!?…]*$/u.test(text);
      if(reading.confidence<(hangul?.64:.91)||!hangul&&!isSound(text))continue;
      const prior=votes.get(text);
      if(prior&&Math.max(prior,reading.confidence)>=.74){
        // The clipped double consonant on the left of 빠 is often decoded
        // as two entire syllables. Only join them in a single square of ink.
        if(l===1&&text==="비버"&&c>w*.26&&a<c*1.1&&a>c*.8)
          return {text:"빠",angle,confidence:Math.max(prior,reading.confidence),single:true};
        return {text,angle,confidence:Math.max(prior,reading.confidence)};
      }
      votes.set(text,reading.confidence);
    }
  }

  // Chatter often uses the same handwritten word four times in a square.
  // A line detector may find only the last syllable. Split by stroke
  // centers so either slant works, then require all four readings to agree.
  function repeatedSound(group,map,bounds,w,h){
    const {l,t,r,b,parts}=group;
    const center=(id,axis)=>bounds[id][axis]+bounds[id][axis+2];
    const byColumn=parts.slice().sort((a,b)=>center(a,0)-center(b,0));
    const size=parts.length/4,words=[];
    for(let i=0;i<parts.length;i+=size*2){
      const column=byColumn.slice(i,i+size*2).sort((a,b)=>center(a,1)-center(b,1));
      for(const ids of [column.slice(0,size),column.slice(size)]){
        const cells=ids.map(id=>bounds[id]);
        const word={l:Math.min(...cells.map(c=>c[0])),t:Math.min(...cells.map(c=>c[1])),
          r:Math.max(...cells.map(c=>c[2])),b:Math.max(...cells.map(c=>c[3])),parts:ids};
        const reading=classify(descriptor(map,w,word),"repeat");
        if(!reading||reading.confidence<.80||words.length&&reading.text!==words[0].text)return;
        words.push({...word,...reading});
      }
    }
    const ink=words.slice(0,2).map((a,i)=>{
      const next=words[i+2];
      const angle=Math.atan2(next.t+next.b-a.t-a.b,next.l+next.r-a.l-a.r);
      const height=(a.b-a.t+next.b-next.t)*.40;
      return [a.l-l,(a.t+a.b+next.t+next.b)/4-t-height/2,next.r-a.l+1,height,angle];
    });
    const seeds=parts.map(id=>[bounds[id][4]%w-l,Math.floor(bounds[id][4]/w)-t]);
    const count=parts.reduce((sum,id)=>sum+bounds[id][5],0);
    const line=words[0].text.repeat(2);
    return {text:line+"\n"+line,confidence:Math.min(...words.map(word=>word.confidence)),
      box:[l/w,t/h,(r-l+1)/w,(b-t+1)/h],effect:"illustrated",
      graphic:{kind:"brush",width:w,seeds,count,ink,stacked:true}};
  }

  // The detector sometimes splits a single printed Hangul block into
  // separate upper and lower words. Only reread it on clear white paper.
  async function printBlock(data,w,h,group,readLine){
    const {l,t,r,b}=group,a=r-l+1,c=b-t+1;
    const pad=Math.ceil(c*.10);
    if(l<pad||t<pad||r+pad>=w||b+pad>=h)return;
    for(let y=t-pad;y<=b+pad;y++)for(let x=l-pad;x<=r+pad;x++){
      if(x>=l-1&&x<=r+1&&y>=t-1&&y<=b+1)continue;
      if(data[4*(y*w+x)+1]<200)return;
    }
    const one=await readLine(l,t,a,c,1.25);
    if(one.confidence<.95||!/^[가-힣]$/u.test(one.text))return;
    const two=await readLine(l-pad,t-pad,a+2*pad,c+2*pad,1.4);
    if(two.confidence<.94||two.text!==one.text)return;
    return {...one,isolated:true,onPaper:true,box:[l/w,t/h,a/w,c/h]};
  }

  async function outlinedWords(data,w,h,queue,readLine,lines){
    const {map,bounds,groups,small,repeated,isolated}=brushGroups(data,w,h,queue);
    const found=[];
    let attempts=0;
    for(const group of groups){
      if(attempts>=5)break;
      // Do not seed the repair from thin pieces of a balloon outline
      // that run close to the crossing strokes of a large sound.
      if(group.b-group.t>w*.24&&!group.crossing)group.parts=group.parts.filter(id=>bounds[id][5]>w*w*.0004);
      if(group.parts.length<2)continue;
      const word=brushWord(group,map,w,bounds);
      if(!word)continue;
      if(group.crossing&&Math.abs(word.angle)<.16)continue;
      attempts++;
      const reading=await decodeBrush(map,w,word,readLine);
      if(!reading)continue;
      if((group.blurred||group.crossing)&&(!isSound(reading.text)||reading.confidence<(group.blurred?.86:.8)))continue;
      if(word.tail)reading.text+="…";
      found.push({...word,...reading});
    }
    // At small scales outlined artwork can look almost identical to a
    // word. Require the page detector and the isolated ink to agree, with
    // the same geometry. Budget at most two such verifications per panel.
    const guides=small.length?lines.filter(row=>!row.effect&&row.confidence>=.88&&isSound(row.text)):[];
    let checks=0;
    for(const group of small){
      if(!guides.length||checks>=2)break;
      const a=group.r-group.l+1,c=group.b-group.t+1;
      const guide=guides.find(({box:[x,y,width,height]})=>
        Math.abs((x+width/2)*w-group.l-a/2)<a*.14&&Math.abs((y+height/2)*h-group.t-c/2)<c*.14&&
        Math.abs(width*w-a)<a*.27&&Math.abs(height*h-c)<c*.27);
      if(!guide)continue;
      const word=brushWord(group,map,w,bounds);
      if(!word)continue;
      checks++;
      const reading=await decode(map,w,word,readLine);
      if(!reading||reading.text!==guide.text)continue;
      found.push({...word,text:reading.text,confidence:Math.min(guide.confidence,reading.confidence),single:reading.text.length===1});
    }
    const rows=repeated.map(group=>repeatedSound(group,map,bounds,w,h)).filter(Boolean);
    for(const group of isolated.slice(0,4)){
      const a=group.r-group.l+1,c=group.b-group.t+1;
      if(lines.some(row=>!row.effect&&row.confidence>=.9&&/[가-힣].*[가-힣].*[가-힣]/u.test(row.text)&&
        row.box[2]*w>a*1.8&&row.box[3]*h<c*1.6&&Math.abs((row.box[1]+row.box[3]/2)*h-group.t-c/2)<c*.2&&
        Math.min((row.box[0]+row.box[2])*w,group.r+1)-Math.max(row.box[0]*w,group.l)>=a*.8))continue;
      const block=await printBlock(data,w,h,group,readLine);
      if(block)rows.push(block);
    }
    found.sort((a,b)=>a.l-b.l);
    while(found.length){
      const word=found.shift();
      const {l}=word;
      const pair=[word];
      // An expansive impact can have a syllable on either side of a
      // character. Require both readings before replacing the pair.
      if(word.text.length===1){
        const height=word.b-word.t+1;
        const right=found.find(other=>other.text.length===1&&other.l>word.r&&other.l-word.r<height&&
          height>w*.2&&Math.abs((other.t+other.b)-(word.t+word.b))<height&&
          Math.abs(other.b-other.t-height)<height*.35);
        if(!right&&!word.single)continue;
        if(right){
          pair.push(right);
          found.splice(found.indexOf(right),1);
        }
      }
      const top=Math.min(...pair.map(p=>p.t)),bottom=Math.max(...pair.map(p=>p.b)),right=pair.at(-1).r;
      const seeds=pair.flatMap(p=>p.parts.map(id=>{
        const start=bounds[id][4];
        return [start%w-l,Math.floor(start/w)-top];
      }));
      const ink=pair.map(p=>[p.l-l,p.t-top,p.r-p.l+1,p.b-p.t+1,p.angle]);
      const count=pair.reduce((sum,p)=>sum+p.count,0);
      const graphic={kind:"brush",width:w,seeds,count,ink};
      if(word.tail)graphic.trailingDots=true;
      if(word.single&&pair.length===1)graphic.single=true;
      const box=[l/w,top/h,(right-l+1)/w,(bottom-top+1)/h];
      rows.push({text:pair.map(p=>p.text).join(""),confidence:Math.min(...pair.map(p=>p.confidence)),box,effect:"illustrated",graphic});
    }
    return rows;
  }
  // A single painted syllable can be taller than a speech balloon. Inspect
  // both connected strokes and close groups so a repeated rumble is not
  // joined to its neighbors or to a highlight in the background.
  function paintMask(data,w,h,kind){
    const map=new Uint8Array(w*h);
    for(let i=0;i<map.length;i++){
      const p=i*4,r=data[p],g=data[p+1],b=data[p+2];
      const bright=Math.min(r,g,b);
      if(kind==="shadow"||kind==="mist"){
        const max=Math.max(r,g,b);
        if(kind==="shadow"?max<144&&max-bright<42:bright>143&&(max-bright<46||g>169&&r-g<39&&g-b<30))map[i]=1;
      }else if(kind==="shine"?bright>235:kind==="chalk"?bright>180:g<115&&(r-g>30||b-g>26||Math.max(r,g,b)<90))map[i]=1;
    }
    for(let i=0;i<map.length;i+=w)map[i]=map[i+w-1]=0;
    return map;
  }

  // A thin dark rim can separate white strokes from both the page and the
  // art. Join only strokes that touch one another's margins. Joining whole
  // bounding boxes here would also pull in nearby hair and motion lines.
  function groupRims(groups,parts,piece,gap){
    const word={...piece,parts:piece.parts.slice(),rim:true};
    for(let i=groups.length-1;i>=0;i--){
      const group=groups[i];
      if(!group.parts.some(id=>{
        const p=parts[id-2];
        return Math.max(p.l-piece.r,piece.l-p.r,p.t-piece.b,piece.t-p.b)<=gap;
      }))continue;
      word.l=Math.min(word.l,group.l);word.r=Math.max(word.r,group.r);
      word.t=Math.min(word.t,group.t);word.b=Math.max(word.b,group.b);
      word.parts.push(...group.parts);
      groups.splice(i,1);
    }
    groups.push(word);
  }

  function paintGroups(data,w,h,kind,queue){
    const map=paintMask(data,w,h,kind),parts=[],groups=[],seeds=[],counts=[],tops=[];
    const rims=[];
    const accent=kind==="shadow"||kind==="mist";
    const fine=kind==="shine"||accent;
    const area=w*w*(kind==="mist"?.000012:fine?.000024:.00009),thin=w*(fine?.004:.01),short=w*(fine?.004:.012);
    const gap=Math.round(w*(kind==="shadow"?.015:accent?.024:.01));
    let label=2;
    const steps=[-1,1,-w,w];
    for(let start=0;start<map.length;start++){
      if(map[start]!==1)continue;
      let {l,t,r,b,count}=mark(map,w,queue,start,label);
      if(count<area||count>w*w*.18||r-l<thin||b-t<short||r-l>w*.72||b-t>w*.82||
          accent&&(l<=1||r>=w-2||t===0||b===h-1||count>w*w*.07||count<.06*(r-l)*(b-t))){
        for(let i=0;i<count;i++)map[queue[i]]=0;
        continue;
      }
      const span=Math.max(r-l,b-t);
      const testRim=kind==="chalk"&&span>w*.017&&span<w*.42&&count>.12*(r-l+1)*(b-t+1)&&count<w*w*.07;
      let edges=0,contrast=0,dark=0,white=0;
      const d=Math.max(2,Math.round(w*.004));
      for(let j=0;j<count;j++){
        const i=queue[j];
        if(testRim&&Math.min(data[i*4],data[i*4+1],data[i*4+2])>230)white++;
        for(const s of steps){
          if(map[i+s]===label)continue;
          edges++;
          if(testRim&&Math.min(data[(i+s)*4+1],data[(i+2*s)*4+1],data[(i+3*s)*4+1])<120)dark++;
          const p=4*(i+d*s);
          if(kind!=="dye"&&kind!=="shadow"?data[p+1]<174||data[p]<166||data[p+2]<166:data[p+1]>166)contrast++;
        }
      }
      const rim=testRim&&dark>=edges*.79&&white>=count*.72;
      if(!rim&&contrast<edges*(fine?.33:.54)){
        for(let i=0;i<count;i++)map[queue[i]]=0;
        continue;
      }
      seeds[label]=start;
      if(accent){
        tops[label]=t;
        // A seed at the edge can vanish when OCR ran on a resized tile.
        // Save an interior stroke pixel for the original-resolution repair.
        for(let j=count>>1;j<count;j++){
          if(steps.every(s=>map[queue[j]+s]===label)){seeds[label]=queue[j];break;}
        }
      }
      counts[label]=count;
      parts.push({l,t,r,b,parts:[label]});
      if(rim)groupRims(rims,parts,parts.at(-1),w*.0165);
      const ids=[label++];
      if(label>=252)break;
      for(let j=groups.length-1;j>=0;j--){
        const other=groups[j];
        if(l>other.r+gap||r<other.l-gap||t>other.b+gap||b<other.t-gap)continue;
        if(Math.max(r,other.r)-Math.min(l,other.l)>.76*w||Math.max(b,other.b)-Math.min(t,other.t)>.8*w)continue;
        l=Math.min(l,other.l);r=Math.max(r,other.r);t=Math.min(t,other.t);b=Math.max(b,other.b);
        ids.push(...other.parts);
        groups.splice(j,1);
      }
      groups.push({l,t,r,b,parts:ids});
    }
    const words=rims.filter(g=>g.parts.length<=12&&g.b-g.t<=w*.55&&g.r-g.l<=w*.60);
    words.push(...groups.filter(g=>g.parts.length>1&&g.parts.length<=18));
    if(accent)return {map,counts,seeds,tops,words:words.filter(g=>g.r-g.l>w*.075&&g.b-g.t>w*.034)};
    // Nearby speed lines can join the bounding boxes of otherwise separate
    // sounds. Look for tight clusters of strokes of comparable size as well.
    for(const piece of parts){
      const size=Math.max(piece.r-piece.l,piece.b-piece.t);
      if(size<w*.055)continue;
      const cluster={...piece,parts:piece.parts.slice()};
      for(const other of parts){
        if(other===piece)continue;
        const span=Math.max(other.r-other.l,other.b-other.t);
        if(span>size*1.6||span<size*.3)continue;
        if(Math.max(other.l-piece.r,piece.l-other.r,other.t-piece.b,piece.t-other.b)>size*.12)continue;
        // Two-character effects often sit against a field of motion
        // lines. Test a pair independently if both strokes have real weight.
        if(piece.l<other.l&&size>w*.1&&span>=size*.55&&span<=size*1.5&&
          counts[piece.parts[0]]>.1*(piece.r-piece.l)*(piece.b-piece.t)&&
          counts[other.parts[0]]>.1*(other.r-other.l)*(other.b-other.t)){
          words.push({l:Math.min(piece.l,other.l),r:Math.max(piece.r,other.r),
            t:Math.min(piece.t,other.t),b:Math.max(piece.b,other.b),parts:[piece.parts[0],other.parts[0]]});
        }
        cluster.l=Math.min(cluster.l,other.l);
        cluster.r=Math.max(cluster.r,other.r);
        cluster.t=Math.min(cluster.t,other.t);
        cluster.b=Math.max(cluster.b,other.b);
        cluster.parts.push(other.parts[0]);
      }
      if(cluster.parts.length>1&&cluster.parts.length<=10&&!words.some(a=>a.l===cluster.l&&a.t===cluster.t&&a.r===cluster.r&&a.b===cluster.b))words.push(cluster);
    }
    words.push(...parts);
    return {map,counts,seeds,words:words.filter(g=>g.r-g.l>w*.075&&g.b-g.t>w*(fine?.029:.055))};
  }

  // Lettered translations may leave Korean effects on the same panel as
  // Latin action labels, sometimes slanted by more than 45°. Estimate the
  // baseline from the ink covariance, not the surrounding burst balloon.
  function displayInk(map,w,{l,t,r,b,parts}){
    const width=r-l+1,height=b-t+1;
    let count=0,sx=0,sy=0,xx=0,yy=0,xy=0;
    const points=[];
    for(let y=0;y<height;y++)for(let x=0;x<width;x++){
      if(!parts.includes(map[(t+y)*w+l+x]))continue;
      count++;sx+=x;sy+=y;xx+=x*x;yy+=y*y;xy+=x*y;
      points.push(y*width+x);
    }
    if(!count)return;
    xx-=sx*sx/count;yy-=sy*sy/count;xy-=sx*sy/count;
    if(Math.hypot(xx-yy,2*xy)<.53*(xx+yy))return;
    const angle=Math.atan2(2*xy,xx-yy)/2;
    if(Math.abs(angle)>1.24||Math.abs(angle)<.18&&height>w*.065)return;
    const source=document.createElement("canvas");
    source.width=width;source.height=height;
    const ctx=source.getContext("2d"),image=ctx.createImageData(width,height);
    for(const i of points)image.data[4*i+3]=255;
    ctx.putImageData(image,0,0);
    return {angle,source,points};
  }
  function alignedCrop({source,points},angle,pitch){
    const cos=Math.cos(angle),sin=Math.sin(angle);
    let l=Infinity,r=-Infinity,t=Infinity,b=-Infinity;
    for(const i of points){
      const x=i%source.width,y=Math.floor(i/source.width);
      const a=x*cos+y*sin,d=y*cos-x*sin;
      l=Math.min(l,a);r=Math.max(r,a);t=Math.min(t,d);b=Math.max(b,d);
    }
    const crop=document.createElement("canvas");
    crop.width=Math.floor((r-l)*pitch+26);crop.height=Math.floor(b-t+26);
    const pen=crop.getContext("2d");
    pen.fillStyle="#fff";pen.fillRect(0,0,crop.width,crop.height);
    pen.translate(13-pitch*l,13-t);pen.scale(pitch,1);pen.rotate(-angle);pen.drawImage(source,0,0);
    return crop;
  }
  async function displayReading(ink,read){
    const {angle}=ink,flat=Math.abs(angle)<.18;
    const trials=flat?[[angle,1.1],[0,1.5],[angle,1.75]]:
      [[angle,1.65],[angle-.135,1.65],[angle,1.25],[angle-.135,1.25]];
    const votes=new Map();
    for(const [slope,pitch] of trials){
      const crop=alignedCrop(ink,slope,pitch);
      const result=await read(crop,flat||pitch===1.25?"7":"13");
      crop.width=crop.height=1;
      // The leading inverted exclamation often decodes as a lowercase i.
      const text=result.text.trim().replace(/^[ij](?=[A-Z]{3,}\.{2,}!$)/u,"¡")
        .replace(/^(¡[A-Z]{3,}\.{2,}):$/u,"$1!").replace(/\.{2,}/gu,"…");
      if(result.confidence>=40&&isSound(text)){
        const prev=votes.get(text),confidence=result.confidence/100;
        if(prev&&Math.max(confidence,prev)>=.75){
          return {text,angle,confidence:Math.max(confidence,prev)};
        }
        votes.set(text,confidence);
      }
      if(!votes.size&&(flat||slope!==angle))break;
    }
  }
  // Only allocate full-size masks for polarities that have contrasting
  // strokes. A large letter can straddle the overlap between OCR tiles;
  // extend its leading edge without re-running dialogue recognition.
  function displayHints(data,w,h){
    const gap=Math.max(6,Math.round(w*.025)),stride=Math.max(3,Math.round(w/140));
    let shadow=0,mist=0,cut=false;
    for(let y=0;y<h;y+=stride){
      for(let x=gap;x<w-gap;x+=3){
        const i=4*(y*w+x)+1,g=data[i];
        if(Math.abs(g-data[i+4])>30||Math.abs(g-data[i-4])>30)continue;
        const a=data[i-4*gap],b=data[i+4*gap];
        if(g<135&&a>g+73&&b>g+73)shadow++;
        if(g>152&&a<g-42&&b<g-42)mist++;
      }
      if(!y)cut=shadow+mist>=4;
      if(shadow>=14&&mist>=14)break;
    }
    return {shadow:shadow>=14,mist:mist>=14,cut};
  }
  async function readPrint(data,w,h,read,tile){
    if(w<240||h<w*.12)return [];
    const hints=displayHints(data,w,h);
    if(!hints.shadow&&!hints.mist)return [];
    let extra=0;
    const original=h;
    if(hints.cut&&tile?.y>0){
      const {img,y}=tile,depth=Math.min(y,Math.ceil(img.naturalWidth*.18));
      extra=Math.round(depth*h/tile.h);
      const strip=document.createElement("canvas");strip.width=w;strip.height=extra;
      const ctx=strip.getContext("2d");
      ctx.drawImage(img,0,y-depth,img.naturalWidth,depth,0,0,w,extra);
      const extended=new Uint8ClampedArray((h+extra)*w*4);
      extended.set(ctx.getImageData(0,0,w,extra).data);extended.set(data,extra*w*4);
      strip.width=strip.height=1;
      data=extended;h+=extra;
    }
    const seen=extra+(tile?.y?Math.floor(tile.overlap*original/tile.h)-2:0);
    const queue=new Int32Array(w*h),results=[];
    let attempts=0;
    for(const kind of ["shadow","mist"]){
      if(!hints[kind])continue;
      const {map,counts,seeds,tops,words}=paintGroups(data,w,h,kind,queue);
      for(const group of words){
        if(group.b<seen)continue;
        if(kind==="mist"){
          // A detached logo above a word can touch its loose bounding box.
          // Drop small outliers above the first substantial letter stroke.
          const first=Math.min(...group.parts.filter(id=>counts[id]>w*w*.0004).map(id=>tops[id]));
          if(!Number.isFinite(first))continue;
          group.parts=group.parts.filter(id=>tops[id]>first-w*.018);
          group.t=Math.min(...group.parts.map(id=>tops[id]));
        }
        const {l,t,r,b,parts}=group,width=r-l+1,height=b-t+1;
        const count=parts.reduce((sum,id)=>sum+counts[id],0);
        if(parts.length<3||count<w*w*.001||count<.12*width*height||count>.46*width*height||
           Math.max(...parts.map(id=>counts[id]))>count*.65)continue;
        let reading=kind==="mist"&&classify(descriptor(map,w,group),kind);
        if(!reading||reading.confidence<.84){
          if(attempts>=2||parts.length<4||width<height*.72)continue;
          const ink=displayInk(map,w,group);
          if(!ink)continue;
          attempts++;
          reading=await displayReading(ink,read);
          ink.source.width=ink.source.height=1;
          if(!reading)continue;
        }
        const box=[l/w,(t-extra)/original,width/w,height/original];
        const offsets=parts.map(id=>[seeds[id]%w-l,Math.floor(seeds[id]/w)-t]);
        const graphic={kind,angle:reading.angle,width:w,seeds:offsets,count,span:[width,height]};
        results.push({text:reading.text,confidence:reading.confidence,box,ink:[box],cropped:true,graphic,effect:"illustrated"});
      }
    }
    return results;
  }

  // Four diagonal clearances are enough to test a corner shared with a
  // speech balloon without persisting a second copy of the stroke mask.
  function clearances(map,w,{l,t,r,b,parts}){
    const corners=[Infinity,Infinity,Infinity,Infinity];
    for(let y=t;y<=b;y++)for(let x=l;x<=r;x++){
      if(!parts.includes(map[y*w+x]))continue;
      corners[0]=Math.min(corners[0],x-l+y-t);
      corners[1]=Math.min(corners[1],r-x+y-t);
      corners[2]=Math.min(corners[2],x-l+b-y);
      corners[3]=Math.min(corners[3],r-x+b-y);
    }
    return corners;
  }

  async function paintedWords(data,w,h,kind,queue,readLine,lines){
    const {map,counts,seeds,words}=paintGroups(data,w,h,kind,queue);
    const hits=[],unknown=[];
    const weak=readLine&&kind!=="shine"?lines.filter(row=>!row.effect&&row.confidence<.60):[];
    for(const word of words){
      const ratio=(word.r-word.l+1)/(word.b-word.t+1);
      if(ratio<(word.rim?.43:.46)||ratio>2.6)continue;
      const shape=descriptor(map,w,word);
      if(shape.density<.04||shape.density>.62)continue;
      let reading=classify(shape,word.rim?"rim":kind);
      if(!reading&&kind==="chalk"&&!word.rim){
        // A highlight can bridge two letters along the outline. Keep a
        // detached cluster only when its full silhouette is unambiguous.
        const fragment=classify(shape,"rim");
        if(fragment?.confidence>=.90)reading={...fragment,rim:true};
      }
      if(reading?.confidence>=.80){
        hits.push({...reading,...word});
        continue;
      }
      const guides=word.rim&&readLine?lines:weak;
      if(!guides.length||word.parts.length<2||shape.density<.08||shape.density>.42||
        ratio<(word.rim?.78:1)||word.b-word.t<w*.095||word.b-word.t>w*.45)continue;
      const wide=word.r-word.l+1,tall=word.b-word.t+1;
      const matches=guides.some(({box:[x,y,a,b],effect})=>!effect&&
        Math.abs((x+a/2)*w-word.l-wide/2)<wide*.17&&Math.abs((y+b/2)*h-word.t-tall/2)<tall*.17&&
        Math.abs(a*w-wide)<wide*.27&&Math.abs(b*h-tall)<tall*.33);
      if(matches)unknown.push(word);
    }
    // Let OCR read unfamiliar shapes from clean silhouettes. Require both
    // a matching detector box and agreement at two different letter widths.
    const matched=new Set(hits.flatMap(hit=>hit.parts));
    let attempts=0;
    for(const word of unknown){
      if(attempts===2)break;
      if(word.parts.some(id=>matched.has(id)))continue;
      attempts++;
      const reading=await decode(map,w,word,readLine);
      if(reading){
        hits.push({...reading,...word});
        word.parts.forEach(id=>matched.add(id));
      }
    }
    const used=new Set(),results=[];
    const rank=word=>word.confidence+.015*Math.min(6,word.parts.length);
    for(const word of hits.sort((a,b)=>rank(b)-rank(a))){
      const {parts,l,r,t,b,text,angle,confidence}=word;
      if(parts.some(id=>used.has(id)))continue;
      const graphic={kind,angle,width:w,count:0,seeds:[]};
      if(word.rim)graphic.corners=clearances(map,w,word);
      for(const id of parts){
        used.add(id);
        const start=seeds[id];
        graphic.seeds.push([start%w-l,Math.floor(start/w)-t]);
        graphic.count+=counts[id];
      }
      const box=[l/w,t/h,(r-l+1)/w,(b-t+1)/h];
      results.push({text,confidence,box,effect:"illustrated",graphic});
    }
    // A wide shout can be split around a character's face. Letter the
    // whole word once, keeping the transparent gap between its strokes.
    for(const first of results.filter(r=>r.text==="버")){
      const [x,y,a,b]=first.box;
      const second=results.find(r=>r.text==="럭"&&r.box[0]>=x+a&&Math.abs(r.box[1]-y)<b*.3);
      if(!second)continue;
      const [l,t,c,d]=second.box;
      const top=Math.min(y,t);
      const seeds=[first,second].flatMap(part=>part.graphic.seeds.map(([dx,dy])=>
        [Math.round(dx+(part.box[0]-x)*w),Math.round(dy+(part.box[1]-top)*h)]));
      first.text="버럭";
      first.box=[x,top,l+c-x,Math.max(y+b,t+d)-top];
      first.graphic={kind,width:w,seeds,angle:0,count:first.graphic.count+second.graphic.count};
    }
    // The short hum also occurs as part of a series of longer vibrations.
    if(results.some(r=>r.text==="우우웅")){
      for(const row of results)if(row.text==="우웅")row.graphic.vibration=true;
    }
    return results.filter(r=>r.text!=="버"&&r.text!=="럭");
  }

  function seededContour(data,w,h,graphic,box){
    const queue=new Int32Array(w*h);
    const map=graphic.kind==="brush"?darkInk(data,w,h):paintMask(data,w,h,graphic.kind);
    const sx=graphic.span?box[2]/graphic.span[0]:1,sy=graphic.span?box[3]/graphic.span[1]:1;
    let count=0;
    for(const [x,y] of graphic.seeds){
      const start=Math.floor(box[1]+(y+.5)*sy)*w+Math.floor(box[0]+(x+.5)*sx);
      if(graphic.span&&map[start]===2)continue;
      if(map[start]!==1)return null;
      count+=mark(map,w,queue,start,2).count;
    }
    const expected=graphic.count*sx*sy;
    if(Math.abs(count-expected)>expected*.12)return null;
    for(let i=0;i<map.length;i++)map[i]=map[i]===2?1:0;
    // A colored gradient may lighten well before a brush tip. Continue
    // through saturated blue inside the white rim, stopping at highlights
    // or a sudden change in hue. Limit the growth against the original ink.
    if(graphic.kind==="dye"||graphic.kind==="chalk"){
      let total=0;
      for(let i=0;i<map.length;i++){
        if(!map[i]||data[i*4+2]<data[i*4]+35)continue;
        queue[total++]=i;
      }
      const start=total;
      for(let j=0;j<total;j++){
        const i=queue[j];
        for(const next of [i-1,i+1,i-w,i+w]){
          if(map[next]||next<w||next>=map.length-w||next%w===0||(next+1)%w===0)continue;
          const p=next*4,r=data[p],g=data[p+1],b=data[p+2];
          if(b-r<43||b-g<31||b<105||Math.abs(data[i*4+1]-g)>48)continue;
          map[next]=1;queue[total++]=next;
        }
        if(total-start>count*.42){
          for(let k=start;k<total;k++)map[queue[k]]=0;
          break;
        }
      }
    }
    return map;
  }

  async function detect(data,w,h,readLine,unreadable=[]){
    const step=Math.max(2,Math.floor(w/160));
    let warm=0,cool=0,dark=0,black=0;
    for(let y=0;y<h;y+=step)for(let x=0;x<w;x+=step){
      const i=(y*w+x)*4;
      const r=data[i],g=data[i+1],b=data[i+2];
      if(r>130&&r-g>70)warm++;
      if(b>48&&b-g>20&&g<110)cool++;
      if(r<125&&g<76&&r-b>=8&&r-g>=4)dark++;
      if(Math.max(r,g,b)<90)black++;
    }
    const kinds=[];
    if(warm>40||cool>50)kinds.push("neon");
    if(warm>40)kinds.push("ink","edge","ruby");
    if(cool>50)kinds.push("blue","violet");
    if(dark>24)kinds.push("dark");
    if(!kinds.length&&!readLine&&black<60)return [];
    const queue=new Int32Array(w*h);
    const out=readLine?await outlinedWords(data,w,h,queue,readLine,unreadable):[];
    const colored=warm>40||cool>50||dark>24;
    if(colored)out.push(...await paintedWords(data,w,h,"dye",queue,readLine,unreadable));
    if(colored||black>=60)out.push(...await paintedWords(data,w,h,"chalk",queue,readLine,unreadable));
    if(unreadable.some(r=>r.confidence<.62&&r.box[2]>.09&&r.box[3]*h>w*.04)){
      out.push(...await paintedWords(data,w,h,"shine",queue));
    }
    let attempts=0;
    for(const kind of kinds){
      const mask=cores(data,w,h,kind,w);
      for(const group of candidates(mask,w,kind,queue)){
        const {l,t,r,b,parts}=group;
        const {density,aspect,vector}=descriptor(mask,w,group);
        if(density<.04||density>.35)continue;
        let reading=classify({aspect,vector},kind);
        if(!reading&&readLine&&kind==="neon"&&parts.length>=3&&density>.09&&aspect>=1&&attempts<2&&isolated(data,w,group)){
          attempts++;
          reading=await decode(mask,w,group,readLine);
        }
        if(!reading)continue;
        const {text,confidence,angle}=reading;
        const {x1,y1,x2,y2}=expand(data,w,h,kind,mask,group,w);
        const box=[x1/w,y1/h,(x2-x1+1)/w,(y2-y1+1)/h];
        const core=[l-x1,t-y1,r-l+1,b-t+1];
        out.push({text,confidence,box,effect:"illustrated",graphic:{kind,angle,width:w,core}});
      }
    }
    return out;
  }
  // Outlined lettering has a bright rim and a colored interior. Closing
  // small JPEG gaps lets a flood from the edge distinguish the two sides.
  function fillStrokes(mask,w,h,gap){
    const stack=new Int32Array(w*h);
    let used=0;
    function open(p){
      if(mask[p]<=gap||mask[p]===255)return;
      mask[p]=255;stack[used++]=p;
    }
    for(let x=0;x<w;x++){open(x);open((h-1)*w+x);}
    for(let y=0;y<h;y++){open(y*w);open(y*w+w-1);}
    while(used){
      const p=stack[--used];
      if(p%w)open(p-1);
      if((p+1)%w)open(p+1);
      if(p>=w)open(p-w);
      if(p+w<w*h)open(p+w);
    }
    for(let i=0;i<mask.length;i++)mask[i]=mask[i]===255?0:1;
  }
  // Continue the predominant hatch direction through textured repairs.
  // Favor matching samples on both sides, fading out as the gap widens.
  function texture(data,w,h,mask,limit,rgba){
    const costs=new Float64Array(17),pairs=new Uint32Array(17);
    for(let i=8;i<mask.length-8*w-8;i+=3){
      if(mask[i]<limit||Math.abs(data[i*4+1]-data[i*4+13])<22)continue;
      for(let dx=-8;dx<=8;dx++){
        const j=i+8*w+dx;
        if(mask[j]<limit)continue;
        costs[dx+8]+=Math.abs(data[i*4+1]-data[j*4+1]);
        pairs[dx+8]++;
      }
    }
    const scores=costs.map((s,i)=>pairs[i]>80?s/pairs[i]:Infinity);
    const best=Math.min(...scores);
    const mean=scores.reduce((sum,cost)=>sum+cost)/scores.length;
    if(best>45||best>.82*mean)return;
    const slope=(scores.indexOf(best)-8)/8;
    for(let p=0;p<mask.length;p++){
      if(mask[p]>=limit)continue;
      const x=p%w,y=Math.floor(p/w),offset=Math.round(slope*y);
      function end(direction){
        for(let d=direction;Math.abs(d)<=72;d+=direction){
          const dx=Math.round(slope*(y+d))-offset;
          if(x+dx<0||x+dx>=w||y+d<0||y+d>=h)return;
          if(mask[p+w*d+dx]>=limit)return (p+w*d+dx)*4;
        }
      }
      const top=end(-1),bottom=end(1);
      if(top===undefined&&bottom===undefined)continue;
      const t=top??bottom,b=bottom??top;
      const similarity=Math.max(0,1-Math.abs(data[t+1]-data[b+1])/120);
      const distance=Math.min(Math.abs(p*4-t),Math.abs(b-p*4))/(w*4);
      const blend=.82*similarity*Math.max(0,1-distance/84);
      for(let c=0;c<3;c++){
        const value=(data[t+c]+data[b+c])/2;
        rgba[p*4+c]=(1-blend)*rgba[p*4+c]+blend*value;
      }
    }
  }

  // Close the entire outline before splitting it back into separate images.
  function contour(data,w,h,graphic,box,spread){
    if(graphic?.seeds){
      const mask=seededContour(data,w,h,graphic,box);
      if(mask&&["chalk","shine"].includes(graphic.kind)){
        for(let i=0;i<mask.length;i++)mask[i]=mask[i]?0:254;
        spread(mask,w);
        fillStrokes(mask,w,h,Math.max(1,Math.round(graphic.width*.003)));
      }
      return mask;
    }
    if(!graphic?.core)return null;
    const {kind,width}=graphic;
    const map=cores(data,w,h,kind,width);
    const groups=candidates(map,w,kind,new Int32Array(w*h),width);
    const [left,top,a,b]=graphic.core;
    const x=box[0]+left,y=box[1]+top;
    const word=groups.find(({l,t,r,b:bottom})=>Math.abs(l-x)+Math.abs(t-y)+Math.abs(r-x-a)+Math.abs(bottom-y-b)<width*.04);
    if(!word)return null;
    const {out:mask}=expand(data,w,h,kind,map,word,width);
    if(kind==="edge"||kind==="ink"){
      for(let i=0;i<mask.length;i++)mask[i]=mask[i]?0:254;
      spread(mask,w);
      fillStrokes(mask,w,h,Math.max(2,Math.round(width*.005)));
    }
    return mask;
  }

  // Brush letters frequently straddle the top or side of an illustrated
  // panel. Reconstruct the margin and rule from their unmasked ends,
  // keeping their colors out of the samples used to restore the artwork.
  function paperEdge(data,w,h,mask,radius,vertical=false,thinRule=false,crossing=false){
    const tones=[];
    const length=vertical?w:h,breadth=vertical?h:w;
    let rule=-1;
    for(let y=0;y<length;y++){
      const row=[];
      for(let x=0;x<breadth;x++){
        const i=vertical?x*w+y:y*w+x;
        if(mask[i]>=2*radius)row.push(data[i*4+1]);
      }
      if(row.length<breadth*.09)return;
      row.sort((a,b)=>a-b);
      const median=row[Math.floor(row.length/2)];
      if(thinRule&&!y&&median<235)return;
      if(rule===-1&&median<190)rule=y;
      if(rule!==-1){
        if(y-rule>radius*1.6)return;
        // A black rule can meet a dark panel. Follow its far edge even
        // when the artwork itself is barely brighter than the border.
        if((thinRule||crossing)&&rule>=radius&&y>rule&&tones[rule-2]>235&&tones[rule-radius]>235&&
           tones[rule]<20&&median>tones[rule]+(crossing?8:18))return tones;
        if(row[Math.floor(row.length*.70)]>45){
          if(y-rule>=2)return tones;
          if(y>rule)return;
        }
      }
      tones.push(median);
    }
  }

  function grain(data,w,h,mask,limit,rgba,start){
    // Reuse high-frequency samples from either side of the erased strokes.
    const samples=new Int16Array(w);
    for(let y=start;y<h;y++){
      let total=0;
      for(let x=1;x<w-1;x++){
        const i=y*w+x;
        if(mask[i-1]<limit||mask[i]<limit||mask[i+1]<limit)continue;
        const p=4*i+1;
        const detail=data[p]-(data[p-4]+data[p+4])*.5;
        if(Math.abs(detail)<42)samples[total++]=detail;
      }
      if(total<24)continue;
      let state=Math.imul(y,2654435761);
      for(let x=0;x<w;x++){
        const i=y*w+x;
        if(mask[i]>=limit)continue;
        state=(Math.imul(state,1664525)+1013904223)>>>0;
        const detail=samples[(state>>>8)%total]*1.3;
        for(let c=0;c<3;c++)rgba[i*4+c]+=detail;
      }
    }
  }
  function bridgeBrush(data,w,h,mask,limit,rgba,start,bridgeEdges){
    const src=data.subarray(start*w*4),edge=mask.subarray(start*w),out=rgba.subarray(start*w*4);
    const copy=out.slice();
    bridgeEdges(src,w,h-start,edge,limit,copy);
    for(let i=w+1;i<edge.length-w-1;i++){
      if(edge[i]>=limit-1)continue;
      for(let c=0;c<3;c++){
        const d=4*i+c;
        const blended=(copy[d-4]+copy[d+4]+copy[d-4*w]+copy[d+4*w]+2*copy[d])/6;
        out[d]=blended*.72+out[d]*.28;
      }
    }
  }

  // The white rim around marker lettering can be wider than the ink.
  // Sample only paper within the label: interpolating across the sharp
  // outer border would draw dark shadows through an otherwise white fill.
  function displayPaper(data,w,h,mask,box,radius){
    const [x,y,a,b]=box,samples=[];
    for(let row=Math.ceil(y);row<y+b;row+=2)for(let col=Math.ceil(x);col<x+a;col+=2){
      const i=row*w+col;
      if(mask[i]<radius*2)continue;
      const p=4*i,r=data[p],g=data[p+1],blue=data[p+2],low=Math.min(r,g,blue);
      if(low>185&&Math.max(r,g,blue)-low<39)samples.push(p);
    }
    if(samples.length<48)return null;
    const rgba=new Uint8ClampedArray(data.length);
    let state=31;
    for(let i=0;i<mask.length;i++){
      if(mask[i]>=2*radius)continue;
      const p=4*i;
      if(mask[i]>1&&Math.min(data[p],data[p+1],data[p+2])<180)continue;
      state=(Math.imul(state,1664525)+1013904223)>>>0;
      const donor=samples[state%samples.length];
      for(let c=0;c<3;c++)rgba[p+c]=data[donor+c];
      rgba[p+3]=255*(radius*2-mask[i])/radius;
    }
    return rgba;
  }

  // Pale strokes can merge with the antialiasing of a separate, colored
  // title strip at the top of a panel. Only protect a continuous band if
  // its saturated lettering spans the crop and stops before the main word.
  function displayBand(data,w,h){
    const depth=Math.floor(h*.24);
    if(depth<12)return 0;
    let rows=0,last=0;
    for(let y=0;y<depth;y++){
      let n=0,left=0,right=0;
      for(let x=0;x<w;x+=2){
        const i=4*(y*w+x),r=data[i],g=data[i+1],b=data[i+2];
        if(Math.max(r,g,b)-Math.min(r,g,b)<90||Math.min(r,g,b)>110)continue;
        if(x<w*.22)left++;
        if(x>w*.78)right++;
        n++;
      }
      if(left>=3&&right>=3&&n>w*.13){last=y;rows++;}
      if(y===4&&!rows)return 0;
    }
    return rows>depth*.20&&last<depth-4?last+3:0;
  }

  // An outlined word may cross the rule immediately below a colored
  // heading. Reconstruct only rows where both visible sides agree that a
  // continuous dark line runs above a much lighter panel.
  function displayRule(data,w,h,mask,limit,rgba,band){
    const gap=Math.max(2,Math.round(w*.014));
    for(let y=band;y<Math.min(h-gap,Math.ceil(h*.29));y++){
      let n=0,r=0,g=0,b=0,left=0,right=0;
      for(let x=0;x<w;x++){
        const i=y*w+x,p=4*i;
        if(mask[i]<limit||mask[i+gap*w]<limit||data[p+1]>55||data[p+4*gap*w+1]<data[p+1]+42)continue;
        n++;r+=data[p];g+=data[p+1];b+=data[p+2];
        if(x<w*.20)left++;
        if(x>w*.80)right++;
      }
      if(n<w*.52||left<w*.08||right<w*.08)continue;
      for(let i=y*w;i<(y+1)*w;i++){
        if(mask[i]>=limit)continue;
        rgba[i*4]=r/n;rgba[i*4+1]=g/n;rgba[i*4+2]=b/n;
      }
    }
  }

  function layer(data,w,h,graphic,box,restorePaper,spread,joined,bridgeEdges,paperGrain){
    const strokes=joined||contour(data,w,h,graphic,box,spread);
    if(!strokes||strokes.length!==w*h)return null;
    const {kind,angle,width}=graphic;
    const mask=Uint8Array.from(strokes,value=>value?0:254);
    spread(mask,w);
    if(kind==="shadow"){
      const rgba=displayPaper(data,w,h,mask,box,Math.max(3,Math.round(width*.005)));
      return rgba&&{rgba,angle,kind,bounds:box,accent:"#151319"};
    }
    const repair=graphic.stacked?.004:graphic.corners?.007:graphic.single?.009:graphic.trailingDots?.015:
      ({mist:.003,chalk:.010,dye:.009,brush:.011,neon:.014,ruby:.011,ink:.009,edge:.008}[kind]||.012);
    const radius=Math.max(3,Math.round(width*repair));
    const rows=Array.from({length:h},(_,y)=>data.slice(y*w*4,y*w*4+3));
    if(kind==="mist"){
      // Faint colored pixels at a brush tip can lie just outside the strong
      // neutral cores. Recover them only over clearly dark neighboring art.
      let changed=false;
      for(let y=0;y<h;y++){
        const background=Math.max(rows[y][1],data[((y+1)*w-1)*4+1]);
        if(background>132)continue;
        for(let i=y*w;i<(y+1)*w;i++){
          if(!mask[i]||mask[i]>radius*3)continue;
          const p=i*4;
          if(data[p+1]>Math.max(150,background+62)&&Math.min(data[p],data[p+2])>118){
            mask[i]=0;changed=true;
          }
        }
      }
      if(changed)spread(mask,w);
    }
    // On dark panels the red glow can extend well beyond the outline.
    if(kind==="ink"&&rows.reduce((sum,c)=>sum+c[1],0)<h*72){
      for(let y=2*radius;y<h-2*radius;y++)for(let x=2*radius;x<w-2*radius;x++){
        const i=y*w+x;
        if(mask[i]>radius*3)continue;
        const r=data[4*i],g=data[4*i+1],b=data[4*i+2];
        if(g<40&&r<115&&r-g>26&&r-b>15)mask[i]=0;
      }
      spread(mask,w);
    }
    const edge=(kind==="brush"||graphic.corners)&&paperEdge(data,w,h,mask,radius,false,!!graphic.corners||!!graphic.single,graphic.trailingDots);
    const band=kind==="mist"&&!joined?displayBand(data,w,h):0;
    const start=edge?edge.length:band;
    let rgba;
    if(start){
      rgba=new Uint8ClampedArray(data.length);
      rgba.set(restorePaper(data.subarray(start*w*4),w,h-start,mask.subarray(start*w),radius,rows.slice(start),true,true),start*w*4);
      if(band)mask.fill(255,0,band*w);
      else for(let y=0;y<start;y++)for(let x=0;x<w;x++){
        const i=y*w+x;
        if(mask[i]<radius*2)rgba.fill(edge[y],i*4,i*4+3);
      }
      if(graphic.ink?.length===2)grain(data,w,h,mask,2*radius,rgba,start);
      else if(kind==="brush"&&bridgeEdges)bridgeBrush(data,w,h,mask,2*radius,rgba,start,bridgeEdges);
    }else{
      const side=(kind==="brush"||graphic.corners)&&paperEdge(data,w,h,mask,radius,true,!!graphic.corners);
      const samples=side?mask.slice():mask;
      if(side)for(let y=0;y<h;y++)samples.fill(0,y*w,y*w+side.length);
      rgba=restorePaper(data,w,h,samples,radius,rows,true,true);
      if(side)for(let y=0;y<h;y++)for(let x=0;x<side.length;x++){
        const i=y*w+x;
        if(mask[i]<radius*2)rgba.fill(side[x],i*4,i*4+3);
      }
    }
    if(!graphic.corners&&["ink","edge","dye","chalk"].includes(kind))texture(data,w,h,mask,2*radius,rgba);
    const colors=[0,0,0];
    let count=0;
    const sample=kind==="neon"||kind==="chalk"||kind==="shine"?Math.round(radius*.55):0;
    for(let i=0;i<mask.length;i++){
      if(mask[i]>=2*radius)continue;
      rgba[i*4+3]=255*(radius*2-mask[i])/radius;
      if(mask[i]===sample){
        for(let c=0;c<3;c++)colors[c]+=data[i*4+c];
        count++;
      }
    }
    if(kind==="mist"&&!paperGrain?.(data,w,h,rgba,rows,start))grain(data,w,h,mask,2*radius,rgba,start);
    if(band)displayRule(data,w,h,mask,2*radius,rgba,band);
    const rgb=colors.map(c=>Math.round(c/Math.max(1,count)));
    const accent=graphic.corners?"#201a20":kind==="ruby"?"#d80941":"rgb("+rgb.join(",")+")";
    if(kind==="brush"){
      const ink=graphic.ink.map(([x,y,a,b,slope])=>[x+box[0],y+box[1],a,b,slope]);
      return {rgba,kind,ink,stacked:graphic.stacked,single:graphic.single,foreground:"#060606"};
    }
    const bounds=(graphic.corners||graphic.span)&&!joined?box:null;
    return {rgba,angle,kind,accent,bounds,foreground:"#fff"};
  }

  function paintBrush(ctx,{ink,w:width,h:height,single},text){
    let [l,t,w,h,angle]=ink[0];
    let xCenter=l+w/2,yCenter=t+h/2;
    if(ink.length===2){
      // Latin and Cyrillic words need a continuous baseline. Follow the
      // centers of the syllables but leave the character below visible.
      const [x,y,a,b]=ink[1];
      angle=Math.atan2(y+b/2-yCenter,x+a/2-xCenter);
      w=x+a-l;
      h=Math.min(h,b)*.82;
      xCenter=l+w/2;
      yCenter=(yCenter+y+b/2)/2-h*.23;
    }
    const trailing=/(?:…|\.\.\.)$/u.test(text);
    if(trailing)yCenter+=h*.12;
    const size=Math.round(Math.min(w,h));
    ctx.save();
    ctx.font="italic 900 "+size+"px system-ui, sans-serif";
    ctx.textBaseline="alphabetic";
    const m=ctx.measureText(text);
    const a=m.actualBoundingBoxLeft+m.actualBoundingBoxRight;
    const b=m.actualBoundingBoxAscent+m.actualBoundingBoxDescent;
    const x=(m.actualBoundingBoxLeft-m.actualBoundingBoxRight)/2;
    const y=(m.actualBoundingBoxAscent-m.actualBoundingBoxDescent)/2;
    const scale=Math.min(w/a,h/b),vertical=Math.min(scale*(trailing?2.95:single?2.6:2.15),h*.79/b);
    // Include the rotated rim when lettering against a physical page edge.
    const sine=Math.abs(Math.sin(angle)),cosine=Math.cos(angle);
    const wide=(a+size*.09+b*.08)*scale,tall=(b+size*.09)*vertical;
    const dx=(wide*cosine+tall*sine)/2,dy=(tall*cosine+wide*sine)/2;
    const fit=Math.min(1,width/(dx*2),height/(dy*2));
    xCenter=Math.max(dx*fit,Math.min(width-dx*fit,xCenter));
    yCenter=Math.max(dy*fit,Math.min(height-dy*fit,yCenter));
    ctx.translate(xCenter,yCenter);ctx.rotate(angle);
    ctx.scale(scale*fit,vertical*fit);
    ctx.transform(1,0,-.08,1,0,0);
    ctx.lineJoin="round";
    ctx.lineWidth=size*.09;
    ctx.strokeStyle="#fff";ctx.fillStyle="#050505";
    ctx.strokeText(text,x,y);
    ctx.fillText(text,x,y);
    ctx.restore();
  }

  function paint(canvas,ctx,layer,text){
    const {kind,angle,bounds}=layer;
    const pixels=ctx.createImageData(layer.w,layer.h);
    pixels.data.set(layer.rgba);ctx.putImageData(pixels,0,0);
    if(kind==="brush"){
      if(layer.stacked){
        const lines=text.split("\n");
        if(lines.length===layer.ink.length){
          lines.forEach((line,i)=>paintBrush(ctx,{...layer,ink:[layer.ink[i]]},line));
        }else paintBrush(ctx,{...layer,ink:[[0,0,layer.w,layer.h,0]]},text);
      }else paintBrush(ctx,layer,text);
      return canvas;
    }
    const [left,top,w,h]=bounds||[0,0,layer.w,layer.h];
    ctx.translate(left+w/2,top+h/2);ctx.rotate(angle);
    const size=Math.round(Math.min(w,h)*.6);
    ctx.font="italic 900 "+size+"px system-ui, sans-serif";
    ctx.textBaseline="alphabetic";
    const m=ctx.measureText(text);
    const a=m.actualBoundingBoxLeft+m.actualBoundingBoxRight;
    const b=m.actualBoundingBoxAscent+m.actualBoundingBoxDescent;
    if(!a||!b)return null;
    const vertical=kind==="ink"?3.2:kind==="edge"?2.1:["chalk","dye"].includes(kind)?Math.min(3,Math.max(1,h*a*.78/(w*b))):1.15;
    const sine=Math.abs(Math.sin(angle)),cosine=Math.cos(angle);
    const scale=(bounds?.82:.90)*Math.min(w/(a*cosine+vertical*b*sine),h/(a*sine+vertical*b*cosine));
    ctx.scale(scale,scale*vertical);
    const x=(m.actualBoundingBoxLeft-m.actualBoundingBoxRight)/2;
    const y=(m.actualBoundingBoxAscent-m.actualBoundingBoxDescent)/2;
    const rim=kind==="edge",glow=kind==="neon"||kind==="ruby"||kind==="chalk"||kind==="shine";
    ctx.shadowColor=glow?layer.accent:kind==="ink"?"#f40052":"#fff";
    ctx.shadowBlur=kind==="mist"||kind==="shadow"?0:Math.max(3,size*scale*(glow&&!bounds?.18:.08));
    ctx.lineJoin="round";
    ctx.lineWidth=size*(kind==="mist"?.035:rim?.045:.07);
    ctx.strokeStyle=kind==="mist"?"rgba(45,28,34,.78)":glow?layer.accent:kind==="ink"?"#dc0343":"#fff";
    ctx.strokeText(text,x,y);
    ctx.shadowBlur=0;
    if(glow)ctx.fillStyle="#fff9ff";
    else if(!rim&&kind!=="ink")ctx.fillStyle=layer.accent;
    else{
      const gradient=ctx.createLinearGradient(0,-b/2,0,b/2);
      gradient.addColorStop(0,rim?"#1b050b":"#fff");
      gradient.addColorStop(1,rim?"#b41524":"#ee0039");
      ctx.fillStyle=gradient;
    }
    ctx.fillText(text,x,y);
    return canvas;
  }
  return {detect,crossesBrush,contour,layer,paint,isSound,isRepeatedSound,soundEffect,hangulWords,readPrint};
})();
