const $=id=>document.getElementById(id);
const select=$('sheetSelect'),title=$('sheetTitle'),wrap=$('tableWrap'),search=$('searchInput'),count=$('resultCount');
let excelData=null,gtfs=null,stationByKey=new Map(),timetableCache=new Map(),redts=null,busData=null;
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
  const includeExpress=$('showExpress')?.checked!==false;
  const cacheKey=dateValue+'|express:'+includeExpress;
  if(timetableCache.has(cacheKey))return timetableCache.get(cacheKey);
  const active=activeServices(dateValue),byStation=new Map(),firstByStation=new Map(),lastByStation=new Map();
  gtfs.trips.forEach((trip,tripIndex)=>{
    if(!active.has(trip[1]))return;
    if(!includeExpress&&trip[7]===1)return;
    trip[4].forEach((stopTime,pos)=>{
      const stop=gtfs.stops[stopTime[0]],stationKey=stop[1];
      if(!byStation.has(stationKey))byStation.set(stationKey,[]);
      const occurrence={tripIndex,pos,arrival:stopTime[1],departure:stopTime[2],pickup:stopTime[3]===1,dropoff:stopTime[4]===1,approximate:trip[5]===1,headway:trip[6]||0};
      if(occurrence.pickup)byStation.get(stationKey).push(occurrence);
      if(occurrence.pickup){
        const routeId=trip[0],terminalRow=trip[4][trip[4].length-1],terminalStop=terminalRow?gtfs.stops[terminalRow[0]]:null;
        // No mostrar un tren como salida en dirección a la misma estación donde termina.
        // El terminal del itinerario define el destino real, no el trip_headsign.
        if(terminalStop&&norm(stationName(terminalStop[1]))===norm(stationName(stationKey)))return;
        const direction=terminalStop?stationName(terminalStop[1]):trip[2],key=routeId+'|'+norm(direction);
        if(!firstByStation.has(stationKey))firstByStation.set(stationKey,new Map());
        if(!lastByStation.has(stationKey))lastByStation.set(stationKey,new Map());
        const firstMap=firstByStation.get(stationKey),firstPrev=firstMap.get(key);
        const row={routeId,direction,departure:occurrence.departure,arrival:occurrence.arrival,tripIndex,approximate:occurrence.approximate,headway:occurrence.headway};
        if(!firstPrev||occurrence.departure<firstPrev.departure)firstMap.set(key,row);
        const lastMap=lastByStation.get(stationKey),lastPrev=lastMap.get(key);
        if(!lastPrev||occurrence.departure>lastPrev.departure)lastMap.set(key,row);
      }
    });
  });
  byStation.forEach(list=>list.sort((a,b)=>a.departure-b.departure));
  const result={active,byStation,firstByStation,lastByStation};
  timetableCache.set(cacheKey,result);
  if(timetableCache.size>16)timetableCache.delete(timetableCache.keys().next().value);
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
function findJourneys(originValue,destinationValue,dateValue,departureSeconds,transferMinutes,requiredFirstRoute=null){
  const origin=resolveStation(originValue),destination=resolveStation(destinationValue);
  if(!origin||!destination)return {error:'Selecciona estaciones válidas del listado.'};
  if(origin.key===destination.key)return {error:'El origen y el destino son la misma estación.'};
  const index=buildIndex(dateValue);
  if(!index.active.size)return {error:'No hay servicios programados para esta fecha.'};
  const target=destination.key,queue=[],best=new Map(),found=[],signatures=new Set();
  const stateKey=state=>state.station+'|'+(state.lastRoute||'-')+'|'+state.transfers;
  const push=state=>{
    let i=queue.length;queue.push(state);
    while(i>0){const p=(i-1)>>1;if(queue[p].time<=state.time)break;queue[i]=queue[p];i=p;}
    queue[i]=state;
  };
  const pop=()=>{
    const first=queue[0],last=queue.pop();
    if(queue.length){
      let i=0;
      while(true){
        let child=i*2+1;if(child>=queue.length)break;
        if(child+1<queue.length&&queue[child+1].time<queue[child].time)child++;
        if(queue[child].time>=last.time)break;
        queue[i]=queue[child];i=child;
      }
      queue[i]=last;
    }
    return first;
  };
  const initial={station:origin.key,time:departureSeconds,lastRoute:null,transfers:0,legs:[],visited:[origin.key],usedRoutes:[]};
  push(initial);best.set(stateKey(initial),departureSeconds);
  let expanded=0;
  while(queue.length&&expanded<3500&&found.length<3){
    const state=pop(),currentKey=stateKey(state);
    if(state.time>best.get(currentKey))continue;
    expanded++;
    if(state.station===target&&state.legs.length){
      const signature=state.legs.map(l=>l.routeId+':'+l.fromKey+'>'+l.toKey).join('|');
      if(!signatures.has(signature)){signatures.add(signature);found.push(state);}
      continue;
    }
    const occurrences=index.byStation.get(state.station)||[],seenDirection=new Map();
    for(const occurrence of occurrences){
      const trip=gtfs.trips[occurrence.tripIndex],routeId=trip[0],routeChange=state.lastRoute!==null&&state.lastRoute!==routeId;
      if(state.legs.length===0&&requiredFirstRoute&&routeId!==requiredFirstRoute)continue;
      if(routeChange&&state.transfers>=3)continue;
      if(state.usedRoutes.includes(routeId)&&state.lastRoute!==routeId)continue;
      const minWait=routeChange?transferMinutes*60:0;
      if(occurrence.departure<state.time+minWait)continue;
      const directionKey=routeId+'|'+trip[2],count=seenDirection.get(directionKey)||0;
      if(count>=2)continue;
      seenDirection.set(directionKey,count+1);
      const seq=trip[4];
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
          const nextKey=stateKey(next),known=best.get(nextKey);
          if(known===undefined||next.time<known){best.set(nextKey,next.time);push(next);}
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
  let html='<div class="results-heading"><strong>'+result.journeys.length+' itinerario(s) encontrado(s)</strong><span>'+esc(dateLabel(dateValue))+(result.latestDeparture?' · última salida disponible':'')+'</span></div>';
  result.journeys.forEach((journey,i)=>{
    // Une segmentos consecutivos de la misma línea y dirección: no son transbordos.
    const displayLegs=[];
    journey.legs.forEach(leg=>{
      const prev=displayLegs[displayLegs.length-1];
      if(prev&&prev.routeId===leg.routeId&&prev.direction===leg.direction&&stationName(prev.toKey)===stationName(leg.fromKey)){
        prev.toKey=leg.toKey;prev.to=leg.to;prev.arrival=leg.arrival;
        prev.approximate=prev.approximate||leg.approximate;
      }else displayLegs.push({...leg});
    });
    const displayTransfers=displayLegs.slice(1).filter((leg,j)=>leg.routeId!==displayLegs[j].routeId).length;
    html+='<article class="route-card"><div class="route-top"><span class="route-number">'+(i+1)+'</span><div class="route-summary"><strong>'+displayTransfers+' transbordo(s)</strong><span>'+displayLegs.length+' tramo(s) · '+(displayLegs.some(l=>l.approximate)?'incluye frecuencia estimada':'horario programado GTFS')+'</span></div><div class="route-times"><span>Salida</span><strong>'+formatTime(displayLegs[0].departure)+'</strong><span>Llegada</span><strong>'+formatTime(journey.time)+'</strong></div></div><div class="route-legs">';
    displayLegs.forEach((leg,j)=>{
      html+='<div class="route-leg"><span class="line-dot" style="background:'+esc(leg.color)+'"></span><div class="leg-copy"><strong>'+esc(leg.routeName)+' · dirección '+esc(leg.direction)+(leg.approximate?' · frecuencia estimada':'')+'</strong><span>'+esc(leg.from)+' → '+esc(leg.to)+'</span></div><div class="leg-time"><strong>'+formatTime(leg.departure)+'</strong><span>'+formatTime(leg.arrival)+'</span></div></div>';
      if(j<displayLegs.length-1&&displayLegs[j+1].routeId!==leg.routeId){
        const next=displayLegs[j+1],wait=next.departure-leg.arrival;
        html+='<div class="connection"><span>↳ Transbordo en <strong>'+esc(leg.to)+'</strong></span><span>Espera disponible: <strong>'+Math.floor(wait/60)+' min '+String(wait%60).padStart(2,'0')+' s</strong> · mínimo configurado: '+result.transferMinutes+' min</span></div>';
      }
    });
    html+='</div></article>';
  });
  html+='<p class="other-routes">La búsqueda usa horarios programados por viaje. Los tiempos de transbordo se aplican como margen mínimo configurable; no son una medición en tiempo real del desplazamiento dentro de la estación.</p>';
  box.innerHTML=html;
}
function findLatestJourneys(originValue,destinationValue,dateValue,transferMinutes){
  const origin=resolveStation(originValue),destination=resolveStation(destinationValue);
  if(!origin||!destination)return {error:'Selecciona estaciones válidas del listado.'};
  if(origin.key===destination.key)return {error:'El origen y el destino son la misma estación.'};
  const index=buildIndex(dateValue),originDepartures=index.byStation.get(origin.key)||[];
  // Agrupa los route_id del GTFS por línea visible. Un mismo servicio comercial
  // puede venir dividido en varios route_id y no debe ocupar varias alternativas.
  const lines=new Map();
  originDepartures.forEach(item=>{
    const routeId=gtfs.trips[item.tripIndex][0],meta=routeMeta(routeId),lineKey=norm(meta.name);
    if(!lines.has(lineKey))lines.set(lineKey,{name:meta.name,routeIds:new Set(),latest:-1});
    const line=lines.get(lineKey);
    line.routeIds.add(routeId);
    line.latest=Math.max(line.latest,item.departure);
  });
  const orderedLines=[...lines.values()].sort((a,b)=>b.latest-a.latest);
  const journeys=[],seen=new Set();
  for(const line of orderedLines){
    let bestJourney=null;
    const candidates=originDepartures
      .filter(item=>line.routeIds.has(gtfs.trips[item.tripIndex][0]))
      .sort((a,b)=>b.departure-a.departure);
    for(const item of candidates){
      const routeId=gtfs.trips[item.tripIndex][0];
      const result=findJourneys(originValue,destinationValue,dateValue,item.departure,transferMinutes,routeId);
      if(!result.journeys.length)continue;
      const candidate=result.journeys[0];
      const signature=candidate.legs.map(leg=>norm(leg.routeName)+':'+leg.direction+':'+leg.fromKey+'>'+leg.toKey).join('|');
      if(seen.has(signature))continue;
      bestJourney=candidate;
      break;
    }
    if(bestJourney){
      const signature=bestJourney.legs.map(leg=>norm(leg.routeName)+':'+leg.direction+':'+leg.fromKey+'>'+leg.toKey).join('|');
      if(!seen.has(signature)){seen.add(signature);journeys.push(bestJourney);}
    }
    if(journeys.length===3)break;
  }
  journeys.sort((a,b)=>b.legs[0].departure-a.legs[0].departure||a.time-b.time);
  return {journeys,dateValue,transferMinutes,latestDeparture:true};
}

function findJourneysByLine(originValue,destinationValue,dateValue,departureSeconds,transferMinutes){
  const origin=resolveStation(originValue),destination=resolveStation(destinationValue);
  if(!origin||!destination)return {error:'Selecciona estaciones válidas del listado.'};
  if(origin.key===destination.key)return {error:'El origen y el destino son la misma estación.'};
  const index=buildIndex(dateValue),originDepartures=index.byStation.get(origin.key)||[];
  const lines=new Map();
  originDepartures.forEach(item=>{
    if(item.departure<departureSeconds)return;
    const routeId=gtfs.trips[item.tripIndex][0],meta=routeMeta(routeId),lineKey=norm(meta.name);
    if(!lines.has(lineKey))lines.set(lineKey,{name:meta.name,routeIds:new Set(),first:Infinity});
    const line=lines.get(lineKey);
    line.routeIds.add(routeId);
    line.first=Math.min(line.first,item.departure);
  });
  const journeys=[],signatures=new Set();
  const orderedLines=[...lines.values()].sort((a,b)=>a.first-b.first);
  for(const line of orderedLines){
    const candidates=originDepartures
      .filter(item=>item.departure>=departureSeconds&&line.routeIds.has(gtfs.trips[item.tripIndex][0]))
      .sort((a,b)=>a.departure-b.departure);
    for(const item of candidates){
      const routeId=gtfs.trips[item.tripIndex][0];
      const result=findJourneys(originValue,destinationValue,dateValue,item.departure,transferMinutes,routeId);
      if(!result.journeys.length)continue;
      const journey=result.journeys[0];
      const signature=journey.legs.map(leg=>norm(leg.routeName)+':'+leg.direction+':'+leg.fromKey+'>'+leg.toKey).join('|');
      if(signatures.has(signature))continue;
      signatures.add(signature);
      journeys.push(journey);
      break;
    }
    if(journeys.length===3)break;
  }
  journeys.sort((a,b)=>a.legs[0].departure-b.legs[0].departure||a.time-b.time);
  return {journeys,dateValue,transferMinutes};
}
function runPlanner(){
  if(!gtfs)return;
  const origin=$('originInput').value.trim(),destination=$('destinationInput').value.trim(),date=$('plannerDate').value,time=parseTime($('plannerTime').value),transfer=Number($('transferMinutes').value),latest=$('latestDepartureMode').checked;
  if(!date||(!latest&&time===null)){$('plannerResults').innerHTML='<div class="empty-state"><strong>'+(latest?'Selecciona la fecha del viaje':'Completa fecha y hora')+'</strong><span>Selecciona la fecha y los datos necesarios para consultar itinerarios.</span></div>';return;}
  if(date<gtfs.feedStart||date>gtfs.feedEnd){$('plannerResults').innerHTML='<div class="no-route"><strong>Fecha fuera de la vigencia del GTFS</strong><p>Este archivo cubre del '+gtfs.feedStart+' al '+gtfs.feedEnd+'.</p></div>';return;}
  renderJourneys(latest?findLatestJourneys(origin,destination,date,transfer):findJourneysByLine(origin,destination,date,time,transfer),origin,destination,date);
}
function renderLastTrains(){
  if(!gtfs)return;
  const station=resolveStation($('lastStationInput').value.trim()),date=$('lastDate').value,box=$('lastTrainResults'),mode=$('trainDepartureMode').value,first=mode==='first';
  const label=first?'Primeras':'Últimas';
  $('trainQueryTitle').textContent='¿A qué hora pasa el '+(first?'primer':'último')+' tren?';
  $('showLastTrains').textContent='Consultar '+(first?'primeros':'últimos')+' trenes';
  if(!station){box.innerHTML='<div class="empty-state"><strong>Selecciona una estación</strong><span>Escribe o elige una estación del listado.</span></div>';return;}
  if(!date||date<gtfs.feedStart||date>gtfs.feedEnd){box.innerHTML='<div class="no-route"><strong>Fecha fuera de la vigencia del GTFS</strong><p>El feed cubre del '+gtfs.feedStart+' al '+gtfs.feedEnd+'.</p></div>';return;}
  const index=buildIndex(date),map=(first?index.firstByStation:index.lastByStation).get(station.key);
  if(!map||!map.size){box.innerHTML='<div class="empty-state"><strong>No hay salidas programadas</strong><span>No se encontraron servicios para esta estación y fecha.</span></div>';return;}
  const rows=[...map.values()].sort((a,b)=>first?a.departure-b.departure:b.departure-a.departure);
  let html='<div class="results-heading"><strong>'+label+' salidas en '+esc(station.name)+'</strong><span>'+esc(dateLabel(date))+'</span></div><div class="last-table-wrap"><table class="last-table"><thead><tr><th>Línea / servicio</th><th>Dirección</th><th>'+label+' salidas</th></tr></thead><tbody>';
  rows.forEach(row=>{
    const meta=routeMeta(row.routeId);
    html+='<tr><td><span class="line-dot" style="background:'+esc(meta.color)+'"></span><strong>'+esc(meta.name)+'</strong></td><td>'+esc(row.direction)+'</td><td class="last-time">'+formatTime(row.departure)+(row.approximate?'<small class="estimate-tag">Estimado · cada '+Math.round(row.headway/60)+' min</small>':'')+'</td></tr>';
  });
  html+='</tbody></table></div><p class="other-routes">Se muestra la '+(first?'primera':'última')+' salida que permite abordar (pickup_type) por línea y dirección. Los trenes que solo pasan o terminan recorrido sin permitir subir no se cuentan. En Tren Nos se estima desde la '+(first?'primera':'última')+' ventana de frecuencia y el intervalo publicado; no es una hora exacta confirmada ni una confirmación de operación en tiempo real.</p>';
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
let redtsSearchColumns=[],redtsHiddenColumns=new Set(),redtsHeaderRowIndex=0,redtsTypeDayColumn=-1,redtsDayColumns={laboral:new Set(),sabado:new Set(),domingo:new Set()},redtsSelectedDay='todos';
function redtsNorm(value){return String(value??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('es').replace(/[^a-z0-9]/g,'');}
function redtsDayKey(value){
  const label=redtsNorm(value);
  if(label.includes('laboral')||label.includes('laborable')||label.includes('dln')||label.includes('habil')||label.includes('lunesaviernes'))return 'laboral';
  if(label.includes('sabado'))return 'sabado';
  if(label.includes('domingo'))return 'domingo';
  return null;
}
function configureRedtsColumns(sheet){
  let headerIndex=0,bestScore=-1;
  sheet.rows.slice(0,12).forEach((row,index)=>{
    const labels=row.map(cell=>redtsNorm(cell.v));
    const score=['codigo','usuario','servicio'].reduce((n,key)=>n+(labels.some(label=>label.includes(key))?1:0),0);
    if(score>bestScore){bestScore=score;headerIndex=index;}
  });
  redtsHeaderRowIndex=headerIndex;
  redtsSearchColumns=[];
  redtsHiddenColumns=new Set();
  redtsDayColumns={laboral:new Set(),sabado:new Set(),domingo:new Set()};
  const maxColumns=Math.max(0,...sheet.rows.map(row=>row.length));
  let dayHeaderRow=[];
  let bestDayHeaderScore=0;
  // Los encabezados de día no siempre están dentro de las primeras filas:
  // recorrer toda la hoja y elegir la fila con más etiquetas reconocibles.
  sheet.rows.forEach(row=>{
    const starts=[];
    row.forEach((cell,index)=>{
      const day=redtsDayKey(cell.v);
      if(day)starts.push({day,index});
    });
    if(starts.length>bestDayHeaderScore){
      bestDayHeaderScore=starts.length;
      dayHeaderRow=starts;
    }
  });
  dayHeaderRow.sort((a,b)=>a.index-b.index);
  // Solo aplicar el recorte cuando se identifican al menos dos bloques.
  if(dayHeaderRow.length>=2){
    dayHeaderRow.forEach((item,pos)=>{
      const next=dayHeaderRow[pos+1];
      const end=next?next.index:maxColumns;
      for(let col=item.index;col<end;col++)redtsDayColumns[item.day].add(col);
    });
  }
  const headers=sheet.rows[headerIndex]||[];
  redtsTypeDayColumn=headers.findIndex(cell=>redtsNorm(cell.v).includes('tipodia'));
  headers.forEach((cell,index)=>{
    const label=redtsNorm(cell.v);
    if(label.includes('codigo')||label.includes('usuario')||label.includes('servicio'))redtsSearchColumns.push(index);
    if(label.includes('tramohorario')||label.includes('unidaddeservicio')||label.includes('unidadservicio'))redtsHiddenColumns.add(index);
  });
  Object.entries(redtsDayColumns).forEach(([day,columns])=>{
    if(redtsSelectedDay!=='todos'&&day!==redtsSelectedDay)columns.forEach(index=>redtsHiddenColumns.add(index));
  });
}
function renderRedts(){
  const sheet=redts,target=document.getElementById('redtsTableWrap');
  configureRedtsColumns(sheet);
  document.getElementById('redtsSheetTitle').textContent=sheet.name;
  let html='<table class="excel redts-excel"><tbody>';
  sheet.rows.forEach((row,ri)=>{
    if(ri!==redtsHeaderRowIndex&&redtsSelectedDay!=='todos'&&redtsTypeDayColumn>=0&&redtsDayKey(row[redtsTypeDayColumn]?.v)!==redtsSelectedDay)return;
    html+='<tr data-row="'+ri+'">';row.forEach((cell,ci)=>{
    if(redtsHiddenColumns.has(ci))return;
    const st=cell.s||{},css=[];
    if(st.bg)css.push('background:'+st.bg);if(st.color)css.push('color:'+st.color);
    if(st.fontSize)css.push('font-size:'+st.fontSize+'pt');if(st.align)css.push('text-align:'+st.align);
    if(st.valign)css.push('vertical-align:'+st.valign);
    const letter=colLetter(ci+1),w=sheet.widths&&sheet.widths[letter];if(w)css.push('min-width:'+Math.max(45,Math.round(w*7))+'px');
    const classes=[st.bold?'bold':'',st.italic?'italic':'',st.wrap?'wrap':''].filter(Boolean).join(' ');
    html+='<td data-col="'+ci+'" class="'+classes+'" style="'+css.join(';')+'">'+esc(typeof cell.v==='string'&&/^\d{1,2}:\d{2}:\d{2}$/.test(cell.v.trim())?cell.v.trim().replace(/^(\d{1,2}:\d{2}):\d{2}$/,'$1'):cell.v)+'</td>';
  });html+='</tr>'});html+='</tbody></table>';target.innerHTML=html;applyRedtsSearch();
}
function applyRedtsSearch(){
  const q=redtsNorm(document.getElementById('redtsSearchInput').value);
  const rows=[...document.querySelectorAll('#redtsTableWrap tbody tr')];let shown=0,total=0;
  rows.forEach((row,index)=>{
    if(Number(row.dataset.row)===redtsHeaderRowIndex){row.hidden=false;return;}
    total++;
    const match=!q||[...row.cells].some(cell=>redtsSearchColumns.includes(Number(cell.dataset.col))&&redtsNorm(cell.textContent).includes(q));
    row.hidden=!match;if(match)shown++;
  });
  const dayLabel={todos:'Todos',laboral:'Laboral (DLN)',sabado:'Sábado',domingo:'Domingo'}[redtsSelectedDay];
  document.getElementById('redtsResultCount').textContent=q?shown+' de '+total+' filas':shown.toLocaleString('es-CL')+' filas · '+dayLabel;
}
function loadRedts(){return fetch('redts-data.json.gz.b64').then(r=>{if(!r.ok)throw Error('No se pudo cargar redts-data.json.gz.b64');return r.text()}).then(async b64=>{const bytes=Uint8Array.from(atob(b64.trim()),c=>c.charCodeAt(0));const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));const payload=await new Response(stream).json();const sheet=Array.isArray(payload.sheets)?payload.sheets[0]:payload;if(!sheet||!Array.isArray(sheet.rows))throw Error('La estructura de la tabla RED no es válida');sheet.rows=sheet.rows.map(row=>row.map(cell=>cell&&typeof cell==='object'&&Object.prototype.hasOwnProperty.call(cell,'v')?cell:{v:cell}));return sheet})}
function busDateKey(value){return value.replaceAll('-','');}
function busDayLabel(v){return ['lunes','martes','miércoles','jueves','viernes','sábado','domingo'][(new Date(v+'T12:00:00').getDay()+6)%7];}
function busFmtTime(sec){const day=Math.floor(sec/86400),within=((sec%86400)+86400)%86400;const h=Math.floor(within/3600),m=Math.floor(within%3600/60),s=within%60;return String(h).padStart(2,'0')+':'+String(m).padStart(2,'0')+':'+String(s).padStart(2,'0')+(day?' (+'+day+' día'+(day===1?'':'s')+')':'');}
function activeFrom(calendar,exceptions,dateValue){
  const key=busDateKey(dateValue),d=new Date(dateValue+'T12:00:00'),day=(d.getDay()+6)%7,active=new Set();
  Object.entries(calendar).forEach(([id,c])=>{if(key>=c.start&&key<=c.end&&c.days[day])active.add(id)});
  Object.entries(exceptions[key]||{}).forEach(([id,type])=>{if(type===1)active.add(id);else active.delete(id)});
  return active;
}
function busSearchText(){return busNorm(document.getElementById('busSearchInput').value)}
function busSearchMode(){return document.getElementById('busSearchMode').value}
function busNorm(value){return String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('es').replace(/[^a-z0-9]/g,'')}
function busRoute(routeIndex){return busData.r[routeIndex]}
function busDirection(dirIndex){return busData.d[dirIndex]||'Destino no informado'}
function busService(serviceIndex){return busData.v[serviceIndex]}
function busActive(date){return activeFrom(busData.c,busData.e,date)}
function busDepartureField(dateValue){
  const dayType=busDayTypeIndex(dateValue);
  if(document.getElementById('busDepartureMode').value==='first')return [3,5,6][dayType];
  return [4,7,8][dayType];
}
function busDepartureLabel(){return document.getElementById('busDepartureMode').value==='first'?'Primera salida':'Última salida'}
function busDayTypeIndex(dateValue){const day=new Date(dateValue+'T12:00:00').getDay();return day===6?1:day===0?2:0;}
function busTimeForStop(stop,active,dateValue){
  const grouped=new Map(),field=busDepartureField(dateValue),first=document.getElementById('busDepartureMode').value==='first';
  stop[5].forEach(dep=>{
    if(!active.has(busService(dep[2])))return;
    let time=dep[field];
    // Compatibilidad con el formato anterior de datos mientras se regenera el GTFS.
    if(time===undefined&&field===3)time=dep[3];
    if(time===undefined&&field===4)time=dep[4];
    if(time===null||time===undefined)return;
    const key=dep[0]+'|'+dep[1],old=grouped.get(key);
    if(!old||(first?time<old.time:time>old.time))grouped.set(key,{routeIndex:dep[0],dirIndex:dep[1],time});
  });
  return [...grouped.values()];
}
function busRow(stop,entry){
  const route=busRoute(entry.routeIndex),label=busDepartureLabel();
  return '<tr><td><strong>'+esc(route[0])+'</strong><small>'+esc(route[1])+'</small></td><td>'+esc(busDirection(entry.dirIndex))+'</td><td><strong class="bus-time">'+busFmtTime(entry.time)+'</strong><small>'+label+' estimada</small></td><td>'+esc(stop[0])+'</td><td>'+esc(stop[1])+'</td></tr>';
}
function renderBus(){
  const target=document.getElementById('busResults'),date=document.getElementById('busDate').value,q=busSearchText(),mode=busSearchMode();
  if(!date)return;
  if(!busData){target.innerHTML='<div class="empty-state">Los datos de buses aún no están disponibles.</div>';return}
  const active=busActive(date),rows=[],stopMatches=[];
  const stopFilter=document.getElementById('busStopFilterInput')?.value.trim()||'',stopFilterKey=busNorm(stopFilter);
  const routeMatches=busData.r.map((r,i)=>({r,i})).filter(x=>busNorm(x.r[0]+' '+x.r[1]).includes(q));
  const destinationField=document.getElementById('busDestinationField'),destinationSelect=document.getElementById('busDestinationSelect');
  let selectedDestination=destinationSelect.value;
  // Un mismo número comercial puede estar repartido en varios route_id del GTFS.
  // Agrupar todos los route_id coincidentes permite ofrecer sus sentidos en un solo selector.
  const matchedRouteIndexes=new Set(routeMatches.map(x=>x.i));
  let destinations=[];
  if(mode==='service'&&q&&routeMatches.length&&!routeMatches.some(x=>busNorm(x.r[0]+' '+x.r[1]).includes('circunvalar'))){
    const ids=new Set();
    // El selector representa los sentidos del servicio, no solo los que operan
    // en el día elegido. Así no desaparece por calendarios o variantes de servicio.
    busData.s.forEach(stop=>stop[5].forEach(dep=>{if(matchedRouteIndexes.has(dep[0]))ids.add(dep[1]);}));
    destinations=[...ids].map(id=>({id,name:busDirection(id)})).sort((a,b)=>a.name.localeCompare(b.name,'es'));
  }
  if(destinations.length>1){
    destinationField.hidden=false;
    destinationSelect.innerHTML='<option value="">Todos los destinos</option>'+destinations.map(d=>'<option value="'+d.id+'">'+esc(d.name)+'</option>').join('');
    if(destinations.some(d=>String(d.id)===selectedDestination))destinationSelect.value=selectedDestination;
    else destinationSelect.value='';
  }else{
    destinationField.hidden=true;
    destinationSelect.innerHTML='<option value="">Todos los destinos</option>';
    destinationSelect.value='';
    selectedDestination='';
  }
  selectedDestination=destinationSelect.value;
  if(q&&mode==='stop'){
    busData.s.forEach(stop=>{if([stop[0],stop[1],stop[2]||''].some(v=>busNorm(v).includes(q)))stopMatches.push(stop)});
  }
  const routeIndexes=q&&mode==='service'?matchedRouteIndexes:null;
  const stopFilterField=document.getElementById('busStopFilterField');
  const hasService=mode==='service'&&q&&routeMatches.length>0;
  stopFilterField.hidden=!hasService;
  if(!hasService&&document.getElementById('busStopFilterInput'))document.getElementById('busStopFilterInput').value='';
  const filteredStops=stopFilterKey?new Set(busData.s.filter(stop=>[stop[0],stop[1],stop[2]||''].some(v=>busNorm(v).includes(stopFilterKey)))):null;
  busData.s.forEach(stop=>{
    const stopMatch=!q||(mode==='stop'&&stopMatches.includes(stop));
    busTimeForStop(stop,active,date).forEach(e=>{
      if(!q||(mode==='stop'?stopMatch:routeIndexes.has(e.routeIndex))){if((!filteredStops||filteredStops.has(stop))&&(!selectedDestination||String(e.dirIndex)===selectedDestination))rows.push({stop,e});}
    });
  });
  const first=document.getElementById('busDepartureMode').value==='first';
  rows.sort((a,b)=>a.e.time-b.e.time||busRoute(a.e.routeIndex)[0].localeCompare(busRoute(b.e.routeIndex)[0],'es'));
  const limit=500,shown=rows.slice(0,limit);
  document.getElementById('busResultsTitle').textContent=q?(mode==='stop'?'Resultados por paradero':(stopFilter?'Servicio y paradero':'Resultados por servicio')):'Todas las salidas de buses';
  document.getElementById('busCount').textContent=q?rows.length+' resultados':rows.length+' resultados · mostrando '+shown.length+' primeros';
  const empty=q?(stopFilter?'No encontramos salidas de ese servicio en el paradero indicado. Revisa el código o nombre del paradero.':(mode==='stop'?'No encontramos coincidencias. Prueba con un código (PA1) o parte del nombre del paradero.':'No encontramos coincidencias. Prueba con un número o nombre de servicio (506).')):'No hay salidas programadas para la fecha seleccionada.';
  if(!shown.length){target.innerHTML='<div class="empty-state">'+empty+'</div>';return}
  target.innerHTML='<div class="bus-table-wrap"><table class="bus-table"><thead><tr><th>Servicio</th><th>Destino</th><th>'+busDepartureLabel()+'</th><th>Código parada</th><th>Parada</th></tr></thead><tbody>'+shown.map(x=>busRow(x.stop,x.e)).join('')+'</tbody></table></div>'+(rows.length>limit?'<p class="footnote">Se muestran los primeros '+limit+' resultados ordenados por hora. Escribe un servicio o paradero para acotar la búsqueda.</p>':'');
  document.getElementById('busCalendarNote').textContent='Calendario aplicado: '+busDayLabel(date)+' '+date.split('-').reverse().join('-')+'. RED (Anexo 1, basado en itinerarios del Anexo 8) define la primera y última salida desde el primer paradero de cada sentido. Los horarios de los paraderos siguientes se calculan sumando los tiempos de recorrido del GTFS; las frecuencias intermedias siguen siendo estimadas.';
}
const loadBusData=()=>fetch('bus-data.json.gz').then(r=>{if(!r.ok)throw Error('No se pudo cargar bus-data.json.gz');return r.arrayBuffer()}).then(async bytes=>{const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));return await new Response(stream).json()});

