const marathonSearchText = value => String(value ?? '').toLocaleLowerCase('nb-NO')
  .replace(/æ/g,'ae').replace(/ø/g,'o').normalize('NFD').replace(/[\u0300-\u036f]/g,'');
/** Filters never renumber the national ranking or modify the source snapshot. */
export function selectMarathonEntries(snapshot,{gender='K',query='',onlyBratsberg=false}={}){
  const terms=marathonSearchText(query).trim().split(/\s+/).filter(Boolean);
  return (snapshot?.entries||[]).filter(row=>row.gender===gender &&
    (!onlyBratsberg||row.club==='Bratsberg') &&
    terms.every(term=>marathonSearchText([row.name,row.club,row.eventName,row.time].join(' ')).includes(term)));
}

