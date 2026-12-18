import {checkNationalResults,nationalReview,checkRaceFile} from './national-check.js?v=f902f9d2';
import {esc,getJSON} from './data.js';
import {selectMarathonEntries} from './marathon-top.js';

// Published source ranks and our calculated youth positions stay separate. A national listing never creates a race, PB or club record.
const nrScopes = {open:'Åpen klasse',youth:'Ungdom',all:'Alle tider'};
const nrGroups = ['U16','U18','U20','U23'];
const nrDistances = ['3 km','5 km','10 km','Halvmaraton','Maraton','1500 m','2000 m','3000 m','5000 m','10000 m'];
const nrDays = new Intl.DateTimeFormat('nb-NO',{day:'numeric',month:'short',timeZone:'UTC'});
const nrRank = (a,b) => a.rank-b.rank;
const nrText = s => String(s??'').toLocaleLowerCase('nb-NO').replace(/æ/g,'ae').replace(/ø/g,'o')
  .normalize('NFD').replace(/[\u0300-\u036f]/g,'');
const nrClub = row => row.bratsberg===true;
const nrClass = l => l.scope==='youth' ? nrSex(l.gender,l.scope)+' '+l.group : (l.gender==='K'?'Kvinner':'Menn');
const nrSex = (gender,scope) => scope==='youth'?(gender==='K'?'Jenter':'Gutter'):(gender==='K'?'Kvinner':'Menn');
const nrFormatDate = (date,long=false) => {
  if(!date || !Number.isFinite(Date.parse(date)))return '';
  return nrDays.format(new Date(date+'T12:00:00Z'))+(long?' '+date.slice(0,4):'');
};
const nrDistance = l => l.discipline.replace('10000 m','10 000 m')+(l.series==='indoor'?' inne':'');
const nrMixed = l => l.provider==='Kondis' && l.discipline==='3 km';
const nrCombined = l => Boolean(l.raceSources?.length || l.method==='history');
const nrProvider = l => nrCombined(l) ? 'Bratsberg' : l.provider;
const nrKey = l => [l.series,l.discipline].join('|');
const nrHref = id => '#norgesstatistikken/'+encodeURIComponent(id);
const nrValid = l => l && /^[a-z0-9-]+$/.test(l.id) && Object.hasOwn(nrScopes,l.scope) &&
  (l.scope==='all'?l.season===null:Number.isInteger(l.season)) && typeof l.age==='string' &&
  ['K','M'].includes(l.gender) && (l.scope!=='youth'||nrGroups.includes(l.group)) &&
  typeof l.discipline==='string' && Array.isArray(l.rows) && l.rows.length>0 &&
  l.rows.every(r=>r&&Number.isInteger(r.rank)&&r.rank>0&&typeof r.name==='string'&&typeof r.time==='string');

// Integer hundredths keep track precision and ties, including 4:09,1 = 4:09,10.
function nrHundredths(time){
  const m=/^(?:(\d+):)?(\d+):([0-5]\d)(?:,(\d{1,2}))?$/.exec(time);
  if(!m || (m[1] && Number(m[2])>=60))return NaN;
  return ((Number(m[1]||0)*60+Number(m[2]))*60+Number(m[3]))*100+Number((m[4]||'').padEnd(2,'0'));
}

/** One input per season, event, sex and provider. Never pool different sources.
 *  A missing age qualifies only where the entire source band fits.
 *  Anonymous times below top 100 still count towards later club positions.
 */
export function cumulativeYouthLists(source,season){
  if(!Array.isArray(source?.bands)||!Number.isInteger(source.season)||source.season>season||
    !['K','M'].includes(source.gender)||!nrDistances.includes(source.discipline))return [];
  const {gender,discipline,provider,series,updatedAt}=source;
  const best=new Map();
  for(const band of source.bands){
    if(!Array.isArray(band?.rows)||!Number.isInteger(band.maxAge)||band.maxAge<1||band.maxAge>22)continue;
    for(const row of band.rows){
      const age=row?.age??band.maxAge, time=nrHundredths(row?.time);
      if(!Number.isInteger(age)||age<1||age>band.maxAge||!(time>0))continue;
      // The import resolves identities. Never combine namesakes on name alone.
      const key=row.athleteId||row.runnerId||row;
      if(!best.has(key)||time<best.get(key).time)best.set(key,{row,band,age,time});
    }
  }
  const sorted=[...best.values()].sort((a,b)=>a.time-b.time);
  const lists=[];
  for(const group of nrGroups){
    const limit=Number(group.slice(1));
    const eligible=sorted.filter(r=>r.age<limit);
    if(!eligible.length || (source.season<season&&!eligible.some(r=>nrClub(r.row))))continue;
    const bands=new Set(), rows=[];
    let rank=0;
    for(const [i,{row,band,time}] of eligible.entries()){
      bands.add(band);
      if(!i||time!==eligible[i-1].time)rank=i+1;
      if((rank<=100||nrClub(row))&&row.name)rows.push({...row,rank,sourceAge:band.age});
    }
    const sources=source.bands.filter(b=>bands.has(b)).map(({age,sourceUrl,threshold})=>({age,sourceUrl,threshold}));
    const slug=nrText(discipline).replace(/[^a-z0-9]/g,'');
    lists.push({
      id:[source.season,group.toLowerCase(),slug,gender.toLowerCase()].join('-'),
      season:source.season,scope:'youth',gender,discipline,series,provider,updatedAt,group,
      age:'Under '+limit+' år',method:'cumulative',listSize:eligible.length,
      sourceUrl:sources[0].sourceUrl,sources,rows
    });
  }
  return lists.filter(nrValid);
}

