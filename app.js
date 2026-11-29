const select=document.getElementById('sheetSelect');
const title=document.getElementById('sheetTitle');
const wrap=document.getElementById('tableWrap');
const search=document.getElementById('searchInput');
const count=document.getElementById('resultCount');
const plannerResults=document.getElementById('plannerResults');
let dataset=null;
let network=null;
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const TRANSFERS=[
  ['San Pablo','L1','L5'],['Estación Central','L1','TN'],['Los Héroes','L1','L2'],
  ['Universidad de Chile','L1','L3'],['Baquedano','L1','L5'],['Los Leones','L1','L6'],
  ['Tobalaba','L1','L4'],['Puente Cal y Canto','L2','L3'],['Santa Ana','L2','L5'],
  ['Franklin','L2','L6'],['La Cisterna','L2','L4A'],['Plaza de Armas','L3','L5'],
  ['Irrarázaval','L3','L5'],['Ñuñoa','L3','L6'],['Plaza Egaña','L3','L4'],
  ['Vicuña Mackenna','L4','L4A'],['Vicente Valdés','L4','L5'],['Ñuble','L5','L6'],
  ['Lo Valledor','L6','TN']
];
const LINE_SHEETS=[
  ['L1','Linea 1'],['L2','Linea 2'],['L3','Linea 3'],['L4','Linea 4'],
  ['L4A','Linea 4A'],['L5','Linea 5'],['L6','Linea 6'],['TN','Tren Nos-Estación Central']
];
const LINE_NAMES={L1:'Línea 1',L2:'Línea 2',L3:'Línea 3',L4:'Línea 4',L4A:'Línea 4A',L5:'Línea 5',L6:'Línea 6',TN:'Tren Nos–Estación Central'};
const LINE_COLORS={L1:'#df3b43',L2:'#d4a900',L3:'#8c55a5',L4:'#1675b9',L4A:'#26a69a',L5:'#16865c',L6:'#7b4b9d',TN:'#34495e'};
function normalizeStation(value){
  let key=String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
  if(key==='irarrazaval'||key==='irrarazaval')key='irrarazaval';
  return key;
}
function parseMinutes(value){
  const match=String(value||'').trim().match(/^(\d{1,2}):(\d{2})$/);
  return match?Number(match[1])*60+Number(match[2]):null;
}
function formatTime(minutes){
  if(minutes===null||minutes===undefined)return '—';
  const h=Math.floor(minutes/60)%24,m=minutes%60;
  return String(h).padStart(2,'0')+':'+String(m).padStart(2,'0');
}
function buildNetwork(data){
  const lines={};
  for(const [id,sheetName] of LINE_SHEETS){
    const sheet=data.sheets.find(s=>s.name===sheetName);
    if(!sheet)continue;
    const headerIndex=sheet.rows.findIndex(row=>(row[0]?.v||'').trim()==='Estación:');
    if(headerIndex<0)continue;
    const header=sheet.rows[headerIndex],directionCols=[];
    header.forEach((cell,index)=>{
      const value=String(cell?.v||'').trim();
      if(index>=2&&value&&value!=='Cierre Estación:'&&value!=='Cierre Boleterías:'&&value!=='Estación:')directionCols.push({index,name:value});
    });
    const stations=[];
    for(const row of sheet.rows.slice(headerIndex+1)){
      const name=String(row[0]?.v||'').trim();
      if(!name)continue;
      const times={};
      directionCols.forEach(d=>{const value=parseMinutes(row[d.index]?.v);if(value!==null)times[d.name]=value;});
      stations.push({name,key:normalizeStation(name),times});
    }
    lines[id]={id,name:LINE_NAMES[id],directions:directionCols.map(d=>d.name),stations};
  }
  const nodes=new Map(),adjacency=new Map(),byStation=new Map();
  for(const line of Object.values(lines)){
    line.stations.forEach((station,index)=>{
      const key=line.id+'|'+index,node={key,lineId:line.id,index,station:station.name,stationKey:station.key};
      nodes.set(key,node);adjacency.set(key,[]);
      if(!byStation.has(station.key))byStation.set(station.key,[]);
      byStation.get(station.key).push(node);
    });
    for(let i=0;i<line.stations.length-1;i++){
      const a=line.id+'|'+i,b=line.id+'|'+(i+1);
      adjacency.get(a).push({to:b,type:'ride'});adjacency.get(b).push({to:a,type:'ride'});
    }
  }
  for(const [stationName,lineA,lineB] of TRANSFERS){
    const key=normalizeStation(stationName);
    const a=byStation.get(key)?.find(n=>n.lineId===lineA),b=byStation.get(key)?.find(n=>n.lineId===lineB);
    if(a&&b){adjacency.get(a.key).push({to:b.key,type:'transfer'});adjacency.get(b.key).push({to:a.key,type:'transfer'});}
  }
  return {lines,nodes,adjacency,byStation};
}
function directionFor(line,fromIndex,toIndex){return toIndex>fromIndex?line.directions[0]:line.directions[1];}
function timeAt(line,index,direction){return line.stations[index]?.times?.[direction]??null;}
function makeSegments(path,edges){
  const segments=[];let start=path[0],end=path[0];
  for(let i=0;i<edges.length;i++){
    const next=path[i+1];
    if(edges[i].type==='transfer'){
      segments.push({lineId:start.lineId,startIndex:start.index,endIndex:end.index,from:start.station,to:end.station});
      start=next;end=next;
    }else end=next;
  }
  segments.push({lineId:start.lineId,startIndex:start.index,endIndex:end.index,from:start.station,to:end.station});
  return segments;
}
function evaluateSegments(segments){
  const legs=segments.map(segment=>{
    const line=network.lines[segment.lineId],direction=directionFor(line,segment.startIndex,segment.endIndex);
    return {...segment,lineName:line.name,direction,departure:timeAt(line,segment.startIndex,direction),arrival:timeAt(line,segment.endIndex,direction)};
  });
  const connections=[];
  for(let i=0;i<legs.length-1;i++){
    const incoming=legs[i],outgoing=legs[i+1],margin=(outgoing.departure??-Infinity)-(incoming.arrival??Infinity);
    connections.push({station:incoming.to,arrival:incoming.arrival,departure:outgoing.departure,margin,compatible:margin>0});
  }
  return {legs,connections,compatible:connections.every(c=>c.compatible),departure:legs[0]?.departure??null,arrival:legs.at(-1)?.arrival??null,transfers:connections.length,stops:segments.reduce((n,s)=>n+Math.abs(s.endIndex-s.startIndex),0)};
}
function findRoutes(origin,destination){
  const originKey=normalizeStation(origin),destinationKey=normalizeStation(destination);
  const starts=network.byStation.get(originKey)||[],targets=new Set((network.byStation.get(destinationKey)||[]).map(n=>n.key));
  if(!starts.length||!targets.size)return {routes:[],found:false};
  const queue=starts.map(node=>({path:[node],edges:[],transfers:0}));
  const candidates=[];let cursor=0,expanded=0;
  while(cursor<queue.length&&expanded<18000&&candidates.length<300){
    const current=queue[cursor++];expanded++;
    const last=current.path[current.path.length-1];
    if(targets.has(last.key)&&current.path.length>1){candidates.push(evaluateSegments(makeSegments(current.path,current.edges)));continue;}
    for(const edge of network.adjacency.get(last.key)||[]){
      const transferCount=current.transfers+(edge.type==='transfer'?1:0);
      if(transferCount>4||current.path.some(node=>node.key===edge.to))continue;
      queue.push({path:[...current.path,network.nodes.get(edge.to)],edges:[...current.edges,edge],transfers:transferCount});
    }
  }
  const unique=new Map();
  for(const route of candidates){
    const key=route.legs.map(l=>l.lineId+':'+l.from+'>'+l.to).join('|');
    if(!unique.has(key))unique.set(key,route);
  }
  const all=[...unique.values()].sort((a,b)=>b.departure-a.departure||a.transfers-b.transfers||a.stops-b.stops);
  return {routes:all.filter(r=>r.compatible).slice(0,5),blocked:all.filter(r=>!r.compatible).slice(0,3),found:all.length>0};
}
function renderRoutes(result,origin,destination){
  if(!result.found){
    plannerResults.innerHTML='<div class="empty-state"><strong>No encontramos un recorrido</strong><span>Revisa los nombres de las estaciones. La red considerada se limita a las líneas y combinaciones incluidas en el Excel.</span></div>';return;
  }
  if(!result.routes.length){
    const detail=result.blocked[0],failed=detail?.connections.find(c=>!c.compatible);
    plannerResults.innerHTML='<div class="no-route"><strong>No se pudo validar una conexión de último tren</strong><p>Encontramos una ruta en la red, pero las horas registradas no permiten confirmar el transbordo de '+esc(failed?.station||'la ruta')+'. '+(failed?('El tren de llegada figura a las '+formatTime(failed.arrival)+' y el de salida a las '+formatTime(failed.departure)+'.'):'')+'</p><small>Esto no descarta que un tren anterior permita conectar: el Excel no contiene frecuencias ni horarios de todos los servicios.</small></div>';return;
  }
  let html='<div class="results-heading"><strong>'+result.routes.length+' alternativa'+(result.routes.length===1?'':'s')+' con compatibilidad horaria</strong><span>'+esc(origin)+' → '+esc(destination)+'</span></div>';
  result.routes.forEach((route,index)=>{
    html+='<article class="route-card"><div class="route-top"><span class="route-number">'+(index+1)+'</span><div class="route-summary"><strong>'+route.transfers+' transbordo'+(route.transfers===1?'':'s')+'</strong><span>'+route.stops+' estaciones de recorrido</span></div><div class="route-times"><span>Salida</span><strong>'+formatTime(route.departure)+'</strong><span>Llegada</span><strong>'+formatTime(route.arrival)+'</strong></div></div><div class="route-legs">';
    route.legs.forEach((leg,i)=>{
      html+='<div class="route-leg"><span class="line-dot" style="background:'+LINE_COLORS[leg.lineId]+'"></span><div class="leg-copy"><strong>'+esc(leg.lineName)+' · dirección '+esc(leg.direction)+'</strong><span>'+esc(leg.from)+' → '+esc(leg.to)+'</span></div><div class="leg-time"><strong>'+formatTime(leg.departure)+'</strong><span>'+formatTime(leg.arrival)+'</span></div></div>';
      if(i<route.connections.length){const c=route.connections[i];html+='<div class="connection"><span>↳ Transbordo en <strong>'+esc(c.station)+'</strong></span><span>Margen horario: <strong>'+c.margin+' min</strong> ('+formatTime(c.arrival)+' → '+formatTime(c.departure)+')</span></div>';}
    });
    html+='</div></article>';
  });
  if(result.blocked.length)html+='<p class="other-routes">Hay otras rutas posibles en la red que no superan la comparación de horarios de conexión.</p>';
  plannerResults.innerHTML=html;
}
function runPlanner(){
  const origin=document.getElementById('originInput').value.trim(),destination=document.getElementById('destinationInput').value.trim();
  if(!origin||!destination){plannerResults.innerHTML='<div class="empty-state"><strong>Completa ambas estaciones</strong><span>Indica dónde comienza y termina tu recorrido.</span></div>';return;}
  if(normalizeStation(origin)===normalizeStation(destination)){plannerResults.innerHTML='<div class="empty-state"><strong>El origen y el destino son iguales</strong><span>Selecciona dos estaciones diferentes.</span></div>';return;}
  renderRoutes(findRoutes(origin,destination),origin,destination);
}
function renderSheet(index){
  const sheet=dataset.sheets[index];title.textContent=sheet.name;search.value='';
  let html='<table class="excel"><tbody>';
  sheet.rows.forEach((row,ri)=>{
    html+='<tr data-row="'+ri+'">';
    row.forEach((cell,ci)=>{
      const st=cell.s||{},css=[];
      if(st.bg)css.push('background:'+st.bg);if(st.color)css.push('color:'+st.color);
      if(st.fontSize)css.push('font-size:'+st.fontSize+'pt');if(st.align)css.push('text-align:'+st.align);
      if(st.valign)css.push('vertical-align:'+st.valign);
      if(sheet.widths){const w=sheet.widths[colLetter(ci+1)];if(w)css.push('min-width:'+Math.max(45,Math.round(w*7))+'px');}
      const classes=[st.bold?'bold':'',st.italic?'italic':'',st.wrap?'wrap':''].filter(Boolean).join(' ');
      html+='<td class="'+classes+'" style="'+css.join(';')+'">'+esc(cell.v)+'</td>';
    });html+='</tr>';
  });html+='</tbody></table>';wrap.innerHTML=html;applySearch();
}
function colLetter(n){let s='';while(n){const r=(n-1)%26;s=String.fromCharCode(65+r)+s;n=Math.floor((n-1)/26);}return s;}
function applySearch(){
  const q=search.value.trim().toLocaleLowerCase('es'),rows=[...wrap.querySelectorAll('tbody tr')];let shown=0;
  rows.forEach(row=>{const match=!q||row.textContent.toLocaleLowerCase('es').includes(q);row.hidden=!match;if(match)shown++;});
  count.textContent=q?shown+' de '+rows.length+' filas':'';
}
function setMode(mode){
  const planner=mode==='planner';document.getElementById('plannerPanel').hidden=!planner;document.getElementById('sheetsPanel').hidden=planner;
  document.querySelectorAll('.mode-button').forEach(button=>{const active=button.dataset.mode===mode;button.classList.toggle('active',active);button.setAttribute('aria-pressed',String(active));});
}
fetch('data.json').then(response=>{if(!response.ok)throw new Error('No se pudo cargar data.json');return response.json();}).then(data=>{
  dataset=data;network=buildNetwork(data);
  dataset.sheets.forEach((sheet,index)=>{const option=document.createElement('option');option.value=index;option.textContent=sheet.name;select.appendChild(option);});
  renderSheet(0);
  const stationNames=[...new Set(Object.values(network.lines).flatMap(line=>line.stations.map(s=>s.name)))].sort((a,b)=>a.localeCompare(b,'es'));
  const datalist=document.getElementById('stationOptions');stationNames.forEach(name=>{const option=document.createElement('option');option.value=name;datalist.appendChild(option);});
  document.getElementById('searchRoute').disabled=false;
}).catch(error=>{
  plannerResults.innerHTML='<div class="empty-state"><strong>No fue posible cargar los horarios</strong><span>'+esc(error.message)+'</span></div>';
  wrap.innerHTML='<div class="loading">No fue posible cargar los datos.</div>';
});
select.addEventListener('change',()=>renderSheet(Number(select.value)));
search.addEventListener('input',applySearch);
document.getElementById('clearSearch').addEventListener('click',()=>{search.value='';applySearch();search.focus();});
document.querySelectorAll('.mode-button').forEach(button=>button.addEventListener('click',()=>setMode(button.dataset.mode)));
document.getElementById('searchRoute').addEventListener('click',runPlanner);
document.getElementById('swapStations').addEventListener('click',()=>{const a=document.getElementById('originInput'),b=document.getElementById('destinationInput');[a.value,b.value]=[b.value,a.value];});
['originInput','destinationInput'].forEach(id=>document.getElementById(id).addEventListener('keydown',event=>{if(event.key==='Enter')runPlanner();}));