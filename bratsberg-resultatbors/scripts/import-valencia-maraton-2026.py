#!/usr/bin/env python3
"""Import the user's December 6 Valencia update; leave pending runners without results."""
from pathlib import Path
import json

P=Path(__file__).resolve().parents[1]
DATE='2026-12-06'
RACE_ID='valencia-maraton-2026'
RACE_PATH=P/'dist/data/races'/f'{RACE_ID}.json'
REPORT='valencia-maraton-import-2026-12-06.json'
if RACE_PATH.exists():
    assert (P/'docs'/REPORT).exists(), 'Existing race needs review before import.'
    print('Valencia update already imported; no changes.')
    raise SystemExit(0)
registry_path=P/'dist/data/athletes.json'
registry=json.loads(registry_path.read_text())
by_id={a['id']:a for a in registry['athletes']}
upcoming=json.loads((P/'dist/data/upcoming.json').read_text())
calendar=next(x for x in upcoming if x['id']==RACE_ID)
assert calendar['date']==DATE

# IDs were reviewed against the existing register. Preserve submitted spellings.
ENTRIES=[
('morten-alsos','Morten Alsos','M','2:52:15',False),
('thomas-kjetland','Thomas Kjetland','M','2:30:44',True),
('stine-helena-bang-svendsen','Stine H Bang Svendsen','K','3:11:11',None),
('alf-bjornar-bertnum','Alf Bjørnar Berntum','M','2:33:57',True),
('espen-roistad','Espen Røistad','M','2:34:03',None),
('ola-rossvoll','Ola Rossvoll','M','2:30:09',None),
('knut-odegaard','Knut Ødegaard','M',None,None),
('rolf-solheimdal-johansen','Rolf Johansen','M','2:52:38',True),
('nikolai-aarre-maehlum','Nikolai Aarre Mæhlum','M','2:30:09',None),
('tor-magne-volden','Tor Magne Volden','M','2:55:48',True),
('ane-gangas-bromset','Ane Gangås Bromset','K','3:34:06',None),
('julie-selboe','Julie Selboe','K','4:13:38',True),
]
assert 'morten-alsos' not in by_id
morten={'id':'morten-alsos','name':'Morten Alsos','aliases':[],'photo':None,'personalBests':[]}
registry['athletes'].append(morten);by_id[morten['id']]=morten
added_refs=[]
for distance,time,event,year in [('Maraton','2:44:14','Frankfurt maraton',2025),
                                ('Halvmaraton','1:16:53','Berlin halvmaraton',2023),
                                ('10 km','35:25','Rekordmila',2023),
                                ('5 km','16:53','Moanfemmeren',2025)]:
    pb={'type':'road','distance':distance,'time':time,'date':None,'asOf':DATE,
        'eventName':event,'eventYear':year,'source':'PB oppgitt av brukeren sammen med Valencia-resultatene 06.12.2026.',
        'evidenceKind':'user-confirmed-personal-best','userApproved':True,'approvedAt':DATE,'importedAt':DATE,
        'sourceReport':REPORT,'classification':{'status':'user-confirmed','basis':'Navngitt gateløp oppgitt av brukeren.'}}
    morten['personalBests'].append(pb);added_refs.append({'athleteId':morten['id'],**pb})
# Only add a new threshold where an explicitly confirmed PB has no existing one.
# Existing references and recorded history already verify the other improvements.
for aid,time in [('alf-bjornar-bertnum','2:33:57'),('julie-selboe','4:13:38')]:
    athlete=by_id[aid]
    assert not any(pb['type']=='road' and pb['distance']=='Maraton' for pb in athlete.get('personalBests',[]))
    pb={'type':'road','distance':'Maraton','time':time,'date':DATE,'raceId':RACE_ID,'eventName':'Valencia Maraton',
        'timeBasis':'unspecified','source':'Brukeren har uttrykkelig bekreftet denne Valencia-tiden som PB.',
        'evidenceKind':'user-confirmed-personal-best','userApproved':True,'approvedAt':DATE,'importedAt':DATE,'sourceReport':REPORT}
    athlete.setdefault('personalBests',[]).append(pb);added_refs.append({'athleteId':aid,**pb})
for alias in ['Stine H Bang Svendsen','Stine Helena Svendsen']:
    aliases=by_id['stine-helena-bang-svendsen'].setdefault('aliases',[])
    if alias not in aliases:aliases.append(alias)
