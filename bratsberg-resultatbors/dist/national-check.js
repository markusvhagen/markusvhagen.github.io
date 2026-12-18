import {esc} from './data.js';
import {performanceDate,normalizeDistance,parsePerformanceTime} from './record-check.js';
import {isFinishedResult,performanceTime} from './performance-history.js';
import {createAthleteRegistry} from './athlete-registry.js';
import {displayTime} from './display-format.js';

// The checker produces a separate review, never changes a list, a race or a PB.
function ncEvent(type,distance){
  const d=normalizeDistance(distance,type);
  if(type==='road'){
    if(/^(3km|3000m)$/i.test(String(distance).replace(/\s+/g,'')))return '3 km';
    return ({'5km':'5 km','10km':'10 km',half:'Halvmaraton',marathon:'Maraton'})[d];
  }
  if(type==='track'&&/^\d+m$/.test(d))return d.replace(/m$/,' m');
}
function ncAge(year,row,athlete){
  const births=[athlete.birthYear,row.birthYear,row.sourceBirthYear].filter(y=>Number.isInteger(y));
  const ages=new Set(births.map(y=>year-y));
  if(Number.isInteger(row.age))ages.add(row.age);
  if(ages.size===1){
    const age=[...ages][0];
    return age>0&&age<120 ? [age,age] : null;
  }
  if(ages.size)return null;
  // An age interval may qualify for U23 without qualifying for U20.
  const m=/^[MGKJ]\s*[- ]?\s*(\d{1,2})(?:[-–](\d{1,2}))?$/i.exec(row.category||'');
  if(m&&Number(m[1])<=Number(m[2]||m[1]))return [Number(m[1]),Number(m[2]||m[1])];
  return null;
}
function ncInSeason(l,date){
  if(l.scope==='all')return true;
  const year=Number(date.slice(0,4));
  if(l.series==='indoor'&&l.period){
    // Norwegian indoor seasons cross New Year.
    const start=Number(l.period.slice(0,4));
    return date>=start+'-11-01' && date<(start+1)+'-11-01';
  }
  return year===l.season;
}
function ncYouth(l,age,value){
  if(!age||age[1]>=Number(l.group.slice(1)))return false;
  const bands=(l.sources||[]).filter(b=>{
    const [low,high=low]=String(b.age).split(/[-–]/).map(Number);
    return low<=age[1]&&high>=age[0];
  });
  if(l.sources?.length&&!bands.length)return false;
  return bands.every(b=>!b.threshold||value<=ncTime(b.threshold));
}
function ncNamePair(name){
  const parts=name.toLocaleLowerCase('nb-NO').trim().split(/\s+/);
  return parts[0]+' '+parts.at(-1);
}
function ncTime(t){
  const s=parsePerformanceTime(t);
  return s===null?NaN:Math.round(s*1000);
}

/** Rank the union of the source and the best eligible local marks, once per person.
 * The source may be truncated. Never infer a place beyond its first 100.
 */
