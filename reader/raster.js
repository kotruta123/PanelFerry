/* Remove long, completely flat gutters from OCR input. Coordinates map back to the original tile. */
const FerryRaster=(()=>{
  function pack(rgba,w,h){
    const gray=new Uint8Array(w*h),ranges=[];let start=-1,last=-1;
    function close(){if(start>=0)ranges.push([Math.max(0,start-12),Math.min(h,last+13)]);start=-1;}
    for(let y=0;y<h;y++){
      const offset=y*w,first=offset*4,r0=rgba[first],g0=rgba[first+1],b0=rgba[first+2];let content=false;
      for(let x=0,i=first;x<w;x++,i+=4){
        const r=rgba[i],g=rgba[i+1],b=rgba[i+2];gray[offset+x]=(77*r+150*g+29*b+128)>>8;
        if(!content&&(Math.abs(r-r0)>3||Math.abs(g-g0)>3||Math.abs(b-b0)>3))content=true;
      }
      if(content){if(start<0)start=y;last=y;}else if(start>=0&&y-last>64)close();
    }close();if(!ranges.length)return null;
    let height=0;const bands=ranges.map(([a,b],i)=>{if(i)height+=30;const top=height;height+=b-a;return {a,b,top};});
    const header=new TextEncoder().encode("P5\n"+w+" "+height+"\n255\n"),bytes=new Uint8Array(header.length+w*height);
    bytes.fill(255);bytes.set(header);
    for(const band of bands)bytes.set(gray.subarray(band.a*w,band.b*w),header.length+band.top*w);
    function sourceY(y){
      for(const band of bands)if(y<=band.top+band.b-band.a)return Math.min(band.b,band.a+Math.max(0,y-band.top));
      return bands.at(-1).b;
    }
    return {bytes,sourceY,pixels:w*height};
  }
  return {pack};
})();
