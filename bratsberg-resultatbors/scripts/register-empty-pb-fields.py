#!/usr/bin/env python3
"""Restore exact empty-field evidence omitted by the original CSV import.

Does not create PB times or reinterpret filled fields. The user authorized
first/tied/improved recorded performances for events with an empty CSV field.
"""
from pathlib import Path
from collections import Counter
import csv
import json

PROJECT = Path(__file__).resolve().parents[1]
PATH = PROJECT / 'dist/data/athletes.json'
registry = json.loads(PATH.read_text())
with (PROJECT / 'docs/manual-pbs-2026-11-20.csv').open(newline='') as stream:
    reader = csv.DictReader(stream)
    rows = list(reader)
    columns = reader.fieldnames
changes = []
for athlete in registry['athletes']:
    for submission in athlete.get('manualPbSubmissions', []):
        assert submission['sourceFile'] == 'Bratsberg Friidrett - Dine PBs.csv'
        raw = rows[submission['sourceRow'] - 1]
        assert raw[columns[1]] == submission['submittedName']
        assert raw[columns[0]] == submission['submittedAtRaw']
        filled = {field['column']: field['rawValue'] for field in submission['fields']}
        assert filled == {column: raw[column] for column in columns[2:] if raw[column].strip()}
        empty = [{'column': column, 'rawValue': raw[column]} for column in columns[2:] if not raw[column].strip()]
        if 'emptyFields' in submission:
            assert submission['emptyFields'] == empty
        submission['emptyFields'] = empty
        changes.append({'athleteId': athlete['id'], 'name': athlete['name'], 'sourceRow': submission['sourceRow'],
                        'asOf': submission['asOf'], 'emptyFields': empty})
summary = {'csvSubmissions': len(changes), 'emptyFields': sum(len(c['emptyFields']) for c in changes),
           'emptyByColumn': dict(Counter(f['column'] for c in changes for f in c['emptyFields'])),
           'explicitNoTimeFields': [{'athleteId': a['id'], 'column': f['column'], 'rawValue': f['rawValue']}
              for a in registry['athletes'] for s in a.get('manualPbSubmissions', []) for f in s['fields'] if f['status'] == 'no-time-provided']}
assert summary['csvSubmissions'] == 44 and summary['emptyFields'] == 182
report = {'approvedAt': '2026-11-21', 'sourceVersion': 42,
          'rule': 'Når PB mangler for en øvelse, og utøveren har et dokumentert tomt CSV-felt for øvelsen, får første fullførte registrerte resultat PB. Senere resultater må tangere eller forbedre tidligere bestetid. Bekreftede referanser og uavklarte felt har forrang.',
          'summary': summary, 'submissions': changes}
PATH.write_text(json.dumps(registry, ensure_ascii=False, indent=2) + '\n')
(PROJECT / 'docs/csv-empty-pb-fields-2026-11-21.json').write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n')
print(json.dumps(summary, ensure_ascii=False, indent=2))
