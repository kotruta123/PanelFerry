/* Handwritten Korean reactions and sound effects. Templates contain 16 by
   10 quantized stroke counts. Match the shape within a detector proposal,
   independently of the source URL, position and resolution. */
const templates=[
  ["츄읍","rose",.93,"0000000000000000000131100000000000122010000011001012112001111121000011212120002101121211202111000112210001223221000000000121212100000000000123220000000000113210"],
  ["츕","rose",.49,"0000000020100000000001102321010000012112331010000001023321023100010000102221122100010231111331110011213103231000000001212202103200000111333303200000010222111100"],
  ["츄","rose",.65,"0000000000000110000000002201120000000012133312100111211223210011001111002100320000001000122212000010223111123321223232112321021000003112031100000000112001210000"],
  ["츄읍","rose",.90,"0001110000000000001232110000000001223111000111101112212101111121001200322020002102222212202111100112212001323231000110000122332100000000002133210000000000112110"],
  ["잠깐!!!","black",3.71,"0022200020100000032120033020201222112022212021123010213133102102001031113230110100321001211111010012300111010101001220011210000000012001022202110000200002000000"],
  ["우읍!","black",1.98,"0111000122220000132121031000100231000222000020033000022100021012300021120012002123232101332020200013310001332010013220003310301033002001103320101000000000130000"],
  ["흥!!","black",1.27,"0000230000000000000031110000000001233210000210133333101200030022003000120003003000322231101100200002323310000000013320332020021001100031200000000000003330000000"],
  ["후읍!","black",1.81,"0001200001110000000300003101100000132212100020032333210300002002113001121003101102100210233121200122321001232000000233003222302000331200001320000210010000000000"],
  ["푸하","pink",1.20,"0001111100010000223203100003000000310300001200200030121211333230003233322221332212223220120023202222200031022300000220001221000000031000000000000002000000000000"],
  ["뚜벅","black",2.23,"3332200000000103130333201000131202003000300022211201200030002230110210103002333002323210303221210200132013202133000333000302123200330200021313110220010000211010"],
  ["뚜벅","black",2.60,"0233210000001020013133211000312000202101200122000110200120012300122121112113321111233321323212210020123023120320000133101202232000131110023131100021010001201100"],
  ["찌풀","pink",1.42,"0233320000000000233333123233200000233333223333310133333200132322033333301133331001111310333333310000000033333320000000000113332010000000000333203100000000003200"],
  ["쿠궁","red",1.22,"0001101000000000012001100000000022000210000231001001331001323100003203012301300113101332100333320002330000133100013213000331321003100300110033300000031000002310"],
  ["꾹…","glow",1.72,"0001330100000000001313232010000001310332100210000320030210001013320002023001030020000213330320000000013133000000000003103100000000002202201000000000300100000000"]
];
// Pool ink density in a small grid so the fallback recognizer can compare
// handwritten strokes at different page scales without matching positions.
function roseInk(r,g,b){
  return r>105&&r-g>22&&r-b>22&&g<185&&Math.abs(g-b)<22;
}
function strokeGrid(data,width,rect,kind){
  const [x,y,w,h]=rect;
  let left=x+w,right=x,top=y+h,bottom=y;
  const ink=[];
  for(let row=y;row<y+h;row++)for(let col=x;col<x+w;col++){
    const i=4*(row*width+col);
    const r=data[i],g=data[i+1],b=data[i+2];
    const hit=kind==="rose"?roseInk(r,g,b):kind==="glow"?Math.min(r,g,b)>185:kind==="pink"?r-g>48&&b-g>8:
      kind==="red"?r-g>78&&r-b>70:Math.max(r,g,b)<75;
    if(!hit)continue;
    ink.push(row*width+col);
    left=Math.min(left,col);right=Math.max(right,col);
    top=Math.min(top,row);bottom=Math.max(bottom,row);
  }
  const a=right-left+1,b=bottom-top+1,count=ink.length;
  if(count<50||count<a*b*.035||count>a*b*.52||a<w*.42||b<h*.36)return;
  const grid=new Uint32Array(16*10);
  for(const p of ink){
    const row=Math.floor(p/width),col=p%width;
    grid[Math.floor((row-top)*10/b)*16+Math.floor((col-left)*16/a)]++;
  }
  const scale=16*10*4/(a*b);
  return {aspect:a/b,box:[left,top,a,b],density:Array.from(grid,n=>Math.min(3,Math.round(n*scale)))};
}

function handLettering(data,width,height,rect,filter){
  const [,,w,h]=rect;
  if(h<width*.072||h>width*.54||w<h*.42||w>width*.79)return;
  const samples=new Map();
  let best;
  for(const [text,kind,aspect,density] of templates){
    if(filter?kind!==filter:kind==="glow"||kind==="rose")continue;
    if(Math.abs(w/h/aspect-1)>.47)continue;
    if(!samples.has(kind))samples.set(kind,strokeGrid(data,width,rect,kind));
    const shape=samples.get(kind);
    if(!shape||Math.abs(shape.aspect/aspect-1)>.16)continue;
    let difference=0,total=0;
    for(const [i,n] of shape.density.entries()){
      difference+=Math.abs(n-Number(density[i]));
      total+=n+Number(density[i]);
    }
    const score=1-difference/Math.max(1,total);
    if(score<.8||best&&score<=best.confidence)continue;
    const [x,y,a,b]=shape.box;
    best={text,confidence:score,box:[x/width,y/height,a/width,b/height],effect:kind};
  }
  return best;
}

// A cyan glow on dark art can hide an entire word from a black-ink detector.
// Group bright cores with turquoise neighbors, then verify the enclosed glyphs.
function colorProposals(data,width,height,kind){
  const groups=[],gap=Math.max(6,Math.round(width*.035)),step=Math.max(2,Math.floor(width/270));
  for(let y=0;y<height;y+=step)for(let x=3;x<width-3;x+=step){
    const i=4*(y*width+x);
    if(kind==="rose"){
      if(!roseInk(data[i],data[i+1],data[i+2])||Math.max(data[i-12],data[i+12])<230)continue;
    }else{
      if(data[i]<180||data[i+1]<190||data[i+2]<190)continue;
      const cyan=j=>data[j+1]-data[j]>60&&data[j+2]-data[j]>60;
      if(!cyan(i-12)&&!cyan(i+12))continue;
    }
    const nearby=groups.find(g=>x>=g.l-gap&&x<=g.r+gap&&y<=g.b+gap);
    if(nearby){
      nearby.l=Math.min(nearby.l,x);nearby.r=Math.max(nearby.r,x);nearby.b=y;nearby.count++;
    }else if(groups.length<80)groups.push({l:x,t:y,r:x,b:y,count:1});
  }
  const found=[];
  for(const {l,t,r,b,count} of groups){
    if(count<10||r-l<width*.05)continue;
    const x=Math.max(0,l-12),y=Math.max(0,t-12);
    const box=[x,y,Math.min(width,r+24)-x,Math.min(height,b+12)-y];
    const word=handLettering(data,width,height,box,kind);
    if(word)found.push(word);
  }
  return found;
}
