# 从 portraits/tutu.png 拆出 身体 / 上臂 / 前臂 三层
from PIL import Image, ImageDraw, ImageFilter
import numpy as np
def build(path):
    src=Image.open(path).convert('RGBA')
    W,H=src.size
    def C(p): return [(x/6+225,y/6+180) for x,y in p]
    S=4
    def mask(poly):
        m=Image.new('L',(W*S,H*S),0); ImageDraw.Draw(m).polygon([(x*S,y*S) for x,y in poly],fill=255)
        return m.resize((W,H),Image.BOX)
    sleeve=C([(152,470),(190,408),(240,370),(290,325),(385,283),(402,300),(470,520),(590,735),(575,790),(430,840),(180,915),(165,880),(178,800),(148,660),(145,560)])
    armpoly=C([(255,870),(440,815),(450,980),(510,1240),(575,1680),(610,1760),(740,1840),(735,1960),(640,2050),(480,2050),(443,1950),(440,1740),(300,1290),(262,960)])
    def cut(m):
        a=np.array(src).copy(); a[...,3]=(a[...,3].astype(float)*np.array(m)/255).astype(np.uint8); return a
    ms=np.array(mask(sleeve)).astype(int); ma=np.array(mask(armpoly)).astype(int)
    yy,xx=np.mgrid[0:H,0:W]
    ELB=397
    arm=cut(Image.fromarray(np.clip(ma,0,255).astype(np.uint8)))
    up=arm.copy(); up[...,3]=np.where(yy>ELB+8,0,up[...,3])
    sl=cut(Image.fromarray(ms.astype(np.uint8)))
    upper=Image.fromarray(up); upper.alpha_composite(Image.fromarray(sl))
    fo=arm.copy(); fo[...,3]=np.where(yy<ELB-8,0,fo[...,3]); fore=Image.fromarray(fo)
    # 前臂边上会带进一点裙子：从边界往里灌，碰到深色描边就停
    f=np.array(fore); lum=f[...,:3].astype(int).sum(2)/3
    seed=[(y,x) for y in range(ELB+4,H) for x in range(1,W-1) if f[y,x,3]>0 and (f[y,x-1,3]==0 or f[y,x+1,3]==0 or f[min(y+1,H-1),x,3]==0)]
    seen=set(); 
    while seed:
        y,x=seed.pop()
        if (y,x) in seen or not(ELB+4<=y<H and 0<=x<W) or f[y,x,3]==0 or lum[y,x]<175 or f[y,x,0]>f[y,x,2]+14.0 and lum[y,x]>200: continue
        seen.add((y,x)); seed+=[(y+1,x),(y-1,x),(y,x+1),(y,x-1)]
    for y,x in seen: f[y,x,3]=0
    fore=Image.fromarray(f)
    # 身体：挖掉手臂，再补
    b=np.array(src).copy(); gone=(np.maximum(ms,ma)>10)
    b[gone,3]=0
    body=Image.fromarray(b)
    d=ImageDraw.Draw(body)
    # 躯干侧边补回：衣身到 x≈250（crop 150,480 → 150,900）
    fill=(223,222,238,255); line=(88,78,140,255)
    side=C([(120,420),(200,395),(175,520),(168,640),(150,760),(128,860),(100,860),(100,500)])
    layer=Image.new('RGBA',(W,H),(0,0,0,0)); ld=ImageDraw.Draw(layer)
    ld.polygon(side,fill=fill); ld.line(C([(215,385),(180,520),(170,640),(150,760),(128,860)]),fill=line,width=2)
    layer.alpha_composite(body); body=layer
    # 裙子右侧：手臂盖住的地方，用从左侧相邻列外推的颜色补
    a=np.array(body); 
    edge=C([(100,965),(300,1240),(420,1500),(520,1760),(640,1990),(740,2160)])
    ex=np.array([p[0] for p in edge]); ey=np.array([p[1] for p in edge])
    for y in range(int(ey[0]),int(ey[-1])):
        xe=np.interp(y,ey,ex)
        row=np.where(a[y,:,3]>200)[0]; row=row[row<xe]
        if len(row)==0: continue
        for x in range(int(xe)-60,int(xe)+1):
            if gone[y,x] and x<=xe:
                k=x-1
                sx=max(0,x-22-(x%5)); 
                while sx>0 and (gone[y,sx] or a[y,sx,3]<200): sx-=1
                a[y,x]=src.getpixel((sx,y))
        x=int(round(xe)); 
        if gone[y,min(x,W-1)]: a[y,min(x,W-1)]=(96,90,140,255); a[y,max(x-1,0)]=(96,90,140,255)
    body=Image.fromarray(a)
    return body, upper, fore
