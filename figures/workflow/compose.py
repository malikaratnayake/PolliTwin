"""Compose the workflow figure (paper Fig. 2) from real prototype screenshots; no pixel/value edits.
Crops, labels and layout are in inches. Run verify_data.py before composition.
"""
import sys,json
from pathlib import Path
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
from matplotlib.patches import ConnectionPatch
from PIL import Image
HERE=Path(__file__).resolve().parent
sys.path.insert(0,str(HERE.parent))
import figstyle as S
M=json.loads((HERE/'selection.json').read_text())
W=7
def counts(label):
    r=M[label]
    return f"{r['n_visit_events']} visits · {r['n_bee_tracks']} bee track{'s' if r['n_bee_tracks'] != 1 else ''} · {r['n_flowers_detected']} flowers"
def environment(label):
    r=M[label]
    return f"{r['temp_c_mean']:.1f} °C · {r['rh_pct_mean']:.0f}% RH  |  {r['traversal_id'].split('_')[-1]}"
CROPS={
 'A':(1000,420,3800,2725),
 'B':(1400,0,4200,2100),
 'C':(1300,260,3300,1820),
 'D':(1400,0,4200,2100),
}
def txt(fig,x,y,s,size=7,weight='normal',color=S.INK,**kw):
    fig.text(x/W,y/fig.get_figheight(),s,fontsize=size,fontweight=weight,color=color,va='baseline',**kw)
def shot(fig,name,crop,x,y,w,h):
    im=Image.open(HERE/'screenshots'/f'{name}.png').crop(crop)
    # Center crop to the layout's aspect ratio, without stretching any geometry.
    iw,ih=im.size; target=w/h
    if iw/ih>target:
        d=(iw-ih*target)/2;im=im.crop((int(d),0,int(iw-d),ih))
    else:
        d=(ih-iw/target)/2;im=im.crop((0,int(d),iw,int(ih-d)))
    ax=fig.add_axes([x/W,y/fig.get_figheight(),w/W,h/fig.get_figheight()])
    ax.imshow(im);ax.set_xticks([]);ax.set_yticks([])
    for sp in ax.spines.values():sp.set_color('#cbcfc9');sp.set_linewidth(.45)
    return ax

def workflow():
    fig=plt.figure(figsize=(7,2.2),facecolor='white')
    widths=[1.64,1.83,1.58,1.80];gap=.05
    titles=['A — WHERE','B — WHAT','C — EVIDENCE','D — PERSISTENCE']
    subs=['Station 30 · traversal T05','Station 30 · 13:10:48','Same clip · frame 480','Station 30 · 13:19:53']
    names=['fig2_a_where','fig2_b_what','fig2_c_evidence','fig2_d_persistence']
    foot=[['Locate recorded visits','Tunnel B · 30 July 2025'],[counts('main'),environment('main')],['2D detail · 16.0 s into clip','Flowers / track / visit zones'],[counts('later'),environment('later')]]
    x=0
    for i,(w,name,key) in enumerate(zip(widths,names,'ABCD')):
        txt(fig,x,2.08,titles[i],8,'bold')
        txt(fig,x,1.89,subs[i],6.7,color=S.INK2)
        shot(fig,name,CROPS[key],x,.46,w,1.35)
        txt(fig,x,.29,foot[i][0],6.5,'bold' if i in (1,3) else 'normal')
        if i == 2:
            for dx,label,col in [(0,'● Flowers',S.C_FLOWER),(.56,'― Track',S.C_BEE),(1.04,'○ Visits',S.C_VISIT)]:
                txt(fig,x+dx,.11,label,6.2,color=col)
        else:
            txt(fig,x,.11,foot[i][1],6.5,color=S.INK2)
        x+=w+gap
    S.save_all(fig,'fig_workflow')
    plt.close(fig)

if __name__=='__main__':
    workflow()
    (HERE/'layout.json').write_text(json.dumps({'width_inches':7,'workflow_height_inches':2.2,'crops_px':CROPS,'crop_policy':'Center crop to axes aspect; no stretching','output_dpi':600},indent=2))