aliases=by_id['alf-bjornar-bertnum'].setdefault('aliases',[])
if 'Alf Bjørnar Berntum' not in aliases:aliases.append('Alf Bjørnar Berntum')
results=[]
for aid,submitted_name,gender,time,pb_claim in ENTRIES:
    assert aid in by_id
    result={'athleteId':aid,'sourceName':submitted_name,'gender':gender,'distance':'Maraton',
            'time':time,'timeBasis':'unspecified','status':'finished' if time else 'DNF',
            'position':None,'positionGender':None,'positionGenderVerified':False,
            'sourceType':'user-submitted','reportedAt':DATE}
    if pb_claim is not None:result['userReportedPersonalBest']=pb_claim
    if aid=='ane-gangas-bromset':result['personalBestNote']='Brukeren oppga at PB-status er ukjent; ingen referanse eller CSV finnes.'
    results.append(result)
pending=[{'athleteId':'elisabeth-stubberud','name':'Elisabeth Stubberud','status':'awaiting-result'},
         {'athleteId':'anette-leistad','name':'Anette Leistad','status':'awaiting-result'}]
race={'id':RACE_ID,'name':'Valencia Maraton','date':DATE,'location':calendar['location'],'type':'road','distances':['Maraton'],
      'timeBasis':'unspecified','source':{'provider':'Manuell innmelding','type':'user-submitted-results','reportedAt':DATE,
         'timeBasis':'unspecified','completeness':'partial','organizerUrl':calendar.get('sourceUrl'),
         'displayNote':'Foreløpige klubbresultater. Flere tider kommer.'},
      'results':results,'pendingResults':pending}
report={'importedAt':DATE,'previousCodeVersion':45,'raceId':RACE_ID,
        'summary':{'finished':11,'dnf':1,'pending':2,'newAthletes':1,'addedReferences':len(added_refs)},
        'submittedResults':[{'athleteId':aid,'sourceName':name,'time':time,'status':'finished' if time else 'DNF',
                             'userConfirmedPB':claim} for aid,name,gender,time,claim in ENTRIES],
        'pendingResults':pending,'addedPersonalBests':added_refs,
        'identityDecisions':[
          'Stine H Bang Svendsen / Stine Helena Svendsen koblet til Stine Helena Bang Svendsen.',
          'Alf Bjørnar Berntum koblet til eksisterende Alf Bjørnar Bertnum; innsendt skrivemåte bevart som alias.',
          'Rolf Johansen koblet til CSV-/PB-profilen Rolf Solheimdal Johansen. Ingen andre Rolf-profiler slått sammen.',
          'Julie Selboe beholdt som eksisterende terminlisteprofil; mulig dublett Julie Maaø Selboe er fortsatt uavklart.'
        ],
        'pbPolicy':'Tidligere referanser beholdes der de finnes; historikken gir PB for tangering/forbedring. Nye referanser opprettes bare for Mortens uttrykkelig oppgitte perser og Alf/Julies bekreftede PB-er uten eksisterende terskel.',
        'calendarPolicy':'Valencia står hele 06.12 og skjules automatisk 07.12 kl. 00:00 Europe/Oslo. Kildedata bevares.'}
RACE_PATH.write_text(json.dumps(race,ensure_ascii=False,indent=2)+'\n')
registry_path.write_text(json.dumps(registry,ensure_ascii=False,indent=2)+'\n')
index_path=P/'dist/data/index.json';index=json.loads(index_path.read_text())
index['updatedAt']=DATE;index['races'].insert(0,'data/races/'+RACE_PATH.name)
index_path.write_text(json.dumps(index,ensure_ascii=False,indent=2)+'\n')
(P/'docs'/REPORT).write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n')
html_path=P/'Bratsberg-resultatbors.html';html=html_path.read_text();marker='async function loadData(){const embedded='
start=html.index(marker)+len(marker);embedded,length=json.JSONDecoder().raw_decode(html[start:])
embedded['athletes']=registry;embedded['races'].insert(0,race);embedded['updatedAt']=DATE
html_path.write_text(html[:start]+json.dumps(embedded,ensure_ascii=False,separators=(',',':'))+html[start+length:])
print(json.dumps(report['summary'],ensure_ascii=False))