export function checkNationalResults(lists,data){
  const registry=createAthleteRegistry(data.athletes||[]);
  const groups=new Map();
  const report={entries:[],checked:0,skipped:0,missingAge:0,sourceMatches:0,unresolved:0};
  const reviews=new Map(registry.athletes.filter(a=>a.identityReview?.status==='unconfirmed')
    .map(a=>[a.id,[a.identityReview.possibleDuplicateOf,...(a.identityReview.possibleAthleteIds||[])].filter(Boolean)]));
  for(const l of lists){
    const key=[l.gender,l.series,l.discipline].join('|');
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key).push({list:l,local:new Map()});
  }
  for(const race of data.races||[]){

    for(const row of race.results||[]){
      if(!isFinishedResult(row))continue;
      if(!['track','road'].includes(race.type)||row.nationalEligible===false||race.nationalEligible===false){
        report.skipped++;continue;
      }
      const date=performanceDate(race,row);
      const environment=row.environment||race.environment;
      const series=race.type==='road'?'km':environment==='indoor'?'indoor':environment==='outdoor'?'track':null;
      const discipline=ncEvent(race.type,row.distance);
      const gender=row.gender;
      const person=registry.resolve(row);
      if(person.status!=='resolved'||!['K','M'].includes(gender)||!date){
        report.unresolved++;continue;
      }
      const basis=row.timeBasis??race.timeBasis??race.source?.timeBasis;
      const official=basis==='gun'&&parsePerformanceTime(row.gunTime)!==null?row.gunTime:performanceTime(row,race);
      const time=displayTime(official,null,race.type);
      const score=ncTime(time);
      const candidates=groups.get([gender,series,discipline].join('|'))||[];
      const year=Number(date.slice(0,4));
      const athlete=person.athlete,age=ncAge(year,row,athlete);
      let compared=false,missingAge=false;
      for(const target of candidates){
        const l=target.list;
        if(!ncInSeason(l,date)||!(score>0))continue;
        if(l.scope==='youth'){
          if(!age)missingAge=true;
          if(!ncYouth(l,age,score))continue;
        }
        compared=true;
        const mark={athleteId:athlete.id,name:athlete.name,date,raceId:race.id,raceName:race.name,gender,discipline,time,score};
        const old=target.local.get(athlete.id);
        if(!old||score<old.score||(score===old.score&&date<old.date))target.local.set(athlete.id,mark);
      }
      if(missingAge)report.missingAge++;
      if(compared)report.checked++;else report.skipped++;
    }
  }
  for(const set of groups.values())for(const {list,local} of set){
    if(!local.size)continue;
    const source=new Map();
    const scores=[];
    for(const row of list.rows){
      const match=registry.resolve(row);
      const score=ncTime(row.time);
      if(!Number.isFinite(score))continue;
      const id=match.athlete?.id;
      scores.push({score,id});
      if(id&&(!source.has(id)||score<source.get(id).score))source.set(id,{...row,score});
    }
    const possible=new Map();
    const boundary=scores.length>=100?scores[99].score:Infinity;
    for(const [id,mark] of local){
      const old=source.get(id);
      if(old&&old.score<=mark.score){
        if(old.score===mark.score)report.sourceMatches++;
        continue;
      }
      if(mark.score>boundary)continue;
      // Do not merge two registry IDs, even with an identical finish on the same day.
      const other=(reviews.get(id)||[]).map(x=>source.get(x)).find(Boolean)
        || list.rows.find(r=>r.name&&r.date===mark.date&&ncTime(r.time)===mark.score&&
          ncNamePair(r.name)===ncNamePair(mark.name));
      if(other||reviews.has(id)){
        report.entries.push({...mark,list,old:other||old,kind:'identity',place:null});
        continue;
      }
      // Same performance with a different time basis or precision needs a check.
      if(old?.date===mark.date){
        report.entries.push({...mark,list,old,kind:'discrepancy',place:null});
        continue;
      }
      possible.set(id,mark);
    }
    const pool=scores.filter(s=>!possible.has(s.id)).map(s=>s.score);
    for(const mark of possible.values())pool.push(mark.score);
    pool.sort((a,b)=>a-b);
    for(const [id,mark] of possible){
      const place=pool.indexOf(mark.score)+1;
      const old=source.get(id);
      if(place>100)continue;
      report.entries.push({...mark,list,place,old,kind:old?'improvement':'new'});
    }
  }
  report.entries.sort((a,b)=>b.date.localeCompare(a.date)||a.name.localeCompare(b.name,'nb')||
    a.discipline.localeCompare(b.discipline,'nb')||a.list.id.localeCompare(b.list.id,'nb'));
  return report;
}

// One item per result, even if a performance affects several age classes.
export function nationalCheckItems(report){
  const grouped=new Map();
  for(const e of report.entries){
    const key=JSON.stringify([e.athleteId,e.raceId,e.date,e.discipline,e.time,e.kind]);
    if(!grouped.has(key))grouped.set(key,{...e,hits:[]});
    grouped.get(key).hits.push(e);
  }
  return [...grouped.values()].map(item=>({...item,token:JSON.stringify([
    item.raceId,item.athleteId,item.date,item.discipline,item.time,item.kind,
    item.hits.map(e=>[e.list.id,e.place,e.old?.name,e.old?.time,e.old?.rank])
  ])}));
}