let arrivalLastMode='bus';
function arrivalOptions(){
  const list=$('arrivalOptions');list.innerHTML='';
  if(arrivalLastMode==='bus'){
    (busData?.s||[]).forEach(stop=>{
      const code=String(stop[2]||stop[0]||'').trim();
      const o=document.createElement('option');o.value=(code?code+' · ':'')+stop[1];list.appendChild(o);
    });
    $('arrivalQueryLabel').textContent='Código o nombre de paradero';
    $('arrivalQuery').placeholder='Ej.: PA417 o Plaza de Armas';
    $('arrivalSourceNote').textContent='Buses RED: próximas salidas según horarios programados del GTFS; las frecuencias son estimadas, no es seguimiento en vivo.';
  }else if(gtfs){
    const relevant=new Set();
    gtfs.trips.filter(t=>(t[0]==='MTN')===(arrivalLastMode==='tren')).forEach(t=>t[4].forEach(st=>{const stop=gtfs.stops[st[0]];if(stop)relevant.add(stop[1]);}));
    gtfs.stations.filter(st=>relevant.has(st.key)).forEach(st=>{const o=document.createElement('option');o.value=st.name;list.appendChild(o);});
    $('arrivalQueryLabel').textContent='Estación';$('arrivalQuery').placeholder=arrivalLastMode==='tren'?'Ej.: Nos o Alameda':'Ej.: Los Héroes';
    $('arrivalSourceNote').textContent='Trenes: próximas salidas según horarios programados GTFS; no es seguimiento en vivo.';
  }
}
function arrivalBusStop(value){
  const raw=String(value||'').trim(),code=raw.split(/[·|—]/,1)[0].trim().toUpperCase();
  const key=code.replace(/[^A-Z0-9]/g,'');
  const stops=busData?.s||[];
  const stopKey=s=>String(s[0]||'').toUpperCase().replace(/[^A-Z0-9]/g,'');
  const codeKey=s=>String(s[2]||'').toUpperCase().replace(/[^A-Z0-9]/g,'');
  const exact=stops.find(s=>codeKey(s)===key||stopKey(s)===key);
  if(exact)return exact;
  const codeMatches=stops.filter(s=>codeKey(s).startsWith(key)||stopKey(s).startsWith(key));
  if(codeMatches.length===1)return codeMatches[0];
  const matches=stops.filter(s=>norm(s[1]).includes(norm(raw)));
  return matches.length===1?matches[0]:null;
}
function renderBusArrivals(){
  const raw=$('arrivalQuery').value.trim(),stop=arrivalBusStop(raw),box=$('arrivalResults');
  if(!raw){box.innerHTML='<div class="empty-state"><strong>Ingresa un código o nombre de parada</strong><span>Ejemplo: PA417.</span></div>';return;}
  if(!busData||!Array.isArray(busData.a)){box.innerHTML='<div class="no-route"><strong>Datos de próximas salidas no disponibles</strong><p>El índice de buses aún no contiene las plantillas de horarios necesarias. Actualiza los datos GTFS.</p></div>';return;}
  if(!stop){
    const possible=(busData.s||[]).filter(s=>norm((s[2]||'')+' '+s[0]+' '+s[1]).includes(norm(raw))).slice(0,6);
    box.innerHTML='<div class="no-route"><strong>No pude identificar una parada única</strong><p>'+(possible.length?'Coincidencias: '+possible.map(s=>esc((s[2]||s[0])+' · '+s[1])).join(' / '):'Revisa el código o nombre ingresado.')+'</p></div>';return;
  }
  const date=dateISO(),feedStart=busData.m?.feedStart||gtfs.feedStart,feedEnd=busData.m?.feedEnd||gtfs.feedEnd;
  if(date<feedStart||date>feedEnd){box.innerHTML='<div class="no-route"><strong>Horario GTFS no vigente para hoy</strong><p>El feed disponible cubre '+feedStart+' a '+feedEnd+'.</p></div>';return;}
  const now=new Date(),seconds=now.getHours()*3600+now.getMinutes()*60+now.getSeconds(),active=busActive(date);
  const stopIndex=Number.isInteger(stop[6])?stop[6]:(busData.s||[]).findIndex(s=>s[0]===stop[0]);
  const templates=busData.a[stopIndex]||[],rows=[];
  templates.forEach(t=>{
    if(!active.has(busData.v[t[0]]))return;
    const start=t[3],end=t[4],headway=t[5],approximate=t[6]===1;
    if(headway>0){
      let departure=start+Math.max(0,Math.ceil((seconds-start)/headway))*headway,added=0;
      while(departure<end&&added<3){
        if(departure>=seconds)rows.push({service:busData.r[t[1]][0],destination:busData.d[t[2]]||'Destino no informado',departure,approximate,headway});
        departure+=headway;added++;
      }
    }else if(start>=seconds)rows.push({service:busData.r[t[1]][0],destination:busData.d[t[2]]||'Destino no informado',departure:start,approximate:false,headway:0});
  });
  rows.sort((a,b)=>a.departure-b.departure);
  const shown=rows.slice(0,12);let body='';
  shown.forEach(row=>{
    const mins=Math.max(0,Math.ceil((row.departure-seconds)/60));
    body+='<tr><td><strong>'+esc(row.service)+'</strong></td><td>'+esc(row.destination)+'</td><td class="last-time">'+formatTime(row.departure)+(row.approximate?'<small class="estimate-tag">Estimado · frecuencia '+Math.round(row.headway/60)+' min</small>':'')+'</td><td>'+mins+' min</td></tr>';
  });
  box.innerHTML='<div class="results-heading"><strong>'+esc(stop[1])+'</strong><span>Código '+esc(stop[2]||stop[0])+' · '+esc(dateLabel(date))+'</span></div>'+
    (body?'<div class="last-table-wrap"><table class="last-table arrivals-table"><thead><tr><th>Servicio</th><th>Destino</th><th>Salida programada</th><th>En</th></tr></thead><tbody>'+body+'</tbody></table></div>':'<div class="empty-state"><strong>No quedan salidas programadas para hoy</strong><span>No se encontraron viajes activos con salida pendiente para este paradero.</span></div>')+
    '<p class="other-routes">Horarios programados del GTFS vigente. No consideran retrasos, posiciones reales de buses ni cambios operacionales. Las salidas por frecuencia son estimadas.</p>';
  $('arrivalStatus').textContent='Horario programado consultado a las '+now.toLocaleTimeString('es-CL',{hour:'2-digit',minute:'2-digit'})+'.';
}
async function renderTrainArrivals(){
  const raw=$('arrivalQuery').value.trim(),box=$('arrivalResults'),mode=$('arrivalMode').value,isNos=mode==='tren';
  const station=resolveStation(raw);
  if(!raw||!station){box.innerHTML='<div class="empty-state"><strong>Selecciona una estación válida</strong><span>Elige una estación del listado para consultar sus próximas salidas.</span></div>';return;}
  if(isNos&&!stationHasRoute(station,'MTN')){box.innerHTML='<div class="no-route"><strong>Selecciona una estación de Tren Nos</strong><p>Elige una estación correspondiente al servicio Alameda–Nos.</p></div>';return;}
  if(!isNos&&!stationHasRoute(station,'L1')&&!stationHasRoute(station,'L2')&&!stationHasRoute(station,'L3')&&!stationHasRoute(station,'L4')&&!stationHasRoute(station,'L4A')&&!stationHasRoute(station,'L5')&&!stationHasRoute(station,'L6')){box.innerHTML='<div class="no-route"><strong>Selecciona una estación de Metro</strong><p>Para consultar Tren Nos, cambia el medio de transporte.</p></div>';return;}
  const date=dateISO();
  if(date<gtfs.feedStart||date>gtfs.feedEnd){box.innerHTML='<div class="no-route"><strong>Horario GTFS no vigente para hoy</strong><p>El feed disponible cubre '+gtfs.feedStart+' a '+gtfs.feedEnd+'.</p></div>';return;}
  const index=buildIndex(date),now=new Date(),seconds=now.getHours()*3600+now.getMinutes()*60+now.getSeconds();
  const rows=(index.byStation.get(station.key)||[]).filter(o=>o.departure>=seconds).map(o=>({o,trip:gtfs.trips[o.tripIndex]})).filter(x=>isNos?x.trip[0]==='MTN':x.trip[0]!=='MTN').sort((a,b)=>a.o.departure-b.o.departure).slice(0,10);
  box.innerHTML='<div class="loading">Calculando próximas salidas…</div>';
  const statusLabel='No disponible (se muestran horarios GTFS)';
  let body='';
  rows.forEach(({o,trip})=>{
    const meta=routeMeta(trip[0]),mins=Math.max(0,Math.ceil((o.departure-seconds)/60));
    body+='<tr><td><span class="line-dot" style="background:'+esc(meta.color)+'"></span><strong>'+esc(meta.name)+'</strong></td><td>'+esc(trip[2]||'Dirección no informada')+'</td><td class="last-time">'+formatTime(o.departure)+'</td><td>'+mins+' min</td></tr>';
  });
  box.innerHTML='<div class="results-heading"><strong>Próximos trenes en '+esc(station.name)+'</strong><span>'+esc(dateLabel(date))+'</span></div><p class="arrival-operational">Estado operativo: '+esc(statusLabel)+'</p>'+
    (body?'<div class="last-table-wrap"><table class="last-table arrivals-table"><thead><tr><th>Línea</th><th>Dirección</th><th>Salida programada</th><th>En</th></tr></thead><tbody>'+body+'</tbody></table></div>':'<div class="empty-state"><strong>No quedan salidas programadas para hoy</strong><span>Consulta el horario de primeros y últimos trenes para más información.</span></div>')+
    '<p class="other-routes">Horas calculadas desde el GTFS vigente. No consideran retrasos, trenes extraordinarios ni cambios operacionales. La hora de llegada real puede variar.</p>';
  $('arrivalStatus').textContent='Horario programado consultado a las '+now.toLocaleTimeString('es-CL',{hour:'2-digit',minute:'2-digit'})+'.';
}
async function renderArrivals(){
  if(!gtfs){$('arrivalResults').innerHTML='<div class="loading">Cargando datos de transporte…</div>';return;}
  if($('arrivalMode').value==='bus')return renderBusArrivals();
  return renderTrainArrivals();
}

