import {esc} from './data.js';

const marathonSearchText = value => String(value ?? '').toLocaleLowerCase('nb-NO')
  .replace(/æ/g,'ae').replace(/ø/g,'o').normalize('NFD').replace(/[\u0300-\u036f]/g,'');
const marathonDate = value => new Intl.DateTimeFormat('nb-NO',{
  day:'numeric',month:'short',timeZone:'Europe/Oslo'
}).format(new Date(value+'T12:00:00Z'));

/** Filters never renumber the national ranking or modify the source snapshot. */
export function selectMarathonEntries(snapshot,{gender='K',query='',onlyBratsberg=false}={}){
  const terms=marathonSearchText(query).trim().split(/\s+/).filter(Boolean);
  return (snapshot?.entries||[]).filter(row=>row.gender===gender &&
    (!onlyBratsberg||row.club==='Bratsberg') &&
    terms.every(term=>marathonSearchText([row.name,row.club,row.eventName,row.time].join(' ')).includes(term)));
}

function marathonSourceLink(source){
  try{
    const url=new URL(source?.url);
    if(url.protocol==='https:' && !url.username && !url.password){
      return `<a href="${esc(url.href)}" target="_blank" rel="noopener noreferrer">Kondis: ${source.gender==='K'?'kvinner':'menn'} <span aria-hidden="true">↗</span></a>`;
    }
  }catch{}
  return 'Kondis';
}

export function renderMarathonRows(entries){
  return entries.map(row=>`<tr${row.club==='Bratsberg'?' class="marathon-club-row"':''}>
    <td class="marathon-rank">${esc(row.rank)}</td>
    <th scope="row" class="marathon-name"><span>${esc(row.name)}</span>${row.club==='Bratsberg'?'<span class="marathon-club-label">Bratsberg</span>':''}</th>
    <td class="marathon-birth">${row.birthYear?esc(row.birthYear):'—'}</td>
    <td class="marathon-time">${esc(row.time)}</td>
    <td class="marathon-event">${esc(row.eventName)}</td>
    <td class="marathon-date"><time datetime="${esc(row.date)}">${esc(marathonDate(row.date))}</time></td>
  </tr>`).join('');
}

