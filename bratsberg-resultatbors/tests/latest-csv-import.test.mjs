import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {derivePerformanceHistory} from '../dist/performance-history.js';
import {prepareResultsData} from '../dist/data.js';

const read=async path=>JSON.parse(await readFile(new URL('../dist/'+path,import.meta.url),'utf8'));
const registry=await read('data/athletes.json');
const sourceFile='Bratsberg Friidrett - Dine PBs 2.csv';
const athlete=id=>{
  const result=registry.athletes.find(row=>row.id===id);
  assert.ok(result,'Missing athlete '+id);
  return result;
};
const latestSubmissions=id=>(athlete(id).manualPbSubmissions||[]).filter(row=>row.sourceFile===sourceFile);
const latestReferences=id=>(athlete(id).personalBests||[]).filter(row=>row.sourceFile===sourceFile);
const history=(athleteId,type,distance,time,extra={})=>derivePerformanceHistory([{
  id:'latest-csv-regression',date:'2026-12-03',type,...extra,
  results:[{athleteId,distance,time,status:'finished'}]
}],registry)[0].results[0].performanceHistory;

test('the latest file adds all sixteen source responses without reimporting its unchanged first forty-four',()=>{
  const submissions=registry.athletes.flatMap(row=>(row.manualPbSubmissions||[])
    .filter(submission=>submission.sourceFile===sourceFile).map(submission=>({...submission,athleteId:row.id})));
  assert.deepEqual(submissions.map(row=>row.sourceRow).sort((a,b)=>a-b),Array.from({length:16},(_,i)=>i+45));
  assert.equal(new Set(submissions.map(row=>row.athleteId)).size,15);
  for(const id of ['arne-inge-hangerhagen','mette-eid-lovas']){
    assert.equal(registry.athletes.filter(row=>row.id===id).length,1);
    assert.equal(latestSubmissions(id).length,1);
  }
});

test('Bjarne’s partial 3000 m improvement leaves every previous road baseline authoritative',()=>{
  for(const [distance,time] of [['5 km','18:28'],['10 km','37:46'],['Halvmaraton','1:26:54'],['Maraton','3:01:13']]){
    const h=history('bjarne-austad','road',distance,time);
    assert.equal(h.manualBaseline,time,distance);
    assert.equal(h.isPersonalBest,true,distance);
    assert.equal(h.csvEmptyField,null,distance);
  }
  assert.equal(history('bjarne-austad','track','3000 m','10:32').isPersonalBest,true);
  assert.equal(history('bjarne-austad','track','3000 m','10:32.01').isPersonalBest,false);
  assert.equal(history('bjarne-austad','track','3000 m','10:33').manualBaseline,'10:32');
  assert.equal(athlete('bjarne-austad').manualPbSubmissions.filter(row=>row.sourceRow===37).length,1);
});

test('the latest import preserves earlier user corrections instead of restoring the original CSV values',()=>{
  const confirmed=[
    ['trond-sliper','road','10 km','35:12'],
    ['trond-sliper','track','10000 m','35:24.00'],
    ['trond-sliper','road','1 mile','4:59'],
    ['vidar-bjornas','road','10 km','30:41'],
    ['michael-brian-watts','road','Halvmaraton','1:14:46'],
    ['michael-brian-watts','road','Maraton','2:42:15'],
    ['oivind-estensen','track','3000 m','10:00.01'],
    ['ingvild-saksvik-lehouillier','road','Halvmaraton','1:30:17'],
    ['jorgen-skevik','road','Maraton','2:33:23'],
    ['rune-lysgard-fagerheim','road','10 km','37:48'],
    ['tor-magne-volden','road','10 km','37:33'],
    ['vibeke-jensen','track','5000 m','16:29.36'],
    ['oyvind-ytterhus-utengen','track','3000 m','8:33.61'],
    ['oyvind-ytterhus-utengen','track','10000 m','31:18.16'],
  ];
  for(const [id,type,distance,time] of confirmed){
    const reference=athlete(id).personalBests.find(row=>row.sourceProvider!=='world-athletics'
      &&row.type===type&&row.distance===distance&&row.time===time);
    assert.ok(reference,`${id}: ${type} ${distance} ${time}`);
    assert.equal(history(id,type,distance,time).isPersonalBest,true,`${id}: ${distance}`);
  }
});

