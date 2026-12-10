#!/usr/bin/env python3
"""Build a dated road-marathon snapshot from saved Kondis HTML, without editing PBs.

Usage: python3 scripts/import-marathon-top.py women.html men.html
Only the first/main table is eligible; supplementary course lists are excluded.
"""
import argparse
import hashlib
import json
import re
import unicodedata
from datetime import date
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MONTHS = {name: i + 1 for i, name in enumerate(
    ['jan', 'feb', 'mar', 'apr', 'mai', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'des'])}


class Tables(HTMLParser):
    def __init__(self):
        super().__init__()
        self.tables, self.table, self.row, self.cell = [], None, None, None

    def handle_starttag(self, tag, attrs):
        if tag == 'table':
            self.table = []
        elif tag == 'tr' and self.table is not None:
            self.row = []
        elif tag in ('td', 'th') and self.row is not None:
            self.cell = []

    def handle_data(self, data):
        if self.cell is not None:
            self.cell.append(data)

    def handle_endtag(self, tag):
        if tag in ('td', 'th') and self.cell is not None:
            self.row.append(' '.join(''.join(self.cell).split()))
            self.cell = None
        elif tag == 'tr' and self.row is not None:
            self.table.append(self.row)
            self.row = None
        elif tag == 'table' and self.table is not None:
            self.tables.append(self.table)
            self.table = None


