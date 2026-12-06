#!/usr/bin/env python3
"""Apply the user's explicit Thea PB clarification without changing raw CSV/results."""
from pathlib import Path
from copy import deepcopy
import json

PROJECT = Path(__file__).resolve().parents[1]
PATH = PROJECT/'dist/data/athletes.json'
REPORT = 'thea-pb-user-clarification-2026-12-03.json'
TODAY = '2026-12-03'
registry=json.loads(PATH.read_text())
athlete=next(a for a in registry['athletes'] if a['id']=='thea-elise-andersen')
if athlete.get('personalBestUserClarification',{}).get('report')==REPORT:
    print('Thea clarification already applied; no changes.')
    raise SystemExit(0)
refs=athlete['personalBests']
track=next(pb for pb in refs if pb['type']=='track' and pb['distance']=='5000 m')
assert track['time']=='24:57.71'
assert not any(pb['type']=='road' and pb['distance']=='5 km' for pb in refs)
road=deepcopy(track)
road.update(type='road',distance='5 km',time='24:57',reportedTime='24:57.71',approvedAt=TODAY,
            source='Brukeren har uttrykkelig godkjent samme oppgitte tid for både 5 km gate og 5000 m bane. Gate rundes ned til hele sekunder.',
            classification={'status':'user-confirmed','checkedAt':TODAY,
                            'basis':'Uttrykkelig unntak for Thea: bruk 24:57.71 som referanse for både bane og gate; gate sammenlignes som 24:57.',
                            'appliesTo':['track:5000 m','road:5 km']})
road_index=len(refs)
refs.append(road)
submission=next(s for s in athlete['manualPbSubmissions'] if s['sourceRow']==60)
field5=next(f for f in submission['fields'] if f['column']=='5000m/5K gate personlig rekord')
field5['performances'].append({'time':'24:57','type':'road','distance':'5 km','status':'imported',
                              'personalBestIndex':road_index,'classification':road['classification'],'approvedAt':TODAY})
race=json.loads((PROJECT/'dist/data/races/trondheim-maraton-2026.json').read_text())
result=next(r for r in race['results'] if r['athleteId']==athlete['id'] and r['distance']=='10 km')
assert race['type']=='road' and result['time']=='52:05' and result['status']=='finished'
pb10=next(pb for pb in refs if pb['type']=='road' and pb['distance']=='10 km')
assert pb10['time']=='52:50'
correction={'approvedAt':TODAY,'previousTime':'52:50','time':'52:05','raceId':race['id'],
            'raceDate':race['date'],'sourceUrl':race['sourceUrl'],
            'basis':'Brukeren har godkjent eksisterende 10 km-resultat i arkivet som ny PB-referanse.'}
pb10.update(time='52:05',date=race['date'],raceId=race['id'],eventName=race['name'],sourceUrl=race['sourceUrl'],
            timeBasis=result.get('timeBasis','unspecified'),approvedAt=TODAY,
            evidenceKind='user-confirmed-archive-result',
            source='Brukerbekreftet PB fra resultatarkivet: Trondheim Maraton 2026, 10 km, 52:05.',
            userCorrection=correction,
            classification={'status':'user-confirmed','checkedAt':TODAY,'basis':'10 km gate fra eksisterende arkivresultat, godkjent som PB av brukeren.','sources':[race['sourceUrl']]})
field10=next(f for f in submission['fields'] if f['column']=='10000m/10K gate personlig rekord')
point=field10['performances'][0]
assert point['time']=='52:50'
point.update(resolvedTime='52:05',classification=pb10['classification'],userCorrection=correction)
athlete['personalBestUserClarification']={'approvedAt':TODAY,'report':REPORT,
    'policy':'24:57.71 gjelder uttrykkelig både 5000 m bane og 5 km gate (24:57). 52:05 fra Trondheim Maraton er bekreftet PB på 10 km gate.'}
report={'approvedAt':TODAY,'athleteId':athlete['id'],'name':athlete['name'],
        'fiveKilometres':{'track':'24:57.71','road':'24:57','rawCsv':'24:57,71','scope':'Kun Thea; ingen generell overføring mellom underlag.'},
        'tenKilometres':correction,'rawCsvPreserved':True,'raceResultsPreserved':True,
        'totalReferences':sum(len(a.get('personalBests',[])) for a in registry['athletes'])}
PATH.write_text(json.dumps(registry,ensure_ascii=False,indent=2)+'\n')
(PROJECT/'docs'/REPORT).write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n')
html_path=PROJECT/'Bratsberg-resultatbors.html';html=html_path.read_text()
marker='async function loadData(){const embedded=';start=html.index(marker)+len(marker)
embedded,length=json.JSONDecoder().raw_decode(html[start:])
embedded['athletes']=registry
html_path.write_text(html[:start]+json.dumps(embedded,ensure_ascii=False,separators=(',',':'))+html[start+length:])
print(json.dumps(report,ensure_ascii=False,indent=2))
