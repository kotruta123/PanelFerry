/* Versioned, data-only Marian releases. These URLs never receive a page, image, or phrase. */
const FerryPacks = {
  "en-ROMANCE":"b20efd9837bd3779d6306ad15f053e819db31f83",
  "en-de":"73d41abacc3107122955929d3f6e2407ac52a0e0",
  "fr-en":"25dae73a7f59379147b2da71deeab6462132e7b8",
  "de-en":"refs%2Fpr%2F4",
  "es-en":"refs%2Fpr%2F2",
  "it-en":"3a1b763a296ef5e4dbc9c6f12c014447ba61c88e",
  "uk-en":"dd9f5251b1b6e73bb203c778d5583c38557daba2",
  "ROMANCE-en":"refs%2Fpr%2F6",
  "ja-en":"15b79cdd2810fd24b9c058a06e6fe83b6057b18c",
  "ko-en":"d30a13a5f68fd5e20ffc1f9ce156030d244699df",
  "zh-en":"refs%2Fpr%2F6",
  "ru-en":"a64ede1bb36da5cd0c7bd9c25d0ee07ce5612124",
  "en-ru":"cd80d4414addb42379be7c8a75c72940372fa6c2"
};
// Keep the legacy cache identifiers above while requesting immutable model data.
const pinnedRevisions={"de-en":"8be33f00bcaf451dc5ed05fdd94282649696b8e7","es-en":"d7a4e7e03d08f8aa6ed2948f8f52d0285bed7cce","ROMANCE-en":"ddfee805aaa57f4bd198f88e8832ba2b012f9ae2","zh-en":"fd5d2c871cd77baae0ec4beb338a3f3eee806af0"};
const FerryTargets=Object.freeze({
  en:{name:"English",native:"English"},ru:{name:"Russian",native:"Русский"},ro:{name:"Romanian",native:"Română"},
  es:{name:"Spanish",native:"Español"},fr:{name:"French",native:"Français"},de:{name:"German",native:"Deutsch"},
  it:{name:"Italian",native:"Italiano"},pt:{name:"Portuguese",native:"Português"},
  uk:{name:"Ukrainian",native:"Українська"},pl:{name:"Polish",native:"Polski"},tr:{name:"Turkish",native:"Türkçe"},
  ar:{name:"Arabic",native:"العربية"},ja:{name:"Japanese",native:"日本語"},ko:{name:"Korean",native:"한국어"},
  "zh-Hans":{name:"Chinese (Simplified)",native:"简体中文"},"zh-Hant":{name:"Chinese (Traditional)",native:"繁體中文"},
  vi:{name:"Vietnamese",native:"Tiếng Việt"},th:{name:"Thai",native:"ไทย"},id:{name:"Indonesian",native:"Bahasa Indonesia"},hi:{name:"Hindi",native:"हिन्दी"}
});
const romanceTargets={ro:"ron",fr:"fra",it:"ita",pt:"por",es:"spa"};
function targetTag(pair,target,vocab){
  if(pair!=="en-ROMANCE")return null;
  const tag=[">>"+target+"<<",">>"+romanceTargets[target]+"<<"].find(s=>Object.hasOwn(vocab,s));
  if(!tag)throw Error("The downloaded model cannot select this target language.");return vocab[tag];
}
function packRoute(from,to){
  if(from===to)return [];
  if(["ro","pt","ca","gl","la"].includes(from))from="ROMANCE";
  if(FerryPacks[from+"-"+to])return [from+"-"+to];
  const end=FerryPacks["en-"+to]?"en-"+to:romanceTargets[to]?"en-ROMANCE":null;
  if(from==="en")return end?[end]:null;
  return from!=="en"&&to!=="en"&&FerryPacks[from+"-en"]&&end?[from+"-en",end]:null;
}