/** Bridge the already reviewed Norwegian road-marathon selection into the common format. */
export function nationalLists(snapshot,marathon){
  if(snapshot?.schemaVersion!==1 || !Number.isInteger(snapshot.season) || !Array.isArray(snapshot.lists))return [];
  const lists=snapshot.lists.filter(l=>nrValid(l)&&l.scope!=='youth'&&!(l.scope==='all'&&l.discipline==='2000 m'));
  if(Array.isArray(snapshot.youth)){
    for(const source of snapshot.youth)lists.push(...cumulativeYouthLists(source,snapshot.season));
  }
  for(const source of marathon?.sources||[]){
    if(marathon.year!==snapshot.season || lists.some(l=>l.scope==='open'&&l.discipline==='Maraton'&&l.gender===source.gender))continue;
    const rows=selectMarathonEntries(marathon,{gender:source.gender}).map(r=>({
      rank:r.rank,sourceRank:r.sourceRank,sourceId:r.sourceId,name:r.name,bratsberg:r.club==='Bratsberg',
      athleteId:r.athleteId,time:r.time,event:r.eventName,date:r.date,birthYear:r.birthYear
    }));
    if(rows.length)lists.push({
      id:'maraton-'+source.gender.toLowerCase(),season:marathon.year,scope:'open',gender:source.gender,
      group:'Åpen',age:'Åpen',series:'km',discipline:'Maraton',provider:'Kondis',sourceUrl:source.url,
      updatedAt:source.updatedAt,method:'national',listSize:source.rowCount||rows.length,rows,
      raceSources:source.supplement?[source.supplement]:[],
      note:!source.supplement&&source.includesValencia===false?'Valencia er foreløpig ikke med.':''
    });
  }
  return lists;
}

export function filterNationalRows(rows,{query='',onlyClub=false}={}){
  const tokens=nrText(query).trim().split(/\s+/).filter(Boolean);
  return rows.filter(r=>{
    if(onlyClub&&!nrClub(r))return false;
    if(!tokens.length)return true;
    const str=nrText([r.name,r.event,r.time,r.date,nrClub(r)?'Bratsberg':'',r.list?.discipline,r.list?.group].join(' '));
    return tokens.every(t=>str.includes(t));
  });
}

function nrSource(l,label=l.provider){
  const title=esc(label);
  try{
    const link=new URL(l.sourceUrl);
    if(link.protocol==='https:'&&!link.username&&!link.password)
      return `<a href="${esc(link.href)}" target="_blank" rel="noopener noreferrer" aria-label="Åpne ${title}">${title} <span aria-hidden="true">↗</span></a>`;
  }catch{}
  return title;
}
function nrCredits(){
  return `<aside class="nr-credits" aria-label="Kilder og takk">
    <p>En stor takk til <a href="https://www.kondis.no/statistikk" target="_blank" rel="noopener noreferrer">Kondis</a> for årslistene fra 3 km til maraton. Disse listene tilhører i sin helhet Kondis.</p>
    <p>Vi bruker også statistikk fra <a href="https://www.friidrett.no/resultater-og-statistikk/" target="_blank" rel="noopener noreferrer">Norges Friidrettsforbund</a> og <a href="https://worldathletics.org/records/" target="_blank" rel="noopener noreferrer">World Athletics</a>. Vi supplerer med resultater fra Sportsidioten og <a href="#resultater">Bratsbergs løpsarkiv</a>.</p>
  </aside>`;
}

// The race archive is only read here. Club supplements are never merged into the national table.
export function nationalSupplements(l,snapshot,races){
  if(!l||!Array.isArray(races)||!Array.isArray(snapshot?.supplements))return [];
  return snapshot.supplements.flatMap(ref=>{
    if(ref.scope!==l.scope||ref.season!==l.season||ref.discipline!==l.discipline)return [];
    const race=races.find(r=>r.id===ref.raceId);
    if(!race || !l.updatedAt || race.date<=l.updatedAt || Number(race.date.slice(0,4))!==l.season)return [];
    const finishers=race.results.filter(r=>r.gender===l.gender&&r.distance===l.discipline&&r.time&&r.name&&(!r.status||r.status==='finished'));
    return finishers.length?[{id:race.id,name:race.name,date:race.date,finishers}]:[];
  });
}
function nrSupplementDialog(extra){
  if(!extra.length)return '';
  return `<dialog class="nr-about nr-supplement" aria-labelledby="nr-extra-title">
    <form method="dialog"><button type="submit" aria-label="Lukk" autofocus>${nrIcon('close')}</button></form>
    <h3 id="nr-extra-title">Fra Bratsbergs løpsarkiv</h3>
    <p>Her ser du alle registrerte klubbtider i løpet. Årslisten viser bare den beste tiden per løper innenfor topp 100.</p>
    ${extra.map(race=>`<h4>${esc(race.name)} · ${esc(nrFormatDate(race.date,true))}</h4>
      <ul>${race.finishers.map(r=>`<li><span>${esc(r.name)}</span><strong>${esc(r.time)}</strong></li>`).join('')}</ul>
      <a href="#lop/${encodeURIComponent(race.id)}">Åpne løpet i arkivet →</a>`).join('')}
  </dialog>`;
}