function setMode(mode){
  ['arrivals','planner','last','bus','sheets','redts'].forEach(key=>$(key+'Panel').hidden=key!==mode);
  document.querySelectorAll('.mode-button').forEach(button=>{const active=button.dataset.mode===mode;button.classList.toggle('active',active);button.setAttribute('aria-pressed',String(active));});
}
function setDateLimits(){
  ['plannerDate','lastDate','busDate'].forEach(id=>{const el=$(id);el.min=gtfs.feedStart;el.max=gtfs.feedEnd;el.value=dateISO();if(el.value<el.min)el.value=el.min;if(el.value>el.max)el.value=el.max;});
}
Promise.all([
  fetch('data.json').then(r=>{if(!r.ok)throw new Error('No se pudo cargar data.json');return r.json();}),
  fetch('gtfs-data.json').then(r=>{if(!r.ok)throw new Error('No se pudo cargar gtfs-data.json');return r.json();})
]).then(([excel,feed])=>{
  // La tabla Excel y los horarios ferroviarios se muestran sin esperar los
  // archivos comprimidos grandes de RED.
  excelData=excel;gtfs=feed;gtfs.routeMap=Object.fromEntries(gtfs.routes.map(r=>[r.id,r]));stationByKey=new Map(gtfs.stations.map(s=>[s.key,s]));
  excelData.sheets.forEach((sheet,index)=>{const option=document.createElement('option');option.value=index;option.textContent=sheet.name;select.appendChild(option);});
  renderSheet(0);
  const names=gtfs.stations.map(s=>s.name).sort((a,b)=>a.localeCompare(b,'es'));
  ['stationOptions','lastStationOptions'].forEach(id=>{const list=$(id);names.forEach(name=>{const option=document.createElement('option');option.value=name;list.appendChild(option);});});
  setDateLimits();
  $('gtfsSource').textContent='GTFS '+gtfs.version+' · '+gtfs.feedStart+' a '+gtfs.feedEnd;
  $('searchRoute').disabled=false;$('showLastTrains').disabled=false;$('searchArrivals').disabled=false;
  const exactCount=gtfs.trips.filter(t=>t[5]===0).length,estimatedCount=gtfs.trips.filter(t=>t[5]===1).length;
  $('plannerStatus').textContent=exactCount.toLocaleString('es-CL')+' viajes con horario exacto de Metro · '+estimatedCount.toLocaleString('es-CL')+' salidas estimadas por frecuencia de Tren Nos.';
  $('lastStatus').textContent='Selecciona estación y fecha para consultar el último servicio por línea y sentido.';
  $('busDate').value=$('plannerDate').value;
  arrivalOptions();

  // RED Excel y buses se cargan en segundo plano, sin bloquear la interfaz.
  loadRedts().then(sheet=>{redts=sheet;renderRedts();}).catch(error=>console.warn('No se pudo cargar la tabla RED:',error));
  loadBusData().then(data=>{busData=data;renderBus();arrivalOptions();}).catch(error=>{
    console.warn('No se pudieron cargar los datos de buses:',error);
    $('busResults').innerHTML='<div class="empty-state"><strong>No se pudieron cargar los horarios de buses</strong><span>Revisa tu conexión y vuelve a actualizar la página.</span></div>';
  });
}).catch(error=>{
  $('plannerResults').innerHTML='<div class="no-route"><strong>No fue posible cargar el GTFS</strong><p>'+esc(error.message)+'</p><small>La tabla Excel sigue disponible. Si este mensaje persiste, comprueba que gtfs-data.json se encuentre en la raíz del proyecto.</small></div>';
  $('lastTrainResults').innerHTML='<div class="empty-state"><strong>Datos GTFS no disponibles</strong><span>'+esc(error.message)+'</span></div>';
  fetch('data.json').then(r=>r.json()).then(data=>{excelData=data;excelData.sheets.forEach((sheet,index)=>{const option=document.createElement('option');option.value=index;option.textContent=sheet.name;select.appendChild(option);});renderSheet(0);}).catch(()=>{wrap.innerHTML='<div class="loading">No fue posible cargar los datos Excel.</div>';});
});
select.addEventListener('change',()=>renderSheet(Number(select.value)));
search.addEventListener('input',applySearch);
$('clearSearch').addEventListener('click',()=>{search.value='';applySearch();search.focus();});
document.querySelectorAll('.mode-button').forEach(button=>button.addEventListener('click',()=>setMode(button.dataset.mode)));
$('searchRoute').addEventListener('click',runPlanner);
$('latestDepartureMode').addEventListener('change',()=>{$('plannerTime').disabled=$('latestDepartureMode').checked;$('plannerTime').closest('.field').classList.toggle('field-disabled',$('latestDepartureMode').checked);$('plannerTime').title=$('latestDepartureMode').checked?'La hora se calcula automáticamente':'Indica la hora de salida';});