def normalized(name):
    text = name.lower().replace('æ', 'ae').replace('ø', 'o').replace('å', 'a')
    text = unicodedata.normalize('NFKD', text).encode('ascii', 'ignore').decode()
    return re.sub(r'[^a-z0-9]', '', text)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('women', type=Path)
    parser.add_argument('men', type=Path)
    parser.add_argument('--checked-at', default='2026-12-10')
    args = parser.parse_args()
    registry = json.loads((ROOT / 'dist/data/athletes.json').read_text())
    overrides_path = ROOT / 'docs/marathon-identity-overrides.json'
    overrides = json.loads(overrides_path.read_text()) if overrides_path.exists() else []
    profiles = {}
    for athlete in registry['athletes']:
        for name in [athlete['name'], *athlete.get('aliases', [])]:
            profiles.setdefault(normalized(name), {})[athlete['id']] = athlete

    output = {'schemaVersion': 1, 'year': 2026, 'checkedAt': args.checked_at,
              'limitPerGender': 100, 'scope': 'road-marathon',
              'sources': [], 'entries': [], 'identityIssues': [], 'excludedRows': []}
    for gender, slug, article, path in [
        ('K', 'kvinner', '1547450', args.women),
        ('M', 'menn', '1547444', args.men),
    ]:
        raw = path.read_bytes()
        html = raw.decode('utf-8')
        modified = re.search(r'property="article:modified_time" content="([^"]+)"', html)
        if not modified:
            raise ValueError('Missing source update date: ' + str(path))
        parsed = Tables()
        parsed.feed(html)
        if not parsed.tables:
            raise ValueError('Missing main statistics table: ' + str(path))
        entries, seen, previous_seconds = [], set(), 0
        for cells in parsed.tables[0]:
            if len(cells) != 5 or not cells[0].isdigit():
                raise ValueError('Unexpected statistics row: ' + repr(cells))
            source_rank, source_name, source_time, location, day_month = cells
            reason = ('foreign-citizenship' if '(*)' in source_name else
                      'indoor-track-or-split' if re.search(r'\([^)]*[ipb][^)]*\)', location) else None)
            if reason:
                output['excludedRows'].append({'gender': gender, 'sourceRank': int(source_rank),
                                               'sourceName': source_name, 'reason': reason})
                continue
            identity = re.fullmatch(r'(.+?)(?:\s+-(\d{2}|\?))?', source_name)
            name, year = identity.groups()
            birth_year = None if year in (None, '?') else int(year) + (2000 if int(year) <= 26 else 1900)
            key = normalized(name)
            if key in seen:
                raise ValueError('Repeated athlete in season-best table: ' + name)
            seen.add(key)
            if not re.fullmatch(r'\d\.\d{2}\.\d{2}', source_time):
                raise ValueError('Unrecognized finish time: ' + source_time)
            h, m, s = map(int, source_time.split('.'))
            if m >= 60 or s >= 60:
                raise ValueError('Invalid finish time: ' + source_time)
            seconds = h * 3600 + m * 60 + s
            if seconds < previous_seconds:
                raise ValueError('Source table is not ordered by time')
            rank = entries[-1]['rank'] if entries and seconds == previous_seconds else len(entries) + 1
            previous_seconds = seconds
            day, month = day_month.split('.')
            performed = date(2026, MONTHS[month], int(day)).isoformat()
            entry = {'rank': rank, 'sourceRank': int(source_rank), 'name': name,
                     'birthYear': birth_year, 'gender': gender, 'time': f'{h}:{m:02d}:{s:02d}',
                     'eventName': location, 'date': performed, 'sourceId': 'kondis-' + slug}
            matches = list(profiles.get(key, {}).values())
            if len(matches) == 1:
                athlete = matches[0]
                if birth_year and athlete.get('birthYear') and birth_year != athlete['birthYear']:
                    reviewed = next((item for item in overrides if item['sourceName'] == name
                        and item['athleteId'] == athlete['id'] and item['sourceTime'] == entry['time']
                        and item['sourceDate'] == entry['date']), None)
                    issue = {'name': name, 'time': entry['time'],
                        'sourceBirthYear': birth_year, 'registryBirthYear': athlete['birthYear'],
                        'candidateAthleteId': athlete['id'], 'status': 'unresolved'}
                    if reviewed:
                        entry.update({'athleteId': athlete['id'], 'club': 'Bratsberg',
                            'clubMatch': 'reviewed-name-and-matching-pb', 'birthYear': None,
                            'sourceBirthYear': birth_year})
                        issue['status'] = 'identity-linked-birth-year-unresolved'
                        issue['reviewedAt'] = reviewed['reviewedAt']
                    output['identityIssues'].append(issue)
                else:
                    entry.update({'athleteId': athlete['id'], 'club': 'Bratsberg',
                                  'clubMatch': 'exact-name-or-registered-alias'})
            elif matches:
                raise ValueError('Ambiguous registry match: ' + name)
            entries.append(entry)
            if len(entries) == 100:
                break
        if len(entries) != 100:
            raise ValueError(f'Expected 100 {gender} entries; got {len(entries)}')
        output['entries'].extend(entries)
        output['sources'].append({'id': 'kondis-' + slug, 'gender': gender, 'name': 'Kondis',
            'url': f'https://www.kondis.no/statistikk/de-beste-2026-maraton-{slug}/{article}',
            'updatedAt': modified.group(1)[:10], 'checkedAt': args.checked_at,
            'includesValencia': any(e['date'] == '2026-12-06' and 'Valencia' in e['eventName'] for e in entries),
            'inputSha256': hashlib.sha256(raw).hexdigest()})
    path = ROOT / 'dist/data/marathon-top.json'
    path.write_text(json.dumps(output, ensure_ascii=False, indent=2) + '\n')
    index_path = ROOT / 'dist/data/index.json'
    index = json.loads(index_path.read_text())
    index.update({'marathonTop': 'data/marathon-top.json', 'updatedAt': args.checked_at})
    index_path.write_text(json.dumps(index, ensure_ascii=False, indent=2) + '\n')
    standalone = ROOT / 'Bratsberg-resultatbors.html'
    html = standalone.read_text()
    marker = 'async function loadData(){const embedded='
    start = html.index(marker) + len(marker)
    embedded, length = json.JSONDecoder().raw_decode(html[start:])
    embedded.update({'marathonTop': output, 'updatedAt': args.checked_at})
    standalone.write_text(html[:start] + json.dumps(embedded, ensure_ascii=False, separators=(',', ':')) + html[start + length:])
    print(json.dumps({'entries': len(output['entries']),
        'bratsberg': {g: sum(e.get('club') == 'Bratsberg' for e in output['entries'] if e['gender'] == g) for g in ('K', 'M')},
        'identityIssues': output['identityIssues']}, ensure_ascii=False))


if __name__ == '__main__':
    main()
