import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {selectMarathonEntries,renderMarathonRows} from '../dist/marathon-top.js';
import {renderRaceWinners} from '../dist/race-extras.js';
import {prepareResultsData} from '../dist/data.js';

const read=async file=>JSON.parse(await readFile(new URL('../dist/'+file,import.meta.url),'utf8'));
const index=await read('data/index.json');
const snapshot=await read(index.marathonTop);
const seconds=time=>time.split(':').reduce((total,n)=>total*60+Number(n),0);

test('the snapshot contains 100 unique eligible season bests per gender, in competition-rank order',()=>{
  assert.equal(snapshot.year,2026);
  assert.equal(snapshot.scope,'road-marathon');
  for(const gender of ['K','M']){
    const entries=selectMarathonEntries(snapshot,{gender});
    assert.equal(entries.length,100);
    assert.equal(new Set(entries.map(row=>row.name)).size,100);
    entries.forEach((row,i)=>{
      assert.match(row.time,/^\d:\d{2}:\d{2}$/);
      assert.match(row.date,/^2026-\d{2}-\d{2}$/);
      assert.doesNotMatch(row.name,/\(\*\)/);
      assert.doesNotMatch(row.eventName,/\([^)]*[ipb][^)]*\)/);
      if(i) assert.ok(seconds(row.time)>=seconds(entries[i-1].time));
      assert.equal(row.rank,i&&row.time===entries[i-1].time?entries[i-1].rank:i+1);
      assert.ok(snapshot.sources.some(source=>source.id===row.sourceId&&source.gender===gender));
    });
  }
  assert.equal(selectMarathonEntries(snapshot)[0].time,'2:27:13');
  assert.equal(selectMarathonEntries(snapshot).at(-1).name,'Melinda Frigstad');
  assert.equal(selectMarathonEntries(snapshot,{gender:'M'}).at(-1).name,'Eirik Emil Andresen');
});

test('the source date is distinct from the check date, with Valencia explicitly still missing',()=>{
  assert.equal(snapshot.checkedAt,'2026-12-10');
  for(const source of snapshot.sources){
    assert.equal(source.updatedAt,'2026-11-20');
    assert.equal(source.includesValencia,false);
    assert.match(source.url,/^https:\/\/www\.kondis\.no\/statistikk\//);
  }
});

test('club filtering keeps national ranks and finds only resolved Bratsberg identities',()=>{
  const before=JSON.stringify(snapshot);
  const women=selectMarathonEntries(snapshot,{onlyBratsberg:true});
  assert.equal(women.length,7);
  assert.deepEqual(women.map(row=>row.rank),[1,3,5,6,19,32,55]);
  assert.equal(selectMarathonEntries(snapshot,{gender:'M',onlyBratsberg:true}).length,4);
  assert.ok(women.every(row=>row.athleteId));
  const morten=snapshot.entries.find(row=>row.name==='Morten Schei');
  assert.equal(morten.club,'Bratsberg');
  assert.equal(morten.clubMatch,'reviewed-name-and-matching-pb');
  assert.equal(morten.birthYear,null,'Do not display a disputed birth year');
  assert.equal(morten.sourceBirthYear,2000);
  assert.equal(snapshot.identityIssues[0].candidateAthleteId,'morten-schei');
  assert.equal(JSON.stringify(snapshot),before);
});

test('search combines name, venue and club, tolerates Norwegian accents and handles zero matches',()=>{
  assert.equal(selectMarathonEntries(snapshot,{query:'  ELINE   BJORG  '})[0].name,'Eline Megård Bjørgvik');
  assert.equal(selectMarathonEntries(snapshot,{query:'bratsberg Hamburg'})[0].name,'Vibeke Jensen');
  assert.equal(selectMarathonEntries(snapshot,{query:'2:41:33'})[0].name,'Eira Rapp');
  assert.equal(selectMarathonEntries(snapshot,{query:'not-a-runner'}).length,0);
  assert.equal(selectMarathonEntries(snapshot,{gender:'M',query:'Sofie'}).length,0);
});

test('table rows escape source text and identify the club without relying only on colour',()=>{
  const html=renderMarathonRows([{rank:1,name:'<img src=x onerror=alert(1)>',time:'2:10:00',
    club:'Bratsberg',birthYear:1990,eventName:'A & B',date:'2026-12-06'}]);
  assert.ok(html.includes('class="marathon-club-row"'));
  assert.ok(html.includes('marathon-club-label">Bratsberg'));
  assert.ok(html.includes('&lt;img'));
  assert.ok(html.includes('A &amp; B'));
  assert.ok(!html.includes('<img'));
});

test('Valencia shows verified overall winners independently from the club finishers',async()=>{
  const race=await read('data/races/valencia-maraton-2026.json');
  assert.equal(race.results.length,13);
  assert.equal(race.winners[0].men.name,'Tesfaye Deriba');
  assert.equal(race.winners[0].men.time,'2:03:11');
  assert.equal(race.winners[0].women.name,'Agnes Ngetich');
  assert.equal(race.winners[0].women.time,'2:15:31');
  const html=renderRaceWinners(race);
  for(const name of ['Tesfaye Deriba','Agnes Ngetich','2:03:11','2:15:31'])assert.ok(html.includes(name));
});

test('national ranking data never becomes a race or changes a PB decision',async()=>{
  const [athletes,records,...races]=await Promise.all([read(index.athletes),read(index.records),...index.races.map(read)]);
  const without=prepareResultsData({athletes,records,races});
  const withRanking=prepareResultsData({athletes,records,races,marathonTop:snapshot});
  assert.deepEqual(withRanking.races,without.races);
  assert.deepEqual(withRanking.personalBestIssues,[]);
});

test('the standalone snapshot, module and navigation stay in sync with the modular site',async()=>{
  const [html,module,app,portal,home]=await Promise.all([
    readFile(new URL('../Bratsberg-resultatbors.html',import.meta.url),'utf8'),
    readFile(new URL('../dist/marathon-top.js',import.meta.url),'utf8'),
    readFile(new URL('../dist/app.js',import.meta.url),'utf8'),
    readFile(new URL('../dist/resultater.html',import.meta.url),'utf8'),
    readFile(new URL('../dist/index.html',import.meta.url),'utf8')
  ]);
  assert.ok(html.includes(module.replace(/^import .*\n/gm,'').replace(/\bexport /g,'')));
  const marker='async function loadData(){const embedded=';
  const tail=html.slice(html.indexOf(marker)+marker.length);
  const embedded=JSON.parse(tail.slice(0,tail.indexOf(';return prepareResultsData(embedded);')));
  assert.deepEqual(embedded.marathonTop,snapshot);
  assert.deepEqual(embedded.races.find(r=>r.id==='valencia-maraton-2026'),await read('data/races/valencia-maraton-2026.json'));
  for(const source of [html,app]) assert.ok(source.includes("document.querySelector('#marathon-panel').hidden=tab!=='maratontoppen'"));
  for(const source of [html,portal]) assert.ok(source.includes('data-tab="maratontoppen"'));
  assert.ok(home.includes('href="resultater.html#maratontoppen"'));
});