export function nationalReview(report){
  const items=nationalCheckItems(report),storageKey='bratsberg.norgesstatistikk.sjekket.v1';
  let seen=new Set(),filter='open',local=true;
  try{seen=new Set(JSON.parse(localStorage.getItem(storageKey)||'[]'));}catch{local=false}
  if(report.draft)seen.clear();
  const count=()=>items.filter(x=>!seen.has(x.token)).length;
  function toggle(index){
    const token=items[index]?.token;
    if(!token)return;
    if(seen.has(token))seen.delete(token);else seen.add(token);
    try{localStorage.setItem(storageKey,JSON.stringify([...seen]));}catch{local=false}
  }
  function row(item,index){
    const {name,kind,time,raceId,raceName,discipline,date,old,hits,token}=item;
    const done=seen.has(token);
    const label={new:'Mulig topp 100',improvement:'Mulig forbedring',identity:'Sjekk navn',discrepancy:'Ulik tid'}[kind];
    const explanation=kind==='identity'?(old?'Samme løper som '+old.name+'?':'Uavklart navn i registeret'):
      kind==='discrepancy'?'Samme løpsdag. Sjekk tidtakingen.':'Sjekk resultat og vilkår for listen.';
    const links=hits.map(({list:l,place,old:o})=>{
      const title=l.scope==='all'?'Alle tider':l.scope==='youth'?l.group:'Åpen klasse';
      const hint=place?' · mulig nr. '+place+(o?' (nå nr. '+o.rank+')':''):o?' · '+o.time:'';
      return `<a href="#norgesstatistikken/${encodeURIComponent(l.id)}">${esc(title+hint)} ↗</a>`;
    }).join('');
    const raceLabel=esc(raceName)+' · '+esc(date.split('-').reverse().join('.'));
    const raceLink=report.draft?'<span>'+raceLabel+'</span>':`<a href="#lop/${encodeURIComponent(raceId)}">${raceLabel}</a>`;
    const action=report.draft?'':`<button type="button" data-nc-done="${index}" aria-label="${done?'Åpne igjen':'Marker som sjekket'} – ${esc(name)}">${done?'Åpne igjen':'Sjekket ✓'}</button>`;
    return `<li class="nc-entry${done?' nc-seen':''}">
      <div class="nc-person"><strong>${esc(name)}</strong><span>${esc(discipline)} · ${esc(time)}</span>
      ${raceLink}</div>
      <div class="nc-reason"><b${item.place?' class="nc-new"':''}>${label}</b><span>${esc(explanation)}</span></div>
      <div class="nc-links">${links}</div>
      ${action}
    </li>`;
  }
  function html(){
    const possible=items.filter(t=>t.place&&!seen.has(t.token)).length;
    const options=[['open','Til vurdering',count()],['possible','Mulige plasseringer',possible],['done','Sjekket',items.length-count()]];
    if(report.draft)options.pop();
    const rows=items.map((item,i)=>(filter==='done'?seen.has(item.token):!seen.has(item.token)&&(filter!=='possible'||item.place))?row(item,i):'').join('');
    return `<section class="nc-panel" aria-labelledby="national-title">
      <a class="nc-back" href="#norgesstatistikken">← Norgesstatistikken</a>
      <header class="nr-header"><div><div class="nr-kicker"><i aria-hidden="true"></i>Bratsberg Friidrett</div><h2 id="national-title">Resultatsjekk<b>.</b></h2></div></header>
      <p class="nc-summary"><strong>${report.checked} resultater sammenlignet</strong> med årslistene, ungdomslistene og «Alle tider». Plasseringene er anslag. Sjekken endrer ingen lister, PB-er eller klubbrekorder.</p>
      <div class="nc-upload">
        <label><input type="file" accept=".json,application/json" data-nc-upload><span>Sjekk løpsfil</span></label>
        ${report.draft?'<strong>'+esc(report.draft)+'</strong><button type="button" data-nc-restore>Tilbake til arkivet</button>':'<span>Velg en JSON-fil for å teste den lokalt før import.</span>'}
        <span data-nc-error role="alert"></span>
      </div>
      <div class="nc-filters" aria-label="Velg status">${options.map(([v,label,n])=>`<button type="button" data-nc-filter="${v}" aria-pressed="${v===filter}">${label} <b>${n}</b></button>`).join('')}</div>
      ${rows?'<ul class="nc-entries">'+rows+'</ul>':'<p class="nc-empty" role="status">'+(filter==='done'?'Ingen resultater er markert som sjekket.':filter==='possible'?'Ingen nye plasseringer å vurdere.':report.draft?'Ingen nye treff fra denne filen.':'Alt er gjennomgått.')+'</p>'}
      <footer><p>${report.draft?'Filen er bare lest i nettleseren. '+report.incomplete+' resultater uten gyldig sluttid.':local?'«Sjekket» lagres i denne nettleseren. Endret tid eller plassering åpner saken igjen.':'Lagring i nettleseren er ikke tilgjengelig. Merkingen gjelder bare denne visningen.'}</p>
      <p>${report.skipped} resultater uten en aktuell liste. ${report.unresolved} mangler sikker løper, kjønn eller dato. ${report.missingAge} kunne ikke sjekkes mot ungdomslistene på grunn av manglende eller usikker alder.</p>
      <p>Vi sammenligner beste tid per løper med de tilgjengelige listene. Like tider deler plass. En annen tid fra samme dag eller en mulig navnevariant må sjekkes før vi kan foreslå en endring.</p></footer>
    </section>`;
  }
  return {count,html,toggle,select(value){filter=value}};
}

// Optional preflight for a race file before it is in the archive. Calculate its
// effect alongside the other races, without persisting the file or its contents.
export function checkRaceFile(lists,data,race){
  if(!race||typeof race.id!=='string'||!race.id.trim()||typeof race.name!=='string'||!race.name.trim()||
      !performanceDate(race)||!['road','track','trail'].includes(race.type)||
      !Array.isArray(race.results)||!race.results.length||race.results.some(r=>!r||typeof r!=='object')){
    throw new Error('Velg én JSON-fil i løpsarkivets format, med løpsnavn, ID, dato, type og resultater.');
  }
  const one=checkNationalResults(lists,{...data,races:[race]});
  const races=[...(data.races||[]).filter(r=>r.id!==race.id),race];
  const full=checkNationalResults(lists,{...data,races});
  return {...one,entries:full.entries.filter(e=>e.raceId===race.id),draft:race.name,
    incomplete:race.results.filter(row=>!isFinishedResult(row)).length};
}
