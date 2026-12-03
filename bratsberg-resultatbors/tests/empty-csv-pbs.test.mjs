import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {derivePerformanceHistory} from '../dist/performance-history.js';
import {badges,prepareResultsData} from '../dist/data.js';

const roadColumn='10000m/10K gate personlig rekord';
const trackColumn='3000m/3K gate personlig rekord';
const otherColumn='Andre personlige rekorder';
const submission=(columns=[roadColumn],extra={})=>({sourceFile:'survey.csv',sourceRow:2,asOf:'2026-11-18',fields:[],
  emptyFields:columns.map(column=>({column,rawValue:''})),...extra});
const registry=(submissions=[submission()],extra={})=>({athletes:[{id:'runner',personalBests:[],manualPbSubmissions:submissions,...extra}]});
const race=(time,date='2026-11-21',extra={})=>({id:'race-'+date,date,type:'road',results:[{athleteId:'runner',distance:'10 km',time}],...extra});
const histories=(races,athletes)=>derivePerformanceHistory(races,athletes).flatMap(race=>race.results.map(row=>row.performanceHistory));

test('an explicit empty CSV allows the first result, equal times and improvements, never later slower times',()=>{
  const races=[race('40:00','2026-01-01'),race('40:01','2026-02-01'),race('40:00.9','2026-03-01'),race('39:59.9','2026-04-01')];
  const athletes=registry(),original=structuredClone({races,athletes});
  const h=histories(races,athletes);
  assert.deepEqual(h.map(row=>row.isPersonalBest),[true,false,true,true]);
  assert.ok(h.every(row=>row.basis==='csv-empty-personal-best'));
  assert.equal(h[0].reason,'csv-empty-personal-best');
  assert.equal(h[1].reason,'slower-than-previous-best');
  assert.equal(h[0].hasManualBaseline,false);
  assert.equal(h[0].manualBaseline,null);
  assert.equal(h[0].isManualPersonalBest,false);
  assert.deepEqual(h[0].confirmedPersonalBests,[]);
  assert.equal(h[0].csvEmptyField.sourceColumn,roadColumn);
  assert.equal(h[0].csvEmptyField.asOf,'2026-11-18');
  assert.equal(h[2].previousBest,'40:00');
  assert.deepEqual({races,athletes},original);
});

test('missing CSV, missing explicit blank metadata and malformed metadata cannot enable the exception',()=>{
  assert.equal(histories([race('40:00')],registry([submission([roadColumn],{sourceRow:1})]))[0].isPersonalBest,true);
  for(const athletes of [undefined,{athletes:[{id:'runner'}]},registry([]),registry([submission([], {emptyFields:undefined})]),
    registry([submission([], {emptyFields:[{column:roadColumn,rawValue:'40:00'}]})]),
    registry([submission([roadColumn],{sourceFile:''})]),registry([submission([roadColumn],{sourceRow:0})]),
    registry([submission([roadColumn],{asOf:'2026-02-30'})])]){
    assert.equal(histories([race('40:00')],athletes)[0].isPersonalBest,false);
  }
});

test('a filled combined column never authorizes its missing surface, and Other never overrides a dedicated field',()=>{
  const filled={column:roadColumn,rawValue:'39:00 gate',status:'imported-or-confirmed',performances:[{type:'road',distance:'10 km',time:'39:00',status:'imported'}]};
  const athletes=registry([submission([otherColumn,roadColumn],{fields:[filled]})]);
  const track=race('40:00','2026-11-21',{type:'track',results:[{athleteId:'runner',distance:'10000 m',time:'40:00'}]});
  assert.equal(histories([track],athletes)[0].isPersonalBest,false);
  assert.equal(histories([race('40:00')],athletes)[0].isPersonalBest,false);
  assert.equal(histories([track],registry([submission([otherColumn])]))[0].isPersonalBest,false);
});

test('latest relevant CSV answer controls the blank permission, including unresolved answers',()=>{
  const filled=submission([],{asOf:'2026-11-20',fields:[{column:roadColumn,rawValue:'39:??',status:'needs-review',performances:[]}]});
  assert.equal(histories([race('40:00')],registry([submission(),filled]))[0].isPersonalBest,false);
  assert.equal(histories([race('40:00')],registry([filled,submission()]))[0].isPersonalBest,false);
  const laterBlank=submission([roadColumn],{asOf:'2026-11-21'});
  assert.equal(histories([race('40:00')],registry([filled,laterBlank]))[0].isPersonalBest,true);
  const sameDayFilled={...filled,asOf:'2026-11-21'};
  assert.equal(histories([race('40:00')],registry([laterBlank,sameDayFilled]))[0].isPersonalBest,false);
});

test('explicit no-time-provided answers also authorize fallback without changing their raw declaration',()=>{
  const noTime={column:'1500m personlig rekord',rawValue:'Har ikke tid',status:'no-time-provided',performances:[]};
  const athletes=registry([submission([],{fields:[noTime]})]);
  const track=race('5:00','2026-11-21',{type:'track',results:[{athleteId:'runner',distance:'1500 m',time:'5:00'}]});
  const h=histories([track],athletes)[0];
  assert.equal(h.isPersonalBest,true);
  assert.equal(h.csvEmptyField.declaration,'no-time-provided');
  assert.equal(h.csvEmptyField.rawValue,'Har ikke tid');
  noTime.status='needs-review';
  assert.equal(histories([track],athletes)[0].isPersonalBest,false);
});