$('arrivalMode').addEventListener('change',()=>{arrivalLastMode=$('arrivalMode').value;arrivalOptions();$('arrivalQuery').value='';$('arrivalResults').innerHTML='<div class="empty-state"><strong>Ingresa una consulta</strong><span>Selecciona el código de parada o estación.</span></div>';});
$('searchArrivals').addEventListener('click',renderArrivals);
$('refreshArrivals').addEventListener('click',renderArrivals);
$('arrivalQuery').addEventListener('keydown',e=>{if(e.key==='Enter')renderArrivals();});
$('showLastTrains').addEventListener('click',renderLastTrains);
$('trainDepartureMode').addEventListener('change',renderLastTrains);
$('lastStationInput').addEventListener('keydown',e=>{if(e.key==='Enter')renderLastTrains();});
$('lastDate').addEventListener('change',()=>{if($('lastStationInput').value.trim())renderLastTrains();});
$('busSearchInput').addEventListener('input',()=>{const d=$('busDestinationSelect');d.value='';const stop=$('busStopFilterInput');if(stop)stop.value='';renderBus();});$('busStopFilterInput').addEventListener('input',renderBus);$('busDestinationSelect').addEventListener('change',renderBus);$('busSearchMode').addEventListener('change',()=>{const service=$('busSearchMode').value==='service';$('busSearchInput').value='';$('busStopFilterInput').value='';$('busSearchInput').placeholder=service?'Ej.: 506 o Maipú':'Ej.: PA1 o Pque. Isidora';$('busSearchInput').previousElementSibling.textContent=service?'Número o nombre del servicio':'Código o nombre del paradero';renderBus();});$('busDepartureMode').addEventListener('change',()=>{const first=document.getElementById('busDepartureMode').value==='first';document.getElementById('busQueryTitle').textContent='¿A qué hora pasa el '+(first?'primer':'último')+' bus?';document.querySelector('#busPanel .sheet-label').textContent=first?'PRIMERAS SALIDAS PROGRAMADAS':'ÚLTIMAS SALIDAS PROGRAMADAS';renderBus();});$('busDate').addEventListener('change',renderBus);
$('redtsSearchInput').addEventListener('input',applyRedtsSearch);$('redtsDaySelect').addEventListener('change',()=>{redtsSelectedDay=$('redtsDaySelect').value;if(redts)renderRedts();});$('redtsClearSearch').addEventListener('click',()=>{$('redtsSearchInput').value='';applyRedtsSearch();});
$('swapStations').addEventListener('click',()=>{const a=$('originInput'),b=$('destinationInput');[a.value,b.value]=[b.value,a.value];});
['originInput','destinationInput','plannerTime'].forEach(id=>$(id).addEventListener('keydown',e=>{if(e.key==='Enter')runPlanner();}));


