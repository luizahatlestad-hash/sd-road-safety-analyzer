"""
export_for_web.py

Builds docs/safety_data.json for the website from the same classes in
traffic_models.py, so the website and the Python tool always agree.

Run with:  python export_for_web.py
"""
import os
os.chdir(os.path.dirname(os.path.abspath(__file__)))
import json,csv,collections
from traffic_models import SafetyAnalyzer,CollisionRecord
a=SafetyAnalyzer();a.open_file_and_add_dict('SWITRS Collisions Records 2014-2023.csv',last_year=2022);a.load_population('2020 Census Population by Age Sex Ethnicity.csv')
# extra fields from the CSV for the map only (coordinates)
xy={}
with open('SWITRS Collisions Records 2014-2023.csv',encoding='utf-8') as f:
    for r in csv.DictReader(f):
        if r['COLLISION_SEVERITY'] in('Fatal','Injury (Severe)'):
            try: xy[r['SANDAG_CASE_ID']]=(round(float(r['LATITUDE_sandag']),5),round(float(r['LONGITUDE_sandag']),5))
            except: pass
U=('pedestrians','bicyclists','motorcyclists','occupants')
cells=collections.defaultdict(lambda:[0]*9)   # key: scope|year|loc -> crashes, epdo, ksi_crashes, ksi_people, killed, ped, bike, mc, fatal_crashes
causes=collections.defaultdict(lambda:[0,0]); roads=collections.defaultdict(float); pts=[]
for r in a.collision_records.values():
    for sc in ('all','local'):
        if sc=='local' and r.road_type!='Local road': continue
        c=cells[(sc,r.year,r.location)];c[0]+=1;c[1]+=r.weight
        if r.is_ksi: c[2]+=1;c[3]+=r.killed+r.severe_injured
        if r.severity=='Fatal': c[4]+=r.number_killed;c[5]+=r.ped_killed;c[6]+=r.bicyclist_killed;c[7]+=r.motorcyclist_killed;c[8]+=1
        k=causes[(sc,r.year,r.location,r.cause)];k[0]+=1;k[1]+=r.is_ksi
        roads[(sc,r.location,r.primary_road)]+=r.weight
    if r.is_ksi and r.case_ID in xy: pts.append([*xy[r.case_ID],r.year,1 if r.severity=='Fatal' else 0,1 if r.road_type=='Local road' else 0,r.location])
locs=sorted({k[2] for k in cells});L={n:i for i,n in enumerate(locs)}
CA=sorted({k[3] for k in causes});C={n:i for i,n in enumerate(CA)}
out=dict(years=[2014,2022],locations=locs,population={k:v for k,v in a.population.items()},causes=CA,
 cells={sc:[[y,L[l],c[0],round(c[1],2),*c[2:]] for (s,y,l),c in sorted(cells.items()) if s==sc] for sc in('all','local')},
 causeCells={sc:[[y,L[l],C[ca],v[0],v[1]] for (s,y,l,ca),v in sorted(causes.items()) if s==sc] for sc in('all','local')},
 roads={sc:{l:[[rd,round(v,1)] for rd,v in sorted(((rd,v) for (s,ll,rd),v in roads.items() if s==sc and ll==l),key=lambda t:-t[1])[:40]] for l in locs} for sc in('all','local')},
 ksiPoints=[[p[0],p[1],p[2],p[3],p[4],L[p[5]]] for p in pts],
 crashCosts=CollisionRecord.CRASH_COSTS)
json.dump(out,open(os.path.join('docs','safety_data.json'),'w'),separators=(',',':'))
print('Saved docs/safety_data.json:',len(locs),len(CA),len(out['ksiPoints']),sum(1 for r in a.collision_records.values() if r.is_ksi),[l for l in locs if l not in a.population])