function nrMeta(l,asOf,extra){
  const parts=l.scope==='youth'
    ? ['Beregnet av Bratsberg på grunnlag av '+(l.provider==='Kondis'
        ? nrSource(l,'Kondis’ aldersstatistikk')
        : '<button type="button" data-nr-info aria-haspopup="dialog">NFIFs aldersstatistikk</button>')]
    : ['Basert på '+nrSource(l)];
  if(l.method==='history'){
    parts[0]='Beregnet av Bratsberg · <button type="button" data-nr-info aria-haspopup="dialog">Se kilder og forbehold</button>';
    parts.push('Kontrollert '+nrFormatDate(l.checkedAt,true));
  }else if(l.updatedAt)parts.push(nrFormatDate(l.updatedAt,true));
  else if(l.checkedAt||asOf)parts.push('Hentet '+nrFormatDate(l.checkedAt||asOf,true));
  if(l.raceSources?.length){
    parts[0]='Beregnet av Bratsberg fra '+nrSource(l);
    for(const race of l.raceSources){
      const label=race.eventName.split(',')[0]+' '+nrFormatDate(race.date)+' hos '+race.name;
      parts.push(nrSource({sourceUrl:race.url},label));
    }
  }
  if(nrMixed(l))parts.push('Gateløp, baneløp og innendørsløp');
  if(l.scope==='open'&&l.provider==='Kondis'&&l.listSize)parts.push(l.listSize.toLocaleString('nb-NO')+' i grunnlisten');
  if(l.scope==='open'&&l.provider==='NFIF'&&l.series==='track')parts.push('Utendørs');
  if(l.period)parts.push('Sesong '+esc(l.period));
  if(l.scope==='youth')parts.push(esc(l.age));
  if(l.scope==='open')parts.push('Alle aldre');
  if(l.provider==='World Athletics')parts.push('Norsk utvalg');
  if(l.note)parts.push(esc(l.note));
  const count=extra.reduce((n,r)=>n+r.finishers.length,0);
  return parts.join(' · ')+(count?` <button type="button" data-nr-extra aria-haspopup="dialog">Se ${count} klubbtid${count===1?'':'er'}</button>`:'');
}
function nrExplanation(l){
  const note=[];
  if(l.method==='history')note.push('Beregnede plasseringer fra de tilgjengelige kildene. Årstall alene betyr at vi mangler full dato. Oversikten kan ha hull.');
  else if(l.method==='national')note.push('Topp 100 norske løpere på gate. Utøvere merket med stjerne hos Kondis er utelatt. Plassene er beregnet på nytt etter tid.');
  else if(l.provider==='Kondis'){
    note.push('Kondis fører enkelte bane- og inneløp i kilometerlistene. Merkingen følger originalen.');
    if(l.rows.some(r=>r.mark==='*'))note.push('Stjerne markerer utenlandsk statsborgerskap i kilden. Disse løperne er med i kildens rangering.');
  }
  if(l.raceSources?.length)note.push('Vi har supplert årslisten med publiserte løpsresultater. Bare beste tid per løper teller. Like tider deler plass.');
  if(l.scope==='youth')note.push('Hver løper teller én gang med sin beste publiserte tid. Like tider deler plass. Kildenes tidsgrenser kan variere mellom årskull.');
  if(l.method==='time')note.push('Plasseringen er én pluss antall raskere løpere i hovedlisten. Like tider deler plass.');
  if(l.provider==='World Athletics')note.push('Listen viser beste oppføring per norsk utøver i utvalget hos World Athletics. Det kan mangle tider som finnes hos Kondis.');
  if(l.provider==='NFIF' && l.scope==='all')note.push('Utendørs. Velg kjønn og øvelse i forbundets skjema for å se originalen.');
  if(l.provider==='NFIF' && l.scope==='open')note.push('Hovedlisten til Norges Friidrettsforbund. Løpere som står flere ganger i samme klasse, er tatt med én gang med sin beste tid.');
  if(l.series==='indoor')note.push('Plassene følger hele innendørssesongen.');
  return note.join(' ');
}
const nrOverviewId=(scope,year,group='')=>['klubb',scope,year||0,group||'alle'].join('-');
const nrHeading=(scope,detail)=>scope==='youth'?'Ungdom'+(detail?' · '+detail:''):nrScopes[scope];

export function nationalSelection(lists,season,route){
  const match=/^klubb-(open|youth|all)-(\d{1,4})-(alle|U16|U18|U20|U23)$/.exec(route||'');
  const overview=!!match;
  // Links to the former one-year track tables now lead to the corresponding U class.
  if(/^alle-tider-2000m-[km]$/.test(route||''))return nationalSelection(lists,season,'klubb-all-0-alle');
  const listId=String(route||'').replace(/^(\d{4}-u(?:16|18))-(?:14|15|16|17)-(?=\d+m-[km]$)/,'$1-');
  const current=lists.find(l=>l.id===listId) ||
    lists.find(l=>l.scope==='open'&&l.discipline==='Maraton'&&l.gender==='K') || lists[0];
  const scope=overview?match[1]:current.scope;
  const year=overview?(Number(match[2])||null):current.season;
  const group=scope!=='youth'?'':overview?(match[3]==='alle'?'':match[3]):current.group;
  const pool=lists.filter(l=>l.scope===scope&&l.season===year);
  const active=pool.filter(l=>!group||l.group===group);
  if(overview&&(!active.length||year>season))return nationalSelection(lists,season,'');
  const options=new Map();
  for(const l of active){
    const key=(scope==='youth'&&!group?l.group+'|':'')+nrKey(l);
    if(!options.has(key))options.set(key,[]);
    options.get(key).push(l);
  }
  const distances=[...options.values()].sort(([a],[b])=>nrDistances.indexOf(a.discipline)-nrDistances.indexOf(b.discipline)
    ||a.series.localeCompare(b.series,'nb')*-1||a.age.localeCompare(b.age,'nb'));
  return {scope,year,group,current:overview?null:current,pool,active,distances,overview};
}