test('manual and approved WA references override empty-field fallback; review blocks still prevent it',()=>{
  const manual={type:'road',distance:'10 km',time:'39:00',asOf:'2026-11-18'};
  const wa={...manual,sourceProvider:'world-athletics',evidenceKind:'profile-personal-best',userApproved:true};
  for(const reference of [manual,wa]){
    const h=histories([race('40:00')],registry(undefined,{personalBests:[reference]}))[0];
    assert.equal(h.isPersonalBest,false);
    assert.equal(h.manualBaseline,'39:00');
    assert.equal(h.csvEmptyField,null);
  }
  const blocked=histories([race('38:00')],registry(undefined,{personalBestReviewBlocks:[{type:'road',distance:'10 km'}]}))[0];
  assert.equal(blocked.isPersonalBest,false);
  assert.equal(blocked.csvEmptyField,null);
});

test('blank track fields share indoor/outdoor history but retain decimals and separate road history',()=>{
  const track=(time,date,environment)=>race(time,date,{type:'track',environment,results:[{athleteId:'runner',distance:'3000 m',time}]});
  const races=[track('11:18.90','2026-11-21','indoor'),track('11:18.91','2026-11-22','outdoor'),
    track('11:18.90','2026-11-23','outdoor'),race('11:20.9','2026-11-24',{results:[{athleteId:'runner',distance:'3 km',time:'11:20.9'}]})];
  const h=histories(races,registry([submission([trackColumn])]));
  assert.deepEqual(h.map(row=>row.isPersonalBest),[true,false,true,true]);
  assert.equal(h[3].previousBest,null);
});

test('Other authorizes only other supported events and trail histories stay course-specific',()=>{
  const athletes=registry([submission([otherColumn])]);
  for(const [type,distance,time] of [['track','100 m','12.7'],['track','2000 m','6:00'],['track','3000 m hinder','11:00'],['road','1 mile','4:59']]){
    const event=race(time,'2026-11-21',{type,results:[{athleteId:'runner',distance,time}]});
    assert.equal(histories([event],athletes)[0].isPersonalBest,true,distance);
  }
  const trail=(time,date,courseId)=>race(time,date,{type:'trail',courseId});
  const h=histories([trail('40:00','2026-11-21','a'),trail('41:00','2026-11-22','b'),trail('41:00','2026-11-23','a'),trail('39:00','2026-11-24')],athletes);
  assert.deepEqual(h.map(row=>row.isPersonalBest),[true,true,false,false]);
});

test('empty CSV cannot turn DNF, DNS or invalid results into PB',()=>{
  for(const extra of [{time:'40:00',status:'DNF'},{time:'40:00',status:'DNS'},{time:'39:99'},{time:'0:00'}]){
    const event=race('40:00','2026-11-21',{results:[{athleteId:'runner',distance:'10 km',...extra}]});
    assert.equal(histories([event],registry())[0].isPersonalBest,false);
  }
});

test('Ane gets PB for today’s 3000 m from her empty CSV field while her road references remain authoritative',async()=>{
  const read=async path=>JSON.parse(await readFile(new URL('../dist/'+path,import.meta.url),'utf8'));
  const index=await read('data/index.json');
  const [athletes,records,...races]=await Promise.all([read(index.athletes),read(index.records),...index.races.map(read)]);
  const data=prepareResultsData({athletes,records,races});
  const ane=data.races.find(race=>race.id==='nidaros-vinterkarusell-2026-11-21').results.find(row=>row.athleteId==='ane-korsvold');
  assert.equal(ane.time,'11:18.9');
  assert.equal(ane.performanceHistory.isPersonalBest,true);
  assert.equal(ane.performanceHistory.basis,'csv-empty-personal-best');
  assert.equal(ane.performanceHistory.csvEmptyField.sourceColumn,trackColumn);
  assert.equal(ane.performanceHistory.hasManualBaseline,false);
  assert.equal(ane.performanceHistory.isManualPersonalBest,false);
  const badge=badges(ane,'track');
  assert.match(badge,/badge pb/);
  assert.doesNotMatch(badge,/bedre enn (?:den )?registrert(?:e)? PB-referanse/i);
  for(const race of data.races.filter(race=>race.type==='road')){
    for(const row of race.results.filter(row=>row.athleteId==='ane-korsvold')){
      assert.equal(row.performanceHistory.hasManualBaseline,true);
      assert.equal(row.performanceHistory.csvEmptyField,null);
    }
  }
  const noCsv=data.races.find(race=>race.id==='nidaros-vinterkarusell-2026-11-21').results.find(row=>row.athleteId==='frode-viberg-jermstad');
  assert.equal(noCsv.performanceHistory.isPersonalBest,false);
});
