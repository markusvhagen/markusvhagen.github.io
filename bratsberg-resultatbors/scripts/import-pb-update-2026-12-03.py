#!/usr/bin/env python3
"""Reviewed, additive import of the December CSV. Safe to run repeatedly.

Original 44 submissions are validated and skipped, preserving all subsequent
user corrections. The mapping below is a reviewed migration, not a heuristic
for future imports. Source rows count data records (header excluded).
"""
from pathlib import Path
import csv
import json
import re
import unicodedata

PROJECT = Path(__file__).resolve().parents[1]
TODAY = '2026-12-03'
SOURCE = 'Bratsberg Friidrett - Dine PBs 2.csv'
LIBRARY_ID = 'libfile_fde3_f-44dcc00a248c8191bc0dc97f921541f8_6216c7925b388191ae76510d1395fadc'
PATH = PROJECT / 'dist/data/athletes.json'
REPORT = PROJECT / 'docs/manual-pb-update-2026-12-03.json'

def read_csv(path):
    with path.open(newline='') as stream:
        reader = csv.DictReader(stream)
        return reader.fieldnames, list(reader)

columns, rows = read_csv(PROJECT / 'docs/manual-pbs-2026-12-03.csv')
old_columns, old_rows = read_csv(PROJECT / 'docs/manual-pbs-2026-11-20.csv')
assert columns == old_columns and len(old_rows) == 44 and len(rows) == 60
assert rows[:44] == old_rows, 'Existing CSV answers changed; review before importing.'
registry = json.loads(PATH.read_text())
athletes = registry['athletes']
already = [s for a in athletes for s in a.get('manualPbSubmissions', []) if s.get('sourceLibraryFileId') == LIBRARY_ID]
if already:
    assert len(already) == 16 and {s['sourceRow'] for s in already} == set(range(45, 61)), 'Partial import requires review.'
    print('All 16 December submissions already imported; no changes.')
    raise SystemExit(0)

def canonical(value):
    value = value.lower().replace('ø', 'o').replace('æ', 'ae')
    value = unicodedata.normalize('NFKD', value)
    return re.sub(r'[^a-z0-9]+', '-', ''.join(c for c in value if not unicodedata.combining(c))).strip('-')

def classification(status, basis, sources=()):
    return dict(status=status, checkedAt=TODAY, basis=basis, sources=list(sources))