function nrIcon(name){
  const shapes={
    search:'<circle cx="10" cy="10" r="6.7"/><path d="m15 15 6 6"/>',
    info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 7.5v.4"/>',
    arrow:'<path d="M4 12h16m-7-7 7 7-7 7"/>',
    grid:'<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M3 15h18M9 10v10"/>',
    close:'<path d="m6 6 12 12M6 18 18 6"/>',
    down:'<path d="m6 9 6 6 6-6"/>'
  };
  return `<svg class="nr-icon" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${shapes[name]}</svg>`;
}

function nrYouthSources(l){
  if(l?.scope!=='youth')return '';
  const items=l.sources.map(b=>{
    const label=b.age+' år';
    const link=l.provider==='NFIF'?nrSource(b,label):esc(label);
    return `<li><span>${link}</span>${b.threshold?`<span>under ${esc(b.threshold)}</span>`:''}</li>`;
  });
  const origin=l.provider==='Kondis'?nrSource(l):'Norges Friidrettsforbund';
  return `<h4>${esc(nrDistance(l))} · ${esc(nrClass(l))} · ${l.season}</h4>
    <p>Vi har brukt disse aldersklassene hos ${origin}.${l.provider==='Kondis'?' Tidsgrensene varierer, så det kan mangle resultater.':''}</p>
    <ul class="nr-limits">${items.join('')}</ul>`;
}
function nrDetails(l){
  if(!l)return '';
  if(l.method==='history'){
    const long=l.discipline.endsWith('maraton')||l.discipline==='Maraton';
    const links=Object.entries(l.sourceLinks).map(([provider,sourceUrl])=>
      nrSource({sourceUrl},provider==='WA'?'World Athletics':provider.startsWith('sevilla-')?'Sevilla':provider.startsWith('valencia-')?'Valencia':/^\d{4}$/.test(provider)?'Kondis '+provider:provider));
    return `<h4>${esc(nrDistance(l))} gjennom tidene</h4>
      <p>Bratsberg har samlet de beste tidene vi finner per løper. Vi bruker ${long?'NFIFs historiske hovedliste til og med 2013':'Kondis’ historiske oversikt'}, årslister fra Kondis og World Athletics. Vi tar også med kontrollerte løpsresultater. Vi viser delte plasser ved lik tid.</p>
      <p>Dette er vår beregning. Kildene dekker ulike år, og det kan mangle løp eller være brukt ulike navn og tidsgrunnlag.${long?' Enkelte årslister fra 2015 og 2017 mangler.':''}</p>
      <p class="nr-sources">${links.join(' · ')}</p>`;
  }
  if(l.raceSources?.length)return '<h4>Slik har vi supplert årslisten</h4>'+l.raceSources.map(s=>
    `<p>${esc(s.eventName.split(',')[0])} · ${esc(nrFormatDate(s.date,true))}. Vi har brukt ${s.author?esc(s.author)+'s resultatliste hos ':''}${nrSource({sourceUrl:s.url},s.name)}${s.verificationUrl?' og kontrollert mot '+nrSource({sourceUrl:s.verificationUrl},l.discipline==='Maraton'?'Kondis':'NFIF'):''}. Vi rangerer etter beste tid per løper. Originalen hos Kondis kan ha andre plasseringer.</p>`).join('');
  if(nrMixed(l))return '<h4>3 km og 3000 m</h4><p>Kondis inkluderer også mosjonsløp på bane og innendørs. Vi skriver ut merkingen ved løpsnavnet. På 3000 m følger vi NFIFs egen baneliste.</p>';
  return '';
}

function nrAbout(snapshot,current){
  return `<dialog class="nr-about" aria-labelledby="nr-about-title">
    <form method="dialog"><button type="submit" aria-label="Lukk" autofocus>${nrIcon('close')}</button></form>
    <h3 id="nr-about-title">Om statistikken</h3>
    <p>Oversikten ble oppdatert ${esc(nrFormatDate(snapshot.builtAt||snapshot.asOf,true))}. Hver kilde har sin egen oppdateringsdato.</p>
    ${nrDetails(current)}${nrYouthSources(current)}
    <h4>Hvordan beregner vi ungdomslistene?</h4>
    <p>Alderen er den løperen fyller i løpsåret. En 16-åring teller i U18, U20 og U23. Åpen klasse omfatter alle aldre og følger kildens egen liste. På bane bruker vi seniorlistene til NFIF.</p>
    <p>Bratsberg beregner plassene på nytt fra de publiserte tidene. Vi bruker beste tid per løper i hver øvelse. Like tider deler plass. Når årskullet er usikkert, viser vi aldersspennet fra kilden og teller bare løperen der hele aldersgruppen er under grensen.</p>
    <h4>Hvem står bak listene?</h4>
    <p>Kondis har utarbeidet og eier årslistene for kilometerdistansene, inkludert <a href="https://www.kondis.no/ungdom" target="_blank" rel="noopener noreferrer">ungdomslistene</a>. Vi er takknemlige for det omfattende arbeidet redaksjonen gjør for norsk løping.</p>
    <p>Banestatistikken kommer fra Norges Friidrettsforbund (NFIF). Under «Alle tider» kombinerer vi historiske lister, World Athletics og nyere løpsresultater. På halvmaraton og maraton bruker vi også Sportsidioten. Klubbarkivet alene gir ingen norgesplassering.</p>
    <h4>Hva betyr rødt?</h4>
    <p>På banelistene viser vi hvem som løp for Bratsberg IL. Kondis og World Athletics oppgir ikke alltid klubb. Der markerer vi løpere vi har identifisert i klubbregisteret. De kan ha representert en annen klubb da tiden ble satt.</p>
    <h4>Hvilke lister vises?</h4>
    <p>Vi viser de 100 første plassene med alle som deler siste plass. Har kilden færre, vises hele listen. Under «Kun Bratsberg» og i klubboversikten kan du også finne plasseringer lenger ned på bane og i ungdomsklassene. Hver plass gjelder den valgte kilden og klassen. Samme prestasjon kan stå i flere lister.</p>
    <p>For tidligere år viser vi et utvalg ungdomslister med treff i klubben. Kildene kan ha forskjellige tidsgrenser for hver aldersklasse.</p>
    <h4>Hvorfor kan tidene avvike?</h4>
    <p>Landslistene kan bruke en annen offisiell tid enn arrangørens nettotid. Vi beholder tiden som hører til plasseringen. Listene endrer verken personlige rekorder eller klubbrekorder.</p>
    </dialog>`;
}

