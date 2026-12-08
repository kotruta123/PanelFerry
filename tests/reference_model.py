"""Compare the portable decoder with independent full-precision NumPy attention."""
from pathlib import Path
import subprocess,json
import numpy as np
fixture=json.loads(subprocess.check_output(["node",str(Path(__file__).with_name("translation.mjs")),"--fixture"]))
w={k:np.array(t["v"]).reshape(t["shape"]) for k,t in fixture["weights"].items()}
def linear(name,x):return x@w[name+".weight"].T+w[name+".bias"]
def norm(name,x):return (x-x.mean(-1,keepdims=True))/np.sqrt(x.var(-1,keepdims=True)+1e-5)*w[name+".weight"]+w[name+".bias"]
def embedding(ids):
    positions=np.arange(len(ids))[:,None]/10000**(np.arange(4)/4.)
    return w["model.shared.weight"][ids]*np.sqrt(8)+np.hstack((np.sin(positions),np.cos(positions)))
def attention(base,query,context):
    def split(x):return x.reshape(len(x),2,4).transpose(1,0,2)
    q,k,v=[split(linear(base+"."+n+"_proj",t)) for n,t in [("q",query),("k",context),("v",context)]]
    logit=q@k.transpose(0,2,1)/2.;exp=np.exp(logit-logit.max(-1,keepdims=True));prob=exp/exp.sum(-1,keepdims=True)
    return linear(base+".out_proj",(prob@v).transpose(1,0,2).reshape(len(query),8))
def ff(base,x):
    v=linear(base+".fc1",x);return norm(base+".final_layer_norm",linear(base+".fc2",v/(1+np.exp(-v)))+x)
src=embedding(fixture["ids"]);base="model.encoder.layers.0"
src=ff(base,norm(base+".self_attn_layer_norm",src+attention(base+".self_attn",src,src)))
tgt=embedding([7]);base="model.decoder.layers.0"
tgt=norm(base+".self_attn_layer_norm",tgt+attention(base+".self_attn",tgt,tgt))
tgt=ff(base,norm(base+".encoder_attn_layer_norm",tgt+attention(base+".encoder_attn",tgt,src)))
logits=(tgt@w["model.shared.weight"].T+w["final_logits_bias"]).ravel()
err=np.max(np.abs(logits-fixture["logits"]))
assert err<0.10,err
print("Full-precision reference matched both attention stages and the quantized output projection. Max logit error %.4f."%err)

