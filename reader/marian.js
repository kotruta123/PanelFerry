/* CPU inference for the Marian encoder-decoder used by the downloadable OPUS models. */
class Marian {
  async load(pair,manifest){
    this.c=manifest.config;this.w={};this.alias=manifest.aliases;this.d=this.c.d_model;
    this.encoder=await checkedTokenizer(pair,manifest);
    this.vocab=manifest.vocab;this.positions=new Map();
    this.decoderTokens=[];for(const [s,i] of Object.entries(manifest.targetVocab||manifest.vocab))this.decoderTokens[i]=s;
    for(const name of ["dot-simd.wasm","dot-scalar.wasm"]){
      try{const res=await fetch(name);this.kernel=(await WebAssembly.instantiate(await res.arrayBuffer())).instance.exports;break;}catch{}
    }
    if(!this.kernel)throw Error("This browser cannot run the offline translation engine. Update your system WebView.");
    const mem=this.kernel.memory;
    this.offset=0;
    const alloc=n=>{const p=this.offset;this.offset=(p+n+15)&~15;const delta=this.offset-mem.buffer.byteLength;if(delta>0)mem.grow(Math.ceil(delta/65536));return p;};
    for await(const [n,t] of packTensors(prefix(pair),manifest.names)){
      if(!t)throw Error("Incomplete pack. Remove it in Settings and download it again.");
      if(t.scales){
        const [rows,cols]=t.shape;
        const ptr=alloc(t.weights.byteLength);new Int8Array(mem.buffer,ptr,t.weights.length).set(t.weights);
        this.w[n]={rows,cols,ptr,scales:t.scales};
      }else this.w[n]=t.weights;
    }
    const matrices=Object.values(this.w).filter(w=>w.scales);
    this.inputPtr=alloc(Math.max(...matrices.map(w=>w.cols)));
    this.resultPtr=alloc(4*Math.max(...matrices.map(w=>w.rows)));
    this.bytes=new Int8Array(mem.buffer);
    const lookup=(...names)=>names.map(n=>this.w[n]||this.w[this.alias[n]]).find(Boolean);
    this.srcTable=lookup("model.encoder.embed_tokens.weight","model.shared.weight","model.decoder.embed_tokens.weight","lm_head.weight");
    this.dstTable=lookup("model.decoder.embed_tokens.weight","model.shared.weight","lm_head.weight","model.encoder.embed_tokens.weight");
    this.head=lookup("lm_head.weight")||this.dstTable;
    this.logitsBias=this.w.final_logits_bias;
    if(!this.srcTable||!this.dstTable)throw Error("Missing token embeddings.");
  }
  mul(m,x,bias){
    if(!m||m.cols!==x.length||m.cols%8)throw Error("Unexpected model matrix.");
    let max=0;for(let j=0;j<x.length;j++)max=Math.max(max,Math.abs(x[j]));
    const scale=max?max/127:1;
    for(let j=0;j<x.length;j++)this.bytes[this.inputPtr+j]=Math.round(x[j]/scale);
    this.kernel.dot(m.rows,m.cols,m.ptr,this.inputPtr,this.resultPtr);
    const ints=new Int32Array(this.bytes.buffer,this.resultPtr,m.rows),out=new Float32Array(m.rows);
    for(let i=0;i<out.length;i++)out[i]=ints[i]*scale*m.scales[i]+(bias?bias[i]:0);
    return out;
  }
  linear(name,x){return this.mul(this.w[name+".weight"],x,this.w[name+".bias"]);}
  norm(name,x,residual){
    const weight=this.w[name+".weight"],bias=this.w[name+".bias"];
    if(!weight)return x;
    let mean=0,sq=0;for(let i=0;i<x.length;i++){if(residual)x[i]+=residual[i];mean+=x[i];}
    mean/=x.length;for(let i=0;i<x.length;i++)sq+=(x[i]-mean)**2;
    const f=1/Math.sqrt(sq/x.length+(this.c.layer_norm_eps||1e-5));
    for(let i=0;i<x.length;i++)x[i]=(x[i]-mean)*f*weight[i]+bias[i];return x;
  }
  embedding(id,pos,side){
    const table=side==="encoder"?this.srcTable:this.dstTable,d=this.d;
    if(id<0||id>=table.rows)throw Error("Token outside model vocabulary.");
    const vec=new Float32Array(d),i0=table.ptr+id*d,scale=table.scales[id]*(this.c.scale_embedding?Math.sqrt(d):1);
    let position=this.positions.get(pos);
    if(!position){position=new Float32Array(d);const mid=Math.ceil(d/2);for(let i=0;i<d;i++){const angle=pos/Math.pow(10000,2*(i<mid?i:i-mid)/d);position[i]=i<mid?Math.sin(angle):Math.cos(angle);}this.positions.set(pos,position);}
    for(let i=0;i<d;i++){
      vec[i]=this.bytes[i0+i]*scale+position[i];
    }
    return this.norm("model."+side+".layernorm_embedding",vec);
  }
  attention(name,x,keys,values,heads){
    const q=this.linear(name+".q_proj",x),d=q.length,dim=d/heads,out=new Float32Array(d),scores=new Float32Array(keys.length);
    for(let h=0;h<heads;h++){
      let max=-Infinity,den=0;const start=h*dim,end=start+dim;
      for(let s=0;s<keys.length;s++){
        let v=0;for(let k=start;k<end;k++)v+=q[k]*keys[s][k];
        scores[s]=v/Math.sqrt(dim);max=Math.max(max,scores[s]);
      }
      for(let s=0;s<scores.length;s++){scores[s]=Math.exp(scores[s]-max);den+=scores[s];}
      for(let s=0;s<scores.length;s++){const a=scores[s]/den;for(let k=start;k<end;k++)out[k]+=a*values[s][k];}
    }
    return this.linear(name+".out_proj",out);
  }
  ff(base,x){
    const z=this.linear(base+".fc1",x),a=this.c.activation_function;
    for(let i=0;i<z.length;i++){let v=z[i];z[i]=a==="relu"?Math.max(0,v):a==="gelu"||a==="gelu_new"?0.5*v*(1+Math.tanh(0.79788456*(v+0.044715*v*v*v))):v/(1+Math.exp(-v));}
    return this.norm(base+".final_layer_norm",this.linear(base+".fc2",z),x);
  }
  encode(ids){
    let x=ids.map((id,i)=>this.embedding(id,i,"encoder"));
    for(let j=0;j<this.c.encoder_layers;j++){
      const b="model.encoder.layers."+j,a=b+".self_attn",ks=x.map(v=>this.linear(a+".k_proj",v)),vs=x.map(v=>this.linear(a+".v_proj",v));
      x=x.map(v=>this.ff(b,this.norm(b+".self_attn_layer_norm",this.attention(a,v,ks,vs,this.c.encoder_attention_heads),v)));
    }
    x=x.map(v=>this.norm("model.encoder.layer_norm",v));
    return Array.from({length:this.c.decoder_layers},(_,j)=>{
      const a="model.decoder.layers."+j+".encoder_attn";return {k:x.map(v=>this.linear(a+".k_proj",v)),v:x.map(v=>this.linear(a+".v_proj",v))};
    });
  }
  next(id,pos,caches,cross){
    let x=this.embedding(id,pos,"decoder");const cache=[];
    for(let j=0;j<this.c.decoder_layers;j++){
      const b="model.decoder.layers."+j,self=b+".self_attn",a=b+".encoder_attn";
      const k=(caches[j]?.k||[]).concat([this.linear(self+".k_proj",x)]);
      const v=(caches[j]?.v||[]).concat([this.linear(self+".v_proj",x)]);cache.push({k,v});
      x=this.norm(b+".self_attn_layer_norm",this.attention(self,x,k,v,this.c.decoder_attention_heads),x);
      x=this.norm(b+".encoder_attn_layer_norm",this.attention(a,x,cross[j].k,cross[j].v,this.c.decoder_attention_heads),x);
      x=this.ff(b,x);
    }
    return {logits:this.mul(this.head,this.norm("model.decoder.layer_norm",x),this.logitsBias),cache};
  }
  // On tiny inputs a greedy pivot can emit the same phrase all the way
  // to the length cap. Suppress only the next identical continuation after
  // three complete back-to-back cycles, not a word recurring in prose.
  blockLoop(ids,logits){
    const n=ids.length;
    for(let width=1;width<=Math.min(12,n/3);width++){
      let i=n-width;
      while(i<n&&ids[i]===ids[i-width]&&ids[i]===ids[i-2*width])i++;
      if(i!==n)continue;
      const token=ids[n-width];
      if(!ids.slice(n-width).some(id=>/\p{L}/u.test(this.decoderTokens[id]||"")))continue;
      logits[token]=-Infinity;
    }
  }
  generate(ids,beamSize=4,allowRepetition=false){
    const eos=this.c.eos_token_id??0,pad=this.c.pad_token_id,first=this.c.decoder_start_token_id??pad;
    const cross=this.encode([...ids,eos]),limit=Math.min(this.c.max_position_embeddings||512,260,Math.max(24,ids.length*3+15));
    const penalty=this.c.length_penalty??1,finished=[];
    let beam=[{ids:[],id:first,score:0,cache:[]}];
    for(let pos=0;pos<limit&&beam.length;pos++){
      const candidates=[];
      for(const b of beam){
        const {logits,cache}=this.next(b.id,pos,b.cache,cross);
        logits[pad]=-Infinity;if(!pos)logits[eos]=-Infinity;
        if(!allowRepetition&&pos>=3)this.blockLoop(b.ids,logits);
        // A single beam compares tokens from the same parent. Softmax
        // cannot change the argmax; avoid an exp and a second pass over
        // the vocabulary for every token on the Quick path.
        if(beamSize===1){
          let id=-1;
          for(let i=0;i<logits.length;i++){
            if(Number.isFinite(logits[i])&&(id===-1||logits[i]>logits[id]))id=i;
          }
          if(id>=0)candidates.push({id,score:0,parent:b,cache});
          continue;
        }
        // Retain the global top 2×beam candidates without sorting a full 60k-token vocabulary.
        const top=[],capacity=2*beamSize;let max=-Infinity;
        for(let i=0;i<logits.length;i++){
          const value=logits[i];if(!Number.isFinite(value))continue;
          if(value>max)max=value;
          if(top.length===capacity&&value<=logits[top[top.length-1]])continue;
          let k=top.length;while(k&&logits[top[k-1]]<value)k--;
          top.splice(k,0,i);if(top.length>capacity)top.pop();
        }
        let sum=0;for(let i=0;i<logits.length;i++)sum+=Math.exp(logits[i]-max);
        const z=max+Math.log(sum);
        for(const id of top)candidates.push({id,score:b.score+logits[id]-z,parent:b,cache});
      }
      candidates.sort((a,b)=>b.score-a.score);
      const live=[];
      for(let rank=0;rank<candidates.length;rank++){
        const c=candidates[rank],length=pos+1;
        if(c.id===eos){
          if(rank<beamSize)finished.push({ids:c.parent.ids,score:c.score/Math.pow(length,penalty)});
        }else if(live.length<beamSize){
          live.push({ids:c.parent.ids.concat(c.id),id:c.id,score:c.score,cache:c.cache});
        }
        if(live.length===beamSize&&rank>=beamSize-1)break;
      }
      finished.sort((a,b)=>b.score-a.score);finished.length=Math.min(finished.length,beamSize);
      beam=live;
      if(finished.length===beamSize&&finished.at(-1).score>=(live[0]?.score??-Infinity)/Math.pow(pos+1,penalty))break;
    }
    if(!finished.length)for(const b of beam)finished.push({ids:b.ids,score:b.score/Math.pow(Math.max(1,b.ids.length),penalty)});
    const best=finished.sort((a,b)=>b.score-a.score)[0];
    let result="",bytes=[];
    const flush=()=>{if(bytes.length){result+=new TextDecoder().decode(Uint8Array.from(bytes));bytes=[];}};
    for(const i of best?.ids||[]){const t=this.decoderTokens[i]||"";if(/^<0x[0-9A-F]{2}>$/u.test(t)){bytes.push(parseInt(t.slice(3,5),16));}else{flush();result+=t;}}
    flush();return result.replace(/▁/g," ").replace(/<unk>/g,"�").trim();
  }
  translate(s,settings={}){
    const ids=this.encoder.encode(s);if(!ids.length)return s;
    const tag=targetTag(settings.pair,settings.target,this.vocab);
    const prefix=tag===null?[]:[tag],width=settings.quality==="quick"?1:4;
    const limit=width===1?120:200,parts=[];
    const repeating=/(\p{L}{1,18})(?:[^\p{L}\p{N}]{0,5}\1){2}/iu.test(s);
    for(let i=0;i<ids.length;i+=limit)parts.push(this.generate(prefix.concat(ids.slice(i,i+limit)),width,repeating));
    const result=parts.join(" ").trim();if(!result)throw Error("No translation was produced. Check the source language and retry.");return result;
  }
}

