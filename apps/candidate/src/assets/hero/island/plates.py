import cv2, numpy as np
from PIL import Image
exec(open('seg.py').read().split("for t in ['dark','light']:")[0])
OUT='/home/claude/hero/demo/src/assets/hero/island'
import os; os.makedirs(OUT,exist_ok=True)
for t in ['dark','light']:
    im=cv2.imread(f'/mnt/user-data/uploads/{SRC[t]}-image.png'); H,W=im.shape[:2]
    fg=np.load(f'{t}_fg2.npy')
    # drop bright sky seen through the gaps under the island
    hsv=cv2.cvtColor(im,cv2.COLOR_BGR2HSV)
    poly=np.zeros((H,W),np.uint8); cv2.fillPoly(poly,[np.array(ISL[t],np.int32)],1)
    core=cv2.erode(poly,np.ones((25,25),np.uint8))
    low=np.zeros_like(fg); low[500:,:]=1
    if t=='light': skyish=(hsv[...,2]>200)&(hsv[...,1]<70)
    else: skyish=(hsv[...,0]>100)&(hsv[...,0]<135)&(hsv[...,1]>90)&(hsv[...,2]>70)
    fg[(low==1)&skyish&(core==0)]=0
    fg=cv2.morphologyEx(fg,cv2.MORPH_OPEN,np.ones((3,3),np.uint8))
    g=cv2.cvtColor(im,cv2.COLOR_BGR2GRAY)
    bh=cv2.morphologyEx(g,cv2.MORPH_BLACKHAT,cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(11,11)))
    wires=(bh>(10 if t=='light' else 8)).astype(np.uint8)
    roi=np.zeros_like(wires); roi[0:300,0:1000]=1
    wires&=roi
    n,l,st,_=cv2.connectedComponentsWithStats(wires)
    for i in range(1,n):
        w_,h_,ar=st[i][2],st[i][3],st[i][4]
        if max(w_,h_)>25 and (min(w_,h_)<=6 or ar<0.18*w_*h_): fg[l==i]=1
    for (x0,y0,x1,y1) in EXTRA[t][:2]:  # pole strips: anything darker than the sky
        sub=hsv[y0:y1,x0:x1]; dark=(sub[...,2]<(170 if t=='light' else 60)).astype(np.uint8)
        fg[y0:y1,x0:x1]|=dark
    if t=='dark':
        top=np.zeros_like(fg); top[:330,:]=1
        cl=(hsv[...,0]>95)&(hsv[...,0]<140)&(hsv[...,1]>40)&(hsv[...,2]>105)
        fg[(top==1)&cl&(core==0)]=0
    fg=cv2.dilate(fg,np.ones((2,2),np.uint8))
    a=cv2.GaussianBlur(fg.astype(np.float32),(5,5),0)
    rgba=np.dstack([im[...,::-1],(a*255).astype(np.uint8)])
    Image.fromarray(rgba,'RGBA').save(f'{OUT}/{t}-island.webp','WEBP',quality=86,method=6)
    # background plate: inpaint the island hole (half res, then paste)
    hole=cv2.dilate(fg,np.ones((15,15),np.uint8))
    sm=cv2.resize(im,(W//2,H//2),interpolation=cv2.INTER_AREA); hm=cv2.resize(hole,(W//2,H//2),interpolation=cv2.INTER_NEAREST)
    inp=cv2.inpaint(sm,hm,12,cv2.INPAINT_TELEA)
    up=cv2.resize(inp,(W,H),interpolation=cv2.INTER_CUBIC)
    up=cv2.GaussianBlur(up,(0,0),8).astype(np.float32)
    # add real cloud detail: high-pass texture tiled (mirrored) from the open-cloud region on the right,
    # weighted per row by how textured the original surroundings are in that row
    imf=im.astype(np.float32)
    hp=imf-cv2.GaussianBlur(imf,(0,0),7)
    if t=='light':
        yy,xx=np.mgrid[0:H,0:W]; hp[((xx-1990)**2+(yy-230)**2)<75**2]=0
    x0=1620; sw=W-x0
    xs=np.arange(W); m=xs%(2*sw); src_x=x0+np.where(m<sw,m,2*sw-1-m)
    tex=hp[:,src_x]
    ring=(cv2.dilate(hole,np.ones((61,61),np.uint8))>0)&(hole==0)
    e=np.abs(hp).mean(2)
    def rowmean(mask):
        num=(e*mask).sum(1); den=mask.sum(1)+1e-3; return num/den
    er=rowmean(ring.astype(np.float32)); es=np.abs(tex).mean(2).mean(1)+1e-3
    wgt=np.clip(er/es,0,1.2); wgt=cv2.GaussianBlur(wgt.reshape(-1,1),(1,0),sigmaX=0.1,sigmaY=25).ravel()
    up=np.clip(up+tex*wgt[:,None,None],0,255).astype(np.uint8)
    # thin parts of the hole (poles, wires, gaps): full-res Telea gives a seamless local fill
    big=cv2.morphologyEx(hole,cv2.MORPH_OPEN,np.ones((45,45),np.uint8))
    thin=(hole>0)&(big==0)
    extra=np.zeros_like(hole)
    bh2=cv2.morphologyEx(cv2.cvtColor(im,cv2.COLOR_BGR2GRAY),cv2.MORPH_BLACKHAT,cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(9,9)))
    extra[0:150,760:1000]=(bh2[0:150,760:1000]>5)
    extra=cv2.dilate(extra,np.ones((5,5),np.uint8))
    mask_full=((hole>0)|(extra>0)).astype(np.uint8)
    fine=cv2.inpaint(im,mask_full,6,cv2.INPAINT_TELEA)
    bg=im.copy(); bg[hole>0]=up[hole>0]
    toprow=np.zeros_like(hole); toprow[:215,:]=1
    sel=thin|((extra>0)&(hole==0))|((hole>0)&(toprow>0))
    bg[sel]=fine[sel]
    Image.fromarray(bg[...,::-1]).save(f'{OUT}/{t}-sky.webp','WEBP',quality=82,method=6)
    cv2.imwrite(f'{t}_bgcheck.jpg',bg)
    print(t,'done')
