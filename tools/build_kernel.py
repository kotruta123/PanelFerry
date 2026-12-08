"""Build the small integer dot-product kernel. No external compiler is required."""
from pathlib import Path
import struct

def u(n):
    out=bytearray()
    while n >= 128:
        out.append(128 | (n & 127))
        n >>= 7
    return bytes(out)+bytes([n])

def signed(n):
    out=bytearray()
    while True:
        b=n&127;n>>=7
        if (n==0 and not b&64) or (n==-1 and b&64):
            return bytes(out)+bytes([b])
        out.append(b|128)

def section(tag, body): return bytes([tag])+u(len(body))+body
def name(s): return u(len(s))+s.encode()
def get(i): return b'\x20'+u(i)
def set_(i): return b'\x21'+u(i)
def const(i): return b'\x41'+signed(i)
def simd(op,args=b''): return b'\xfd'+u(op)+args
def inc(i,n):return get(i)+const(n)+b'\x6a'+set_(i)

def module(vector):
    # Parameters: rows, columns, weights, input, output. Locals: column, row, sum, accumulator.
    typ=section(1,b'\x01\x60\x05'+b'\x7f'*5+b'\x00')
    funcs=section(3,b'\x01\x00')
    mem=section(5,b'\x01\x00\x01')
    exp=section(7,b'\x02'+name("memory")+b'\x02\x00'+name("dot")+b'\x00\x00')
    locals_=b'\x02\x03\x7f\x01\x7b' if vector else b'\x01\x03\x7f'
    body=locals_+b'\x02\x40\x03\x40'+get(6)+get(0)+b'\x4f\x0d\x01'
    body+=const(0)+set_(5)+const(0)+set_(7)
    if vector: body+=simd(12,bytes(16))+set_(8)
    body+=b'\x03\x40'
    if vector:
        body+=get(8)+get(2)+get(5)+b'\x6a'+simd(1,b'\x00\x00')
        body+=get(3)+get(5)+b'\x6a'+simd(1,b'\x00\x00')+simd(186)+simd(174)+set_(8)
    else:
        body+=get(7)+get(2)+get(5)+b'\x6a\x2c\x00\x00'+get(3)+get(5)+b'\x6a\x2c\x00\x00\x6c\x6a'+set_(7)
    body+=inc(5,8 if vector else 1)+get(5)+get(1)+b'\x49\x0d\x00\x0b'
    body+=get(4)
    if vector: body+=b''.join(get(8)+simd(27,bytes([i]))+(b'\x6a' if i else b'') for i in range(4))
    else: body+=get(7)
    body+=b'\x36\x02\x00'+get(2)+get(1)+b'\x6a'+set_(2)+inc(4,4)+inc(6,1)+b'\x0c\x00\x0b\x0b\x0b'
    return b'\x00asm\x01\x00\x00\x00'+typ+funcs+mem+exp+section(10,b'\x01'+u(len(body))+body)

for suffix,vector in [('simd',True),('scalar',False)]:
    Path(__file__).resolve().parents[1].joinpath('reader','dot-'+suffix+'.wasm').write_bytes(module(vector))
