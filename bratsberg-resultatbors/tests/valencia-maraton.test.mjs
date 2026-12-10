import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {derivePerformanceHistory,isFinishedResult} from '../dist/performance-history.js';
import {prepareResultsData} from '../dist/data.js';
import {selectUpcomingEvents} from '../dist/calendar.js';

const read=async path=>JSON.parse(await readFile(new URL('../dist/'+path,import.meta.url),'utf8'));
const index=await read('data/index.json');
const [registry,records,upcoming,...races]=await Promise.all([
  read(index.athletes),read(index.records),read(index.upcoming),...index.races.map(read)
]);
const raceId='valencia-maraton-2026';
const sourceRace=races.find(race=>race.id===raceId);
const prepared=prepareResultsData({athletes:registry,records,upcoming,races});
const race=prepared.races.find(race=>race.id===raceId);
const athlete=id=>registry.athletes.find(row=>row.id===id);
const result=id=>race.results.find(row=>row.athleteId===id);
const suppliedTimes={
  'morten-alsos':'2:52:15',
  'morten-schei':'2:29:23',
  'thomas-kjetland':'2:30:44',
  'stine-helena-bang-svendsen':'3:11:11',
  'alf-bjornar-bertnum':'2:33:57',
  'espen-roistad':'2:34:03',
  'ola-rossvoll':'2:30:09',
  'rolf-solheimdal-johansen':'2:52:38',
  'nikolai-aarre-maehlum':'2:30:09',
  'tor-magne-volden':'2:55:48',
  'ane-gangas-bromset':'3:34:06',
  'julie-selboe':'4:13:38'
};
const pbAthletes=[
  'morten-schei','thomas-kjetland','stine-helena-bang-svendsen','alf-bjornar-bertnum',
  'ola-rossvoll','rolf-solheimdal-johansen','nikolai-aarre-maehlum',
  'tor-magne-volden','julie-selboe'
];

test('Valencia preserves all twelve verified finish times and one DNF without inventing pending results',()=>{
  assert.ok(sourceRace);
  assert.equal(sourceRace.date,'2026-12-06');
  assert.equal(sourceRace.type,'road');
  assert.equal(sourceRace.results.length,13);
  assert.equal(sourceRace.results.filter(isFinishedResult).length,12);
  assert.equal(race.results.length,12);
  assert.equal(new Set(sourceRace.results.map(row=>row.athleteId)).size,13);
  for(const [id,time] of Object.entries(suppliedTimes)){
    assert.equal(result(id)?.time,time,id);
    assert.equal(result(id)?.distance,'Maraton',id);
  }
  const dnf=sourceRace.results.find(row=>row.athleteId==='knut-odegaard');
  assert.equal(String(dnf.status).toUpperCase(),'DNF');
  assert.equal(isFinishedResult(dnf),false);
  assert.equal(result('knut-odegaard'),undefined);
  for(const id of ['elisabeth-stubberud','anette-leistad']){
    assert.equal(sourceRace.results.some(row=>row.athleteId===id),false,id);
  }
});

test('Valencia assigns exactly nine supported PBs and no unsupported PB to Morten Alsos, Espen or Ane',()=>{
  assert.deepEqual(prepared.personalBestIssues,[]);
  const marked=race.results.filter(row=>row.performanceHistory.isPersonalBest).map(row=>row.athleteId).sort();
  assert.deepEqual(marked,[...pbAthletes].sort());
  assert.equal(result('morten-alsos').performanceHistory.manualBaseline,'2:44:14');
  assert.equal(result('morten-schei').performanceHistory.manualBaseline,'2:34:27');
  for(const id of ['espen-roistad','ane-gangas-bromset']){
    assert.equal(result(id).performanceHistory.hasManualBaseline,false,id);
    assert.equal(result(id).performanceHistory.csvEmptyField,null,id);
    assert.equal(result(id).performanceHistory.isPersonalBest,false,id);
  }
  assert.equal(result('stine-helena-bang-svendsen').performanceHistory.manualBaseline,'3:19:43');
  assert.equal(result('ola-rossvoll').performanceHistory.manualBaseline,'2:30:34');
  assert.equal(result('nikolai-aarre-maehlum').performanceHistory.manualBaseline,'2:34:11');
});