NFIF3 = 'https://www.minfriidrettsstatistikk.info/php/LandsStatistikk.php?outdoor=Y&showclass=11&showclub=0&showevent=13&showseason=0'
NFIF5 = 'https://www.minfriidrettsstatistikk.info/php/LandsStatistikk.php?outdoor=Y&showclass=11&showclub=0&showevent=14&showseason=0'
NFIF10 = 'https://www.minfriidrettsstatistikk.info/php/LandsStatistikk.php?outdoor=Y&showclass=31&showclub=0&showevent=0&showseason=2025'
BOROMILA = 'https://data.opentrack.run/sr-latn/x/2025/NOR/boromila/'
THEA5000 = 'https://norway.opentrack.run/nb/x/2025/NOR/kmlangst25/event/T3/'
track_exceptions = {
    (58,5): ('5000 m bane, NM veteraner i Stjørdal 21.06.2024; nøyaktig treff 15:45.82 i NFIF.', NFIF5),
    (58,6): ('10000 m bane, KM Langdistanse Trondheim 12.05.2025. NFIF har 32:34.35; manuell 32:34 beholdes.', NFIF10),
    (53,6): ('10000 m bane, Børømila på Trondheim stadion 01.10.2025. Offisiell tid 36:51.72; manuell 36:52 beholdes.', BOROMILA),
    (60,5): ('5000 m bane, KM Langdistanse Trondheim 12.05.2025. Eksakt treff 24:57.71 for Thea Elise Andersen, Bratsberg, startnummer 145.', THEA5000),
}
track_sources = {
    46: ('3000 m i Ranheimshallen, Nidaros Vinterkarusell 02.02.2025; samme tid 11:53.0.', ['https://live.eqtiming.com/75054']),
    50: ('3000 m for alle, Trondheim 04.05.2021. NFIF har 9:13.98; CSV-tiden 9:13 beholdes med manuell forrang.', [NFIF3]),
    51: ('3000 m for alle i flomlys, Trondheim 12.09.2024. NFIF har 10:23.73; CSV-tiden 10:23 beholdes med manuell forrang.', [NFIF3]),
    53: ('Tolket som bane i lys av tidligere CSV-avklaring og deltakelse i Nidaros innendørs. Eksakt tid er ikke kildeverifisert.', ['https://www.strindheimil.no/friidrett/trondersk-vinterkarusell/']),
    54: ('Delvis oppdatering av tidligere brukerbekreftet 3000 m bane; øvrige tider beholdes.', []),
    55: ('3000 m innendørs, Trøndersk vinterkarusell 14.01.2020; samme tid 11:22.0.', ['https://live.eqtiming.com/50156']),
    58: ('Bislett 3000, baneløp 16.04.2026; samme tid 9:09.7.', ['https://live.eqtiming.com/81186']),
}
# Reviewed time strings, preserving track fractions. The raw CSV is kept intact.
# Keys are column indices: 4=3000/3K, 5=5000/5K, 6=10000/10K, 7=HM, 8=marathon.
TIMES = {
45:{4:'10:08',5:'17:41',6:'36:28',7:'1:19:31'},
46:{4:'11:53',5:'20:41',6:'43:38'},
47:{5:'21:54',6:'44:01',7:'1:42:27',8:'3:28:36'},
48:{5:'17:49',6:'36:34',7:'1:19:44',8:'2:53:51'},
49:{5:'18:16',6:'37:30',7:'1:20:38'},
50:{4:'9:13',5:'16:05',6:'32:29',7:'1:12:28',8:'2:31:59'},
51:{4:'10:23',5:'17:54',6:'36:48',7:'1:22:54',8:'2:53:07'},
52:{5:'21:32',6:'44:23',7:'1:38:52'},
53:{4:'10:06',5:'17:43',6:'36:52'},
54:{4:'10:32'},
55:{4:'11:22',5:'19:02',6:'39:54',7:'1:29:04',8:'3:14:25'},
56:{4:'10:30.9',5:'17:57',6:'37:53',7:'1:22:24',8:'5:12:19'},
57:{4:'10:30.9',5:'17:57',6:'37:53',7:'1:22:24',8:'5:12:19'},
58:{4:'9:09.7',5:'15:45.82',6:'32:34',7:'1:11:59',8:'2:34:11'},
59:{6:'39:46'},
60:{5:'24:57.71',6:'52:50',7:'1:50:00'},
}
OTHER = {
47:[dict(discipline='ultra',eventName='Hell løpsfestival 6-timers',durationHours=6,distanceKm=54.68),
    dict(discipline='ultra',eventName='Hell backyard ultra',rounds=12,distanceKm=80.47)],
51:[dict(discipline='triathlon',eventName='Ironman',time='10:11:54'),
    dict(discipline='triathlon',eventName='Ironman 70.3',time='4:44:47')],
52:[dict(discipline='ultra',eventName='Muruvik Backyard Ultra',distanceKm=100,year=2022)],
}

def provenance(row_number, column):
    row = rows[row_number-1]
    return dict(sourceFile=SOURCE, sourceLibraryFileId=LIBRARY_ID, sourceRow=row_number,
                sourceColumn=column, rawValue=row[column], asOf=row[columns[0]][:10].replace('/', '-'), importedAt=TODAY)

def standard(row_number, col_index, time):
    row = rows[row_number-1]
    raw = row[columns[col_index]].lower()
    typ = 'track' if col_index == 4 or (row_number,col_index) in track_exceptions else 'road'
    dist = {4:'3000 m',5:'5000 m' if typ=='track' else '5 km',6:'10000 m' if typ=='track' else '10 km',7:'Halvmaraton',8:'Maraton'}[col_index]
    if 'gate' in raw or 'bane' in raw:
        cl = classification('athlete-explicit', 'Underlaget er uttrykkelig oppgitt i CSV-feltet.')
    elif (row_number,col_index) in track_exceptions:
        basis,url = track_exceptions[(row_number,col_index)]
        cl = classification('source-supported', basis, [url])
    elif typ == 'track':
        basis, sources = track_sources[row_number]
        cl = classification('context-inferred' if row_number==53 else 'source-supported', basis, sources)
    elif col_index in (7,8):
        cl = classification('dedicated-column', 'Eget CSV-felt for halvmaraton eller maraton gate.')
    elif row_number == 48:
        cl = classification('named-road-event', 'Navngitt gateløp i CSV-feltet.')
    else:
        cl = classification('context-inferred', 'Enkel 5/10-km-tid tolket som gate etter tidligere brukerpresisering; ikke kopiert til bane.')
    pb = dict(type=typ, distance=dist, time=time, date=None,
              source='PB oppgitt av utøveren i den oppdaterte CSV-en.',
              evidenceKind='athlete-submitted-personal-best', userApproved=True,
              classification=cl, **provenance(row_number, columns[col_index]))
    if row_number == 48:
        pb.update(eventName={5:'Fannremsløpet',6:'Trønder-Østløpet',7:'Revetal halvmaraton',8:'Amsterdam maraton'}[col_index],
                  eventYear={5:2025,6:2024,7:2026,8:2022}[col_index])
    return pb