function nrSelect(name,options,selected,kind){
  return `<label class="nr-picker"><span class="sr-only">${esc(name)}</span><select data-nr-picker="${kind}" aria-label="${esc(name)}">${options.map(([id,label])=>`<option value="${esc(id)}"${selected===id?' selected':''}>${esc(label)}</option>`).join('')}</select>${nrIcon('down')}</label>`;
}

function nrNav(lists,snapshot,v){
  const {scope,year,group,current,pool,overview}=v;
  function preferred(candidates,target){
    const preferredSex=target==='youth'?'M':'K';
    return candidates.find(l=>l.gender===preferredSex&&l.discipline===(target==='youth'?'5 km':'Maraton')&&(target!=='youth'||l.group==='U18'))
      || candidates.find(l=>l.rows.some(nrClub)) || candidates[0];
  }
  const tabs=Object.entries(nrScopes).map(([key,title])=>{
    const options=lists.filter(l=>l.scope===key&&(key==='all'||l.season===snapshot.season));
    const sameEvent=current&&current.season===snapshot.season&&key!=='all'
      ? options.filter(l=>nrKey(l)===nrKey(current)&&l.gender===current.gender) : [];
    const first=sameEvent.find(l=>l.group==='U18')||sameEvent[0]||preferred(options,key);
    if(!first)return '';
    const ref=scope===key?(current?.id||nrOverviewId(scope,year,group)):first.id;
    return `<a href="${nrHref(ref)}"${scope===key?' aria-current="page"':''}>${title}</a>`;
  }).join('');
  const years=[...new Set(lists.filter(l=>l.scope===scope).map(l=>l.season))].sort((a,b)=>b-a);
  const choices=years.map(y=>{
    const options=lists.filter(l=>l.scope===scope&&l.season===y);
    const near=options.filter(l=>l.group===group);
    const ref=overview?nrOverviewId(scope,y,near.length?group:''):(near.find(l=>l.gender===current.gender&&nrKey(l)===nrKey(current))||preferred(near.length?near:options,scope))?.id;
    return [ref,String(y)];
  });
  const season=scope==='all'?'':years.length>1?nrSelect('Velg år',choices,choices[years.indexOf(year)][0],'year'):`<span class="nr-year">${year}</span>`;
  let ages='';
  if(scope==='youth'){
    const groups=nrGroups.map(k=>{
      const filtered=pool.filter(l=>l.group===k);
      if(!filtered.length)return '';
      const choice=overview?nrOverviewId(scope,year,k):
        (filtered.find(l=>nrKey(l)===nrKey(current)&&l.gender===current.gender)||filtered.find(l=>l.discipline===current.discipline&&l.gender===current.gender)||filtered.find(l=>l.gender===current.gender&&l.discipline==='5 km')||preferred(filtered,scope)).id;
      return `<a href="${nrHref(choice)}"${k===group?' aria-current="page"':''}>${k}<span>Under ${k.slice(1)} år</span></a>`;
    }).join('');
    ages=`<nav class="nr-ages" aria-label="Aldersklasser">${overview?`<a href="${nrHref(nrOverviewId(scope,year))}"${!group?' aria-current="page"':''}>Alle</a>`:''}${groups}</nav>`;
  }
  return `<div class="nr-nav"><nav aria-label="Statistikklister">${tabs}</nav>${season}</div>${ages}`;
}

