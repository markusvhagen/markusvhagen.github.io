import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {selectUpcomingEvents} from '../dist/calendar.js';

const moduleSource=await readFile(new URL('../dist/calendar.js',import.meta.url),'utf8');
const inlineModule=moduleSource.replace(/^import .*\n/gm,'').replace(/\bexport /g,'');
const ids=events=>Array.from(events,event=>event.id);

// Exercise browser lifecycle/timer behavior with a controlled clock, without
// mutating process-global timers or relying on the machine's local timezone.
function browserClock(start){
  let timestamp=Date.parse(start),nextTimerId=1;
  const timers=new Map(),documentListeners=new Map(),windowListeners=new Map();
  class ClockDate extends Date {
    constructor(...args){super(...(args.length?args:[timestamp]));}
    static now(){return timestamp;}
  }
  const document={hidden:false,addEventListener(type,fn){documentListeners.set(type,fn);}};
  const window={addEventListener(type,fn){windowListeners.set(type,fn);}};
  const module=vm.runInNewContext(inlineModule+'\n;({watchUpcomingEvents});',{
    Date:ClockDate,Intl,document,window,
    setTimeout(fn,delay){const id=nextTimerId++;timers.set(id,{fn,at:timestamp+delay});return id;},
    clearTimeout(id){timers.delete(id);}
  });
  return {
    watch:module.watchUpcomingEvents,
    timers,
    now:()=>timestamp,
    advanceTo(value){
      timestamp=Date.parse(value);
      for(const [id,timer] of [...timers]) if(timer.at<=timestamp){timers.delete(id);timer.fn();}
    },
    jumpTo(value){timestamp=Date.parse(value);},
    visibility(hidden){document.hidden=hidden;documentListeners.get('visibilitychange')();},
    pagehide(){windowListeners.get('pagehide')();},
    pageshow(){windowListeners.get('pageshow')();}
  };
}

test('calendar retains the race date, removes earlier events, sorts a copy, and preserves source entries',()=>{
  const events=Object.freeze([
    Object.freeze({id:'later',date:'2026-12-10'}),
    Object.freeze({id:'today',date:'2026-12-03'}),
    Object.freeze({id:'past',date:'2026-12-02'}),
  ]);
  assert.deepEqual(ids(selectUpcomingEvents(events,new Date('2026-12-03T12:00:00Z'))),['today','later']);
  assert.deepEqual(ids(events),['later','today','past']);
  assert.equal(events[2].date,'2026-12-02');
});

test('expiry follows Oslo midnight in winter, summer, and both daylight-saving transition days',()=>{
  for(const [date,before,after] of [
    ['2026-12-03','2026-12-03T22:59:59.999Z','2026-12-03T23:00:00.000Z'],
    ['2026-06-03','2026-06-03T21:59:59.999Z','2026-06-03T22:00:00.000Z'],
    ['2026-03-29','2026-03-29T21:59:59.999Z','2026-03-29T22:00:00.000Z'],
    ['2026-10-25','2026-10-25T22:59:59.999Z','2026-10-25T23:00:00.000Z'],
  ]){
    const events=[{id:'race',date}];
    assert.deepEqual(ids(selectUpcomingEvents(events,new Date(before))),['race'],date+' before midnight');
    assert.deepEqual(ids(selectUpcomingEvents(events,new Date(after))),[],date+' after midnight');
  }
});

test('an already-open visible page removes a finished event at the next Oslo midnight without reloading',()=>{
  for(const [start,midnight,date,nextDate] of [
    ['2026-12-03T22:59:30Z','2026-12-03T23:00:00Z','2026-12-03','2026-12-04'],
    ['2026-06-03T21:59:30Z','2026-06-03T22:00:00Z','2026-06-03','2026-06-04'],
  ]){
    const clock=browserClock(start),renders=[];
    const events=[{id:'race-today',date},{id:'next-race',date:nextDate}];
    clock.watch(events,shown=>renders.push(ids(shown)));
    assert.deepEqual(renders,[['race-today','next-race']]);
    assert.equal([...clock.timers.values()][0].at,Date.parse(midnight));
    clock.advanceTo(midnight);
    assert.deepEqual(renders,[['race-today','next-race'],['next-race']]);
    assert.equal(events.length,2,'Source calendar is not deleted');
  }
});

test('a hidden tab refreshes immediately when reopened after midnight and resumes its timer',()=>{
  const clock=browserClock('2026-12-03T22:30:00Z'),renders=[];
  clock.watch([{id:'today',date:'2026-12-03'},{id:'future',date:'2026-12-05'}],shown=>renders.push(ids(shown)));
  clock.visibility(true);
  assert.equal(clock.timers.size,0,'No idle timer is retained for a hidden tab');
  clock.jumpTo('2026-12-04T08:00:00Z');
  clock.visibility(false);
  assert.deepEqual(renders,[['today','future'],['future']]);
  assert.equal(clock.timers.size,1);
});

test('a page restored from the browser cache refreshes expired events and avoids redundant rendering',()=>{
  const clock=browserClock('2026-12-03T22:30:00Z'),renders=[];
  clock.watch([{id:'today',date:'2026-12-03'}],shown=>renders.push(ids(shown)));
  clock.pageshow();
  assert.equal(renders.length,1,'Unchanged upcoming list should not close expanded cards');
  clock.pagehide();
  assert.equal(clock.timers.size,0);
  clock.jumpTo('2026-12-04T08:00:00Z');
  clock.pageshow();
  assert.deepEqual(renders,[['today'],[]]);
  assert.equal(clock.timers.size,1);
});

test('standalone HTML shares the same expiry logic, and both calendar surfaces subscribe to it',async()=>{
  const [html,app]=await Promise.all([
    readFile(new URL('../Bratsberg-resultatbors.html',import.meta.url),'utf8'),
    readFile(new URL('../dist/app.js',import.meta.url),'utf8'),
  ]);
  assert.ok(html.includes(inlineModule),'Standalone calendar module must match dist/calendar.js');
  for(const [name,source] of [['standalone',html],['modular app',app]]){
    assert.equal((source.match(/watchUpcomingEvents\(data\.upcoming,/g)||[]).length,2,name+' home and full calendar');
  }
});