export function mountMarathonTop(root,snapshot){
  if(!root)return {render(){}};
  if(snapshot?.loadError||!snapshot?.entries?.length){
    root.innerHTML='<div class="empty-state"><h2 id="marathon-title">Maratontoppen</h2><p>Årslisten kunne ikke hentes. Prøv å laste siden på nytt.</p></div>';
    return {render(){}};
  }
  let gender='K',query='',onlyBratsberg=false;
  root.innerHTML=`<header class="marathon-heading">
      <div><p class="marathon-eyebrow">Norge <span aria-hidden="true">/</span> 42,195 km</p><h2 id="marathon-title">Maratontoppen<span>.</span></h2><p class="marathon-intro">Årets 100 raskeste kvinner og menn. Bratsberg i rødt.</p></div>
      <div class="marathon-year" aria-label="År ${esc(snapshot.year)}">${esc(snapshot.year)}</div>
    </header>
    <div class="marathon-source-status"><p id="marathon-source-date"></p><p id="marathon-source-note"></p></div>
    <div class="marathon-controls">
      <div class="marathon-gender" role="group" aria-label="Velg maratonliste"><button type="button" data-marathon-gender="K" aria-pressed="true">Kvinner</button><button type="button" data-marathon-gender="M" aria-pressed="false">Menn</button></div>
      <label class="marathon-search"><span class="sr-only">Søk etter løper, klubb eller løp</span><input type="search" autocomplete="off" placeholder="Søk etter løper, klubb eller løp" aria-controls="marathon-table"></label>
      <label class="marathon-club-filter"><input type="checkbox" aria-controls="marathon-table"><span>Kun Bratsberg</span></label>
    </div>
    <div class="marathon-summary"><p id="marathon-club-summary"></p><p id="marathon-result-count" role="status" aria-live="polite" aria-atomic="true"></p></div>
    <div class="marathon-table-wrap" tabindex="0" role="region" aria-label="Maratontoppen, rull sidelengs for alle kolonner">
      <table id="marathon-table" class="marathon-table"><caption class="sr-only"></caption>
        <colgroup><col class="marathon-col-rank"><col class="marathon-col-name"><col class="marathon-col-birth"><col class="marathon-col-time"><col class="marathon-col-event"><col class="marathon-col-date"></colgroup>
        <thead><tr><th scope="col">Nr.</th><th scope="col">Løper</th><th scope="col" class="marathon-birth">Født</th><th scope="col" class="marathon-time">Tid</th><th scope="col">Løp / sted</th><th scope="col">Dato</th></tr></thead><tbody></tbody>
      </table>
    </div>
    <footer class="marathon-footer"><p><span class="marathon-red-key" aria-hidden="true"></span>Bratsberg Friidrett</p><div class="marathon-source-links">${(snapshot.sources||[]).map(marathonSourceLink).join('')}</div></footer>
    <details class="marathon-method"><summary>Om listen og rangeringen</summary><div><p>Årsbeste per løper fra Kondis’ publiserte hovedliste for ${esc(snapshot.year)}. Vi viser de 100 raskeste norske løperne i hver klasse med registrert gatetid, fra løp i hele verden. Like tider får samme plassering.</p><p>Utenlandske statsborgere merket (*) i kilden, innendørs-/banetider, passeringstider og tilleggslister for avvikende løyper er utelatt. Plasseringene er derfor beregnet på nytt. Listen kan mangle resultater.</p><p>Bratsberg er koblet mot klubbens utøverregister. Tider og fødselsår er gjengitt fra Kondis. Denne årsstatistikken er ikke en oversikt over personlige rekorder.</p><p>Kontrollert ${esc(marathonDate(snapshot.checkedAt))} ${esc(snapshot.checkedAt.slice(0,4))}.</p></div></details>`;
  const tbody=root.querySelector('tbody');
  function render(){
    const all=selectMarathonEntries(snapshot,{gender});
    const shown=selectMarathonEntries(snapshot,{gender,query,onlyBratsberg});
    const clubCount=all.filter(row=>row.club==='Bratsberg').length;
    const source=(snapshot.sources||[]).find(item=>item.gender===gender);
    const label=gender==='K'?'Kvinner':'Menn';
    root.querySelector('caption').textContent=`Maratontoppen ${snapshot.year} – ${label.toLowerCase()}. Årsbeste på gate. Bratsberg er markert i rødt og med klubbnavn.`;
    root.querySelector('#marathon-source-date').textContent=source?.updatedAt
      ?`Kondis-listen · oppdatert ${marathonDate(source.updatedAt)} ${source.updatedAt.slice(0,4)}`:'Kondis-listen';
    root.querySelector('#marathon-source-note').textContent=source?.includesValencia===false
      ?'Årslisten er ennå ikke oppdatert etter Valencia.':'';
    root.querySelector('#marathon-club-summary').innerHTML=`<span class="marathon-red-key" aria-hidden="true"></span><strong>${clubCount}</strong> fra Bratsberg i topp ${all.length}`;
    root.querySelector('#marathon-result-count').textContent=`${label} · ${shown.length} av ${all.length} løpere`;
    root.querySelectorAll('[data-marathon-gender]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.marathonGender===gender)));
    tbody.innerHTML=shown.length?renderMarathonRows(shown):'<tr><td colspan="6" class="marathon-empty">Ingen treff. Prøv et annet søk eller slå av klubbfilteret.</td></tr>';
  }
  root.querySelectorAll('[data-marathon-gender]').forEach(button=>button.addEventListener('click',()=>{gender=button.dataset.marathonGender;render();}));
  root.querySelector('input[type="search"]').addEventListener('input',event=>{query=event.target.value;render();});
  root.querySelector('input[type="checkbox"]').addEventListener('change',event=>{onlyBratsberg=event.target.checked;render();});
  render();
  return {render};
}