function nrMenu(v){
  const {year,group,scope,current,overview}=v;
  const summary=nrOverviewId(scope,year,group);
  const mobile=[[summary,'Klubboversikt']];
  let content=`<a href="${nrHref(summary)}" class="nr-jump"${overview?' aria-current="page"':''}>${nrIcon('grid')}Klubboversikt</a>`;
  for(const [km,title] of [[true,scope==='all'?'Gate':'Kondis'],[false,'Bane']]){
    const items=v.distances.filter(([l])=>(l.series==='km')===km);
    if(!items.length)continue;
    content+=`<div class="nr-railhead"><span>${title}</span><span title="Plasseringer fra Bratsberg, begge kjønn">BIL</span></div>`;
    for(const options of items){
      const active=options.includes(current);
      const list=options.find(l=>l.gender===current?.gender) || options.find(l=>l.rows.some(nrClub)) || options[0];
      const count=options.reduce((sum,l)=>sum+l.rows.filter(nrClub).length,0);
      const age=scope==='youth'&&!group?list.group:'',ageInfo=age?`<small>· ${age}</small>`:'';
      mobile.push([list.id,nrDistance(list)+(age?' · '+age:'')]);
      content+=`<a href="${nrHref(list.id)}"${active?' aria-current="page"':''}><span>${esc(nrDistance(list))} ${ageInfo}</span><b${count?'':' class="nr-none"'} aria-label="${count} plassering${count===1?'':'er'} fra Bratsberg, begge kjønn">${count||'–'}</b></a>`;
    }
  }
  return `<nav class="nr-rail" aria-label="Velg øvelse">${content}<p>Antall plasseringer fra Bratsberg for begge kjønn.</p></nav>
    <div class="nr-mobile">${nrSelect('Velg øvelse',mobile,overview?summary:current.id,'distance')}</div>`;
}
function nrToolbar(v,overviewSex,onlyClub,asOf,extra){
  const {current,scope,overview,active,group}=v;
  const options=overview?[]:active.filter(l=>nrKey(l)===nrKey(current));
  const genders=overview?['','K','M']:['K','M'].filter(g=>options.some(l=>l.gender===g));
  const genderTabs=genders.map(g=>{
    const text=g?nrSex(g,scope):'Begge';
    if(overview)return `<button type="button" data-nr-sex="${g}" aria-pressed="${g===overviewSex}">${text}</button>`;
    const dest=options.find(l=>l.gender===g);
    return `<a data-nr-sex="${g}" href="${nrHref(dest.id)}"${dest===current?' aria-current="page"':''}>${text}</a>`;
  }).join('');
  const title=overview?'Klubboversikt':nrDistance(current);
  const meta=overview?nrHeading(scope,group)+(scope==='youth'
    ? ' · Beregnet av Bratsberg fra alderslistene til Kondis og NFIF.'+(!group?' Samme tid kan telle i flere klasser.':'')
    : ' · Plass i hver øvelse og klasse'):nrMeta(current,asOf,extra);
  return `<div class="nr-tablehead"><div class="nr-headline"><h3 id="nr-name">${esc(title)}</h3><p>${meta}</p></div>
    <div class="nr-sex" role="group" aria-label="Velg kjønn">${genderTabs}</div></div>
    <div class="nr-tools"><label class="nr-search">${nrIcon('search')}<input type="search" autocomplete="off" aria-label="Søk etter løper, tid eller sted" placeholder="Søk i listen" aria-controls="nr-list"></label>
      ${overview?'':`<label class="nr-only"><input type="checkbox" aria-controls="nr-list" ${onlyClub?'checked':''}><span aria-hidden="true"></span>Kun Bratsberg</label>`}
    </div>
    <div id="nr-stats" class="nr-stats" role="status" aria-live="polite" aria-atomic="true"></div>`;
}

function nrOverview(v,sex){
  return v.active.filter(l=>!sex||l.gender===sex)
    .flatMap(l=>l.rows.filter(nrClub).map(r=>({...r,list:l})))
    .sort((a,b)=>nrRank(a,b)||a.name.localeCompare(b.name,'nb'));
}

export function renderNationalTable(rows,current,filtered=false){
  const overview=!current;
  const birth=current?.method==='national', youth=current?.scope==='youth';
  const longDate=current?.scope==='all'||!!current?.period;
  const header=`<tr><th scope="col" class="nr-rank">Nr.</th><th scope="col">Løper</th>${birth||youth?`<th scope="col" class="nr-born">${youth?'Alder':'Født'}</th>`:''}
    <th scope="col" class="nr-clock">Tid</th><th scope="col" class="nr-place">${overview?'Øvelse og klasse':'Løp / sted'}</th>
    <th scope="col" class="nr-last">${overview?'Liste':'Dato'}</th></tr>`;
  let last=0;
  const body=rows.map(r=>{
    const club=nrClub(r),l=r.list||current;
    const extra=!overview&&!filtered&&last<=100&&r.rank>100&&l.listSize>100&&r.rank>last+1;
    last=r.rank;
    const event=(r.event||'–').replace(/\(b\)/g,'(bane)').replace(/\(i\)/g,'(innendørs)');
    const name=esc(r.name)+(r.mark==='*'?'<sup>*</sup>':'');
    const date=nrFormatDate(r.date,longDate)||String(r.year||l.season||'–');
    const link=nrHref(l.id)+'/'+r.rank;
    const label=nrDistance(l)+' · '+nrClass(l);
    const age=youth?(r.age??r.sourceAge):null;
    const detail=overview?label:(age?age+' år · ':'')+event+(r.date||r.year?' · '+date:'');
    const button=overview?`<a class="nr-target" href="${link}" aria-label="Vis ${esc(label)} i ${esc(nrProvider(l))} for ${esc(r.name)}">${esc(nrProvider(l))} ${nrIcon('arrow')}</a>`:'';
    const ariaRank=r.sourceRank&&r.sourceRank!==r.rank?` title="Plass ${esc(r.sourceRank)} på Kondis’ ufiltrerte liste"`:'';
    // Only three columns are always visible. A colspan over hidden columns
    // would create phantom columns and squeeze the mobile table.
    const divider=extra?`<tr class="nr-rest"><th colspan="3" scope="rowgroup">Flere plasseringer fra Bratsberg</th>
      ${birth||youth?'<td class="nr-born"></td>':''}<td class="nr-place"></td><td class="nr-last"></td></tr>`:'';
    return divider+`<tr data-nr-rank="${esc(r.rank)}"${club?' class="'+(overview?'nr-local':'nr-red')+'"':''}>
        <td class="nr-rank"${ariaRank}>${esc(r.rank)}</td>
        <th scope="row"><div class="nr-athlete">${overview?`<a href="${link}">${name}</a>`:`<span>${name}</span>`}
          ${club&&!overview?'<span class="nr-bil">Bratsberg</span>':''}</div>
          <span class="nr-condensed">${esc(detail)}</span></th>
        ${birth||youth?`<td class="nr-born">${esc(age||r.birthYear||'–')}</td>`:''}
        <td class="nr-clock">${esc(r.time)}${overview?nrIcon('arrow'):''}</td>
        <td class="nr-place">${overview?esc(label):esc(event)}</td>
        <td class="nr-last">${overview?button:r.date?`<time datetime="${esc(r.date)}">${esc(date)}</time>`:esc(date)}</td>
      </tr>`;
  }).join('');
  return `<table class="nr-table${overview?' nr-club-table':''}">
    <caption class="sr-only">${overview?'Bratsbergs plasseringer':esc(nrDistance(current)+' · '+nrClass(current)+' · '+(current.season||'Alle tider'))}</caption>
    <thead>${header}</thead><tbody>${body}</tbody></table>`;
}

