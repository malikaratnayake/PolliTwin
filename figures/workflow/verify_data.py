"""Verify displayed observations and image-plane geometry against published tables."""
import json, sys, hashlib
from pathlib import Path
import numpy as np
import pandas as pd
HERE=Path(__file__).resolve().parent
sys.path[:0]=[str(HERE.parent),str(HERE.parents[1]/'pipeline')]
import figstyle as S
from make_fig1 import selection_check, load_observation
from agricam_io import load_microclimate, load_monitoring_points, assign_readings_to_clips
from export_prototype_data import thin, thin_frames

def verify():
    selection=selection_check(S.DEFAULT_DATASET)
    proto=json.loads((HERE.parents[1]/'app/data/observations_B_2025-07-30.json').read_text())
    # Verify all overview glyph counts and station positions, not just the selected clip.
    fv=pd.read_csv(S.DEFAULT_DATASET/'tables/flower_visits.csv').groupby('video_id').visit_count.sum()
    locations=pd.read_csv(S.DEFAULT_DATASET/'tables/video_locations.csv').set_index('video_id')
    integrated=pd.read_csv(S.DATA_OUT/'pollination_observations.csv').set_index('obs_id')
    for o in proto['observations']:
        assert o['nVisits']==int(fv.get(o['id'],0))
        assert o['x']==round(float(locations.loc[o['id'],'distance_from_end_m']),1)
        assert o['station']==int(integrated.loc[o['id'],'station'])
    for st in proto['stations']:
        positions=[o['x'] for o in proto['observations'] if o['station']==st['station']]
        assert positions and all(x==st['x'] for x in positions)
    mc=load_microclimate(S.DEFAULT_DATASET)
    mc['video_id']=assign_readings_to_clips(mc,load_monitoring_points(S.DEFAULT_DATASET))
    for label in ('main','later'):
        oid=selection[label]['obs_id']
        r,ev,fd,it=load_observation(S.DEFAULT_DATASET,oid)
        p=next(o for o in proto['observations'] if o['id']==oid)
        env=mc[mc.video_id==oid]
        assert len(env)==3
        assert abs(env.Temperature.mean()-r.temp_c_mean)<.00051
        assert abs(env.Humidity.mean()-r.rh_pct_mean)<.00051
        assert p['T']==round(r.temp_c_mean,1) and p['RH']==round(r.rh_pct_mean)
        f=fd.sort_values('flower_num')
        assert p['flowers']==[[int(a.cx),int(a.cy),int(a.radius)] for a in f.itertuples()]
        fi={int(n):i for i,n in enumerate(f.flower_num)}
        assert len(p['tracks'])==it.track_id.nunique()
        for (tid,g),track in zip(it.groupby('track_id'),p['tracks']):
            g=g.dropna(subset=['sx','sy'])
            assert track['p']==thin(g[['sx','sy']].to_numpy(float))
            assert track['f']==thin_frames(g.nframe.to_numpy())
            events=ev[ev.track_id==tid].sort_values('frame_start')
            assert len(events)==len(track['visits'])
            for v,q in zip(events.itertuples(),track['visits']):
                assert [q['f0'],q['f1'],q['flower']]==[v.frame_start,v.frame_end,fi[int(v.flower_num)]]
                seg=g[(g.nframe>=v.frame_start)&(g.nframe<=v.frame_end)][['sx','sy']].to_numpy(float)
                assert q['p']==thin(seg)
        selection[label]['source_interpolated_frames']=int(r.bee_frames_interpolated)
        selection[label]['source_microclimate_readings']=env[['Date','Time','Temperature','Humidity']].to_dict('records')
    selection['capture']={}
    for file in sorted((HERE/'screenshots').glob('*.json')):
        side=json.loads(file.read_text())
        expected=selection['later' if file.stem=='fig2_d_persistence' else 'main']
        assert side['state']['selected']==30 and side['selected']['obs']==expected['obs_id']
        assert side['traversal']['id']==expected['traversal_id']
        assert side['state']['layer']=='visits'
        assert not side['state']['replaying']
        if file.stem=='fig2_c_evidence': assert side['state']['frame']==480
        selection['capture'][file.stem]=side
    selection['history_policy']='Capture server omits traversal-history columns after selected traversal; original files unchanged.'
    selection['evidence_frame']=480
    selection['evidence_seconds']=16
    selection['source_hashes']={}
    root=HERE.parents[1]
    sources=[(f'AGRICAM_Dataset-1/tables/{n}',S.DEFAULT_DATASET/'tables'/n) for n in ['flower_detections.csv','insect_tracks.csv','monitoring_points.csv','video_locations.csv']]
    sources+=[('AGRICAM_Dataset-1/source/microclimate/Row_B_microclimate.csv',S.DEFAULT_DATASET/'source/microclimate/Row_B_microclimate.csv'),
              ('app/data/observations_B_2025-07-30.json',root/'app/data/observations_B_2025-07-30.json')]
    for name,path in sources:   # repository-relative names: no machine-specific paths in the record
        selection['source_hashes'][name]=hashlib.sha256(path.read_bytes()).hexdigest()
    (HERE/'selection.json').write_text(json.dumps(selection,indent=2))
    print('PASS: counts, source sensor means, all exported flower/track/visit coordinates and screenshot identities')
    return selection
if __name__=='__main__': verify()
