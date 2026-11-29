import cv2, numpy as np
exec(open('seg.py').read().split("for t in ['dark','light']:")[0])
for t in ['dark','light']:
    im=cv2.imread(f'/mnt/user-data/uploads/{SRC[t]}-image.png'); H,W=im.shape[:2]
    fg=np.load(f'{t}_fg.npy')
    lab=cv2.cvtColor(im,cv2.COLOR_BGR2LAB).reshape(-1,3).astype(np.float32)
    poly=np.zeros((H,W),np.uint8); cv2.fillPoly(poly,[np.array(ISL[t],np.int32)],1)
    core=cv2.erode(poly,np.ones((25,25),np.uint8))
    bgpix=lab[(fg.ravel()==0)]; fgpix=lab[(core.ravel()==1)&(fg.ravel()==1)]
    crit=(cv2.TERM_CRITERIA_EPS+cv2.TERM_CRITERIA_MAX_ITER,20,1.0)
    rng=np.random.default_rng(0)
    _,_,cs=cv2.kmeans(bgpix[rng.choice(len(bgpix),60000)],8,None,crit,3,cv2.KMEANS_PP_CENTERS)
    _,_,cf=cv2.kmeans(fgpix[rng.choice(len(fgpix),60000)],12,None,crit,3,cv2.KMEANS_PP_CENTERS)
    ds=np.min(np.linalg.norm(lab[:,None,:]-cs[None],axis=2),1).reshape(H,W)
    df=np.min(np.linalg.norm(lab[:,None,:]-cf[None],axis=2),1).reshape(H,W)
    skyish=(ds<df*0.75)
    outer=(fg==1)&(core==0)
    fg2=fg.copy(); fg2[outer&skyish]=0
    # also handle sky inside poly near underside gaps (bright sky through holes)
    fg2=cv2.morphologyEx(fg2,cv2.MORPH_OPEN,np.ones((3,3),np.uint8))
    n,l,st,_=cv2.connectedComponentsWithStats(fg2); keep=np.zeros_like(fg2)
    for i in range(1,n):
        if st[i][4]>300: keep[l==i]=1
    np.save(f'{t}_fg2.npy',keep)
    v=im.copy(); v[keep==0]=(v[keep==0]*0.25).astype(np.uint8); cv2.imwrite(f'{t}_seg2.jpg',v)