def trail(row_number, col_index, time, course_id, event):
    return dict(type='trail', distance=event, eventName=event, courseId=course_id, time=time, date=None,
                source='Løypespesifikk PB oppgitt av utøveren i CSV-en.',
                evidenceKind='athlete-submitted-personal-best', userApproved=True,
                classification=classification('named-course', 'Egen PB-klasse for denne navngitte løypa; ingen gate-/baneoverføring.'),
                **provenance(row_number, columns[col_index]))

summary_rows = []
new_athletes = []
added = []
reused = []
other_records = []
pending = []
for row_number in range(45,61):
    row = rows[row_number-1]
    submitted_name = row[columns[1]]
    name_key = canonical(submitted_name)
    matches = [a for a in athletes if any(canonical(n)==name_key for n in [a['name'],*a.get('aliases',[])])]
    assert len(matches) <= 1, ('Ambiguous athlete', submitted_name)
    if not matches:
        assert row_number in (53,55), ('Unexpected new athlete', submitted_name)
        athlete = dict(id=name_key,name=submitted_name.strip(),aliases=[],photo=None,personalBests=[])
        athletes.append(athlete)
        new_athletes.append(dict(id=athlete['id'],name=athlete['name']))
    else:
        athlete = matches[0]
    submission = dict(sourceFile=SOURCE,sourceLibraryFileId=LIBRARY_ID,sourceVersion='0',sourceRow=row_number,
                      submittedAtRaw=row[columns[0]],asOf=row[columns[0]][:10].replace('/','-'),
                      importedAt=TODAY,submittedName=submitted_name,fields=[],emptyFields=[])
    blank_fields = [dict(column=c,rawValue=row[c]) for c in columns[2:] if not row[c].strip()]
    if row_number==54:
        submission.update(submissionMode='partial',omittedFields=blank_fields,
                          note='Enkeltrettelse av 3000 m; tomme felter erstatter ikke tidligere innsendte svar.')
    else:
        submission['emptyFields']=blank_fields
    field_map = {}
    for col_index in range(2,len(columns)):
        column = columns[col_index]
        if not row[column].strip(): continue
        field = dict(column=column,rawValue=row[column],performances=[])
        submission['fields'].append(field)
        field_map[col_index]=field
    candidates=[]
    for col_index,time in TIMES[row_number].items():
        pb = (trail(row_number,col_index,time,'oppdal-fjellmaraton','Oppdal Fjellmaraton')
              if row_number in (56,57) and col_index==8 else standard(row_number,col_index,time))
        candidates.append((col_index,pb))
    if row_number in (56,57):
        candidates.extend([(9,trail(row_number,9,'38:22','fjellseterlopet','Fjellseterløpet')),
                           (9,trail(row_number,9,'27:32','forbordsfjellet-opp','Forbordsfjellet Opp'))])
    if row_number==59:
        candidates.append((9,trail(row_number,9,'5:40:59','oppdal-fjellmaraton','Oppdal Fjellmaraton')))
    for col_index,pb in candidates:
        refs=athlete.setdefault('personalBests',[])
        key=lambda x:(x.get('type'),x.get('distance'),x.get('courseId'),x.get('time'))
        existing=next((i for i,x in enumerate(refs) if not x.get('sourceProvider') and key(x)==key(pb)),None)
        status='existing-reference' if existing is not None else 'imported'
        index=existing if existing is not None else len(refs)
        if existing is None: refs.append(pb)
        point=dict(time=pb['time'],type=pb['type'],distance=pb['distance'],status=status,
                   personalBestIndex=index,classification=pb['classification'])
        if 'courseId' in pb: point['courseId']=pb['courseId']
        field_map[col_index]['performances'].append(point)
        field_map[col_index]['status']='imported-or-confirmed'
        audit=dict(athleteId=athlete['id'],name=athlete['name'],sourceRow=row_number,sourceColumn=columns[col_index],
                   personalBestIndex=index,type=pb['type'],distance=pb['distance'],time=pb['time'],
                   classification=pb['classification'],**({'courseId':pb['courseId']} if 'courseId' in pb else {}))
        (reused if existing is not None else added).append(audit)
    for extra in OTHER.get(row_number,[]):
        metric=dict(**extra,**provenance(row_number,columns[9]),evidenceKind='athlete-submitted-achievement',userApproved=True,
                    note='Lagret separat; brukes ikke som tidsreferanse for ordinære løps-PB-er.')
        idx=len(athlete.setdefault('otherPersonalBests',[]))
        athlete['otherPersonalBests'].append(metric)
        field_map[9].setdefault('otherPersonalBestIndices',[]).append(idx)
        field_map[9]['status']='recorded-other-discipline'
        other_records.append(dict(athleteId=athlete['id'],name=athlete['name'],**metric))
    assert all('status' in f for f in submission['fields']), ('Unprocessed field',row_number)
    athlete.setdefault('manualPbSubmissions',[]).append(submission)
    summary_rows.append(dict(sourceRow=row_number,athleteId=athlete['id'],name=athlete['name'],
                             submissionMode=submission.get('submissionMode','full'),emptyFields=len(submission['emptyFields'])))