export function mountNationalRankings(root,data){
  if(!root)return {render(){},close(){}};
  let snapshot,lists,v,pending,requested='',targetRank=0,query='',onlyClub=false,overviewSex='';
  const localView=location.protocol==='file:'||['localhost','127.0.0.1','[::1]'].includes(location.hostname);
  let review,draft;
  function prepareLists(){
    if(!pending)pending=(async()=>{
      snapshot=typeof data.nationalRankings==='string'?await getJSON(data.nationalRankings):data.nationalRankings;
      lists=nationalLists(snapshot,data.marathonTop);
      if(!lists.length)throw new Error('Ingen statistikk tilgjengelig');
      if(localView){
        try{review=nationalReview(checkNationalResults(lists,data));}
        catch(error){console.error('Resultatsjekken kunne ikke fullføres.',error);}
      }
    })();
    return pending;
  }
  // Run once in the background on the editor's Mac. Public visitors still load the lists on demand.
  if(localView){
    const preload=()=>prepareLists().catch(()=>{pending=null;});
    if(typeof requestIdleCallback==='function')requestIdleCallback(preload,{timeout:1600});
    else setTimeout(preload,0);
  }
  function drawRows(){
    const {overview,current}=v;
    const full=overview?nrOverview(v,overviewSex):current.rows;
    const entries=overview||onlyClub||query.trim()||targetRank>100?full:full.filter(r=>r.rank<=100);
    const selected=filterNationalRows(entries,{query,onlyClub:!overview&&onlyClub});
    const club=full.filter(nrClub),top=club.filter(r=>r.rank<=10).length;
    const people=new Set(club.map(r=>r.athleteId||r.name)).size;
    const combined=overview&&v.scope==='youth'&&!v.group;
    const results=combined?new Set(club.map(r=>[r.athleteId||r.name,r.list.gender,nrKey(r.list)].join('|'))).size:0;
    const count=overview?`${club.length} plassering${club.length===1?'':'er'}`:`${club.length} fra Bratsberg`;
    const status=query.trim()||(!overview&&onlyClub)?`${selected.length} av ${entries.length}`:
      (overview?`${people} løper${people===1?'':'e'}`:entries.length<100?`Alle ${entries.length} i kilden`:entries.at(-1).rank>100?'Topp 100 + klubb':'Topp 100');
    root.querySelector('#nr-stats').innerHTML=`<span><i></i><strong>${count}</strong>${combined?`<span> · ${results} resultat${results===1?'':'er'}</span>`:top?`<span> · ${top} på topp 10</span>`:''}</span><span>${status}</span>`;
    const table=root.querySelector('#nr-list');
    if(!selected.length){
      const noClub=!query.trim()&&!club.length;
      table.innerHTML=`<div class="nr-empty"><strong>${noClub?'Ingen registrerte treff fra Bratsberg':'Ingen treff på søket'}</strong><p>${noClub?'Dette gjelder bare de valgte listene.':'Prøv et annet navn, en tid eller et sted.'}</p>
      ${noClub&&overview?'':`<button type="button" data-nr-clear>Vis hele listen</button>`}</div>`;
    }else{
      table.innerHTML=renderNationalTable(selected,current,Boolean(query.trim()||onlyClub));
    }
  }
  function draw(){
    if(localView&&requested==='kontroll'){
      root.innerHTML=review?(draft||review).html():'<p class="nr-empty">Resultatsjekken kunne ikke fullføres. Last inn siden på nytt.</p>';
      return;
    }
    const prev=document.activeElement;
    const focusRef=prev&&root.contains(prev)?prev.getAttribute('href'):null;
    const picker=prev?.dataset.nrPicker;
    const previous=v?.current;
    v=nationalSelection(lists,snapshot.season,requested);
    const sameEvent=previous&&v.current&&previous.season===v.current.season&&
      previous.gender===v.current.gender&&nrKey(previous)===nrKey(v.current);
    if(!sameEvent||targetRank)query='';
    overviewSex='';
    const extra=nationalSupplements(v.current,snapshot,data.races);
    const note=v.overview?'Velg en løper for å åpne den aktuelle listen. Plasseringene gjelder hver sin klasse og øvelse.':nrExplanation(v.current);
    root.innerHTML=`<header class="nr-header"><div><div class="nr-kicker"><i aria-hidden="true"></i>Bratsberg Friidrett</div>
      <h2 id="national-title">Bratsberg i <span>norgesstatistikken<b>.</b></span></h2></div>
      <button class="nr-info" type="button" data-nr-info aria-label="Om statistikken" aria-haspopup="dialog">${nrIcon('info')}<span>Om statistikken</span></button></header>
      ${nrCredits()}${localView?'<a class="nc-open" href="#norgesstatistikken/kontroll">Resultatsjekk '+(review?'<b>'+review.count()+'</b>':'(feil)')+' →</a>':''}${nrNav(lists,snapshot,v)}
      <div class="nr-layout">${nrMenu(v)}<section class="nr-sheet" aria-labelledby="nr-name">
        ${nrToolbar(v,overviewSex,onlyClub,snapshot.asOf,extra)}
        <div id="nr-list"></div>
        <footer class="nr-foot">${v.overview?'':v.scope==='youth'?'<button type="button" data-nr-info aria-haspopup="dialog">Se alderslistene</button>':nrCombined(v.current)?'<button type="button" data-nr-info aria-haspopup="dialog">Se kilder</button>':nrSource(v.current)}<p>${esc(note)}</p></footer>
      </section></div>${nrAbout(snapshot,v.current)}${nrSupplementDialog(extra)}`;
    root.querySelector('input[type="search"]').value=query;
    drawRows();
    const target=targetRank?root.querySelector(`.nr-red[data-nr-rank="${targetRank}"]`):null;
    if(target){
      target.classList.add('nr-highlight');
      target.tabIndex=-1;
      target.focus({preventScroll:true});
      const rect=target.getBoundingClientRect();
      if(rect.top<48||rect.bottom>window.innerHeight)target.scrollIntoView({behavior:'instant',block:'center'});
    }else if(root.querySelector('.nr-nav').getBoundingClientRect().top<0){
      root.querySelector('.nr-nav').scrollIntoView({behavior:'instant',block:'start'});
    }
    if(!target&&(focusRef||picker)){
      const next=Array.from(root.querySelectorAll('a,select')).find(el=>picker?el.dataset.nrPicker===picker:el.getAttribute('href')===focusRef&&el.offsetWidth>0);
      next?.focus({preventScroll:true});
    }
  }
  root.addEventListener('click',e=>{
    if(e.target.closest('[data-nc-restore]')){draft=null;draw();return;}
    const filter=e.target.closest('[data-nc-filter]'),decision=e.target.closest('[data-nc-done]');
    if(review&&(filter||decision)){
      if(filter)(draft||review).select(filter.dataset.ncFilter);
      else review.toggle(Number(decision.dataset.ncDone));
      draw();
      const active=root.querySelector('[data-nc-filter][aria-pressed=true]');
      active?.focus({preventScroll:true});
      return;
    }
    if(e.target.closest('[data-nr-info]'))root.querySelector('.nr-about').showModal();
    if(e.target.closest('[data-nr-extra]'))root.querySelector('.nr-supplement').showModal();
    if(e.target.closest('.nr-supplement a'))root.querySelector('.nr-supplement').close();
    if(e.target.closest('[data-nr-retry]')){pending=null;render(requested);}
    const sex=e.target.closest('button[data-nr-sex]');
    if(sex){
      overviewSex=sex.dataset.nrSex;
      root.querySelectorAll('button[data-nr-sex]').forEach(b=>b.setAttribute('aria-pressed',String(b===sex)));
      drawRows();
    }
    if(e.target.closest('[data-nr-clear]')){
      targetRank=0;
      query='';
      const input=root.querySelector('input[type="search"]');
      input.value='';
      if(!v.overview){onlyClub=false;root.querySelector('input[type="checkbox"]').checked=false;}
      drawRows();input.focus({preventScroll:true});
    }
  });
  root.addEventListener('input',e=>{
    if(e.target.type==='search'){targetRank=0;query=e.target.value;drawRows();}
  });
  root.addEventListener('change',async e=>{
    if(review&&e.target.matches('[data-nc-upload]')){
      const input=e.target,file=input.files[0];
      if(!file)return;
      try{
        input.disabled=true;
        const text=await file.text();
        if(!root.contains(input))return;
        draft=nationalReview(checkRaceFile(lists,data,JSON.parse(text)));
        draw();
      }catch(error){
        const message=root.querySelector('[data-nc-error]');
        if(message)message.textContent=error instanceof SyntaxError?'Filen inneholder ugyldig JSON. Prøv en annen fil.':error.message;
        input.value='';input.disabled=false;
      }
      return;
    }
    if(e.target.dataset.nrPicker)location.hash=nrHref(e.target.value);
    if(e.target.type==='checkbox'){targetRank=0;onlyClub=e.target.checked;drawRows();}
  });
  async function render(id='',rank){
    requested=id||'';
    targetRank=Number.isInteger(Number(rank))&&Number(rank)>0?Number(rank):0;
    if(lists?.length){draw();return;}

    root.innerHTML='<p class="loading" role="status">Henter norgesstatistikken …</p>';
    try{
      await prepareLists();
      draw();
    }catch(error){
      lists=null;pending=null;
      root.innerHTML='<div class="empty-state"><h2 id="national-title">Bratsberg i norgesstatistikken</h2><p>Vi kunne ikke hente statistikken.</p><button type="button" class="solid-button" data-nr-retry>Prøv igjen</button></div>';
      console.error(error);
    }
  }
  return {render,close(){root.querySelectorAll('dialog[open]').forEach(d=>d.close());}};
}