test('the winterkarusell uses Vibeke’s explicit blank and Anna’s declared threshold while retaining Ane’s PB',async()=>{
  const index=await read('data/index.json');
  const [records,...races]=await Promise.all([read(index.records),...index.races.map(read)]);
  const data=prepareResultsData({athletes:registry,records,races});
  assert.deepEqual(data.personalBestIssues,[]);
  const race=data.races.find(row=>row.id==='nidaros-vinterkarusell-2026-11-21');
  const row=id=>{
    const result=race.results.find(result=>result.athleteId===id);
    assert.ok(result,id);
    return result;
  };
  assert.equal(row('vibeke-stenhaug').time,'14:26.7');
  assert.equal(row('vibeke-stenhaug').performanceHistory.isPersonalBest,true);
  assert.equal(row('vibeke-stenhaug').performanceHistory.basis,'csv-empty-personal-best');
  assert.equal(row('vibeke-stenhaug').performanceHistory.csvEmptyField.sourceRow,47);
  assert.equal(row('anna-neergaard-rathe').performanceHistory.manualBaseline,'11:53');
  assert.equal(row('anna-neergaard-rathe').performanceHistory.isPersonalBest,false);
  assert.equal(row('ane-korsvold').performanceHistory.isPersonalBest,true);
  assert.equal(row('frode-viberg-jermstad').performanceHistory.isPersonalBest,false);
});

test('Ingrid’s submitted marathon overrides WA without discarding the approved WA evidence',()=>{
  const refs=athlete('ingrid-lunde-steen').personalBests;
  assert.ok(refs.some(row=>row.sourceProvider==='world-athletics'&&row.distance==='Maraton'&&row.time==='2:55:26'));
  assert.ok(refs.some(row=>row.sourceFile===sourceFile&&row.distance==='Maraton'&&row.time==='2:53:51'));
  const equal=history('ingrid-lunde-steen','road','Maraton','2:53:51.9');
  assert.equal(equal.manualBaseline,'2:53:51');
  assert.equal(equal.isPersonalBest,true);
  assert.equal(history('ingrid-lunde-steen','road','Maraton','2:55:26').isPersonalBest,false);
  assert.equal(history('ingrid-lunde-steen','track','3000 m','10:39').manualBaseline,'10:38.40');
});

test('Johan’s two responses remain available while their seven identical performances are deduplicated',()=>{
  assert.deepEqual(latestSubmissions('johan-henrik-lundbo').map(row=>row.sourceRow),[56,57]);
  const refs=latestReferences('johan-henrik-lundbo');
  assert.equal(refs.length,7);
  const keys=refs.map(row=>[row.type,row.distance,row.courseId||'',row.time].join('|'));
  assert.equal(new Set(keys).size,7);
  assert.equal(history('johan-henrik-lundbo','track','3000 m','10:30.9').isPersonalBest,true);
  assert.equal(history('johan-henrik-lundbo','track','3000 m','10:30.91').isPersonalBest,false);
});

test('Oppdal Fjellmaraton creates a course-specific trail reference and never a road-marathon baseline',()=>{
  for(const [id,time] of [['johan-henrik-lundbo','5:12:19'],['vegard-mahle-aas','5:40:59']]){
    const reference=latestReferences(id).find(row=>row.time===time);
    assert.ok(reference,id);
    assert.equal(reference.type,'trail',id);
    assert.ok(reference.courseId,id);
    const matching=history(id,'trail',reference.distance,time,{courseId:reference.courseId});
    assert.equal(matching.manualBaseline,time,id);
    assert.equal(matching.isPersonalBest,true,id);
    assert.equal(history(id,'trail',reference.distance,time,{courseId:'different-course'}).hasManualBaseline,false,id);
    assert.equal(history(id,'road','Maraton',time).hasManualBaseline,false,id);
  }
  // Johan filled the dedicated Marathon column with a trail event; this is not a blank road declaration.
  assert.equal(history('johan-henrik-lundbo','road','Maraton','5:12:19').isPersonalBest,false);
});