// Instalación PWA. La aplicación sigue requiriendo conexión a Internet.
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./service-worker.js').catch(error => {
      console.warn('No se pudo registrar la PWA:', error);
    });
  });
}
(() => {
  const installButton = document.getElementById('installPwa');
  if (!installButton) return;
  const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  if (isStandalone) return;
  let installPrompt = null;
  const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) && !window.MSStream;
  if (isIOS) {
    installButton.hidden = false;
    installButton.addEventListener('click', () => {
      alert('Para instalar esta aplicación en tu iPhone: toca Compartir en Safari y selecciona “Agregar a pantalla de inicio”.');
    });
  }
  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    installPrompt = event;
    installButton.hidden = false;
  });
  installButton.addEventListener('click', async () => {
    if (!installPrompt) return;
    installPrompt.prompt();
    await installPrompt.userChoice;
    installPrompt = null;
    installButton.hidden = true;
  });
  window.addEventListener('appinstalled', () => {
    installButton.hidden = true;
    installPrompt = null;
  });
})();


const reloadButton = document.getElementById('reloadPage');
if (reloadButton) {
  reloadButton.addEventListener('click', async () => {
    reloadButton.disabled = true;
    reloadButton.textContent = 'Actualizando…';
    try {
      if ('serviceWorker' in navigator) {
        const registrations = await navigator.serviceWorker.getRegistrations();
        await Promise.all(registrations.map(registration => registration.update()));
      }
    } catch (error) {
      console.warn('No se pudo comprobar la actualización:', error);
    }
    window.location.replace(window.location.pathname + '?refresh=' + Date.now() + window.location.hash);
  });
}
