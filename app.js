const $=id=>document.getElementById(id);
const select=$('sheetSelect'),title=$('sheetTitle'),wrap=$('tableWrap'),search=$('searchInput'),count=$('resultCount');
let excelData=null,gtfs=null,stationByKey=new Map(),timetableCache=new Map();
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const norm=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
const ROUTE_FALLBACK={L1:'Línea 1',L2:'Línea 2',L3:'Línea 3',L4:'Línea 4',L4A:'Línea 4A',L5:'Línea 5',L6:'Línea 6',MTN:'Tren Nos'};
function formatTime(seconds){
  if(seconds===null||seconds===undefined||!Number.isFinite(seconds))return '—';
  const day=Math.floor(seconds/86400),within=((seconds%86400)+86400)%86400;
  const h=Math.floor(within/3600),m=Math.floor((within%3600)/60);
  return String(h).padStart(2,'0')+':'+String(m).padStart(2,'0')+(day?' (+'+day+' día)':'');
}
function parseTime(value){
  const m=String(value||'').trim().match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  return m?Number(m[1])*3600+Number(m[2])*60+Number(m[3]||0):null;
}
function dateISO(){
  const now=new Date(),local=new Date(now.getTime()-now.getTimezoneOffset()*60000);
  return local.toISOString().slice(0,10);
}
function activeServices(dateValue){
  const date=dateValue.replace(/-/g,'');
  const weekday=new Date(dateValue+'T12:00:00').getDay();
  const dayNames=['sunday','monday','tuesday','wednesday','thursday','friday','saturday'];
  const active=new Set();
  gtfs.calendar.forEach(c=>{if(c.start_date<=date&&c.end_date>=date&&c[dayNames[weekday]]==='1')active.add(c.service_id);});
  gtfs.exceptions.forEach(e=>{if(e.date===date){if(e.exception_type==='1')active.add(e.service_id);else if(e.exception_type==='2')active.delete(e.service_id);}});
  return active;
}
function dateLabel(dateValue){
  const d=new Date(dateValue+'T12:00:00');
  return new Intl.DateTimeFormat('es-CL',{weekday:'long',day:'numeric',month:'long',year:'numeric'}).format(d);
}
function buildIndex(dateValue){
  if(timetableCache.has(dateValue))return timetableCache.get(dateValue);
  const active=activeServices(dateValue),byStation=new Map(),lastByStation=new Map();
  gtfs.trips.forEach((trip,tripIndex)=>{
    if(!active.has(trip[1]))return;
    trip[4].forEach((stopTime,pos)=>{
      const stop=gtfs.stops[stopTime[0]],stationKey=stop[1];
      if(!byStation.has(stationKey))byStation.set(stationKey,[]);
      const occurrence={tripIndex,pos,arrival:stopTime[1],departure:stopTime[2],pickup:stopTime[3]===1,dropoff:stopTime[4]===1,approximate:trip[5]===1,headway:trip[6]||0};
      if(occurrence.pickup)byStation.get(stationKey).push(occurrence);
      if(occurrence.pickup){
        const routeId=trip[0],direction=trip[2],key=routeId+'|'+direction;
        if(!lastByStation.has(stationKey))lastByStation.set(stationKey,new Map());
        const map=lastByStation.get(stationKey),prev=map.get(key);
        if(!prev||occurrence.departure>prev.departure)map.set(key,{routeId,direction,departure:occurrence.departure,arrival:occurrence.arrival,tripIndex,approximate:occurrence.approximate,headway:occurrence.headway});
      }
    });
  });
  byStation.forEach(list=>list.sort((a,b)=>a.departure-b.departure));
  const result={active,byStation,lastByStation};
  timetableCache.set(dateValue,result);
  if(timetableCache.size>8)timetableCache.delete(timetableCache.keys().next().value);
  return result;
}
function resolveStation(value){
  const key=norm(value);
  return gtfs.stations.find(s=>norm(s.name)===key)||gtfs.stations.find(s=>norm('Estación '+value)===norm(s.name))||null;
}
function stationName(key){
  return stationByKey.get(key)?.name||key;
}
function routeMeta(id){
  return gtfs.routeMap[id]||{id,name:ROUTE_FALLBACK[id]||id,color:'#52677d'};
}
function findJourneys(originValue,destinationValue,dateValue,departureSeconds,transferMinutes){
  const origin=resolveStation(originValue),destination=resolveStation(destinationValue);
  if(!origin||!destination)return {error:'Selecciona estaciones válidas del listado.'};
  if(origin.key===destination.key)return {error:'El origen y el destino son la misma estación.'};
  const index=buildIndex(dateValue);
  if(!index.active.size)return {error:'No hay servicios programados para esta fecha.'};
  const target=destination.key,queue=[{station:origin.key,time:departureSeconds,lastRoute:null,transfers:0,legs:[],visited:[origin.key],usedRoutes:[]}];
  const best=new Map(),found=[],signatures=new Set();let expanded=0;
  while(queue.length&&expanded<3500&&found.length<3){
    queue.sort((a,b)=>a.time-b.time);
    const state=queue.shift();expanded++;
    if(state.station===target&&state.legs.length){
      const signature=state.legs.map(l=>l.routeId+':'+l.fromKey+'>'+l.toKey).join('|');
      if(!signatures.has(signature)){signatures.add(signature);found.push(state);}
      continue;
    }
    const stateKey=state.station+'|'+(state.lastRoute||'-')+'|'+state.transfers;
    if(best.has(stateKey)&&best.get(stateKey)<state.time)continue;
    best.set(stateKey,state.time);
    const occurrences=index.byStation.get(state.station)||[];
    const seenDirection=new Map();
    for(const occurrence of occurrences){
      const trip=gtfs.trips[occurrence.tripIndex],routeId=trip[0],routeChange=state.lastRoute!==null&&state.lastRoute!==routeId;
      if(routeChange&&state.transfers>=3)continue;
      if(state.usedRoutes.includes(routeId)&&state.lastRoute!==routeId)continue;
      const minWait=routeChange?transferMinutes*60:0;
      if(occurrence.departure<state.time+minWait)continue;
      const directionKey=routeId+'|'+trip[2];
      const count=seenDirection.get(directionKey)||0;
      if(count>=2)continue;
      seenDirection.set(directionKey,count+1);
      const seq=trip[4],board=seq[occurrence.pos],boardStop=gtfs.stops[board[0]];
      for(let j=occurrence.pos+1;j<seq.length;j++){
        const row=seq[j];if(row[4]!==1)continue;
        const stop=gtfs.stops[row[0]],nextStation=stop[1];
        if(nextStation===state.station||state.visited.includes(nextStation))continue;
        const leg={routeId,routeName:routeMeta(routeId).name,color:routeMeta(routeId).color,direction:trip[2],fromKey:state.station,toKey:nextStation,from:stationName(state.station),to:stationName(nextStation),departure:occurrence.departure,arrival:row[1],wait:occurrence.departure-state.time,transfer:routeChange?occurrence.departure-state.time:null,approximate:trip[5]===1,headway:trip[6]||0};
        const next={station:nextStation,time:row[1],lastRoute:routeId,transfers:state.transfers+(routeChange?1:0),legs:[...state.legs,leg],visited:[...state.visited,nextStation],usedRoutes:state.usedRoutes.includes(routeId)?state.usedRoutes:[...state.usedRoutes,routeId]};
        if(nextStation===target){
          const signature=next.legs.map(l=>l.routeId+':'+l.fromKey+'>'+l.toKey).join('|');
          if(!signatures.has(signature)){signatures.add(signature);found.push(next);}
        }else{
          const nextKey=next.station+'|'+next.lastRoute+'|'+next.transfers;
          if(!best.has(nextKey)||next.time<best.get(nextKey))queue.push(next);
        }
      }
    }
  }
  return {journeys:found.sort((a,b)=>a.time-b.time),expanded,dateValue,transferMinutes};
}
function renderJourneys(result,origin,destination,dateValue){
  const box=$('plannerResults');
  if(result.error){box.innerHTML='<div class="empty-state"><strong>'+esc(result.error)+'</strong><span>Revisa la fecha y las estaciones seleccionadas.</span></div>';return;}
  if(!result.journeys.length){
    box.innerHTML='<div class="no-route"><strong>No encontramos una combinación para esos criterios</strong><p>No se encontró una secuencia de servicios que permita llegar desde '+esc(origin)+' hasta '+esc(destination)+' en la fecha y hora seleccionadas.</p><small>Prueba una hora de salida anterior o reduce el margen mínimo de transbordo. La búsqueda considera los viajes publicados en el GTFS, no incidencias ni cambios operacionales en tiempo real.</small></div>';return;
  }
  let html='<div class="results-heading"><strong>'+result.journeys.length+' itinerario(s) encontrado(s)</strong><span>'+esc(dateLabel(dateValue))+'</span></div>';
  result.journeys.forEach((journey,i)=>{
    html+='<article class="route-card"><div class="route-top"><span class="route-number">'+(i+1)+'</span><div class="route-summary"><strong>'+journey.transfers+' transbordo(s)</strong><span>'+journey.legs.length+' tramo(s) · '+(journey.legs.some(l=>l.approximate)?'incluye frecuencia estimada':'horario programado GTFS')+'</span></div><div class="route-times"><span>Salida</span><strong>'+formatTime(journey.legs[0].departure)+'</strong><span>Llegada</span><strong>'+formatTime(journey.time)+'</strong></div></div><div class="route-legs">';
    journey.legs.forEach((leg,j)=>{
      html+='<div class="route-leg"><span class="line-dot" style="background:'+esc(leg.color)+'"></span><div class="leg-copy"><strong>'+esc(leg.routeName)+' · dirección '+esc(leg.direction)+(leg.approximate?' · frecuencia estimada':'')+'</strong><span>'+esc(leg.from)+' → '+esc(leg.to)+'</span></div><div class="leg-time"><strong>'+formatTime(leg.departure)+'</strong><span>'+formatTime(leg.arrival)+'</span></div></div>';
      if(j<journey.legs.length-1){
        const next=journey.legs[j+1],wait=next.departure-leg.arrival;
        html+='<div class="connection"><span>↳ Transbordo en <strong>'+esc(leg.to)+'</strong></span><span>Espera disponible: <strong>'+Math.floor(wait/60)+' min '+String(wait%60).padStart(2,'0')+' s</strong> · mínimo configurado: '+result.transferMinutes+' min</span></div>';
      }
    });
    html+='</div></article>';
  });
  html+='<p class="other-routes">La búsqueda usa horarios programados por viaje. Los tiempos de transbordo se aplican como margen mínimo configurable; no son una medición en tiempo real del desplazamiento dentro de la estación.</p>';
  box.innerHTML=html;
}
function runPlanner(){
  if(!gtfs)return;
  const origin=$('originInput').value.trim(),destination=$('destinationInput').value.trim(),date=$('plannerDate').value,time=parseTime($('plannerTime').value),transfer=Number($('transferMinutes').value);
  if(!date||time===null){$('plannerResults').innerHTML='<div class="empty-state"><strong>Completa fecha y hora</strong><span>Selecciona cuándo deseas iniciar el viaje.</span></div>';return;}
  if(date<gtfs.feedStart||date>gtfs.feedEnd){$('plannerResults').innerHTML='<div class="no-route"><strong>Fecha fuera de la vigencia del GTFS</strong><p>Este archivo cubre del '+gtfs.feedStart+' al '+gtfs.feedEnd+'.</p></div>';return;}
  renderJourneys(findJourneys(origin,destination,date,time,transfer),origin,destination,date);
}
function renderLastTrains(){
  if(!gtfs)return;
  const station=resolveStation($('lastStationInput').value.trim()),date=$('lastDate').value,box=$('lastTrainResults');
  if(!station){box.innerHTML='<div class="empty-state"><strong>Selecciona una estación</strong><span>Escribe o elige una estación del listado.</span></div>';return;}
  if(!date||date<gtfs.feedStart||date>gtfs.feedEnd){box.innerHTML='<div class="no-route"><strong>Fecha fuera de la vigencia del GTFS</strong><p>El feed cubre del '+gtfs.feedStart+' al '+gtfs.feedEnd+'.</p></div>';return;}
  const index=buildIndex(date),map=index.lastByStation.get(station.key);
  if(!map||!map.size){box.innerHTML='<div class="empty-state"><strong>No hay salidas programadas</strong><span>No se encontraron servicios para esta estación y fecha.</span></div>';return;}
  const rows=[...map.values()].sort((a,b)=>b.departure-a.departure);
  let html='<div class="results-heading"><strong>Últimos servicios en '+esc(station.name)+'</strong><span>'+esc(dateLabel(date))+'</span></div><div class="last-table-wrap"><table class="last-table"><thead><tr><th>Línea / servicio</th><th>Dirección</th><th>Última salida</th></tr></thead><tbody>';
  rows.forEach(row=>{
    const meta=routeMeta(row.routeId);
    html+='<tr><td><span class="line-dot" style="background:'+esc(meta.color)+'"></span><strong>'+esc(meta.name)+'</strong></td><td>'+esc(row.direction)+'</td><td class="last-time">'+formatTime(row.departure)+(row.approximate?'<small class="estimate-tag">Estimado · cada '+Math.round(row.headway/60)+' min</small>':'')+'</td></tr>';
  });
  html+='</tbody></table></div><p class="other-routes">Se muestra la última salida publicada desde esta estación por línea y dirección. En Tren Nos se estima desde la última ventana de frecuencia y el intervalo publicado; no es una hora exacta confirmada ni una confirmación de operación en tiempo real.</p>';
  box.innerHTML=html;
}
function renderSheet(index){
  const sheet=excelData.sheets[index];title.textContent=sheet.name;search.value='';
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
  ['planner','last','sheets'].forEach(key=>$(key+'Panel').hidden=key!==mode);
  document.querySelectorAll('.mode-button').forEach(button=>{const active=button.dataset.mode===mode;button.classList.toggle('active',active);button.setAttribute('aria-pressed',String(active));});
}
function setDateLimits(){
  ['plannerDate','lastDate'].forEach(id=>{const el=$(id);el.min=gtfs.feedStart;el.max=gtfs.feedEnd;el.value=dateISO();if(el.value<el.min)el.value=el.min;if(el.value>el.max)el.value=el.max;});
}
Promise.all([fetch('data.json').then(r=>{if(!r.ok)throw new Error('No se pudo cargar data.json');return r.json();}),fetch('gtfs-data.json').then(r=>{if(!r.ok)throw new Error('No se pudo cargar gtfs-data.json');return r.json();})]).then(([excel,feed])=>{
  excelData=excel;gtfs=feed;gtfs.routeMap=Object.fromEntries(gtfs.routes.map(r=>[r.id,r]));stationByKey=new Map(gtfs.stations.map(s=>[s.key,s]));
  excelData.sheets.forEach((sheet,index)=>{const option=document.createElement('option');option.value=index;option.textContent=sheet.name;select.appendChild(option);});
  renderSheet(0);
  const names=gtfs.stations.map(s=>s.name).sort((a,b)=>a.localeCompare(b,'es'));
  ['stationOptions','lastStationOptions'].forEach(id=>{const list=$(id);names.forEach(name=>{const option=document.createElement('option');option.value=name;list.appendChild(option);});});
  setDateLimits();
  $('gtfsSource').textContent='GTFS '+gtfs.version+' · '+gtfs.feedStart+' a '+gtfs.feedEnd;
  $('searchRoute').disabled=false;$('showLastTrains').disabled=false;
  const exactCount=gtfs.trips.filter(t=>t[5]===0).length,estimatedCount=gtfs.trips.filter(t=>t[5]===1).length;
  $('plannerStatus').textContent=exactCount.toLocaleString('es-CL')+' viajes con horario exacto de Metro · '+estimatedCount.toLocaleString('es-CL')+' salidas estimadas por frecuencia de Tren Nos.';
  $('lastStatus').textContent='Selecciona estación y fecha para consultar el último servicio por línea y sentido.';
}).catch(error=>{
  $('plannerResults').innerHTML='<div class="no-route"><strong>No fue posible cargar el GTFS</strong><p>'+esc(error.message)+'</p><small>La pestaña Excel sigue disponible. Si este mensaje persiste, comprueba que gtfs-data.json se encuentre en la raíz del proyecto.</small></div>';
  $('lastTrainResults').innerHTML='<div class="empty-state"><strong>Datos GTFS no disponibles</strong><span>'+esc(error.message)+'</span></div>';
  fetch('data.json').then(r=>r.json()).then(data=>{excelData=data;excelData.sheets.forEach((sheet,index)=>{const option=document.createElement('option');option.value=index;option.textContent=sheet.name;select.appendChild(option);});renderSheet(0);}).catch(()=>{wrap.innerHTML='<div class="loading">No fue posible cargar los datos Excel.</div>';});
});
select.addEventListener('change',()=>renderSheet(Number(select.value)));
search.addEventListener('input',applySearch);
$('clearSearch').addEventListener('click',()=>{search.value='';applySearch();search.focus();});
document.querySelectorAll('.mode-button').forEach(button=>button.addEventListener('click',()=>setMode(button.dataset.mode)));
$('searchRoute').addEventListener('click',runPlanner);
$('showLastTrains').addEventListener('click',renderLastTrains);
$('lastStationInput').addEventListener('keydown',e=>{if(e.key==='Enter')renderLastTrains();});
$('lastDate').addEventListener('change',()=>{if($('lastStationInput').value.trim())renderLastTrains();});
$('swapStations').addEventListener('click',()=>{const a=$('originInput'),b=$('destinationInput');[a.value,b.value]=[b.value,a.value];});
['originInput','destinationInput','plannerTime'].forEach(id=>$(id).addEventListener('keydown',e=>{if(e.key==='Enter')runPlanner();}));