test('ultra distances and triathlon results stay in their submitted fields without becoming running-time references',()=>{
  for(const [id,expectedCount,pattern] of [
    ['vibeke-stenhaug',4,/54,68 km[\s\S]*80,47 km/],
    ['kari-hanne-gjeilo',3,/100 km Muruvik Backyard/],
    ['rolf-solheimdal-johansen',5,/Ironman 10:11:54[\s\S]*4:44:47/],
  ]){
    const field=latestSubmissions(id)[0].fields.find(row=>row.column==='Andre personlige rekorder');
    assert.match(field.rawValue,pattern,id);
    assert.equal(latestReferences(id).length,expectedCount,id);
    assert.ok(latestReferences(id).every(row=>!['10:11:54','4:44:47'].includes(row.time)),id);
    assert.equal(history(id,'track','1000 m','3:00').isPersonalBest,false,id);
  }
  const vibeke=athlete('vibeke-stenhaug').otherPersonalBests;
  assert.ok(vibeke.some(row=>row.discipline==='ultra'&&row.durationHours===6&&row.distanceKm===54.68));
  assert.ok(vibeke.some(row=>row.discipline==='ultra'&&row.rounds===12&&row.distanceKm===80.47));
  assert.ok(athlete('kari-hanne-gjeilo').otherPersonalBests.some(row=>row.discipline==='ultra'&&row.distanceKm===100&&row.year===2022));
  const triathlon=athlete('rolf-solheimdal-johansen').otherPersonalBests;
  assert.ok(triathlon.some(row=>row.discipline==='triathlon'&&row.time==='10:11:54'));
  assert.ok(triathlon.some(row=>row.discipline==='triathlon'&&row.time==='4:44:47'));
});

test('Thea’s explicit dual-surface approval retains track precision and floors road seconds',()=>{
  const reference=latestReferences('thea-elise-andersen').find(row=>row.type==='track'&&row.distance==='5000 m');
  assert.ok(reference);
  assert.equal(reference.rawValue,'24:57,71');
  assert.equal(reference.time,'24:57.71');
  const equal=history('thea-elise-andersen','track','5000 m','24:57.71');
  assert.equal(equal.manualBaseline,'24:57.71');
  assert.equal(equal.isPersonalBest,true);
  assert.equal(history('thea-elise-andersen','track','5000 m','24:57.72').isPersonalBest,false);
  const road=history('thea-elise-andersen','road','5 km','24:57.99');
  assert.equal(road.hasManualBaseline,true);
  assert.equal(road.manualBaseline,'24:57');
  assert.equal(road.isPersonalBest,true);
  assert.equal(history('thea-elise-andersen','road','5 km','24:58').isPersonalBest,false);
});

test('Thea’s approved archived 10 km replaces the PB threshold while preserving the original CSV answer',async()=>{
  const reference=latestReferences('thea-elise-andersen').find(row=>row.type==='road'&&row.distance==='10 km');
  assert.equal(reference.time,'52:05');
  assert.equal(reference.rawValue,'52:50');
  assert.equal(reference.date,'2026-09-06');
  assert.equal(reference.raceId,'trondheim-maraton-2026');
  assert.equal(reference.userCorrection.previousTime,'52:50');
  const field=latestSubmissions('thea-elise-andersen')[0].fields.find(row=>row.column==='10000m/10K gate personlig rekord');
  assert.equal(field.rawValue,'52:50');
  assert.equal(field.performances[0].resolvedTime,'52:05');
  assert.equal(history('thea-elise-andersen','road','10 km','52:05.9').manualBaseline,'52:05');
  assert.equal(history('thea-elise-andersen','road','10 km','52:05.9').isPersonalBest,true);
  assert.equal(history('thea-elise-andersen','road','10 km','52:06').isPersonalBest,false);
  const race=await read('data/races/trondheim-maraton-2026.json');
  const result=derivePerformanceHistory([race],registry)[0].results.find(row=>row.athleteId==='thea-elise-andersen');
  assert.equal(result.time,'52:05');
  assert.equal(result.performanceHistory.manualBaseline,'52:05');
  assert.equal(result.performanceHistory.isPersonalBest,true);
});

test('Nikolai and Arne’s sourced 10000 m results remain track-only and preserve submitted times',()=>{
  for(const [id,time] of [['nikolai-aarre-maehlum','32:34'],['arne-inge-hangerhagen','36:52']]){
    const reference=latestReferences(id).find(row=>row.type==='track'&&row.distance==='10000 m');
    assert.ok(reference,id);
    assert.equal(reference.time,time,id);
    assert.equal(history(id,'track','10000 m',time,{environment:'indoor'}).isPersonalBest,true,id);
    assert.equal(history(id,'track','10000 m',time+'.01',{environment:'outdoor'}).isPersonalBest,false,id);
    assert.equal(history(id,'road','10 km',time).hasManualBaseline,false,id);
    assert.equal(history(id,'road','10 km',time).isPersonalBest,false,id);
  }
});
