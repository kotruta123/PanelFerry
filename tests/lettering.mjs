import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const env=vm.createContext({TextEncoder,Uint8Array,Uint8ClampedArray});
const reader=new URL("../reader/",import.meta.url);
for(const name of ["raster","panels","dialogue","lettering"]){
  vm.runInContext(fs.readFileSync(new URL(name+".js",reader),"utf8"),env);
}
const art=vm.runInContext("FerryLettering",env);
const dialog=vm.runInContext("FerryDialogue",env);
const panels=vm.runInContext("FerryPanels",env);
const W=150,H=80,pixels=new Uint8ClampedArray(W*H*4);
for(let j=0;j<pixels.length;j+=4)pixels.set([255,248,237,255],j);
function paint(x,y,rgb){pixels.set([...rgb,255],(y*W+x)*4);}
for(let y=22;y<55;y++)for(let x=35;x<112;x++){
  if(y>40&&y<45)continue;
  if(x%12<5)paint(x,y,[150,31,35]);
}
paint(128,63,[19,59,94]);
const kept=pixels.slice();
const result=art.repair(pixels,W,H,[[30,19,84,40]]);
assert.ok(result);
assert.deepEqual([...result.rgba.slice((24*W+37)*4,(24*W+37)*4+4)],[255,248,237,255]);
assert.equal(result.rgba[(63*W+128)*4+3],0,"Artwork outside the dialogue was preserved.");
assert.deepEqual(pixels,kept);
for(let y=60;y<72;y++)for(let x=65;x<105;x++)if(x%9<3)paint(x,y,[16,9,10]);
assert.equal(art.repair(pixels,W,H,[[30,19,84,40]]),null,"Unrecognized lettering in the repair area must be preserved.");
pixels.set(kept);
const spots=panels.spots(pixels,W,H);
assert.ok(spots.some(spot=>spot.rect[0]<=36&&spot.rect[1]<=23&&spot.rows>=1));
for(let y=23;y<H-1;y++)paint(61,y,[56,14,12]);
paint(61,H-1,[56,14,12]);
assert.equal(art.repair(pixels,W,H,[[30,19,84,40]]),null,"The outline must remain when it runs into the dialogue.");
for(const text of ["q","4","On","of","rrrrrr"])assert.equal(dialog.sensible(text,0.98,false),false);
assert.equal(dialog.sensible("Yes!",.93,false),true);
const rows=[
  {text:"Me... vuelvo",confidence:.88,group:1,box:[.17,.15,.5,.11],cropped:true},
  {text:"loca.",confidence:.82,group:1,box:[.32,.27,.29,.10],cropped:true},
  {text:"4",confidence:.94,box:[.5,.78,.06,.05]},
  {text:"of",confidence:.94,box:[.6,.81,.07,.04]}
];
const a=dialog.finish(rows,700,1000,()=> "es");
assert.equal(a.length,1);
assert.equal(a[0].text,"Me… vuelvo loca.");
assert.equal(a[0].ink.length,2);
assert.deepEqual([...dialog.translationUnits("ME… ME VUELVO LOCA… MI… MI CUERPO… ¡NO ME OBEDECE…!", "es")],
  ["Me… me vuelvo loca…","Mi… mi cuerpo… ¡no me obedece…!"]);
assert.equal(dialog.promotion("Read Comic 18+ Online For Free"),true);
assert.equal(dialog.promotion("He reads a comic every night"),false);
console.log("Bubble grouping, fragment rejection, red lettering repair and outline preservation passed.");
