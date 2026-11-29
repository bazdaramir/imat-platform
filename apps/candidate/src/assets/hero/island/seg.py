import cv2, numpy as np
SRC={'dark':'fa7198d3','light':'4b8c5530'}
ISL={'dark':[(150,400),(210,330),(460,270),(700,230),(1020,245),(1330,300),(1620,440),(1600,520),(1480,620),(1250,710),(1050,748),(790,748),(590,705),(410,640),(260,565),(160,500)],
     'light':[(140,390),(200,330),(450,270),(680,225),(1000,240),(1300,300),(1560,430),(1550,500),(1450,600),(1200,700),(1000,748),(770,748),(570,700),(390,635),(240,560),(150,480)]}
EXTRA={'dark':[(225,50,310,360),(722,0,822,370),(805,60,1035,270),(450,180,685,380),(1350,265,1530,395),(1190,295,1485,415)],
       'light':[(220,65,295,350),(705,0,805,360),(790,60,985,255),(445,175,670,370),(1330,260,1495,385),(1170,290,1445,415)]}
for t in ['dark','light']:
    im=cv2.imread(f'/mnt/user-data/uploads/{SRC[t]}-image.png'); H,W=im.shape[:2]
    m=np.full((H,W),cv2.GC_BGD,np.uint8)
    poly=np.array(ISL[t],np.int32)
    big=np.zeros((H,W),np.uint8); cv2.fillPoly(big,[poly],1)
    for (x0,y0,x1,y1) in EXTRA[t]: big[y0:y1,x0:x1]=1
    bigd=cv2.dilate(big,np.ones((61,61),np.uint8))
    m[bigd>0]=cv2.GC_PR_BGD
    m[big>0]=cv2.GC_PR_FGD
    core=cv2.erode(big,np.ones((71,71),np.uint8))
    m[core>0]=cv2.GC_FGD
    bgd=np.zeros((1,65),np.float64); fgd=np.zeros((1,65),np.float64)
    cv2.grabCut(im,m,None,bgd,fgd,6,cv2.GC_INIT_WITH_MASK)
    fg=np.where((m==cv2.GC_FGD)|(m==cv2.GC_PR_FGD),1,0).astype(np.uint8)
    # wires: dark thin lines in the sky (left part)
    g=cv2.cvtColor(im,cv2.COLOR_BGR2GRAY)
    bh=cv2.morphologyEx(g,cv2.MORPH_BLACKHAT,cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(9,9)))
    wires=(bh>(18 if t=='dark' else 28)).astype(np.uint8)
    roi=np.zeros_like(wires); roi[0:240,0:960]=1
    wires&=roi
    n,lab,st,_=cv2.connectedComponentsWithStats(wires)
    for i in range(1,n):
        if st[i][2]>60: fg[lab==i]=1
    fg=cv2.morphologyEx(fg,cv2.MORPH_CLOSE,np.ones((5,5),np.uint8))
    n,lab,st,_=cv2.connectedComponentsWithStats(fg)
    keep=np.zeros_like(fg)
    for i in range(1,n):
        if st[i][4]>400: keep[lab==i]=1
    np.save(f'{t}_fg.npy',keep)
    v=im.copy(); v[keep==0]=(v[keep==0]*0.25).astype(np.uint8)
    cv2.imwrite(f'{t}_seg.jpg',v)
    print(t,'fg frac',keep.mean())