report=dict(importedAt=TODAY,sourceFile=SOURCE,sourceLibraryFileId=LIBRARY_ID,previousCodeVersion=43,
            summary=dict(totalCsvRows=60,unchangedRowsSkipped=44,newSubmissions=16,distinctAthletes=15,newAthletes=len(new_athletes),
                         addedReferences=len(added),existingReferenceMatches=len(reused),otherAchievements=len(other_records),
                         pendingFields=len(pending),totalAthletes=len(athletes),totalReferences=sum(len(a.get('personalBests',[])) for a in athletes)),
            newAthletes=new_athletes,submissions=summary_rows,addedReferences=added,existingReferences=reused,
            otherAchievements=other_records,pendingFields=pending,
            discrepancies=[
                dict(athleteId='knut-odegaard',distance='3000 m',csvTime='9:13',externalTime='9:13.98',sourceUrl=NFIF3,action='CSV beholdt; desimalavvik rapportert.'),
                dict(athleteId='rolf-solheimdal-johansen',distance='3000 m',csvTime='10:23',externalTime='10:23.73',sourceUrl=NFIF3,action='CSV beholdt; desimalavvik rapportert.'),
                dict(athleteId='nikolai-aarre-maehlum',distance='10000 m',csvTime='32:34',externalTime='32:34.35',sourceUrl=NFIF10,action='CSV beholdt; desimalavvik rapportert.'),
                dict(athleteId='arne-inge-hangerhagen',distance='10000 m',csvTime='36:52',externalTime='36:51.72',sourceUrl=BOROMILA,action='CSV beholdt; desimalavvik rapportert.'),
                dict(athleteId='thea-elise-andersen',distance='10 km',csvTime='52:50',archivedTime='52:05',raceId='trondheim-maraton-2026',action='CSV beholdt; raskere registrert resultat kvalifiserer etter gjeldende PB-regel.'),
            ])
PATH.write_text(json.dumps(registry,ensure_ascii=False,indent=2)+'\n')
REPORT.write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n')
index_path=PROJECT/'dist/data/index.json'
index=json.loads(index_path.read_text());index['updatedAt']=TODAY
index_path.write_text(json.dumps(index,ensure_ascii=False,indent=2)+'\n')
html_path=PROJECT/'Bratsberg-resultatbors.html'
html=html_path.read_text(); marker='async function loadData(){const embedded='
start=html.index(marker)+len(marker);embedded,length=json.JSONDecoder().raw_decode(html[start:])
embedded['athletes']=registry;embedded['updatedAt']=TODAY
html_path.write_text(html[:start]+json.dumps(embedded,ensure_ascii=False,separators=(',',':'))+html[start+length:])
print(json.dumps(report['summary'],ensure_ascii=False,indent=2))