test('Morten Schei uses the sourced net finish, keeps the gross time and preserves his submitted PB baseline',()=>{
  const morten=result('morten-schei');
  assert.equal(morten.time,'2:29:23');
  assert.equal(morten.timeBasis,'net');
  assert.equal(morten.netTime,'2:29:23');
  assert.equal(morten.gunTime,'2:29:29');
  assert.equal(morten.bib,'4263');
  assert.equal(morten.positionGenderVerified,false,'The source rank is among Norwegian entrants, not all men');
  assert.ok(morten.performanceHistory.isPersonalBest);
  assert.equal(athlete('morten-schei').birthYear,1996,'Conflicting source age is not silently imported');
  assert.equal(athlete('morten-schei').personalBests.find(pb=>pb.distance==='Maraton').time,'2:34:27');
});

test('Valencia matches the existing Alf and Rolf identities while leaving Julie’s unconfirmed duplicate separate',()=>{
  assert.equal(registry.athletes.filter(row=>row.id==='morten-alsos').length,1);
  assert.equal(registry.athletes.some(row=>row.id==='alf-bjornar-berntum'),false);
  assert.equal(result('alf-bjornar-bertnum').gender,'M');
  assert.ok(result('rolf-solheimdal-johansen'));
  assert.equal(result('rolf-solheimsdal-johansen'),undefined);
  assert.ok(athlete('julie-selboe'));
  assert.ok(athlete('julie-maao-selboe'));
  assert.equal(result('julie-maao-selboe'),undefined);
  assert.equal(athlete('julie-maao-selboe').personalBests.some(pb=>pb.distance==='Maraton'&&pb.time==='4:13:38'),false);
});

test('Morten’s four explicitly supplied PBs are road references with no invented exact achievement dates',()=>{
  const refs=athlete('morten-alsos').personalBests;
  const expected=[['Maraton','2:44:14'],['Halvmaraton','1:16:53'],['10 km','35:25'],['5 km','16:53']];
  assert.equal(refs.length,4);
  for(const [distance,time] of expected){
    const ref=refs.find(row=>row.type==='road'&&row.distance===distance);
    assert.ok(ref,distance);
    assert.equal(ref.time,time,distance);
    assert.ok(ref.date==null,distance);
    assert.equal(ref.asOf,'2026-12-06',distance);
    const h=derivePerformanceHistory([{
      id:'morten-matching-pb',date:'2026-12-07',type:'road',
      results:[{athleteId:'morten-alsos',distance,time,status:'finished'}]
    }],registry)[0].results[0].performanceHistory;
    assert.equal(h.isPersonalBest,true,distance);
  }
  for(const [distance,time] of [['5000 m','16:53'],['10000 m','35:25']]){
    const h=derivePerformanceHistory([{
      id:'morten-separate-track',date:'2026-12-07',type:'track',
      results:[{athleteId:'morten-alsos',distance,time,status:'finished'}]
    }],registry)[0].results[0].performanceHistory;
    assert.equal(h.hasManualBaseline,false,distance);
    assert.equal(h.isPersonalBest,false,distance);
  }
});

test('new Valencia improvements become the prior best and prevent later slower PB claims',()=>{
  const later={id:'after-valencia-regression',date:'2026-12-07',type:'road',results:[
    {athleteId:'thomas-kjetland',distance:'Maraton',time:'2:31:00',status:'finished'},
    {athleteId:'rolf-solheimdal-johansen',distance:'Maraton',time:'2:52:39',status:'finished'},
    {athleteId:'tor-magne-volden',distance:'Maraton',time:'2:55:48',status:'finished'},
    {athleteId:'stine-helena-bang-svendsen',distance:'Maraton',time:'3:11:10',status:'finished'}
  ]};
  const rows=derivePerformanceHistory([...races,later],registry).find(row=>row.id===later.id).results;
  const byId=id=>rows.find(row=>row.athleteId===id).performanceHistory;
  assert.equal(byId('thomas-kjetland').previousBest,'2:30:44');
  assert.equal(byId('thomas-kjetland').isPersonalBest,false);
  assert.equal(byId('rolf-solheimdal-johansen').previousBest,'2:52:38');
  assert.equal(byId('rolf-solheimdal-johansen').isPersonalBest,false);
  assert.equal(byId('tor-magne-volden').isPersonalBest,true);
  assert.equal(byId('stine-helena-bang-svendsen').isPersonalBest,true);
});

test('Valencia remains in the calendar on race day and disappears at the next Oslo midnight',()=>{
  assert.ok(upcoming.some(row=>row.id===raceId));
  assert.ok(selectUpcomingEvents(upcoming,new Date('2026-12-06T22:59:59Z')).some(row=>row.id===raceId));
  assert.equal(selectUpcomingEvents(upcoming,new Date('2026-12-06T23:00:00Z')).some(row=>row.id===raceId),false);
});
