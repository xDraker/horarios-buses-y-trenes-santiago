const $=id=>document.getElementById(id);
const select=$('sheetSelect'),title=$('sheetTitle'),wrap=$('tableWrap'),search=$('searchInput'),count=$('resultCount');
let excelData=null,gtfs=null,stationByKey=new Map(),timetableCache=new Map(),redts=null,busData=null;

// Conserva la consulta y la pestaña al usar el botón manual de recarga.
const AUTO_REFRESH_STATE_KEY='horarios-auto-refresh-state';
let pendingAutoRefreshState=null;
function captureAutoRefreshState(){
  const fields={};
  document.querySelectorAll('input[id],select[id],textarea[id]').forEach(el=>{
    fields[el.id]={value:el.value,checked:el.type==='checkbox'?el.checked:undefined};
  });
  return {
    mode:document.querySelector('.mode-button.active')?.dataset.mode||'arrivals',
    fields,
    savedAt:Date.now()
  };
}
function saveAutoRefreshState(){
  try{sessionStorage.setItem(AUTO_REFRESH_STATE_KEY,JSON.stringify(captureAutoRefreshState()));}
  catch(error){console.warn('No se pudo conservar la consulta antes de actualizar:',error);}
}
function restoreAutoRefreshState(){
  try{
    const raw=sessionStorage.getItem(AUTO_REFRESH_STATE_KEY);
    if(!raw)return;
    sessionStorage.removeItem(AUTO_REFRESH_STATE_KEY);
    const state=JSON.parse(raw);
    if(!state||!state.fields)return;
    pendingAutoRefreshState=state;
    if(state.fields.plannerTime?.value)plannerTimeEdited=true;
    Object.entries(state.fields).forEach(([id,saved])=>{
      const el=$(id);if(!el||!saved)return;
      if(el.type==='checkbox')el.checked=!!saved.checked;
      else if(saved.value!==undefined)el.value=saved.value;
    });
    if(state.mode)setMode(state.mode);
  }catch(error){console.warn('No se pudo restaurar la consulta anterior:',error);}
}
function resumeAutoRefreshQuery(){
  if(!pendingAutoRefreshState||!gtfs)return;
  const mode=pendingAutoRefreshState.mode;
  if(mode==='arrivals'&&$('arrivalQuery').value.trim()){
    renderArrivals(pendingAutoRefreshState.fields.arrivalDirection?.value||'');
  }
  else if(mode==='daily'&&$('dailyStation').value.trim()){
    if(pendingAutoRefreshState.fields.dailyLine?.value){const value=pendingAutoRefreshState.fields.dailyLine.value;$('dailyLine').add(new Option(value,value));$('dailyLine').value=value;}
    if(pendingAutoRefreshState.fields.dailyDirection?.value){const value=pendingAutoRefreshState.fields.dailyDirection.value;$('dailyDirection').add(new Option(value,value));$('dailyDirection').value=value;}
    renderDaily();
  }
  else if(mode==='planner'&&$('originInput').value.trim()&&$('destinationInput').value.trim())runPlanner();
  else if(mode==='last'&&$('lastStationInput').value.trim())handleLastTrains();
  else if(mode==='bus')ensureBusData();
  if(mode==='po')ensurePoData();
  else if(mode==='sheets'&&excelData){renderSheet(Number(select.value));applySearch();}
  else if(mode==='redts'&&redts){renderRedts();applyRedtsSearch();}
}
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const norm=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
const ROUTE_FALLBACK={L1:'Línea 1',L2:'Línea 2',L3:'Línea 3',L4:'Línea 4',L4A:'Línea 4A',L5:'Línea 5',L6:'Línea 6',MTN:'Tren Nos',MTR:'Tren Rancagua','EFE-SF':'Tren San Fernando'};
const {formatTime,parseTime,SANTIAGO_TZ,santiagoNow,dateISO,shiftDate}=globalThis.TransitClock;
function activeServices(dateValue){
  const date=dateValue.replace(/-/g,'');
  const weekday=new Date(dateValue+'T12:00:00').getDay();
  const dayNames=['sunday','monday','tuesday','wednesday','thursday','friday','saturday'];
  const active=new Set();
  gtfs.calendar.forEach(c=>{if(c.start_date<=date&&c.end_date>=date&&c[dayNames[weekday]]==='1')active.add(c.service_id);});
  gtfs.exceptions.forEach(e=>{if(e.date===date){if(e.exception_type==='1')active.add(e.service_id);else if(e.exception_type==='2')active.delete(e.service_id);}});
  if(typeof efeFeed!=='undefined'&&efeFeed?.date===dateValue)active.add('EFE-DATED');
  return active;
}
// Corrección acotada al 25/12/2026. No cambia el calendario de EFE, Tren Nos ni buses.
function metroChristmasRule(date,serviceDate=date){
  const christmas='2026-12-25';
  if(date!==christmas&&serviceDate!==christmas)return null;
  const exceptions=gtfs.exceptions.filter(row=>row.date==='20261225');
  const has=(id,type)=>exceptions.some(row=>row.service_id===id&&row.exception_type===type);
  // Este feed quita L y agrega el servicio festivo, pero olvida quitar V.
  // No inferir una baja si el proveedor agrega V explícitamente para ese día.
  const omitFriday=serviceDate===christmas&&has('L','2')&&has('F','1')&&!has('V','1');
  return {omitFriday,openingFloor:date===christmas&&has('F','1')?7*3600+30*60:0};
}
function isMetroRoute(route){return /^L[1-6]A?$/.test(route);}
// Avisos operacionales: título visible y estado conservado al actualizar resultados.
const operationalDisclosureState = new Map();
function operationalDisclosure(key,title,body,initialOpen=false){
  const open=operationalDisclosureState.get(key)??initialOpen;
  return '<details class="operational-disclosure" data-warning-key="'+key+'"'+(open?' open':'')+'><summary>'+title+'<span class="notice-toggle-show" aria-hidden="true">Mostrar</span><span class="notice-toggle-hide" aria-hidden="true">Ocultar</span></summary><div class="operational-details">'+body+'</div></details>';
}
function metroChristmasNotice(date){
  if(date!=='2026-12-25')return '';
  return '<aside class="other-routes operational-warning" aria-label="Advertencia de horario Metro">'+operationalDisclosure('metro-christmas','<strong><svg class="warning-icon" aria-hidden="true" focusable="false" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M10.3 4.5 2.4 18a1.7 1.7 0 0 0 1.5 2.5h16.2a1.7 1.7 0 0 0 1.5-2.5L13.7 4.5a2 2 0 0 0-3.4 0Z"/><path d="M12 9v4.5"/><circle cx="12" cy="17" r=".7" fill="currentColor" stroke="none"/></svg><span>Metro en Navidad: verifica el horario oficial</span></strong>','<p>Los horarios de Metro que se muestran son referenciales. No se muestran salidas anteriores a las 07:30, la apertura general de festivos publicada por <a href="https://www.red.cl/mapas-y-horarios/metro/" target="_blank" rel="noopener noreferrer">Red Movilidad</a>. Esto no confirma la primera salida ni un horario especial de Navidad.</p>')+'</aside>';
}
// La ruta expresa solo opera en días laborales normales (DLN).
// F identifica el calendario festivo del GTFS; LJ/V pueden quedar activos por excepción incompleta.
function expressAvailable(dateValue){
  if(!dateValue||!gtfs||dateValue<gtfs.feedStart||dateValue>gtfs.feedEnd)return false;
  const day=new Date(dateValue+'T12:00:00').getDay();
  if(!(day>=1&&day<=5))return false;
  const active=activeServices(dateValue);
  if(active.has('F')||active.has('D')||active.has('S'))return false;
  return gtfs.trips.some(t=>t[0].startsWith('L')&&t[7]===1&&active.has(t[1]));
}
function updateDailyExpressVisibility(){
  const available=$('dailyMode').value==='metro'&&expressAvailable($('dailyDate').value);
  $('dailyExpressFilter').hidden=!available;
  return available;
}
function updateLastExpressVisibility(){
  $('lastExpressFilter').hidden=!expressAvailable($('lastDate').value);
}
function dateLabel(dateValue){
  const d=new Date(dateValue+'T12:00:00');
  return new Intl.DateTimeFormat('es-CL',{weekday:'long',day:'numeric',month:'long',year:'numeric'}).format(d);
}
// Avisos de Año Nuevo 2027: información publicada por los operadores,
// separada de GTFS/PO. Las horas y el vencimiento se evalúan en Santiago.
function newYearNoticeKeys(now,mode,transport,selectedDate){
  if(now.date<'2026-12-29'||now.date>'2027-01-01')return [];
  const before=seconds=>now.date<'2027-01-01'||now.seconds<seconds;
  // Llegadas y tablas sin fecha: aviso anticipado. Consultas fechadas:
  // solo 31 de diciembre y 1 de enero.
  if(selectedDate&&!['2026-12-31','2027-01-01'].includes(selectedDate))return [];
  const red=['po','bus','redts'].includes(mode)||(mode==='arrivals'&&transport==='bus')||(mode==='avisos'&&['red','all'].includes(transport));
  const metro=['last','planner','sheets'].includes(mode)||(['arrivals','daily'].includes(mode)&&['metro','all'].includes(transport))||(mode==='avisos'&&['metro','all'].includes(transport));
  const keys=[];
  if(metro&&before(3600))keys.push('metro');
  if(red){
    if(now.date<'2027-01-01'&&selectedDate!=='2027-01-01')keys.push('red-day');
    if(before(5*3600+30*60))keys.push('red-night-long');
    if(before(3600))keys.push('red-night-short');
    if(before(8*3600))keys.push('red-116');
  }
  return keys;
}
function renderNewYearNotice(){
  const mode=document.querySelector('.mode-button.active')?.dataset.mode||'arrivals';
  const dateId={daily:'dailyDate',po:'poDate',planner:'plannerDate',last:'lastDate',bus:'busDate',redts:'redtsSpecialDate'}[mode];
  const selected=dateId?$(dateId)?.value||'':'',date=/^\d{4}-\d{2}-\d{2}$/.test(selected)?selected:null;
  const transport=mode==='arrivals'?$('arrivalMode')?.value:mode==='daily'?$('dailyMode')?.value:mode==='avisos'?$('noticeOperator')?.value:null;
  const keys=newYearNoticeKeys(santiagoNow(),mode,transport,date);
  const target=$({arrivals:'arrivalResults',daily:'dailyResults',po:'poResults',planner:'plannerResults',last:'lastTrainResults',bus:'busResults',sheets:'tableWrap',redts:'redtsTableWrap',avisos:'noticeResults'}[mode]);
  let notice=$('newYearNotice');
  if(!target||!keys.length){
    if(notice)notice.hidden=true;
    return;
  }
  // Mantener los controles de consulta sobre el aviso y reutilizar un solo
  // elemento para que la navegación y los lectores de pantalla no dupliquen.
  if(!notice){
    notice=document.createElement('aside');
    notice.id='newYearNotice';notice.className='other-routes operational-warning';
    notice.setAttribute('aria-label','Aviso de operación Año Nuevo 2027');
    notice.setAttribute('aria-live','polite');
  }
  const state=keys.join('|');
  if(notice.dataset.noticeKey!==state){
    const blocks={
      metro:'<p><b>Metro · 31/12 → 01/01, hasta las 01:00.</b> Extensión de L1 y L3, con combinación en Universidad de Chile. Ingreso solo por Los Héroes, Universidad de Chile, Santa Lucía, Universidad Católica y Parque Almagro. <a href="https://www.munistgo.cl/ano-nuevo-2027-conoce-la-programacion-desvios-y-medidas-de-seguridad-para-la-celebracion-en-la-torre-entel/" target="_blank" rel="noopener noreferrer">Anuncio municipal</a>.</p>',
      'red-day':'<p><b>RED · jueves 31/12, desde las 12:30.</b> Aumento de oferta de buses.</p>',
      'red-night-long':'<p><b>RED · viernes 01/01, 00:00–05:29.</b> Salidas adicionales: 104, 107, 201, 203n, 210, 301, 303, 346n, 401, 426, 506, 513, 712 y B30n.</p>',
      'red-night-short':'<p><b>RED · viernes 01/01, 00:00–00:59.</b> Salidas adicionales: 119, 207, 405, 428, 508, 516 y B31n.</p>',
      'red-116':'<p><b>RED · 116 con X, viernes 01/01, 07:00–08:00.</b> Refuerzo desde Santa Clara con Los Jardines hacia el centro de Santiago. El PO especial de DTPM identifica el 116x (U10, TS 1016x) y dispone cuatro salidas entre las 07:00 y 07:59 según la ocupación de los buses, sin minutos exactos publicados. <a href="https://www.red.cl/red-comunica/red-movilidad-refuerza-el-recorrido-116-para-la-fiesta-de-fin-de-ano-de-anyma-en-espacio-riesco/" target="_blank" rel="noopener noreferrer">Anuncio del 116</a> · <a href="https://www.dtpm.cl/index.php/programas-de-operaciones/programas-de-operacion-especiales-2027" target="_blank" rel="noopener noreferrer">PO especial DTPM</a>.</p>'
    };
    const icon='<svg class="warning-icon" aria-hidden="true" focusable="false" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M10.3 4.5 2.4 18a1.7 1.7 0 0 0 1.5 2.5h16.2a1.7 1.7 0 0 0 1.5-2.5L13.7 4.5a1.7 1.7 0 0 0-3.4 0Z"/><path d="M12 9v6"/><circle cx="12" cy="17.5" r=".6" fill="currentColor" stroke="none"/></svg>';
    const expanded=notice.querySelector('details')?.open===true;
    notice.innerHTML='<details'+(expanded?' open':'')+'><summary>'+icon+'<strong>Operación especial · Año Nuevo 2027</strong><span class="notice-toggle-show" aria-hidden="true">Mostrar</span><span class="notice-toggle-hide" aria-hidden="true">Ocultar</span></summary><div class="newyear-details">'+keys.map(key=>blocks[key]).join('')+
      (keys.some(key=>['red-day','red-night-long','red-night-short'].includes(key))?'<p><a href="https://www.red.cl/red-comunica/red-movilidad-implementa-plan-especial-para-fiestas-de-fin-de-ano/" target="_blank" rel="noopener noreferrer">Plan especial RED</a>.</p>':'')+
      '<p>Operación anunciada, no horarios de paso confirmados. Las tablas GTFS y PO pueden no incluir estos refuerzos o extensiones. Verifica la operación con el operador.</p></div></details>';
    notice.dataset.noticeKey=state;
  }
  if(notice.nextElementSibling!==target)target.before(notice);
  notice.hidden=false;
}
function buildIndex(dateValue,filterExpress=false){
  const includeExpress=(!filterExpress||expressAvailable(dateValue))&&$('showExpress')?.checked!==false;
  const cacheKey=dateValue+'|filterExpress:'+filterExpress+'|express:'+includeExpress;
  if(timetableCache.has(cacheKey))return timetableCache.get(cacheKey);
  const active=activeServices(dateValue),byStation=new Map(),firstByStation=new Map(),lastByStation=new Map();
  const christmas=metroChristmasRule(dateValue);
  const stationLabels=new Map();
  const labelFor=key=>{
    if(!stationLabels.has(key)){
      const name=stationName(key);
      stationLabels.set(key,{name,normalized:norm(name)});
    }
    return stationLabels.get(key);
  };
  gtfs.trips.forEach((trip,tripIndex)=>{
    if(trip[1]!=='EFE-DATED'&&(dateValue<gtfs.feedStart||dateValue>gtfs.feedEnd))return;
    if(!active.has(trip[1])||(trip[0]==='MTR'&&trip[1]!=='EFE-DATED'&&active.has('EFE-DATED')))return;
    const christmasMetro=christmas&&isMetroRoute(trip[0]);
    if(christmasMetro&&christmas.omitFriday&&trip[1]==='V')return;
    if(filterExpress&&!includeExpress&&trip[7]===1)return;
    const routeId=trip[0],express=trip[7]===1,terminalRow=trip[4][trip[4].length-1],terminalStop=terminalRow?gtfs.stops[terminalRow[0]]:null;
    const terminal=terminalStop?labelFor(terminalStop[1]):null;
    const direction=trip[1]==='EFE-DATED'?trip[2]:express?(trip[2]|| (terminal?terminal.name:'')):(terminal?terminal.name:trip[2]);
    const key=routeId+'|'+norm(direction)+'|'+(express?'express':'regular');
    trip[4].forEach((stopTime,pos)=>{
      if(christmasMetro&&christmas.openingFloor&&stopTime[2]<christmas.openingFloor)return;
      const stop=gtfs.stops[stopTime[0]],stationKey=stop[1];
      if(!byStation.has(stationKey))byStation.set(stationKey,[]);
      const occurrence={tripIndex,pos,arrival:stopTime[1],departure:stopTime[2],pickup:stopTime[3]===1,dropoff:stopTime[4]===1,approximate:trip[5]===1,headway:trip[6]||0,adjusted:stopTime[5]==='L5-2026-12-14-estimado'};
      if(occurrence.pickup)byStation.get(stationKey).push(occurrence);
      if(occurrence.pickup){
        // No mostrar un tren como salida en dirección a la misma estación donde termina.
        // El terminal del itinerario define el destino real, no el trip_headsign.
        if(terminal&&terminal.normalized===labelFor(stationKey).normalized)return;
        // Mantener separados los servicios expresos (Ruta Verde/Roja): comparten terminal con el servicio regular, pero no el patrón de paradas ni el horario.
        if(!firstByStation.has(stationKey))firstByStation.set(stationKey,new Map());
        if(!lastByStation.has(stationKey))lastByStation.set(stationKey,new Map());
        const firstMap=firstByStation.get(stationKey),firstPrev=firstMap.get(key);
        const row={routeId,direction,express,departure:occurrence.departure,arrival:occurrence.arrival,tripIndex,approximate:occurrence.approximate,headway:occurrence.headway,adjusted:occurrence.adjusted};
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
function displayStationName(value){
  return norm(value)==='estacioncentral'?'Estación Central':String(value).replace(/^Estaci[oó]n\s+/i,'');
}
function resolveStation(value){
  const key=norm(value);
  if(key==='alameda'||key==='estacionalameda'||key==='estacioncentral'){const central=gtfs.stations.find(s=>s.key==='EL');if(central)return central;}
  return gtfs.stations.find(s=>norm(s.name)===key)||gtfs.stations.find(s=>norm(displayStationName(s.name))===norm(displayStationName(value)))||gtfs.stations.find(s=>typeof efeName==='function'&&efeName(s.name)&&efeName(s.name)===efeName(value))||null;
}

function distanceMeters(lat1,lon1,lat2,lon2){
  const radians=value=>value*Math.PI/180,earth=6371000;
  const dLat=radians(lat2-lat1),dLon=radians(lon2-lon1);
  const a=Math.sin(dLat/2)**2+Math.cos(radians(lat1))*Math.cos(radians(lat2))*Math.sin(dLon/2)**2;
  return 2*earth*Math.atan2(Math.sqrt(a),Math.sqrt(1-a));
}
function nearestStation(latitude,longitude,mode=null){
  const metroRoutes=['L1','L2','L3','L4','L4A','L5','L6'];
  return gtfs.stations.filter(station=>
    Number.isFinite(station.lat)&&Number.isFinite(station.lon)&&
    (mode==='rancagua'?station.routes.includes('MTR'):mode==='tren'?station.routes.includes('MTN'):mode==='metro'?station.routes.some(route=>metroRoutes.includes(route)):mode==='all'?isRailInterchange(station):true)
  ).map(station=>({station,distance:distanceMeters(latitude,longitude,station.lat,station.lon)}))
    .sort((a,b)=>a.distance-b.distance)[0]||null;
}
// Pedir posición nueva. Dar un margen breve al modo preciso y luego intentar por red.
function requestBrowserPosition(geolocation){
  return new Promise((resolve,reject)=>{
    const valid=position=>Number.isFinite(position?.coords?.latitude)&&Number.isFinite(position?.coords?.longitude);
    const accuracy=position=>Number.isFinite(position?.coords?.accuracy)&&position.coords.accuracy>=0?position.coords.accuracy:Infinity;
    const ask=(enableHighAccuracy,timeout,success,failure)=>{
      try{geolocation.getCurrentPosition(position=>valid(position)?success(position):failure({code:2}),failure,{enableHighAccuracy,timeout,maximumAge:0});}
      catch(error){failure(error);}
    };
    const fallback=(previous,error)=>{
      if(error?.code===1){reject(error);return;}
      ask(false,6000,position=>{
        resolve(previous&&accuracy(previous)<=accuracy(position)?previous:position);
      },failure=>{
        if(previous&&failure?.code!==1)resolve(previous);else reject(failure);
      });
    };
    ask(true,4000,position=>{
      if(accuracy(position)<=100)resolve(position);else fallback(position);
    },error=>fallback(null,error));
  });
}
const railGeoSessions=new Map();
const RAIL_GEO_DENIED='Permiso de ubicación denegado. Usa la búsqueda manual.';
function nearbyRailStations(latitude,longitude,mode){
  const candidates=gtfs.stations.filter(st=>Number.isFinite(st.lat)&&Number.isFinite(st.lon)&&(mode==='all'?isRailInterchange(st):mode==='rancagua'?st.routes.some(r=>r==='MTR'||r==='EFE-SF'):mode==='tren'?st.routes.includes('MTN'):mode==='metro'?st.routes.some(r=>r.startsWith('L')):true)).map(st=>({station:st,distance:distanceMeters(latitude,longitude,st.lat,st.lon)})).sort((a,b)=>a.distance-b.distance);
  const within=(x,expanded)=>x.distance<=(x.station.routes.some(r=>r.startsWith('L'))&&(mode!=='tren'&&mode!=='rancagua')?(expanded?2000:1000):(expanded?5000:2000));
  const initial=candidates.filter(x=>within(x,false));
  return (initial.length?initial:candidates.filter(x=>within(x,true))).slice(0,5);
}
function railGeoCard(st,distance,select){
  const option=document.createElement('button');option.type='button';option.className='geo-button rail-geo-card';option.dataset.railStation=st.key;
  option.innerHTML='<span class="rail-geo-info"><strong>'+esc(st.name)+'</strong><span class="rail-geo-lines">'+st.routes.map(id=>{const m=routeMeta(id);return transportBadge(m.name||id,m.color);}).join(' ')+'</span></span><span class="rail-geo-distance">'+Math.round(distance)+' m <span aria-hidden="true">›</span></span>';
  option.addEventListener('click',select);return option;
}
function focusedRailStation(box){
  return box.contains(document.activeElement)?document.activeElement.closest('.rail-geo-card')?.dataset.railStation:null;
}
function restoreRailStationFocus(box,key,button){
  if(!key)return;
  const option=[...box.querySelectorAll('.rail-geo-card')].find(card=>card.dataset.railStation===key);
  (option||button).focus({preventScroll:true});
}
function stopRailGeo(id){
  const state=railGeoSessions.get(id);if(!state)return;
  railGeoSessions.delete(id);clearInterval(state.timer);state.box.hidden=true;state.button.textContent=id==='locateArrival'?arrivalLocationLabel():state.original;state.button.removeAttribute('aria-busy');
}
async function useCurrentLocation(buttonId,mode,onStation){
  if(railGeoSessions.has(buttonId)){stopRailGeo(buttonId);return;}
  const button=$(buttonId);
  let box=$(buttonId==='locateArrival'?'arrivalNearby':buttonId+'Nearby');
  if(!box){box=document.createElement('div');box.id=buttonId+'Nearby';button.insertAdjacentElement('afterend',box);}
  const status=$(buttonId==='locateArrival'?'arrivalStatus':buttonId==='locateLastTrains'?'lastStatus':'plannerStatus');
  box.replaceChildren();
  if(status.textContent===RAIL_GEO_DENIED)status.textContent='';
  const state={button,box,original:button.textContent,busy:false,timer:null};
  railGeoSessions.set(buttonId,state);button.textContent='Detener ubicación';
  const current=()=>railGeoSessions.get(buttonId)===state&&(buttonId!=='locateArrival'||$('arrivalMode').value===mode);
  const refresh=async()=>{
    if(!current()||state.busy||document.hidden)return;
    state.busy=true;button.setAttribute('aria-busy','true');box.hidden=false;
    if(!box.children.length)box.textContent='Buscando estaciones cercanas…';
    try{
      if(!window.isSecureContext||!navigator.geolocation||!gtfs)throw Error('Ubicación no disponible');
      const {coords}=await requestBrowserPosition(navigator.geolocation);
      if(!current())return;
      const results=nearbyRailStations(coords.latitude,coords.longitude,mode);
      const focused=focusedRailStation(box);
      box.replaceChildren();
      const heading=document.createElement('p');heading.textContent=(results.length?'Estaciones cercanas · distancia aproximada':'Sin estaciones dentro del radio de búsqueda')+' · precisión '+(Number.isFinite(coords.accuracy)?'±'+Math.round(coords.accuracy)+' m':'desconocida');box.appendChild(heading);
      for(const x of results)box.appendChild(railGeoCard(x.station,x.distance,()=>{if(current())onStation(x.station,x.distance,coords.accuracy);}));
      restoreRailStationFocus(box,focused,button);
    }catch(error){
      if(!current())return;
      const focused=focusedRailStation(box);
      if(error?.code===1){
        stopRailGeo(buttonId);
        box.replaceChildren();
        status.textContent=RAIL_GEO_DENIED;
        if(focused)button.focus({preventScroll:true});
      }else{
        box.textContent='No fue posible localizar estaciones. Reintenta o usa la búsqueda manual.';
        if(focused)button.focus({preventScroll:true});
      }
    }
    finally{state.busy=false;if(current())button.removeAttribute('aria-busy');}
  };
  state.timer=setInterval(refresh,60000);refresh();
}
document.querySelectorAll('.mode-button').forEach(b=>b.addEventListener('click',()=>{for(const id of railGeoSessions.keys())stopRailGeo(id);}));
$('arrivalMode').addEventListener('change',()=>stopRailGeo('locateArrival'));

function stationName(key){
  return stationByKey.get(key)?.name||key;
}
function stationHasRoute(station,routeId){
  return Boolean(station&&Array.isArray(station.routes)&&station.routes.includes(routeId));
}
// RED colors sampled from the official app screenshots (2026-12-23).
const RED_UNIT_COLORS={'2':'#0951BC','3':'#00A77E','4':'#F58220','5':'#00929E'};
let redRouteUnits=new Map();
function redRouteUnitsForRoutes(routes){
  const units=new Map();
  for(const r of routes){const key=String(r.route??'').trim().toUpperCase();if(!key)continue;if(!units.has(key))units.set(key,new Set());units.get(key).add(String(r.unit??'').trim());}
  return units;
}
function setRedRouteUnits(routes){
  redRouteUnits=redRouteUnitsForRoutes(routes);
  document.querySelectorAll('[data-red-route]').forEach(el=>{const c=redRouteColor(el.dataset.redRoute);el.style.setProperty('--transport-bg',c);el.style.setProperty('--transport-fg',redRouteForeground(c));});
}
function redRouteForeground(color){return [RED_UNIT_COLORS['3'],RED_UNIT_COLORS['4'],RED_UNIT_COLORS['5']].includes(color)?'#000':'#fff';}
function redRouteColor(label,mapping=redRouteUnits){
  const units=mapping.get(String(label??'').trim().toUpperCase());
  return units?.size===1?(RED_UNIT_COLORS[[...units][0]]||'#AF2B1E'):'#AF2B1E';
}
// Los símbolos de Metro conservan el nombre completo para lectores de pantalla
// y exportación textual; los adornos de tablas no cambian el contenido importado.
function metroLineNumber(label){
  return String(label??'').trim().match(/^L[ií]nea ([1-6]A?)$/i)?.[1].toUpperCase()||'';
}
function metroLineBadge(line,label='',style=''){
  const decorative=!label;
  return '<span class="metro-line-badge'+(decorative?' metro-line-decoration':' transport-badge')+'" data-line="'+line+'"'+(decorative?' aria-hidden="true"':'')+(style?' style="'+style+'"':'')+'><span class="metro-line-number" data-number="'+line+'" aria-hidden="true"></span>'+(decorative?'':'<span class="metro-line-label">'+esc(label)+'</span>')+'</span>';
}
function metroLineDecorations(value,combination=false){
  const source=String(value??'').trim();
  const exact=metroLineNumber(source)||source.match(/^Combinaciones L([1-6]A?)$/i)?.[1].toUpperCase();
  const numbers=exact?[exact]:combination?[...source.matchAll(/(?:\bL[ií]nea\s+|\bL)([1-6]A?)\b/gi)].map(m=>m[1].toUpperCase()):[];
  return [...new Set(numbers)].map(n=>metroLineBadge(n)).join('');
}
function transportBadge(label,color){
  const red=color===undefined;
  if(red)color=redRouteColor(label);
  const safe=/^#[0-9a-f]{6}$/i.test(color)?color:'#52677d';
  const rgb=[1,3,5].map(i=>parseInt(safe.slice(i,i+2),16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);
  const luminance=.2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2];
  const line=!red&&metroLineNumber(label);
  if(line)return metroLineBadge(line,label,'--transport-bg:'+safe+';--transport-fg:'+(luminance>.179?'#111':'#fff'));
  return '<span class="transport-badge"'+(red?' data-red-route="'+esc(label)+'"':'')+' style="--transport-bg:'+safe+';--transport-fg:'+(red?redRouteForeground(safe):(luminance>.179?'#111':'#fff'))+'">'+esc(label)+'</span>';
}
function expressDirection(direction,express){
  return express?String(direction||'').replace(/\s*\(\s*ruta\s+(?:roja|verde)\s*\)/gi,'').trim():direction;
}
function expressBadge(direction,express){
  if(!express)return '';
  const value=String(direction||'');
  const match=value.match(/\b(?:ruta\s+)?(roja|verde)\b/i);
  return ' '+(match?transportBadge('Ruta '+match[1].toLowerCase(),match[1].toLowerCase()==='roja'?'#c8102e':'#00843d'):transportBadge('Expreso','#52677d'));
}
function routeMeta(id){
  if(id==='EFE-SF')return {id,name:'Tren San Fernando',color:'#65A30D'};
  return gtfs.routeMap[id]||{id,name:ROUTE_FALLBACK[id]||id,color:'#52677d'};
}
function findJourneys(originValue,destinationValue,dateValue,departureSeconds,transferMinutes,requiredFirstRoute=null,requiredLastRoute=null,allowedRoutes=null){
  const origin=resolveStation(originValue),destination=resolveStation(destinationValue);
  if(!origin||!destination)return {error:'Selecciona estaciones válidas del listado.'};
  if(origin.key===destination.key)return {error:'El origen y el destino son la misma estación.'};
  const index=buildIndex(dateValue);
  if(!index.active.size)return {error:'No hay servicios programados para esta fecha.'};
  const target=destination.key,queue=[],best=new Map(),found=[],signatures=new Set();
  const stateKey=state=>state.station+'|'+(state.lastRoute||'-')+'|'+state.transfers+'|'+(state.lastEfeTrip??'-');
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
  const initial={station:origin.key,time:departureSeconds,lastRoute:null,transfers:0,legs:[]};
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
    const occurrences=index.byStation.get(state.station)||[];
    for(const occurrence of occurrences){
      const trip=gtfs.trips[occurrence.tripIndex],routeId=trip[0],isEfe=trip[1]==='EFE-DATED',routeChange=state.lastRoute!==null&&(state.lastRoute!==routeId||(isEfe&&state.lastEfeTrip!==occurrence.tripIndex));
      if(allowedRoutes&&!allowedRoutes.has(routeId))continue;
      if(state.legs.length===0&&requiredFirstRoute&&routeId!==requiredFirstRoute)continue;
      if(routeChange&&state.transfers>=3)continue;
      const minWait=routeChange?transferMinutes*60:0;
      if(occurrence.departure<state.time+minWait)continue;
      const seq=trip[4];
      for(let j=occurrence.pos+1;j<seq.length;j++){
        const row=seq[j];if(row[4]!==1)continue;
        const stop=gtfs.stops[row[0]],nextStation=stop[1];
        if(nextStation===state.station)continue;
        const leg={routeId,source:isEfe?'EFE':routeId==='MTR'?'GTFS (respaldo)':'GTFS',tripIndex:occurrence.tripIndex,routeName:routeMeta(routeId).name,color:routeMeta(routeId).color,direction:trip[2],express:trip[7]===1,fromKey:state.station,toKey:nextStation,from:stationName(state.station),to:stationName(nextStation),departure:occurrence.departure,arrival:row[1],wait:occurrence.departure-state.time,transfer:routeChange?occurrence.departure-state.time:null,approximate:trip[5]===1,headway:trip[6]||0,adjusted:occurrence.adjusted||row[5]==='L5-2026-12-14-estimado'};
        const next={station:nextStation,time:row[1],lastRoute:routeId,lastEfeTrip:isEfe?occurrence.tripIndex:null,transfers:state.transfers+(routeChange?1:0),legs:[...state.legs,leg]};
        if(nextStation===target){
          if(requiredLastRoute&&routeId!==requiredLastRoute)continue;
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
function plannerTransportLabel(legs){
  const metro=legs.some(l=>isMetroRoute(l.routeId));
  const train=legs.some(l=>!isMetroRoute(l.routeId));
  return metro&&train?'Metro + tren':metro?'Metro':'Tren';
}
function renderJourneys(result,origin,destination,dateValue,selectedTime=null,metroCovered=true){
  const box=$('plannerResults');
  if(result.error){box.innerHTML='<div class="empty-state"><strong>'+esc(result.error)+'</strong><span>Revisa la fecha y las estaciones seleccionadas.</span></div>';return;}
  const metroRoute=route=>/^L[1-6]A?$/.test(route);
  const includesMetro=[origin,destination].some(name=>resolveStation(name)?.routes.some(metroRoute))||result.journeys.some(journey=>journey.legs.some(leg=>metroRoute(leg.routeId)));
  const l5Station=[origin,destination].map(resolveStation).find(station=>['Camino Agrícola','Mirador','Pedrero'].includes(station?.name));
  const notice=(metroCovered&&includesMetro?(metroChristmasNotice(dateValue)||(result.latestDeparture||(selectedTime!==null&&selectedTime>=22*3600)?metroLastTrainNotice():'')):'')+
    (typeof gtfs!=='undefined'&&l5Station?l5AdjustmentNotice(dateValue,l5Station):'');
  if(!result.journeys.length){
    box.innerHTML=notice+'<div class="no-route"><strong>No encontramos una combinación para esos criterios</strong><p>No se encontró una secuencia de servicios que permita llegar desde '+esc(origin)+' hasta '+esc(destination)+' en la fecha y hora seleccionadas.</p><small>Prueba una hora de salida anterior o reduce el margen mínimo de transbordo. La búsqueda considera los horarios publicados en GTFS y EFE, no incidencias ni cambios operacionales en tiempo real.</small></div>';return;
  }
  let html='<div class="results-heading"><strong>'+result.journeys.length+' itinerario(s) encontrado(s)</strong><span>'+esc(dateLabel(dateValue))+(result.latestDeparture?' · última salida disponible':'')+'</span></div>'+notice;
  result.journeys.forEach((journey,i)=>{
    // Une segmentos consecutivos de la misma línea y dirección: no son transbordos.
    const displayLegs=[];
    journey.legs.forEach(leg=>{
      const prev=displayLegs[displayLegs.length-1];
      if(prev&&prev.routeId===leg.routeId&&(leg.source!=='EFE'||prev.tripIndex===leg.tripIndex)&&prev.direction===leg.direction&&stationName(prev.toKey)===stationName(leg.fromKey)){
        prev.toKey=leg.toKey;prev.to=leg.to;prev.arrival=leg.arrival;
        prev.approximate=prev.approximate||leg.approximate;
        prev.adjusted=prev.adjusted||leg.adjusted;
      }else displayLegs.push({...leg});
    });
    const isTransfer=(prev,next)=>prev.routeId!==next.routeId||(next.source==='EFE'&&prev.tripIndex!==next.tripIndex);
    const displayTransfers=displayLegs.slice(1).filter((leg,j)=>isTransfer(displayLegs[j],leg)).length;
    html+='<article class="route-card"><div class="route-top"><span class="route-number">'+(i+1)+'</span><div class="route-summary"><strong>'+displayTransfers+' transbordo(s)</strong><span>'+displayLegs.length+' tramo(s) · '+plannerTransportLabel(displayLegs)+' · '+(journey.criterion?esc(journey.criterion)+' · ':'')+(displayLegs.some(l=>l.adjusted)?'incluye horario estimado de Ruta Expresa L5':displayLegs.some(l=>l.approximate)?'incluye frecuencia estimada':'horario programado')+'</span></div><div class="route-times"><span>Salida</span><strong>'+formatTime(displayLegs[0].departure)+'</strong><span>Llegada</span><strong>'+formatTime(journey.time)+'</strong></div></div><div class="route-legs">';
    displayLegs.forEach((leg,j)=>{
      html+='<div class="route-leg">'+transportBadge(leg.routeName,leg.color)+'<div class="leg-copy"><strong>Dirección '+esc(expressDirection(leg.direction,leg.express))+expressBadge(leg.direction,leg.express)+(leg.source==='GTFS (respaldo)'?' · horario de respaldo':'')+(leg.adjusted?' · horario estimado (ajuste L5)':leg.approximate?' · frecuencia estimada':'')+'</strong><span>'+esc(leg.from)+' → '+esc(leg.to)+'</span></div><div class="leg-time"><strong>'+formatTime(leg.departure)+'</strong><span>'+formatTime(leg.arrival)+'</span></div></div>';
      if(j<displayLegs.length-1&&isTransfer(leg,displayLegs[j+1])){
        const next=displayLegs[j+1],wait=next.departure-leg.arrival;
        html+='<div class="connection"><span>↳ Transbordo en <strong>'+esc(leg.to)+'</strong></span><span>Espera disponible: <strong>'+Math.floor(wait/60)+' min '+String(wait%60).padStart(2,'0')+' s</strong> · mínimo configurado: '+result.transferMinutes+' min</span></div>';
      }
    });
    html+='</div></article>';
  });
  html+='<p class="other-routes">La búsqueda usa horarios por viaje, incluidos horarios estimados cuando se indican. Los tiempos de transbordo se aplican como margen mínimo configurable; no son una medición en tiempo real del desplazamiento dentro de la estación.</p>';
  box.innerHTML=html;
}
// Alternative restricted to a smaller number of transfers; the ordinary planner
// and its latest departure search keep their existing behavior.
function journeySignature(journey){
  return journey.legs.reduce((legs,leg)=>{
    const prev=legs.at(-1);
    if(prev&&prev.routeId===leg.routeId&&prev.direction===leg.direction&&(leg.source!=='EFE'||prev.tripIndex===leg.tripIndex)&&prev.toKey===leg.fromKey)prev.toKey=leg.toKey;
    else legs.push({...leg});
    return legs;
  },[]).map(l=>[l.routeId,l.direction,l.fromKey,l.toKey].join(':')).join('|');
}
function findLatestFewerTransfers(index,origin,target,transferMinutes,maxTransfers){
  // Work backwards from the destination. Each pass adds one actual transfer.
  // The index supplies only eligible boarding points, including calendar rules.
  const boardings=new Map();
  for(const occurrences of index.byStation.values()){
    for(const o of occurrences){
      if(!boardings.has(o.tripIndex))boardings.set(o.tripIndex,new Set());
      boardings.get(o.tripIndex).add(o.pos);
    }
  }
  const trips=[...boardings].map(([tripIndex,pickups])=>{
    const trip=gtfs.trips[tripIndex],isEfe=trip[1]==='EFE-DATED',routeId=trip[0];
    return {tripIndex,trip,pickups,routeId,isEfe,key:isEfe?routeId+':'+tripIndex:routeId,stations:trip[4].map(row=>gtfs.stops[row[0]][1])};
  });
  let previous=new Map();
  for(let depth=0;depth<=maxTransfers;depth++){
    const next=new Map(),remember=(station,key,candidate)=>{
      let byRoute=next.get(station);
      if(!byRoute){byRoute=new Map();next.set(station,byRoute);}
      const old=byRoute.get(key);
      if(!old||candidate.departure>old.departure||(candidate.departure===old.departure&&candidate.arrival<old.arrival))byRoute.set(key,candidate);
    };
    for(const t of trips){
      const rows=t.trip[4],stations=t.stations;
      for(let end=1;end<rows.length;end++){
        if(rows[end][4]!==1)continue;
        const station=stations[end];
        // Never add a transfer after reaching the destination.
        const suffixes=depth===0?(station===target?[null]:[]):station===target?[]:[...(previous.get(station)?.values()||[])].filter(s=>s.key!==t.key&&s.departure>=rows[end][1]+transferMinutes*60);
        if(!suffixes.length)continue;
        for(const suffix of suffixes){
          const visited=new Set(suffix?.stations||[station]);
          // A valid alternative never goes back through a station already traversed.
          for(let start=end-1;start>=0;start--){
            const from=stations[start];
            if(visited.has(from))break;
            visited.add(from);
            if(!t.pickups.has(start))continue;
            const departure=rows[start][2],arrival=suffix?.arrival??rows[end][1];
            const old=next.get(from)?.get(t.key);
            if(old&&(old.departure>departure||(old.departure===departure&&old.arrival<=arrival)))continue;
            remember(from,t.key,{departure,arrival,key:t.key,stations:[...visited],ride:{t,start,end},suffix});
          }
        }
      }
    }
    const candidates=[...(next.get(origin)?.values()||[])].sort((a,b)=>b.departure-a.departure||a.arrival-b.arrival);
    if(candidates.length){
      const best=candidates[0],legs=[];
      for(let c=best;c;c=c.suffix){
        const {t,start,end}=c.ride,rows=t.trip[4],fromKey=t.stations[start],toKey=t.stations[end];
        const wait=legs.length?rows[start][2]-legs.at(-1).arrival:0;
        legs.push({routeId:t.routeId,source:t.isEfe?'EFE':t.routeId==='MTR'?'GTFS (respaldo)':'GTFS',tripIndex:t.tripIndex,routeName:routeMeta(t.routeId).name,color:routeMeta(t.routeId).color,direction:t.trip[2],express:t.trip[7]===1,fromKey,toKey,from:stationName(fromKey),to:stationName(toKey),departure:rows[start][2],arrival:rows[end][1],wait,transfer:legs.length?wait:null,approximate:t.trip[5]===1,headway:t.trip[6]||0,adjusted:rows[start][5]==='L5-2026-12-14-estimado'||rows[end][5]==='L5-2026-12-14-estimado'});
      }
      return {station:target,time:best.arrival,lastRoute:legs.at(-1).routeId,transfers:legs.length-1,legs};
    }
    previous=next;
    if(!previous.size)break;
  }
  return null;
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
  const seenPaths=new Set();
  const unique=journeys.filter(j=>{const key=journeySignature(j);if(seenPaths.has(key))return false;seenPaths.add(key);return true;});
  const latest=unique[0];
  if(latest){
    latest.criterion='Última salida disponible';
    if(latest.transfers>0){
      const alternative=findLatestFewerTransfers(index,origin.key,destination.key,transferMinutes,latest.transfers-1);
      if(alternative){
        const existingIndex=unique.findIndex(j=>journeySignature(j)===journeySignature(alternative));
        if(existingIndex<0){
          alternative.criterion='Menos transbordos';
          unique.splice(1,0,alternative);
        }else if(existingIndex>0){
          const existing=unique[existingIndex];
          if(alternative.legs[0].departure>existing.legs[0].departure||(alternative.legs[0].departure===existing.legs[0].departure&&alternative.time<existing.time))unique[existingIndex]=alternative;
          unique[existingIndex].criterion='Menos transbordos';
        }
        // An independently found later departure must not be mislabeled as earlier.
        const later=unique.findIndex(j=>j.legs[0].departure>latest.legs[0].departure);
        if(later>0){
          const [newLatest]=unique.splice(later,1);
          latest.criterion='Otra alternativa';
          newLatest.criterion='Última salida disponible · Menos transbordos';
          unique.unshift(newLatest);
        }
      }
    }
  }
  return {journeys:unique,dateValue,transferMinutes,latestDeparture:true};
}

// A different transfer path can be useful even when its first and last lines
// match an existing itinerary. Explore simple Metro paths against the same
// timetable index, keeping the established results and limiting detours.
function findMetroTransferAlternatives(index,origin,destination,departureSeconds,transferMinutes,journeys){
  if(journeys.length>=3||!journeys.length)return [];
  const metro=journeys.filter(j=>j.legs.every(l=>isMetroRoute(l.routeId)));
  if(!metro.length||!origin.routes.some(isMetroRoute)||!destination.routes.some(isMetroRoute))return [];
  const fastest=metro.reduce((a,b)=>a.time<=b.time?a:b);
  const maxTransfers=Math.min(3,fastest.transfers),latest=fastest.time+15*60;
  if(maxTransfers===0)return [];
  const interchanges=gtfs.stations.filter(s=>s.routes.filter(isMetroRoute).length>1);
  const candidates=new Map(),existing=new Set(journeys.map(journeySignature));
  function bestLeg(state,routeId,toKey){
    const minDeparture=state.time+(state.legs.length?transferMinutes*60:0);
    let best=null;
    for(const o of index.byStation.get(state.station)||[]){
      if(o.departure<minDeparture)continue;
      if(o.departure>latest||(best&&o.departure>=best.leg.arrival))break;
      const trip=gtfs.trips[o.tripIndex];if(trip[0]!==routeId)continue;
      const seen=new Set(state.seen);
      for(let i=o.pos+1;i<trip[4].length;i++){
        const row=trip[4][i],key=gtfs.stops[row[0]][1];
        if(seen.has(key)||row[1]>latest)break;
        seen.add(key);
        if(key!==toKey||row[4]!==1)continue;
        if(!best||row[1]<best.leg.arrival){
          const meta=routeMeta(routeId);
          best={seen,leg:{routeId,source:'GTFS',tripIndex:o.tripIndex,routeName:meta.name,color:meta.color,direction:trip[2],express:trip[7]===1,fromKey:state.station,toKey,from:stationName(state.station),to:stationName(toKey),departure:o.departure,arrival:row[1],wait:o.departure-state.time,transfer:state.legs.length?o.departure-state.time:null,approximate:trip[5]===1,headway:trip[6]||0,adjusted:o.adjusted||row[5]==='L5-2026-12-14-estimado'}};
        }
        break;
      }
    }
    return best;
  }
  function visit(state,routeId){
    const used=new Set(state.used);used.add(routeId);
    const targets=[];
    if(destination.routes.includes(routeId))targets.push(destination);
    if(state.legs.length<maxTransfers){
      for(const station of interchanges){
        if(station.key===destination.key||state.seen.has(station.key)||!station.routes.includes(routeId))continue;
        if(station.routes.some(r=>isMetroRoute(r)&&!used.has(r)))targets.push(station);
      }
    }
    for(const target of targets){
      const next=bestLeg(state,routeId,target.key);if(!next)continue;
      const legs=[...state.legs,next.leg];
      if(target.key===destination.key){
        const itinerary={station:target.key,time:next.leg.arrival,lastRoute:routeId,transfers:legs.length-1,legs};
        const signature=journeySignature(itinerary);if(existing.has(signature))continue;
        const prev=candidates.get(signature);
        if(!prev||itinerary.time<prev.time)candidates.set(signature,itinerary);
        continue;
      }
      // Paths may not repeat a line or a traversed station, even when an
      // intermediate station permits another transfer.
      for(const route of target.routes)if(isMetroRoute(route)&&!used.has(route))visit({station:target.key,time:next.leg.arrival,legs,seen:next.seen,used},route);
    }
  }
  for(const route of origin.routes.filter(isMetroRoute))visit({station:origin.key,time:departureSeconds,legs:[],seen:new Set([origin.key]),used:new Set()},route);
  return [...candidates.values()].sort((a,b)=>a.time-b.time||a.transfers-b.transfers||a.legs[0].departure-b.legs[0].departure).slice(0,3-journeys.length);
}
// Dos trenes con el mismo route_id pueden detener en estaciones distintas.
// Recorre el mismo camino de combinación, pero exige una detención real y
// horario compatible de cada color; no añade recorridos ni horarios sintéticos.
function plannerExpressColor(direction,express){
  return express?String(direction||'').match(/\b(?:ruta\s+)?(roja|verde)\b/i)?.[1].toLowerCase()||null:null;
}
function findExpressTransferAlternatives(index,origin,dateValue,departureSeconds,transferMinutes,journeys){
  if(!journeys.length||!expressAvailable(dateValue))return [];
  const interchanges=new Set(gtfs.stations.filter(s=>s.routes.length>1&&s.routes.some(isMetroRoute)).map(s=>s.key));
  const seen=new Set(journeys.map(journeySignature)),added=[];
  const pathOf=journey=>journey.legs.reduce((path,leg)=>{
    const prev=path.at(-1);
    if(prev&&prev.tripIndex===leg.tripIndex&&prev.routeId===leg.routeId&&prev.toKey===leg.fromKey){
      prev.toKey=leg.toKey;prev.to=leg.to;prev.arrival=leg.arrival;
    }else path.push({...leg});
    return path;
  },[]);
  const pathKey=path=>path.map(l=>[l.routeId,l.fromKey,l.toKey].join(':')).join('|');
  const represented=new Map();
  function remember(path){
    const key=pathKey(path);if(!represented.has(key))represented.set(key,new Map());
    const colors=represented.get(key);
    path.forEach((leg,i)=>{
      const color=plannerExpressColor(leg.direction,leg.express);if(!color)return;
      if(!colors.has(i))colors.set(i,new Set());colors.get(i).add(color);
    });
  }
  const paths=journeys.map(pathOf);paths.forEach(remember);
  function replay(path,changed,color){
    let now=departureSeconds,visited=new Set([origin.key]);
    const legs=[];
    for(let k=0;k<path.length;k++){
      const target=path[k],minDeparture=now+(k?transferMinutes*60:0);
      let best=null;
      for(const o of index.byStation.get(target.fromKey)||[]){
        if(o.departure<minDeparture)continue;
        // La alternativa pertenece a la ventana del viaje consultado, no al
        // siguiente periodo expreso varias horas después.
        if((k===changed&&o.departure>Math.max(target.departure,minDeparture)+15*60)||(best&&o.departure>=best.leg.arrival))break;
        const trip=gtfs.trips[o.tripIndex];if(trip[0]!==target.routeId)continue;
        const isEfe=trip[1]==='EFE-DATED',source=isEfe?'EFE':trip[0]==='MTR'?'GTFS (respaldo)':'GTFS';
        if(k===changed){
          if(plannerExpressColor(trip[2],trip[7]===1)!==color)continue;
        }else if(source!==target.source||trip[2]!==target.direction||(trip[7]===1)!==target.express)continue;
        const traversed=new Set(visited);
        for(let pos=o.pos+1;pos<trip[4].length;pos++){
          const row=trip[4][pos],key=gtfs.stops[row[0]][1];
          if(traversed.has(key))break;
          traversed.add(key);
          if(key!==target.toKey)continue;
          if(row[4]===1&&(!best||row[1]<best.leg.arrival)){
            const meta=routeMeta(trip[0]);
            best={visited:traversed,leg:{routeId:trip[0],source,tripIndex:o.tripIndex,routeName:meta.name,color:meta.color,direction:trip[2],express:trip[7]===1,fromKey:target.fromKey,toKey:target.toKey,from:stationName(target.fromKey),to:stationName(target.toKey),departure:o.departure,arrival:row[1],wait:o.departure-now,transfer:k?o.departure-now:null,approximate:trip[5]===1,headway:trip[6]||0,adjusted:o.adjusted||row[5]==='L5-2026-12-14-estimado'}};
          }
          break;
        }
      }
      if(!best)return null;
      visited=best.visited;legs.push(best.leg);now=best.leg.arrival;
    }
    return {station:legs.at(-1).toKey,time:now,lastRoute:legs.at(-1).routeId,transfers:legs.length-1,legs};
  }
  for(const path of paths){
    // No reinterpretar un cambio entre trenes de una misma línea como un
    // transbordo invisible. Los cambios EFE entre distintos viajes sí cuentan.
    if(path.some((leg,i)=>i&&leg.routeId===path[i-1].routeId&&leg.source!=='EFE'))continue;
    const key=pathKey(path);
    for(let k=0;k<path.length;k++){
      const leg=path[k];
      if(!isMetroRoute(leg.routeId)||!interchanges.has(leg.fromKey)&&!interchanges.has(leg.toKey))continue;
      const colors=represented.get(key)?.get(k)||new Set();
      if(colors.has('roja')&&colors.has('verde'))continue;
      const roja=colors.has('roja')?true:replay(path,k,'roja');
      const verde=colors.has('verde')?true:replay(path,k,'verde');
      // Solo mostrar el par si los dos colores son realmente viables.
      if(!roja||!verde)continue;
      for(const candidate of [roja,verde]){
        if(candidate===true)continue;
        const signature=journeySignature(candidate);
        if(seen.has(signature))continue;
        seen.add(signature);remember(pathOf(candidate));added.push(candidate);
      }
    }
  }
  return added;
}
// Completa caminos ferroviarios distintos aunque el primer y último servicio
// coincidan. Las conexiones se derivan de estaciones compartidas y el índice
// vigente; el tren regional de EFE nunca se sustituye por otro para la fecha.
function findTrenNosInterchangeAlternatives(index,origin,destination,dateValue,departureSeconds,transferMinutes,journeys){
  const regional=station=>station.routes.filter(r=>r==='MTR'||r==='EFE-SF');
  const accessible=station=>station.routes.includes('MTN')||station.routes.some(isMetroRoute);
  const outbound=accessible(origin)&&regional(destination).length>0;
  const inbound=regional(origin).length>0&&accessible(destination);
  if(!outbound&&!inbound)return [];
  const metroRoutes=new Set(gtfs.routes.map(r=>r.id).filter(isMetroRoute));
  const railTransfers=gtfs.stations.filter(s=>s.routes.includes('MTN')&&regional(s).length);
  // No obligar al pasajero a pasar por un intercambiador regional para
  // llegar a Tren Nos si existe una conexión Metro–Nos independiente.
  const accessStations=gtfs.stations.filter(s=>s.routes.includes('MTN')&&s.routes.some(isMetroRoute)&&!regional(s).length);
  const seen=new Set(journeys.map(journeySignature)),added=[],margin=transferMinutes*60;
  const candidateSignature=legs=>journeySignature({legs});
  function direct(from,to,routeId,previousTime,connection){
    const min=previousTime+(connection?margin:0);
    let best=null;
    if(from.key===to.key)return null;
    for(const o of index.byStation.get(from.key)||[]){
      if(o.departure<min)continue;
      if(best&&o.departure>=best.arrival)break;
      const trip=gtfs.trips[o.tripIndex];if(trip[0]!==routeId)continue;
      for(let pos=o.pos+1;pos<trip[4].length;pos++){
        const row=trip[4][pos];
        if(gtfs.stops[row[0]][1]!==to.key)continue;
        if(row[4]===1&&(!best||row[1]<best.arrival)){
          const meta=routeMeta(routeId),source=trip[1]==='EFE-DATED'?'EFE':routeId==='MTR'?'GTFS (respaldo)':'GTFS';
          best={routeId,source,tripIndex:o.tripIndex,routeName:meta.name,color:meta.color,direction:trip[2],express:trip[7]===1,fromKey:from.key,toKey:to.key,from:stationName(from.key),to:stationName(to.key),departure:o.departure,arrival:row[1],wait:o.departure-previousTime,transfer:connection?o.departure-previousTime:null,approximate:trip[5]===1,headway:trip[6]||0,adjusted:o.adjusted||row[5]==='L5-2026-12-14-estimado'};
        }
        break;
      }
    }
    return best;
  }
  function validPath(legs,from,to,initialTime){
    if(!legs.length||legs.length>4)return false;
    let station=from.key,now=initialTime;
    const visited=new Set([station]);
    for(let k=0;k<legs.length;k++){
      const l=legs[k],trip=gtfs.trips[l.tripIndex];
      if(l.fromKey!==station||l.departure<now+(k?margin:0)||trip?.[0]!==l.routeId)return false;
      const rows=trip[4],start=rows.findIndex(r=>gtfs.stops[r[0]][1]===l.fromKey&&r[2]===l.departure&&r[3]===1);
      if(start<0)return false;
      const end=rows.findIndex((r,i)=>i>start&&gtfs.stops[r[0]][1]===l.toKey&&r[1]===l.arrival&&r[4]===1);
      if(end<=start)return false;
      for(let i=start+1;i<=end;i++){
        const key=gtfs.stops[rows[i][0]][1];if(visited.has(key))return false;visited.add(key);
      }
      station=l.toKey;now=l.arrival;
    }
    return station===to.key;
  }
  function metroPath(from,to,time,connection){
    if(from.key===to.key)return [];
    const min=time+(connection?margin:0);
    const result=findJourneys(from.name,to.name,dateValue,min,transferMinutes,null,null,metroRoutes);
    return result.journeys?.find(j=>j.legs.every(l=>isMetroRoute(l.routeId))&&validPath(j.legs,from,to,min))?.legs||null;
  }
  function entries(station){
    return [...new Map([...accessStations,...(station.routes.includes('MTN')?[station]:[])].map(s=>[s.key,s])).values()];
  }
  const bestByInterchange=new Map();
  function offer(legs,transfer){
    if(!validPath(legs,origin,destination,departureSeconds))return;
    const old=bestByInterchange.get(transfer.key),time=legs.at(-1).arrival;
    if(!old||time<old.time||time===old.time&&legs[0].departure>old.legs[0].departure)
      bestByInterchange.set(transfer.key,{station:destination.key,time,lastRoute:legs.at(-1).routeId,transfers:legs.length-1,legs,criterion:'Vía '+transfer.name});
  }
  if(outbound){
    for(const entry of entries(origin)){
      const access=metroPath(origin,entry,departureSeconds,false);if(access===null)continue;
      const now=access.at(-1)?.arrival??departureSeconds;
      for(const transfer of railTransfers){
        if(destination.routes.includes('MTN')&&transfer.key!==destination.key)continue;
        const nos=direct(entry,transfer,'MTN',now,access.length>0);if(!nos)continue;
        if(transfer.key===destination.key){offer([...access,nos],transfer);continue;}
        for(const route of regional(destination).filter(r=>transfer.routes.includes(r))){
          const last=direct(transfer,destination,route,nos.arrival,true);if(last)offer([...access,nos,last],transfer);
        }
      }
    }
  }
  if(inbound){
    for(const transfer of railTransfers){
      if(origin.routes.includes('MTN')&&transfer.key!==origin.key)continue;
      const access=transfer.key===origin.key?[[]]:regional(origin).filter(r=>transfer.routes.includes(r)).map(r=>direct(origin,transfer,r,departureSeconds,false)).filter(Boolean).map(l=>[l]);
      for(const prefix of access){
        const now=prefix.at(-1)?.arrival??departureSeconds;
        for(const entry of entries(destination)){
          const nos=direct(transfer,entry,'MTN',now,prefix.length>0);if(!nos)continue;
          const last=metroPath(entry,destination,nos.arrival,true);
          if(last!==null)offer([...prefix,nos,...last],transfer);
        }
      }
    }
  }
  for(const candidate of bestByInterchange.values()){
    const key=candidateSignature(candidate.legs);
    if(!seen.has(key)){seen.add(key);added.push(candidate);}
  }
  return added;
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
  // Ofrecer también alternativas que llegan por otro servicio, aunque salgan por la misma línea.
  const represented=new Set(journeys.map(j=>j.legs[j.legs.length-1].routeId));
  for(const routeId of destination.routes){
    if(represented.has(routeId))continue;
    const result=findJourneys(originValue,destinationValue,dateValue,departureSeconds,transferMinutes,null,routeId);
    const journey=result.journeys?.[0];
    if(!journey)continue;
    journeys.push(journey);
    represented.add(routeId);
  }
  journeys.push(...findMetroTransferAlternatives(index,origin,destination,departureSeconds,transferMinutes,journeys));
  journeys.push(...findTrenNosInterchangeAlternatives(index,origin,destination,dateValue,departureSeconds,transferMinutes,journeys));
  journeys.push(...findExpressTransferAlternatives(index,origin,dateValue,departureSeconds,transferMinutes,journeys));
  journeys.sort((a,b)=>a.legs[0].departure-b.legs[0].departure||a.time-b.time);
  return {journeys,dateValue,transferMinutes};
}
function runPlanner(){
  if(!gtfs)return;
  const origin=$('originInput').value.trim(),destination=$('destinationInput').value.trim(),date=$('plannerDate').value,time=parseTime($('plannerTime').value),transfer=Number($('transferMinutes').value),latest=$('latestDepartureMode').checked;
  if(!date||(!latest&&time===null)){$('plannerResults').innerHTML='<div class="empty-state"><strong>'+(latest?'Selecciona la fecha del viaje':'Completa fecha y hora')+'</strong><span>Selecciona la fecha y los datos necesarios para consultar itinerarios.</span></div>';return;}
  if(!railGtfsCovers(date)&&efeFeed?.date!==date){$('plannerResults').textContent=railUnavailableMessage(date,'all');return;}
  renderJourneys(latest?findLatestJourneys(origin,destination,date,transfer):findJourneysByLine(origin,destination,date,time,transfer),origin,destination,date,time,railGtfsCovers(date));
  $('plannerResults').insertAdjacentHTML('afterbegin',railPartialNotice(date));
}
function metroLastTrainNotice(){
  return '<aside class="other-routes last-train-warning" style="color:#713f12;background:#fffbeb;border:1px solid #d97706;border-left:5px solid #d97706;border-radius:10px;padding:0 10px;margin:12px 0">'+operationalDisclosure('metro-last-train','<strong style="font-size:1.05em"><span aria-hidden="true">⚠</span> Información sobre el último tren de Metro <span class="warning-reference">23:00: referencia de ingreso, no garantiza embarque.</span></strong>','<p>RED informa las 23:00 h como referencia general de ingreso a Metro. No es la hora de paso por tu estación ni garantiza que puedas abordar.</p><small>Fuente: <a style="color:#92400e;text-decoration:underline" href="https://www.red.cl/mapas-y-horarios/metro/" target="_blank" rel="noopener noreferrer">RED Movilidad – Horarios de Metro</a></small><p>GTFS muestra horarios programados para la consulta. Las Tablas Excel Metro informan horas de paso y combinaciones de referencia; pueden diferir del GTFS y no confirman la operación de esa fecha. Algunas combinaciones pueden haber terminado. Verifica los horarios especiales con Metro.</p><small>Fuente: <a style="color:#92400e;text-decoration:underline" href="https://www.metro.cl/el-viaje/horarios-y-tarifas" target="_blank" rel="noopener noreferrer">Metro de Santiago – Horarios y tarifas</a></small>')+'</aside>';
}
function nosLastTrainNotice(){
  return '<aside class="other-routes last-train-warning" style="color:#713f12;background:#fffbeb;border:1px solid #d97706;border-left:5px solid #d97706;border-radius:10px;padding:0 10px;margin:12px 0">'+operationalDisclosure('nos-last-train','<strong style="font-size:1.05em"><span aria-hidden="true">⚠</span> Información sobre el último tren de Tren Nos</strong>','<p>Último tren desde la estación Alameda: 23:00 / Último tren desde la estación Nos: 23:00.</p><small>Fuente: <a style="color:#92400e;text-decoration:underline" href="https://www.red.cl/mapas-y-horarios/metrotren/" target="_blank" rel="noopener noreferrer">RED Movilidad – Horarios de Metrotren</a></small>')+'</aside>';
}
function renderLastTrains(){
  updateLastExpressVisibility();
  if(!gtfs)return;
  const station=resolveStation($('lastStationInput').value.trim()),date=$('lastDate').value,box=$('lastTrainResults'),mode=$('trainDepartureMode').value,first=mode==='first';
  const label=first?'Primeras':'Últimas';
  $('trainQueryTitle').textContent='¿A qué hora pasa el '+(first?'primer':'último')+' tren?';
  $('showLastTrains').textContent='Consultar '+(first?'primeros':'últimos')+' trenes';
  if(!station){box.innerHTML='<div class="empty-state"><strong>Selecciona una estación</strong><span>Escribe o elige una estación del listado.</span></div>';return;}
  if(!date){box.textContent='Selecciona la fecha de servicio.';return;}
  if(!railGtfsCovers(date)&&!(efeFeed?.date===date&&station.routes.some(r=>r==='MTR'||r==='EFE-SF'))){box.textContent=railUnavailableMessage(date,'all');return;}
  const index=buildIndex(date,true),map=(first?index.firstByStation:index.lastByStation).get(station.key);
  const christmasNotice=railGtfsCovers(date)&&station.routes.some(isMetroRoute)?metroChristmasNotice(date):'';
  const l5Notice=l5AdjustmentNotice(date,station);
  if(!map||!map.size){box.innerHTML=railPartialNotice(date)+christmasNotice+l5Notice+'<div class="empty-state"><strong>No hay salidas programadas</strong><span>No se encontraron servicios para esta estación y fecha.'+(efeFeed?.date!==date&&station.routes.some(r=>r==='MTR'||r==='EFE-SF')?' GTFS de respaldo no incluye San Fernando.':'')+'</span></div>';return;}
  const rows=[...map.values()].sort((a,b)=>first?a.departure-b.departure:b.departure-a.departure);
  let html=railPartialNotice(date)+l5Notice+'<div class="results-heading"><strong>'+label+' salidas en '+esc(station.name)+'</strong><span>'+esc(dateLabel(date))+'</span></div>'+(christmasNotice||(!first&&rows.some(row=>isMetroRoute(row.routeId))?metroLastTrainNotice():''))+(!first&&rows.some(row=>row.routeId==='MTN')?nosLastTrainNotice():'')+'<div class="last-table-wrap"><table class="last-table"><thead><tr><th>Línea / servicio</th><th>Dirección</th><th>'+label+' salidas</th></tr></thead><tbody>';
  rows.forEach(row=>{
    const meta=routeMeta(row.routeId),source=gtfs.trips[row.tripIndex][1]==='EFE-DATED'?'EFE':row.routeId==='MTR'?'GTFS (respaldo)':'GTFS';
    html+='<tr><td>'+transportBadge(meta.name,meta.color)+'<small class="estimate-tag">'+esc(source)+'</small></td><td>'+esc(expressDirection(row.direction,row.express))+(row.express?expressBadge(row.direction,true):' · Regular')+'</td><td class="last-time">'+formatTime(row.departure)+(row.adjusted?'<small class="estimate-tag">Estimado · ajuste L5</small>':row.approximate?'<small class="estimate-tag">Estimado · cada '+Math.round(row.headway/60)+' min</small>':'')+'</td></tr>';
  });
  html+='</tbody></table></div>'+(efeFeed?.date!==date&&station.routes.some(r=>r==='MTR'||r==='EFE-SF')?'<p class="other-routes">EFE no disponible para esta fecha. GTFS de respaldo no incluye San Fernando.</p>':'')+'<p class="other-routes">Se muestra la '+(first?'primera':'última')+' salida que permite abordar (pickup_type) por línea y dirección. Los trenes que solo pasan o terminan recorrido sin permitir subir no se cuentan. En Tren Nos se estima desde la '+(first?'primera':'última')+' ventana de frecuencia y el intervalo publicado; no es una hora exacta confirmada ni una confirmación de operación en tiempo real.</p>';
  box.innerHTML=html;
}

function handleLastTrains(){
  const button=$('showLastTrains'),box=$('lastTrainResults'),status=$('lastStatus');
  if(!gtfs){
    status.textContent='Los horarios GTFS todavía no terminan de cargar. Espera unos segundos y vuelve a consultar.';
    return;
  }
  button.disabled=true;
  button.textContent='Consultando…';
  status.textContent='Calculando primeras y últimas salidas…';
  window.setTimeout(()=>{
    try{
      renderLastTrains();
      status.textContent='Consulta completada con horarios programados GTFS / EFE según disponibilidad.';
    }catch(error){
      console.error('Error al consultar primeros/últimos trenes:',error);
      box.innerHTML='<div class="no-route"><strong>No se pudo completar la consulta</strong><p>'+esc(error&&error.message?error.message:'Error inesperado al procesar los horarios.')+'</p><small>El error quedó registrado para poder corregir la causa.</small></div>';
      status.textContent='Ocurrió un error al calcular las salidas.';
    }finally{
      button.disabled=false;
      const first=$('trainDepartureMode').value==='first';
      button.textContent='Consultar '+(first?'primeros':'últimos')+' trenes';
    }
  },0);
}

// Conserva la geometría de la hoja: los metadatos preceden a sus tablas y
// las combinaciones repiten encabezados de dirección en la misma hoja.
function metroSheetLayout(sheet){
  const rows=sheet.rows,layout=rows.map(()=>({kind:'meta',group:'meta',headers:[]}));
  const label=cell=>norm(cell?.v);
  const nonempty=cell=>String(cell?.v??'').trim()!=='';
  const stationHeader=rows.findIndex(row=>label(row[0])==='estacion'&&row.slice(1).some(cell=>label(cell).startsWith('cierreestacion')));
  if(stationHeader>=0){
    const directionRow=stationHeader>0&&rows[stationHeader-1].some(cell=>label(cell)==='direccion')?stationHeader-1:-1;
    if(directionRow>=0)layout[directionRow]={kind:'direction',group:'line',headers:[]};
    layout[stationHeader]={kind:'header',group:'line',headers:[]};
    for(let i=stationHeader+1;i<rows.length;i++){
      layout[i]=nonempty(rows[i][0])
        ?{kind:'data',group:'line',headers:[stationHeader,...(directionRow>=0?[directionRow]:[])]}
        :{kind:'spacer',group:'line',headers:[]};
    }
    return layout;
  }
  let group=null,header=-1;
  rows.forEach((row,i)=>{
    const first=label(row[0]);
    if(/^combinaci[oó]n(?:\s|:)/i.test(String(row[0]?.v??'').trim())&&row.slice(1).every(cell=>!nonempty(cell))){
      group=i;header=-1;layout[i]={kind:'section',group:'connection-'+i,headers:[]};
    }else if(group!==null&&first==='direccion'&&row.slice(1).some(nonempty)){
      header=i;layout[i]={kind:'header',group:'connection-'+group,headers:[group]};
    }else if(group!==null&&header>=0&&nonempty(row[0])){
      layout[i]={kind:'data',group:'connection-'+group,headers:[header,group]};
    }else if(group!==null){
      layout[i]={kind:'spacer',group:'connection-'+group,headers:[]};
    }
  });
  return layout;
}
// Mantener los fondos importados; ajustar el texto solo si no alcanza AA.
function excelReadableForeground(background,foreground){
  const luminance=color=>{
    if(!/^#[0-9a-f]{6}$/i.test(color))return null;
    const rgb=[1,3,5].map(i=>parseInt(color.slice(i,i+2),16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);
    return .2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2];
  };
  const bg=luminance(background),fg=luminance(foreground);
  if(bg===null||fg===null)return foreground;
  const ratio=(Math.max(bg,fg)+.05)/(Math.min(bg,fg)+.05);
  return ratio>=4.5?foreground:bg>.179?'#000000':'#ffffff';
}
function excelCellStyle(sheet,cell,ci){
  const st=cell.s||{},css=[];
  if(st.bg)css.push('background:'+st.bg);
  const original=st.color||'#1d2937';
  const bg=String(st.bg||'#ffffff');
  const rgb=/^#[0-9a-f]{6}$/i.test(bg)?[1,3,5].map(i=>parseInt(bg.slice(i,i+2),16)):null;
  const neutral=!st.bg||Boolean(rgb&&Math.min(...rgb)>=235&&Math.max(...rgb)-Math.min(...rgb)<=12)||/^#fff$/i.test(bg);
  if(neutral)css.push('--excel-dark-fg:'+excelReadableForeground('#162333',original));
  const readable=excelReadableForeground(st.bg||'#ffffff',original);
  if(st.color||readable!==original)css.push('color:'+readable);
  if(st.fontSize)css.push('font-size:'+st.fontSize+'pt');if(st.align)css.push('text-align:'+st.align);
  if(st.valign)css.push('vertical-align:'+st.valign);
  const w=sheet.widths?.[colLetter(ci+1)];if(w)css.push('min-width:'+Math.max(45,Math.round(w*7))+'px');
  const classes=[st.bold?'bold':'',st.italic?'italic':'',st.wrap?'wrap':''].filter(Boolean).join(' ');
  return ' class="'+classes+'"'+(neutral?' data-theme-neutral=""':'')+' style="'+css.join(';')+'"';
}
function excelHeaderId(prefix,row,col){return prefix+'-r'+row+'-c'+col;}
function renderSheet(index){
  const sheet=excelData.sheets[index];title.innerHTML=metroLineDecorations(sheet.name)+esc(sheet.name);search.value='';
  const layout=metroSheetLayout(sheet),prefix='metro-excel';
  const combinations=/^Combinaciones\b/i.test(sheet.name)&&sheet.rows.every(row=>row.length===3);
  let html='<table class="excel'+(combinations?' excel-combinations':'')+'" aria-labelledby="sheetTitle">'+(combinations?'<colgroup><col><col><col></colgroup>':''),group=null;
  sheet.rows.forEach((row,ri)=>{
    const item=layout[ri];
    if(item.group!==group){
      if(group!==null)html+='</tbody>';
      html+='<tbody>';group=item.group;
    }
    html+='<tr data-row="'+ri+'" data-excel-kind="'+item.kind+'" data-excel-headers="'+item.headers.join(' ')+'">';
    const nonempty=row.map(cell=>String(cell.v??'').trim()!=='');
    // Only span empty trailing cells in combination headings and preamble.
    // Data/direction cells and their original associations stay in place.
    const span=combinations&&(item.kind==='meta'||item.kind==='section')&&nonempty[0]&&!nonempty[2]
      ?(nonempty[1]?2:3):1;
    row.forEach((cell,ci)=>{
      if((span>1&&ci===2)||(span===3&&ci===1))return;
      const present=nonempty[ci];
      const isHeader=(item.kind==='header'||item.kind==='direction')&&present;
      const rowHeader=item.kind==='data'&&ci===0;
      const sectionHeader=item.kind==='section'&&ci===0;
      const metaLabel=item.kind==='meta'&&String(row[0]?.v??'').trim()&&row.slice(1).some(c=>String(c.v??'').trim());
      const metaHeader=metaLabel&&ci===0;
      const tag=isHeader||rowHeader||sectionHeader||metaHeader?'th':'td';
      let attrs=' data-excel-col="'+ci+'"';
      if(ci===0&&span>1)attrs+=' colspan="'+span+'"';
      if(tag==='th'){
        attrs+=' id="'+excelHeaderId(prefix,ri,ci)+'"';
        if(isHeader)attrs+=' scope="col"';
        else if(rowHeader||metaHeader)attrs+=' scope="row"';
        else attrs+=' scope="rowgroup"';
      }
      if(item.kind==='data'&&ci>0){
        const ids=[excelHeaderId(prefix,ri,0)];
        for(const hi of item.headers){
          const col=layout[hi].kind==='section'?0:ci;
          if(String(sheet.rows[hi][col]?.v??'').trim())ids.push(excelHeaderId(prefix,hi,col));
        }
        attrs+=' headers="'+ids.join(' ')+'"';
      }else if(metaLabel&&ci>0&&present){
        attrs+=' headers="'+excelHeaderId(prefix,ri,0)+'"';
      }
      const lineDecoration=ci===0&&(item.kind==='meta'||item.kind==='section')?metroLineDecorations(cell.v,combinations):'';
      html+='<'+tag+attrs+excelCellStyle(sheet,cell,ci)+'>'+lineDecoration+esc(cell.v)+'</'+tag+'>';

    });html+='</tr>';
  });
  if(group!==null)html+='</tbody>';
  html+='</table>';wrap.innerHTML=html;applySearch();
}
function colLetter(n){let s='';while(n){const r=(n-1)%26;s=String.fromCharCode(65+r)+s;n=Math.floor((n-1)/26);}return s;}
function applySearch(){
  const q=norm(search.value),rows=[...wrap.querySelectorAll('tbody tr')];
  const data=rows.filter(row=>row.dataset.excelKind==='data');
  if(!q){rows.forEach(row=>row.hidden=false);count.textContent='';return;}
  // Un esquema nuevo que no reconozcamos se muestra completo, sin asumir
  // qué filas son horarios o encabezados.
  if(!data.length){rows.forEach(row=>row.hidden=false);count.textContent='No se reconocieron las filas de horarios.';return;}
  const matches=data.filter(row=>norm(row.textContent).includes(q));
  const visibleHeaders=new Set(matches.flatMap(row=>row.dataset.excelHeaders.split(' ')));
  rows.forEach(row=>{
    const kind=row.dataset.excelKind;
    if(kind==='data')row.hidden=!matches.includes(row);
    else if(kind==='meta')row.hidden=!row.textContent.trim();
    // En una hoja de línea no se pierde el contexto aunque no haya resultados.
    else if(kind==='header'||kind==='direction')row.hidden=row.parentElement.querySelector('[data-excel-kind="section"]')!==null&&!visibleHeaders.has(row.dataset.row);
    else if(kind==='section')row.hidden=!visibleHeaders.has(row.dataset.row);
    else row.hidden=true;
  });
  count.textContent=matches.length+' de '+data.length+' registros';
}
let redtsDisplaySheet=null;
let redtsServiceColumn=-1,redtsHiddenColumns=new Set(),redtsHeaderRowIndex=0,redtsTypeDayColumn=-1,redtsDayColumns={laboral:new Set(),sabado:new Set(),domingo:new Set()},redtsSelectedDay='todos';
function redtsNorm(value){return String(value??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('es').replace(/[^a-z0-9]/g,'');}
// Las columnas de código se reconocen por encabezados completos, no por
// palabras sueltas como «servicio» que también aparecen en las horas.
const REDTS_SERVICE_HEADERS=new Map([
  ['codigousuarioservicio',3],['codigousuariodeservicio',3],['codigodeusuarioservicio',3],
  ['codigousuario',3],['codigodeusuario',3],['codusuario',3],
  ['codigoservicio',2],['codigodeservicio',2],['codigodelservicio',2],['codservicio',2],
  ['codigorecorrido',2],['codigoderecorrido',2],['codrecorrido',2],
  ['numerodeservicio',2],['numeroservicio',2],['servicio',1],['recorrido',1]
]);
function identifyRedtsServiceHeader(rows){
  const candidates=[];
  const context=new Set(['sentido','tipodia','tipodedia','unidaddeservicio','unidadservicio','tramohorario','horainicioservicio','horaterminoservicio']);
  rows.slice(0,12).forEach((row,rowIndex)=>{
    const labels=row.map(cell=>redtsNorm(cell.v));
    const contextCount=new Set(labels.filter(label=>context.has(label))).size;
    labels.forEach((label,columnIndex)=>{
      const priority=REDTS_SERVICE_HEADERS.get(label);
      if(priority)candidates.push({rowIndex,columnIndex,score:contextCount*10+priority});
    });
  });
  candidates.sort((a,b)=>b.score-a.score);
  const best=candidates[0];
  // No elegir arbitrariamente entre dos columnas igualmente plausibles.
  return best&&candidates[1]?.score!==best.score?best:null;
}
function redtsServiceCode(value){
  const code=String(value??'').replace(/\s+/g,'').toUpperCase();
  // No convertir horas ni puntuación en códigos (21:15 jamás es 2115).
  return /^[A-Z0-9]+$/.test(code)?code:'';
}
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
  const serviceHeader=identifyRedtsServiceHeader(sheet.rows);
  if(serviceHeader)headerIndex=serviceHeader.rowIndex;
  redtsHeaderRowIndex=headerIndex;
  redtsServiceColumn=serviceHeader?.columnIndex??-1;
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
  redtsTypeDayColumn=headers.findIndex(cell=>{const label=redtsNorm(cell.v);return label.includes('tipodia')||label.includes('tipodedia');});
  headers.forEach((cell,index)=>{
    const label=redtsNorm(cell.v);
    if(label.includes('tramohorario')||label.includes('unidaddeservicio')||label.includes('unidadservicio'))redtsHiddenColumns.add(index);
  });
  Object.entries(redtsDayColumns).forEach(([day,columns])=>{
    if(redtsSelectedDay!=='todos'&&day!==redtsSelectedDay)columns.forEach(index=>redtsHiddenColumns.add(index));
  });
}
// Leer solo fechas explícitamente asociadas a la descarga del PO, antes
// del encabezado de servicios. No confundir fecha de descarga con vigencia.
function redtsDownloadDate(sheet,header){
  const dates=new Set();
  sheet.rows.slice(0,header).forEach(row=>{
    for(const cell of row){
      const value=String(cell.v??'').trim();
      const match=value.match(/^(\d{2})[-/](\d{2})[-/](\d{4})\s*\|\s*Descarga\s+PO(?:\s+vigente)?$/i);
      if(!match)continue;
      const [,day,month,year]=match;
      const date=new Date(year+'-'+month+'-'+day+'T00:00:00Z');
      if(!Number.isNaN(date.valueOf())&&date.toISOString().slice(0,10)===year+'-'+month+'-'+day)dates.add(day+'/'+month+'/'+year);
    }
  });
  return dates.size===1?[...dates][0]:null;
}
// El Anexo 1 no contiene el código TS. La identidad de una fila es
// unidad + código usuario + sentido + tipo de día; los tramos de ese
// grupo se reemplazan juntos, sin afectar otros días o sentidos.
function redtsAnnexColumns(sheet){
  const header=identifyRedtsServiceHeader(sheet.rows);
  if(!header)return null;
  const labels=sheet.rows[header.rowIndex].map(c=>redtsNorm(c.v));
  const find=(...names)=>labels.findIndex(l=>names.includes(l));
  const cols=[find('unidaddeservicio','unidadservicio'),header.columnIndex,find('sentido'),find('tipodia','tipodedia'),find('tramohorario'),find('horainicioservicio'),find('horaterminoservicio')];
  return cols.every(i=>i>=0)&&new Set(cols).size===7?{header:header.rowIndex,cols}:null;
}
function redtsAnnexIdentity(unit,code,sense,day){
  const u=String(unit??'').trim().replace(/^U/i,'');
  const c=redtsServiceCode(code),s=redtsNorm(sense),d=redtsDayKey(day);
  return /^\d+$/.test(u)&&c&&s&&d?JSON.stringify([u,c,s,d]):null;
}
function mergeRedtsAnnex1(base,groups,date){
  const layout=redtsAnnexColumns(base),actual=redtsDayKey(poDayInfo(date).day);
  const available=groups.filter(g=>g.annex1?.some(r=>redtsDayKey(r[3])===actual));
  const result={sheet:base,sources:new Map(),groups:[],unsupported:false};
  if(!available.length)return result;
  if(!layout){result.unsupported=true;return result;}
  const {header,cols}=layout;
  const values=row=>cols.map(i=>row[i]?.v);
  const key=row=>redtsAnnexIdentity(...values(row).slice(0,4));
  const template=base.rows.slice(header+1).find(r=>key(r));
  if(!template){result.unsupported=true;return result;}
  let rows=base.rows.slice(header+1);
  for(const g of available){
    const incoming=new Map(),remove=new Set(),uncertain=new Set();
    for(const data of g.annex1){
      if(redtsDayKey(data[3])!==actual)continue;
      const id=redtsAnnexIdentity(...data.slice(0,4));if(!id)continue;
      // El orden de columnas del Anexo 1 especial está validado en la
      // importación. Adaptarlo al encabezado del libro ordinario.
      const row=template.map(c=>({s:c.s,v:''}));
      cols.forEach((col,i)=>{row[col]={...row[col],v:data[i]};});
      if(!incoming.has(id))incoming.set(id,[]);
      incoming.get(id).push(row);
      result.sources.set(row,{kind:'especial',unit:String(data[0]).replace(/^U/i,'')});
      for(const transfer of g.reassignments||[]){
        if(String(transfer.to.unit)!==String(data[0]).replace(/^U/i,'')||redtsServiceCode(transfer.to.route)!==redtsServiceCode(data[1]))continue;
        const previous=redtsAnnexIdentity(transfer.from.unit,transfer.from.route,data[2],data[3]);
        if(!previous||previous===id)continue;
        // No borrar una variante distinta si el Anexo 1 no permite
        // distinguir sus TS y la reasignación no quedó confirmada.
        const ambiguous=[...(g.unmappedVariants||[]),...(g.issues||[])].some(v=>
          String(v.unit)===String(transfer.from.unit)&&[v.route,...(v.codes||[])].some(c=>redtsServiceCode(c)===redtsServiceCode(transfer.from.route)));
        if(ambiguous)uncertain.add(previous);else remove.add(previous);
      }
    }
    if(!incoming.size)continue;
    result.groups.push(g);
    const next=[],inserted=new Set();
    for(const row of rows){
      const id=key(row);
      if(incoming.has(id)){
        if(!inserted.has(id)){next.push(...incoming.get(id));inserted.add(id);}
      }else if(!remove.has(id)){
        if(uncertain.has(id))result.sources.set(row,{kind:'no-confirmado',unit:String(values(row)[0]).replace(/^U/i,'')});
        next.push(row);
      }
    }
    for(const [id,records] of incoming)if(!inserted.has(id))next.push(...records);
    rows=next;
  }
  result.sources=new Map(rows.filter(row=>result.sources.has(row)).map(row=>[row,result.sources.get(row)]));
  result.sheet={...base,rows:[...base.rows.slice(0,header+1),...rows]};
  return result;
}
function redtsEffectiveDate(){
  const choice=$('redtsSpecialDate')?.value;
  return choice==='auto'?dateISO():choice||'';
}
function redtsAutomaticDay(){
  return redtsDayKey(poDayInfo(redtsEffectiveDate()||dateISO()).day);
}
function setRedtsDateDay(){
  const select=$('redtsDaySelect'),day=redtsAutomaticDay();
  const labels={laboral:'Laboral (DLN)',sabado:'Sábado',domingo:'Domingo y festivos'};
  const auto=select?.querySelector('option[value="auto"]');
  if(auto)auto.textContent='Automático · '+labels[day];
  return select?.value==='auto'?day:select?.value||'todos';
}
function configureRedtsSpecialDates(){
  const select=$('redtsSpecialDate');if(!select)return;
  const dates=[...new Set((poSpecialData?.packages||[]).flatMap(p=>p.groups.filter(g=>g.annex1.length).flatMap(g=>g.dates)))].sort();
  const previous=pendingAutoRefreshState?.fields.redtsSpecialDate?.value??select.value;
  select.replaceChildren(new Option('Vigente hoy (automático)','auto'),new Option('Ordinario',''),...dates.map(d=>new Option('Vigente el '+dateLabel(d),d)));
  select.value=['auto','',...dates].includes(previous)?previous:'auto';
  // Automático es el valor inicial del selector. No sustituir elecciones manuales al cargar el PO.
  setRedtsDateDay();
  const field=$('redtsSpecialField');if(field)field.hidden=!dates.length;
}
function renderRedts(){
  const date=redtsEffectiveDate(),specials=date?poSpecialGroups(poSpecialData,date):[];
  const merged=date?mergeRedtsAnnex1(redts,specials,date):{sheet:redts,sources:new Map(),groups:[]};
  const sheet=merged.sheet;
  redtsDisplaySheet=sheet;
  const target=document.getElementById('redtsTableWrap');
  // La recarga restaura los controles antes de cargar la hoja.
  redtsSelectedDay=setRedtsDateDay();
  configureRedtsColumns(sheet);
  const download=redtsDownloadDate(redts,redtsHeaderRowIndex);
  const sheetName=String(sheet.name??'').trim();
  let sourceDetails='Fuente: tabla Excel de RED Movilidad.'+
    (sheetName?' Hoja original: '+sheetName+'.':'')+
    (download?' Descarga del PO: '+download+'.':' Fecha de descarga no informada.')+
    ' La fecha de descarga no acredita la vigencia del horario.';
  let scheduleSummary='Horario ordinario'+(date?' para '+dateLabel(date):'')+'.';
  if(merged.groups.length){
    const day=redtsDayKey(poDayInfo(date).day);
    const anotherDay=redtsSelectedDay!=='todos'&&redtsSelectedDay!==day;
    scheduleSummary=anotherDay?'Horario ordinario: el filtro seleccionado corresponde a otro tipo de día que el PO especial del '+dateLabel(date)+'.':
      'Horario especial para '+dateLabel(date)+'. Los servicios sin cambios mantienen su programación ordinaria.';
    sourceDetails+=' Anexo 1 de PO especial para '+dateLabel(date)+
      '. Se reemplazan sólo los servicios, sentidos y horarios del tipo de día publicado; las demás filas son del PO ordinario. Descarga especial: '+
      [...new Set(merged.groups.map(g=>feedDateLabel(String(g.downloadedAt||'').slice(0,10))||'no informada'))].join(', ')+'.';
    if(!anotherDay&&[...merged.sources.values()].some(x=>x.kind==='no-confirmado'))
      scheduleSummary+=' Las variantes TS no confirmadas conservan su registro ordinario identificado.';
  }else if(merged.unsupported)scheduleSummary+=' No se pudo combinar el Anexo 1 especial: encabezado ordinario no compatible.';
  else if(date&&!poSpecialData)scheduleSummary+=' PO especial no disponible; se muestra el ordinario.';
  $('redtsScheduleSummary').textContent=scheduleSummary;
  $('redtsSourceDetails').textContent=sourceDetails;
  const prefix='red-excel',header=redtsHeaderRowIndex;
  let html='<table class="excel redts-excel" aria-labelledby="redtsSheetTitle">',group=null;
  sheet.rows.forEach((row,ri)=>{
    if(ri!==header&&redtsSelectedDay!=='todos'&&redtsTypeDayColumn>=0&&redtsDayKey(row[redtsTypeDayColumn]?.v)!==redtsSelectedDay)return;
    const kind=ri<header?'meta':ri===header?'header':'data',nextGroup=ri<header?'meta':'records';
    if(group!==nextGroup){if(group!==null)html+='</tbody>';html+='<tbody>';group=nextGroup;}
    const source=merged.sources.get(row);
    html+='<tr data-row="'+ri+'" data-excel-kind="'+kind+'"'+(source?' data-po-annex="'+source.kind+'"':'')+'>';row.forEach((cell,ci)=>{
      if(redtsHiddenColumns.has(ci))return;
      const present=String(cell.v??'').trim()!=='';
      const colHeader=kind==='header'&&present;
      const rowHeader=kind==='data'&&ci===redtsServiceColumn&&!!redtsServiceCode(cell.v);
      const tag=colHeader||rowHeader?'th':'td';
      let attrs=' data-col="'+ci+'"';
      if(tag==='th')attrs+=' id="'+excelHeaderId(prefix,ri,ci)+'" scope="'+(colHeader?'col':'row')+'"';
      if(kind==='data'&&!rowHeader){
        const ids=[];
        if(redtsServiceColumn>=0&&!redtsHiddenColumns.has(redtsServiceColumn)&&redtsServiceCode(row[redtsServiceColumn]?.v))ids.push(excelHeaderId(prefix,ri,redtsServiceColumn));
        if(String(sheet.rows[header]?.[ci]?.v??'').trim())ids.push(excelHeaderId(prefix,header,ci));
        if(ids.length)attrs+=' headers="'+ids.join(' ')+'"';
      }
      const value=typeof cell.v==='string'&&/^\d{1,2}:\d{2}:\d{2}$/.test(cell.v.trim())?cell.v.trim().replace(/^(\d{1,2}:\d{2}):\d{2}$/,'$1'):cell.v;
      const origin=rowHeader&&source?'<small class="redts-row-source">'+(source.kind==='especial'?'PO especial':'TS no confirmado')+' · U'+esc(source.unit)+'</small>':'';
      html+='<'+tag+attrs+excelCellStyle(sheet,cell,ci)+'>'+esc(value)+origin+'</'+tag+'>';
    });html+='</tr>';
  });
  if(group!==null)html+='</tbody>';
  html+='</table>';target.innerHTML=html;applyRedtsSearch();
}
function applyRedtsSearch(){
  const raw=$('redtsSearchInput').value.trim(),q=redtsServiceCode(raw);
  const exact=$('redtsExactSearch')?.checked===true,hasQuery=raw!=='';
  const rows=[...document.querySelectorAll('#redtsTableWrap tbody tr')];let shown=0,total=0;
  const resultCount=$('redtsResultCount');
  rows.forEach(row=>{
    const index=Number(row.dataset.row);
    if(index===redtsHeaderRowIndex){row.hidden=false;return;}
    const code=index>redtsHeaderRowIndex&&redtsServiceColumn>=0
      ?redtsServiceCode((typeof redtsDisplaySheet!=='undefined'&&redtsDisplaySheet?redtsDisplaySheet:redts)?.rows[index]?.[redtsServiceColumn]?.v):'';
    // Mantener los metadatos al mostrar la hoja completa, pero no buscarlos
    // ni contabilizarlos como registros de servicio.
    if(!code){row.hidden=hasQuery;return;}
    total++;
    const match=!hasQuery||(q!==''&&(exact?code===q:code.includes(q)));
    row.hidden=!match;if(match)shown++;
  });
  if(redts&&redtsServiceColumn<0){
    resultCount.textContent='No se reconoció la columna de código de servicio.';
    return;
  }
  const dayLabel={todos:'Todos',laboral:'Laboral (DLN)',sabado:'Sábado',domingo:'Domingo y festivos'}[redtsSelectedDay];
  resultCount.textContent=hasQuery?shown+' de '+total+' registros':shown.toLocaleString('es-CL')+' registros · '+($('redtsDaySelect').value==='auto'?'Automático · ':'')+dayLabel;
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
function syncBusExactSearch(){
  const service=busSearchMode()==='service',check=$('busExactSearch'),field=$('busExactSearchField'),input=$('busSearchInput');
  field.hidden=!service;check.disabled=!service;
  const exact=service&&check.checked;
  input.previousElementSibling.textContent=service?(exact?'Código del servicio':'Número o nombre del servicio'):'Código o nombre del paradero';
  input.placeholder=service?(exact?'Ej.: 211 o G09':'Ej.: 506 o Maipú'):'Ej.: PA1 o Pque. Isidora';
  return exact;
}
function busServiceMatches(route,query,exact){
  if(!query)return true;
  if(exact){const key=redtsServiceCode(query);return !!key&&redtsServiceCode(route[0])===key;}
  return busNorm(route[0]+' '+route[1]).includes(query);
}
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
// Anexo 1 distingue Laboral, Sábado y Domingo/Festivos, igual que el PO.
function busDayTypeIndex(dateValue){
  const day=poDayInfo(dateValue).day;
  return day==='Sábado'?1:day==='Domingo y Festivos'?2:0;
}
function busHolidayNote(dateValue,special=false){
  const holiday=poHoliday(dateValue);
  if(!holiday)return '';
  return ' '+holiday+': '+(special?'para los servicios sin ajuste especial se usan horarios estimados de domingo y festivos.':'se usan horarios estimados de domingo y festivos, no un horario especial confirmado.');
}
function specialBusContext(data,date,active,routes){
  const affected=new Map(), origins=new Map();const day=poDayInfo(date).day;
  for(const r of routes)if(r.special){const code=busNorm(r.route);if(!affected.has(code))affected.set(code,new Set());for(const dir of r.special.directions)affected.get(code).add(dir);}
  if(!affected.size)return null;
  for(const r of routes){const code=busNorm(r.route);if(!affected.has(code))continue;for(const dir of affected.get(code)){const key=code+'|'+dir;if(!origins.has(key))origins.set(key,[]);for(const period of ['Diurno','Nocturno'])for(const row of r.groups[day+'|'+period]||[]){if(row[dir]){const v=row[dir].split(':').map(Number);origins.get(key).push(v[0]*3600+v[1]*60+(v[2]||0));}}}}
  const keys=new Set(),limits=new Map();
  for(let id=0;id<(data.poPatterns||[]).length;id++){const p=data.poPatterns[id],code=busNorm(data.r[p[0]][0]);if(!affected.get(code)?.has(p[1]))continue;keys.add(p[0]+'|'+p[3]);if(!active.has(data.v[p[2]]))continue;let first=Infinity,last=-Infinity;for(const origin of origins.get(code+'|'+p[1])||[]){if(!p[4].some(([a,b])=>origin>=a&&origin<b))continue;first=Math.min(first,origin);last=Math.max(last,origin);}if(Number.isFinite(first))limits.set(id,{routeIndex:p[0],dirIndex:p[3],first,last});}
  return {keys,limits,data};
}
function busTimeForStop(stop,active,dateValue,special=null){
  const grouped=new Map(),field=busDepartureField(dateValue),first=document.getElementById('busDepartureMode').value==='first';
  stop[5].forEach(dep=>{
    if(!active.has(busService(dep[2])))return;
    if(special?.keys.has(dep[0]+'|'+dep[1]))return;
    let time=dep[field];
    // Compatibilidad con el formato anterior de datos mientras se regenera el GTFS.
    if(time===undefined&&field===3)time=dep[3];
    if(time===undefined&&field===4)time=dep[4];
    if(time===null||time===undefined)return;
    const key=dep[0]+'|'+dep[1],old=grouped.get(key);
    if(!old||(first?time<old.time:time>old.time))grouped.set(key,{routeIndex:dep[0],dirIndex:dep[1],time});
  });
  if(special){for(const [id,offset] of special.data.poStopOffsets?.[stop[6]]||[]){const row=special.limits.get(id);if(!row)continue;const time=(first?row.first:row.last)+offset,key=row.routeIndex+'|'+row.dirIndex,old=grouped.get(key);if(!old||(first?time<old.time:time>old.time))grouped.set(key,{routeIndex:row.routeIndex,dirIndex:row.dirIndex,time,special:true});}}
  return [...grouped.values()];
}
function busStopDisplayName(code,name){
  const original=String(name??'');
  const prefix=String(code??'').trim();
  if(!prefix||original.slice(0,prefix.length).toUpperCase()!==prefix.toUpperCase())return original;
  const rest=original.slice(prefix.length).replace(/^\s*[-–—·:]\s*/,'');
  return rest!==original.slice(prefix.length)&&rest.trim()?rest:original;
}
function busRow(stop,entry,units){
  const route=busRoute(entry.routeIndex),label=busDepartureLabel();
  return '<tr><td>'+transportBadge(route[0],units?redRouteColor(route[0],units):undefined)+'<small>'+esc(route[1])+'</small></td><td>'+esc(busDirection(entry.dirIndex))+'</td><td><strong class="bus-time">'+busFmtTime(entry.time)+'</strong><small>'+label+' estimada'+(entry.special?' · PO especial':'')+'</small></td><td>'+esc(stop[0])+'</td><td>'+esc(busStopDisplayName(stop[0],stop[1]))+'</td></tr>';
}
function renderBus(){
  const target=document.getElementById('busResults'),date=document.getElementById('busDate').value,mode=busSearchMode(),exact=syncBusExactSearch(),q=exact?$('busSearchInput').value.trim():busSearchText();
  if(!date){$('busCount').textContent='';$('busResultsTitle').textContent='Consulta de buses';$('busCalendarNote').textContent='Selecciona una fecha.';target.textContent='Selecciona una fecha de consulta.';return;}
  if(!busData){target.innerHTML='<div class="empty-state">Los datos de buses aún no están disponibles.</div>';return}
  const start=String(busData.m?.feedStart||'').replaceAll('-',''),end=String(busData.m?.feedEnd||'').replaceAll('-','');
  const key=busDateKey(date);
  if(!/^\d{8}$/.test(start||'')||!/^\d{8}$/.test(end||'')||start>end||key<start||key>end){
    $('busCount').textContent='';
    $('busResultsTitle').textContent='Consulta de buses';
    $('busCalendarNote').textContent='Fecha solicitada: '+date+'.';
    target.textContent='No hay horarios programados vigentes de buses RED para '+date+'. '+(/^\d{8}$/.test(start)&&/^\d{8}$/.test(end)&&start<=end?'El GTFS de buses cubre del '+start.replace(/^(\d{4})(\d{2})(\d{2})$/,'$1-$2-$3')+' al '+end.replace(/^(\d{4})(\d{2})(\d{2})$/,'$1-$2-$3')+'. ':'')+'Las predicciones RED en vivo se consultan por separado en Próximas Llegadas.';
    return;
  }
  document.getElementById('busCalendarNote').textContent='Calendario aplicado: '+busDayLabel(date)+' '+date.split('-').reverse().join('-')+'. RED (Anexo 1, basado en itinerarios del Anexo 8) define la primera y última salida desde el primer paradero de cada sentido. Los horarios de los paraderos siguientes se calculan sumando los tiempos de recorrido del GTFS; las frecuencias intermedias siguen siendo estimadas.'+busHolidayNote(date,poSpecialGroups(poSpecialData,date).length>0);
  const active=busActive(date),rows=[],stopMatches=[];
  const datedRoutes=poColorData?poRoutesForDate(date):null;
  const units=datedRoutes?redRouteUnitsForRoutes(datedRoutes):null;
  const special=poSpecialGroups(poSpecialData,date).length&&datedRoutes?specialBusContext(busData,date,active,datedRoutes):null;
  if(special)$('busCalendarNote').textContent+=' PO especial: se recalculan las primeras y últimas salidas de los servicios y sentidos confirmados desde el itinerario del Anexo 8; se omiten pasos sin patrón GTFS compatible. Los demás conservan el horario ordinario.';
  const stopFilter=document.getElementById('busStopFilterInput')?.value.trim()||'',stopFilterKey=busNorm(stopFilter);
  const routeMatches=busData.r.map((r,i)=>({r,i})).filter(x=>busServiceMatches(x.r,q,exact));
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
    busTimeForStop(stop,active,date,special).forEach(e=>{
      if(!q||(mode==='stop'?stopMatch:routeIndexes.has(e.routeIndex))){if((!filteredStops||filteredStops.has(stop))&&(!selectedDestination||String(e.dirIndex)===selectedDestination))rows.push({stop,e});}
    });
  });
  const first=document.getElementById('busDepartureMode').value==='first';
  rows.sort((a,b)=>a.e.time-b.e.time||busRoute(a.e.routeIndex)[0].localeCompare(busRoute(b.e.routeIndex)[0],'es'));
  const limit=500,shown=rows.slice(0,limit);
  document.getElementById('busResultsTitle').textContent=q?(mode==='stop'?'Resultados por paradero':(stopFilter?'Servicio y paradero':'Resultados por servicio')):'Todas las salidas de buses';
  document.getElementById('busCount').textContent=q?rows.length+' resultados':rows.length+' resultados · mostrando '+shown.length+' primeros';
  const empty=q?(stopFilter?'No encontramos salidas de ese servicio en el paradero indicado. Revisa el código o nombre del paradero.':(mode==='stop'?'No encontramos coincidencias. Prueba con un código (PA1) o parte del nombre del paradero.':(exact?'No encontramos ese código exacto. Revisa el código o desmarca la coincidencia exacta.':'No encontramos coincidencias. Prueba con un número o nombre de servicio (506).'))):'No hay salidas programadas para la fecha seleccionada.';
  if(!shown.length){target.innerHTML='<div class="empty-state">'+empty+'</div>';return}
  target.innerHTML='<div class="bus-table-wrap"><table class="bus-table"><thead><tr><th>Servicio</th><th>Destino</th><th>'+busDepartureLabel()+'</th><th>Código parada</th><th>Parada</th></tr></thead><tbody>'+shown.map(x=>busRow(x.stop,x.e,units)).join('')+'</tbody></table></div>'+(rows.length>limit?'<p class="footnote">Se muestran los primeros '+limit+' resultados ordenados por hora. Escribe un servicio o paradero para acotar la búsqueda.</p>':'');
}
const loadBusData=()=>fetch('bus-data.json.gz').then(r=>{if(!r.ok)throw Error('No se pudo cargar bus-data.json.gz');return r.arrayBuffer()}).then(async bytes=>{const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));const data=await new Response(stream).json();showBusGtfsCoverage(data.m);return data;}).catch(error=>{showBusGtfsCoverage(null,true);throw error;});


// EFE is scoped to the two departure panels, not the GTFS planner.
let efeFeed=null;
let efeRequest=null;
const efeStations=['Estación Central','San Bernardo','BuinZoo','Buin','Linderos','Paine','Hospital','San Francisco','Graneros','Rancagua','Requínoa','Rosario','Rengo','San Fernando'];
function efeName(value){
  const key=norm(value);
  if(key==='estacioncentral'||key==='alameda'||key==='estacionalameda')return 'Estación Central';
  return efeStations.find(s=>norm(s)===key||norm('Estación '+s)===key)||(key==='alameda'||key==='estacionalameda'?'Estación Central':null);
}
function validEfe(feed){
  const time=t=>typeof t==='string'&&/^(?:[01][0-9]|2[0-3]):[0-5][0-9]$/.test(t);
  return feed?.source==='EFE'&&feed.schemaVersion===1&&/^\d{4}-\d{2}-\d{2}$/.test(feed.date)&&Array.isArray(feed.trips)&&feed.trips.length>0&&feed.tripCount===feed.trips.length&&feed.trips.every(t=>Array.isArray(t.stops)&&t.stops.length>=2&&t.origin===t.stops[0].station&&t.destination===t.stops.at(-1).station&&t.stops.every((s,i)=>efeStations.includes(s.station)&&(i===0?s.arrival===null:time(s.arrival))&&(i===t.stops.length-1?s.departure===null:time(s.departure))));
}
// Adaptar los viajes EFE al índice compartido sin reemplazar el GTFS base.
function integrateEfe(){
  if(!efeFeed||gtfs.trips.some(t=>t[1]==='EFE-DATED'))return;
  const stops=new Map();
  for(const name of efeStations){
    let station=resolveStation(name);
    if(!station){station={key:'efe:'+name,name,routes:[]};gtfs.stations.push(station);stationByKey.set(station.key,station);}
    const routes=efeFeed.trips.filter(t=>t.stops.some(s=>s.station===name)).map(efeRoute);
    station.routes=[...new Set([...station.routes,...routes])];
    stops.set(name,gtfs.stops.length);
    gtfs.stops.push(['efe:'+name,station.key,station.name]);
  }
  for(const t of efeFeed.trips){
    const seq=t.stops.map(s=>[stops.get(s.station),parseTime(s.arrival??s.departure),parseTime(s.departure??s.arrival),s.departure===null?0:1,s.arrival===null?0:1]);
    gtfs.trips.push([efeRoute(t),'EFE-DATED',t.destination,0,seq,0,0,0]);
  }
  timetableCache.clear();
}
function efeRoute(t){return t.origin==='San Fernando'||t.destination==='San Fernando'?'EFE-SF':'MTR';}
function efeFor(mode,date){return mode==='rancagua'&&efeFeed?.date===date;}
function efeRows(name,date,seconds,limit){
  if(!efeFor('rancagua',date))return [];
  const rows=[];
  for(const t of efeFeed.trips){
    const i=t.stops.findIndex(s=>s.station===name);
    if(i<0||i===t.stops.length-1)continue;
    const [h,m]=t.stops[i].departure.split(':').map(Number),departure=h*3600+m*60;
    if(departure>=seconds)rows.push({trip:[efeRoute(t),null,null,null,null,0],departure,direction:t.destination});
  }
  return rows.sort((a,b)=>a.departure-b.departure).slice(0,limit);
}
function panelStation(value,mode){
  if(mode==='rancagua'){
    const name=efeName(value);
    if(name)return {name,key:resolveStation(name)?.key||'efe:'+name,routes:['MTR']};
  }
  return resolveStation(value);
}
function panelRows(station,mode,date,seconds,limit){
  if(mode==='all'){
    if(!isRailInterchange(station))return [];
    const rows=[];
    if(date>=gtfs.feedStart&&date<=gtfs.feedEnd){
      rows.push(...upcomingDepartures(station.key,'metro',date,seconds,limit),...upcomingDepartures(station.key,'tren',date,seconds,limit));
      if(!efeFor('rancagua',date)&&station.routes.includes('MTR'))rows.push(...upcomingDepartures(station.key,'rancagua',date,seconds,limit));
    }
    if(efeFor('rancagua',date)&&efeName(station.name))rows.push(...efeRows(efeName(station.name),date,seconds,limit));
    return rows.sort((a,b)=>a.departure-b.departure).slice(0,limit);
  }
  return efeFor(mode,date)?efeRows(station.name,date,seconds,limit):upcomingDepartures(station.key,mode,date,seconds,limit);
}
function panelMeta(id){return routeMeta(id);}
function basePanelSource(mode,date,station){if(mode==='all'){const regional=station?.routes.some(r=>r==='MTR'||r==='EFE-SF');return regional&&efeFor('rancagua',date)?(date>=gtfs.feedStart&&date<=gtfs.feedEnd?'GTFS / EFE · Horarios programados':'EFE · Horarios programados'):regional?'GTFS · Horarios programados (Rancagua: respaldo)':'GTFS · Horarios programados';}return efeFor(mode,date)?'EFE · Horarios programados':mode==='rancagua'?'GTFS · Horarios de respaldo':'GTFS · Horarios programados';}
function panelSource(mode,date,station,rows=[]){
  const source=basePanelSource(mode,date,station);
  return rows.some(r=>r.adjusted)?source.replace('Horarios programados','Horarios programados y estimaciones'):source;
}
function railGtfsCovers(date){return !!date&&date>=gtfs.feedStart&&date<=gtfs.feedEnd;}
function railUnavailableMessage(date,mode){
  const name=mode==='metro'?'Metro':mode==='tren'?'Tren Nos':mode==='rancagua'?'Tren Rancagua / San Fernando':'transporte ferroviario';
  const efeNote=mode==='metro'||mode==='tren'?'':efeFeed?.date===date?' EFE solo cubre sus servicios publicados, no los de Metro ni Tren Nos.':' EFE no tiene horarios publicados para esa fecha.';
  return 'No hay horarios vigentes de '+name+' para '+date+'. El GTFS ferroviario cubre del '+gtfs.feedStart+' al '+gtfs.feedEnd+'.'+efeNote;
}
function railPartialNotice(date){
  return !railGtfsCovers(date)&&efeFeed?.date===date?'<p class="other-routes">GTFS ferroviario sin vigencia para '+esc(date)+'. Solo se muestran los servicios publicados de EFE; no hay cobertura de Metro ni Tren Nos.</p>':'';
}
function l5AdjustmentNotice(date,station){
  if(!station?.routes.includes('L5')||!['Camino Agrícola','Mirador','Pedrero'].includes(station.name)||!expressAvailable(date))return '';
  if(gtfs.l5ExpressAdjustment==='estimated')return '<aside class="other-routes operational-warning">'+operationalDisclosure('l5-estimated','<strong>Ruta Expresa L5 · cambio de paradas</strong>','<p>Desde el 14/12/2026: Pedrero roja, Mirador verde y Camino Agrícola común. Solo las nuevas detenciones tienen horarios estimados a partir del GTFS. Las demás horas se conservan de la fuente original; las estimaciones no son horarios oficiales confirmados. Verifica la señalización en la estación.</p>')+'</aside>';
  if(gtfs.l5ExpressAdjustment==='unverified')return '<aside class="other-routes operational-warning">'+operationalDisclosure('l5-unverified','<strong>Ruta Expresa L5 · verifica las paradas</strong>','<p>No fue posible comprobar el ajuste del 14/12/2026 para este GTFS. Consulta la señalización y los horarios de Metro.</p>')+'</aside>';
  return '';
}
function panelSourceNote(mode,date,station){
  const metroNote=(mode==='metro'||mode==='all')&&station?.routes.some(isMetroRoute)?metroChristmasNotice(date):'';
  return (mode==='all'?railPartialNotice(date):'')+metroNote+((mode==='metro'||mode==='all')?l5AdjustmentNotice(date,station):'')+((mode==='rancagua'&&!efeFor(mode,date)||mode==='all'&&station?.routes.includes('MTR')&&!efeFor('rancagua',date))?'<p class="other-routes">No incluye servicios a San Fernando.</p>':'');
}
function panelAvailable(station,mode,date){if(mode==='all')return isRailInterchange(station)&&(date>=gtfs.feedStart&&date<=gtfs.feedEnd||efeFor('rancagua',date)&&station.routes.some(r=>r==='MTR'||r==='EFE-SF'));return efeFor(mode,date)||(!station.key.startsWith('efe:')&&date>=gtfs.feedStart&&date<=gtfs.feedEnd);}
async function loadEfe(){
  if(efeRequest)return efeRequest;
  // El pie puede cargar EFE sin anticipar la descarga del GTFS ferroviario.
  // Reutilizar exactamente el mismo timetable en las consultas de trenes.
  efeRequest=(async()=>{
    try{
      const response=await fetch('efe-trips.json',{cache:'no-cache'});
      if(!response.ok)throw Error('EFE HTTP '+response.status);
      const data=await response.json();
      if(!validEfe(data)||!feedDateLabel(data.date))throw Error('Timetable EFE inválido');
      efeFeed=data;
      showEfeCoverage(efeFeed);
      return efeFeed;
    }catch(error){
      console.warn('EFE no disponible:',error);
      showEfeCoverage(efeFeed,true);
      return null;
    }
  })().then(data=>{if(!data)efeRequest=null;return data;});
  return efeRequest;
}

function isRailInterchange(station){const routes=station?.routes||[];return (routes.some(r=>r.startsWith('L'))&&routes.some(r=>['MTN','MTR','EFE-SF'].includes(r)))||(routes.includes('MTN')&&routes.some(r=>r==='MTR'||r==='EFE-SF'));}
let arrivalLastMode='bus';
function arrivalRouteMatches(route,mode){return mode==='rancagua'?route==='MTR':mode==='tren'?route==='MTN':route.startsWith('L');}
let busLocationSequence=0;
function nearestBusStops(stops,latitude,longitude){
  const unique=new Map();
  for(const stop of stops){
    const code=String(stop[2]||stop[0]||'').trim().toUpperCase();
    if(!/^[A-Z0-9]{2,12}$/.test(code)||stop[3]==null||stop[4]==null||String(stop[3]).trim()===''||String(stop[4]).trim()==='')continue;
    const lat=Number(stop[3]),lon=Number(stop[4]);
    if(!Number.isFinite(lat)||!Number.isFinite(lon)||Math.abs(lat)>90||Math.abs(lon)>180)continue;
    const distance=distanceMeters(latitude,longitude,lat,lon);
    if(!unique.has(code)||unique.get(code).distance>distance)unique.set(code,{code,name:stop[1],distance});
  }
  return [...unique.values()].sort((a,b)=>a.distance-b.distance).slice(0,5);
}
async function locateBusArrivals(){
  const button=$('locateArrival'),status=$('arrivalStatus'),nearby=$('arrivalNearby');
  if(button.disabled)return;
  if(!window.isSecureContext||!navigator.geolocation){status.textContent='Ubicación no disponible. Ingresa el código de parada manualmente.';return;}
  const seq=++busLocationSequence,original=button.textContent;
  const current=()=>seq===busLocationSequence&&$('arrivalMode').value==='bus';
  button.disabled=true;button.setAttribute('aria-busy','true');button.textContent='Buscando…';nearby.hidden=true;
  status.textContent='Buscando paraderos cercanos…';
  try{
    const [position,data]=await Promise.all([requestBrowserPosition(navigator.geolocation),ensureBusData()]);
    if(!current())return;
    const {latitude,longitude,accuracy}=position.coords;
    if(!Number.isFinite(latitude)||!Number.isFinite(longitude)||!data||!Array.isArray(data.s))throw Error('Datos no disponibles');
    const stops=nearestBusStops(data.s,latitude,longitude);
    if(!stops.length||stops[0].distance>100000){status.textContent='No hay paraderos cercanos en la zona cubierta. Ingresa un código manualmente.';return;}
    if((!Number.isFinite(accuracy)||accuracy>3000)&&!window.confirm('Tu ubicación es aproximada. ¿Quieres utilizar el paradero sugerido '+stops[0].code+'?')){status.textContent='Ingresa un código de parada manualmente.';return;}
    nearby.replaceChildren();
    const heading=document.createElement('p');heading.textContent='Paraderos cercanos · distancia aproximada'+(Number.isFinite(accuracy)?' · precisión ±'+Math.round(accuracy)+' m':'');nearby.appendChild(heading);
    for(const stop of stops){
      const option=document.createElement('button');option.type='button';option.className='geo-button';option.textContent=stop.code+' · '+(String(stop.name||'Paradero').replace(new RegExp('^'+stop.code+'\\s*[-–·:]\\s*','i'),'')||'Paradero')+' · '+Math.round(stop.distance)+' m';
      option.addEventListener('click',()=>{if($('arrivalMode').value!=='bus')return;$('arrivalQuery').value=stop.code;renderArrivals();});
      nearby.appendChild(option);
    }
    nearby.hidden=false;$('arrivalQuery').value=stops[0].code;renderArrivals();
  }catch(error){if(current())status.textContent=error?.code===1?'Permiso de ubicación denegado. Ingresa el código manualmente.':'No fue posible localizar paraderos. Ingresa el código manualmente o reintenta.';}
  finally{button.disabled=false;button.removeAttribute('aria-busy');button.textContent=button.id==='locateArrival'?arrivalLocationLabel():original;}
}
function arrivalLocationLabel(){return $('arrivalMode').value==='bus'?'Buscar paradas cercanas':'Buscar estaciones cercanas';}
function arrivalEmptyState(){
  const bus=$('arrivalMode').value==='bus';
  $('arrivalStatus').textContent='Sin consulta activa.';
  $('arrivalResults').innerHTML='<div class="empty-state"><strong>Esperando consulta</strong><span>'+
    (bus?'Ingresa el código de parada (ej.: PA1) o busca paradas cercanas.':'Selecciona una estación o busca estaciones cercanas para consultar sus próximas salidas.')+'</span></div>';
}
function arrivalOptions(){
  arrivalLastMode=$('arrivalMode').value;
  $('locateArrival').textContent=arrivalLocationLabel();
  $('arrivalDirectionField').hidden=arrivalLastMode==='bus';
  $('arrivalScheduledField').hidden=arrivalLastMode!=='bus';
  if(arrivalLastMode!=='bus')$('arrivalScheduledResults').hidden=true;
  $('arrivalDirectionField').parentElement.classList.toggle('bus-arrivals-form',arrivalLastMode==='bus');
  const list=$('arrivalOptions');list.innerHTML='';
  const relevant=new Set();
  if(arrivalLastMode==='bus'){
    $('searchArrivals').disabled=false;
    $('refreshArrivals').disabled=false;
    $('locateArrival').disabled=false;
    $('arrivalQueryLabel').textContent='Código de parada';
    $('arrivalQuery').placeholder='Ej.: PA1';
    $('arrivalSourceNote').textContent='Predicciones RED · actualización automática cada 60 segundos.';
    $('locateArrival').hidden=false;
    resetArrivalDirection();
    return;
  }
  $('locateArrival').hidden=false;
  $('searchArrivals').disabled=!gtfs;
  $('arrivalQueryLabel').textContent='Estación';
  $('arrivalQuery').placeholder=arrivalLastMode==='all'?'Ej.: Estación Central, Lo Valledor o San Bernardo':arrivalLastMode==='rancagua'?'Ej.: Rancagua o Estación Central':arrivalLastMode==='tren'?'Ej.: Nos o Estación Central':'Ej.: Los Héroes';
  $('arrivalSourceNote').textContent='Metro y Tren Nos: GTFS. Rancagua y San Fernando: EFE cuando disponible; GTFS como respaldo de Rancagua. No es seguimiento en vivo.';
  $('refreshArrivals').disabled=!gtfs;
  $('locateArrival').disabled=!gtfs;
  if(!gtfs){$('arrivalStatus').textContent='Cargando horarios ferroviarios…';return;}
  if(['Cargando horarios ferroviarios…','Horarios ferroviarios no disponibles.'].includes($('arrivalStatus').textContent))$('arrivalStatus').textContent='Sin consulta activa.';
  gtfs.trips.filter(t=>arrivalRouteMatches(t[0],arrivalLastMode)).forEach(t=>t[4].forEach(st=>{const stop=gtfs.stops[st[0]];if(stop)relevant.add(stop[1]);}));
  gtfs.stations.filter(st=>arrivalLastMode==='all'?isRailInterchange(st):relevant.has(st.key)).forEach(st=>{addStationOption(list,st.name);});
  if(arrivalLastMode==='rancagua'){list.replaceChildren();efeStations.forEach(name=>{addStationOption(list,name);});}

}
// Salidas programadas desde una estación a partir de `seconds` (hora de Santiago).
// Incluye los viajes del servicio de ayer cuyo horario GTFS supera las 24:00.
function upcomingDepartures(stationKey,mode,date,seconds,limit){
  const rows=[];
  [[date,0],[shiftDate(date,-1),86400]].forEach(([serviceDate,offset])=>{
    const active=activeServices(serviceDate),christmas=metroChristmasRule(date,serviceDate);
    gtfs.trips.forEach(trip=>{
      if(trip[1]==='EFE-DATED'||!active.has(trip[1])||!arrivalRouteMatches(trip[0],mode))return;
      const christmasMetro=christmas&&isMetroRoute(trip[0]);
      if(christmasMetro&&christmas.omitFriday&&trip[1]==='V')return;
      trip[4].forEach((stopTime,pos)=>{
        const stop=gtfs.stops[stopTime[0]];
        if(!stop||stop[1]!==stationKey||stopTime[3]!==1)return;
        const terminal=gtfs.stops[trip[4][trip[4].length-1][0]];
        if(!terminal||terminal[1]===stationKey)return;
        if(!trip[4].slice(pos+1).some(row=>row[4]===1&&gtfs.stops[row[0]]?.[1]!==stationKey))return;
        const departure=stopTime[2]-offset;
        if(departure<seconds||(offset&&stopTime[2]<offset)||(christmasMetro&&departure<christmas.openingFloor))return;
        rows.push({trip,departure,direction:trip[7]===1?trip[2]:terminal[2]||trip[2],adjusted:stopTime[5]==='L5-2026-12-14-estimado'});
      });
    });
  });
  rows.sort((a,b)=>a.departure-b.departure);
  return rows.slice(0,limit);
}

function addStationOption(list,name){
  const option=document.createElement('option');option.value=name;list.appendChild(option);

}
function dailyOptions(){
  const mode=$('dailyMode').value,list=$('dailyOptions');
  updateDailyExpressVisibility();
  $('dailyStation').placeholder=mode==='all'?'Ej.: Estación Central, Lo Valledor o San Bernardo':mode==='rancagua'?'Ej.: Rancagua o Estación Central':mode==='tren'?'Ej.: Nos o Estación Central':'Ej.: Los Héroes';
  list.replaceChildren();
  if(!gtfs)return;
  if(mode==='rancagua'){efeStations.forEach(name=>{addStationOption(list,name);});return;}
  gtfs.stations.filter(st=>mode==='all'?isRailInterchange(st):st.routes.some(r=>arrivalRouteMatches(r,mode))).forEach(st=>{
    addStationOption(list,st.name);
  });
}
function dailyDepartures(key,mode,date){
  return upcomingDepartures(key,mode,date,0,Infinity).filter(row=>row.departure<86400);
}
function dailyStationLines(station,mode){return [...new Set(station.routes.filter(r=>arrivalRouteMatches(r,mode)))].sort((a,b)=>a.localeCompare(b,'es',{numeric:true}));}
function dailyDirectionKey(row){return JSON.stringify([row.trip[0],row.direction]);}
function scheduledTimeInWindow(seconds,start){
  return start==null||(seconds>=start&&seconds<=start+3600);
}
function renderDaily(){
  const express=updateDailyExpressVisibility();
  if(!gtfs)return;
  const box=$('dailyResults'),mode=$('dailyMode').value,station=panelStation($('dailyStation').value.trim(),mode),date=$('dailyDate').value,filter=$('dailyDirection'),previous=filter.value,line=$('dailyLine'),previousLine=line.value;
  line.replaceChildren(new Option('Todas las líneas',''));
  $('dailyLineField').hidden=true;
  filter.replaceChildren(new Option('Todos los sentidos',''));
  if(!station||!(mode==='all'?isRailInterchange(station):station.routes.some(r=>arrivalRouteMatches(r,mode)))){
    box.textContent='Selecciona una estación válida del servicio elegido.';return;
  }
  if(!date){box.textContent='Selecciona una fecha de consulta.';return;}
  if(!panelAvailable(station,mode,date)){box.textContent=railUnavailableMessage(date,mode);return;}
  const allRows=panelRows(station,mode,date,0,Infinity).filter(r=>r.departure<86400);
  const lines=mode==='all'||efeFor(mode,date)?[...new Set(allRows.map(r=>r.trip[0]))].sort((a,b)=>a.localeCompare(b,'es',{numeric:true})):dailyStationLines(station,mode);
  $('dailyLineField').hidden=lines.length<2;
  lines.forEach(id=>line.add(new Option(panelMeta(id).name,id)));
  if(lines.length>1&&lines.includes(previousLine))line.value=previousLine;
  const rows=allRows.filter(r=>(!line.value||r.trip[0]===line.value)&&(mode!=='metro'||(express&&$('dailyExpress').checked)||!r.trip[0].startsWith('L')||r.trip[7]!==1));
  const directions=new Map();
  rows.forEach(r=>directions.set(dailyDirectionKey(r),panelMeta(r.trip[0]).name+' · '+r.direction));
  [...directions].sort((a,b)=>a[1].localeCompare(b[1],'es')).forEach(([key,label])=>filter.add(new Option(label,key)));
  if(directions.has(previous))filter.value=previous;
  const now=santiagoNow(), control=$('dailyFromNow');
  control.disabled=date!==now.date;
  const windowStart=control.checked&&!control.disabled?now.seconds:null;
  const visible=rows.filter(r=>(!filter.value||dailyDirectionKey(r)===filter.value)&&scheduledTimeInWindow(r.departure,windowStart));
  const body=visible.map(r=>{
    const meta=panelMeta(r.trip[0]);
    return '<tr><td>'+transportBadge(meta.name,meta.color)+'</td><td>'+esc(expressDirection(r.direction,r.trip[7]===1))+expressBadge(r.direction,r.trip[7]===1)+'</td><td class="last-time">'+formatTime(r.departure)+(r.adjusted?' <small class="estimate-tag">Estimado · ajuste L5</small>':r.trip[5]===1?' <small>est.</small>':'')+'</td></tr>';
  }).join('');
  box.innerHTML='<div class="results-heading"><strong>'+esc(station.name)+' · '+visible.length+' salidas</strong><span>'+esc(dateLabel(date))+'</span></div><p class="other-routes">Fuente: '+esc(panelSource(mode,date,station,visible))+'</p>'+panelSourceNote(mode,date,station)+(body?'<div class="last-table-wrap"><table class="last-table daily-table"><thead><tr><th>Línea</th><th>Dirección</th><th>'+(visible.some(r=>r.adjusted)?'Salida':'Salida programada')+'</th></tr></thead><tbody>'+body+'</tbody></table></div>':'<div class="empty-state">'+(windowStart==null?'No hay salidas programadas para esta consulta.':'No hay salidas programadas en la próxima hora.')+'</div>');
}
// Cada sentido se identifica por línea y destino, incluso en estaciones de combinación.
function arrivalDirectionKey(row){return JSON.stringify([row.trip[0],row.direction]);}
function arrivalDirections(rows){
  const options=new Map();
  for(const row of rows)options.set(arrivalDirectionKey(row),panelMeta(row.trip[0]).name+' · '+(row.direction||'Dirección no informada'));
  return [...options].sort((a,b)=>a[1].localeCompare(b[1],'es'));
}
function filterArrivalRows(rows,seconds,direction,limit=10){
  return rows.filter(row=>row.departure>=seconds&&(!direction||arrivalDirectionKey(row)===direction)).slice(0,limit);
}
let arrivalDirectionContext='';
function resetArrivalDirection(){
  const select=$('arrivalDirection');
  select.replaceChildren(new Option('Todos los sentidos',''));
  select.disabled=true;
  arrivalDirectionContext='';
}
function syncArrivalDirections(station,mode,date,rows,restoredDirection){
  const select=$('arrivalDirection'),context=JSON.stringify([station.key,mode,date]);
  const previous=typeof restoredDirection==='string'?restoredDirection:context===arrivalDirectionContext?select.value:'';
  const options=arrivalDirections(rows);
  select.replaceChildren(new Option('Todos los sentidos',''));
  for(const [key,label] of options)select.add(new Option(label,key));
  if(options.some(([key])=>key===previous))select.value=previous;
  select.disabled=options.length===0;
  arrivalDirectionContext=context;
  return select.value;
}
async function renderTrainArrivals(restoredDirection){
  const raw=$('arrivalQuery').value.trim(),box=$('arrivalResults'),mode=$('arrivalMode').value;
  const station=panelStation(raw,mode);
  if(!raw||!station){resetArrivalDirection();box.innerHTML='<div class="empty-state"><strong>Selecciona una estación válida</strong><span>Elige una estación del listado para consultar sus próximas salidas.</span></div>';return;}
  if(!(mode==='all'?isRailInterchange(station):station.routes.some(route=>arrivalRouteMatches(route,mode)))){resetArrivalDirection();box.innerHTML='<div class="no-route"><strong>Selecciona una estación del servicio elegido</strong><p>Elige una estación del listado correspondiente.</p></div>';return;}
  const date=dateISO();
  if(!panelAvailable(station,mode,date)){resetArrivalDirection();box.textContent=railUnavailableMessage(date,mode);$('arrivalStatus').textContent='Horarios programados no disponibles para la fecha actual.';return;}
  // Consulta directa del GTFS: recorre los viajes activos y sus paradas,
  // sin depender del índice de primeras/últimas salidas ni del filtro expreso.
  const now=new Date(),seconds=santiagoNow(now).seconds;
  const allRows=panelRows(station,mode,date,0,Infinity);
  const selected=syncArrivalDirections(station,mode,date,allRows,restoredDirection);
  const rows=filterArrivalRows(allRows,seconds,selected);
  const metroQuery=station.routes.some(isMetroRoute)&&(mode==='metro'||(mode==='all'&&(!selected||isMetroRoute(JSON.parse(selected)[0]))));
  const metroOnly=metroQuery&&(mode==='metro'||!!selected);
  const lateMetro=railGtfsCovers(date)&&date!=='2026-12-25'&&seconds>=22*3600&&metroQuery;
  box.innerHTML='<div class="loading">Calculando próximas salidas…</div>';
  let body='';
  rows.forEach(({trip,departure,direction,adjusted})=>{
    const meta=panelMeta(trip[0]),mins=Math.max(0,Math.ceil((departure-seconds)/60));
    body+='<tr><td>'+transportBadge(meta.name,meta.color)+'</td><td>'+esc(expressDirection(direction||'Dirección no informada',trip[7]===1))+expressBadge(direction,trip[7]===1)+'</td><td class="last-time">'+formatTime(departure)+(adjusted?' <small class="estimate-tag">Estimado · ajuste L5</small>':'')+'</td><td>'+mins+' min</td></tr>';
  });
  box.innerHTML='<div class="results-heading"><strong>Próximos trenes en '+esc(station.name)+'</strong><span>'+esc(dateLabel(date))+'</span></div><p class="arrival-operational">Fuente: '+esc(panelSource(mode,date,station,rows))+'</p>'+panelSourceNote(mode,date,station)+
    (railGtfsCovers(date)&&seconds>=22*3600&&(mode==='tren'||mode==='all')&&station.routes.includes('MTN')?nosLastTrainNotice():'')+
    (body?'<div class="last-table-wrap"><table class="last-table arrivals-table"><thead><tr><th>Línea</th><th>Dirección</th><th>'+(rows.some(r=>r.adjusted)?'Salida':'Salida programada')+'</th><th>En</th></tr></thead><tbody>'+body+'</tbody></table></div>':'<div class="empty-state"><strong>'+ (selected?'No quedan salidas programadas para este sentido':'No quedan salidas programadas para hoy') +'</strong><span>'+(metroOnly?'El GTFS no registra más salidas para esta consulta. Esto no confirma que haya terminado la operación de Metro. ':'')+'Consulta el horario de primeros y últimos trenes para más información.</span></div>')+
    (lateMetro?metroLastTrainNotice():'')+
    '<p class="other-routes">Horarios programados y estimados según se indica. No consideran retrasos, trenes extraordinarios ni cambios operacionales. La hora de llegada real puede variar.</p>';
  $('arrivalStatus').textContent=(rows.some(r=>r.adjusted)?'Horarios estimados y programados consultados a las ':'Horario programado consultado a las ')+now.toLocaleTimeString('es-CL',{timeZone:SANTIAGO_TZ,hour:'2-digit',minute:'2-digit'})+' (hora de Santiago).';
}
let busArrivalSequence=0;
let pendingBusArrival=null;
let lastSubmittedBusStop='';
const RED_DEADLINE_MS=30000;
function cancelPendingBusArrival(){
  if(!pendingBusArrival)return;
  const previous=pendingBusArrival;
  pendingBusArrival=null;
  ++busArrivalSequence;
  previous.controller.abort();
  const status=$('arrivalStatus');
  status.removeAttribute('aria-busy');
  status.querySelector('.red-wait-spinner')?.remove();
}
function resetEditedBusArrival(){
  const stop=norm($('arrivalQuery').value).toUpperCase();
  if(stop&&stop===(pendingBusArrival?.stop||lastSubmittedBusStop))return;
  cancelPendingBusArrival();
  lastSubmittedBusStop='';
  liveArrivalData=null;
  scheduledArrivalData=null;
  const box=$('arrivalResults'), scheduled=$('arrivalScheduledResults');
  delete box.dataset.redStop;
  delete box.dataset.scrollStop;
  scheduled.hidden=true;
  const message=stop?'Presiona Consultar llegadas para buscar este paradero.':'Ingresa un código de parada.';
  $('arrivalStatus').textContent='Sin consulta activa.';
  box.textContent=message;
}
function showRedWait(message){
  const status=$('arrivalStatus'), spinner=document.createElement('span');
  spinner.className='red-wait-spinner';spinner.setAttribute('aria-hidden','true');
  status.replaceChildren(spinner,document.createTextNode(message));
}
async function renderBusArrivals(){
  const stop=norm($('arrivalQuery').value).toUpperCase(), box=$('arrivalResults'), status=$('arrivalStatus');
  if(pendingBusArrival?.stop===stop)return;
  cancelPendingBusArrival();
  if(!/^[A-Z0-9]{2,12}$/.test(stop)){
    resetEditedBusArrival();
    status.textContent='No se realizó la consulta.';
    box.textContent='Ingresa un código de parada válido (ej.: PA1).';
    return;
  }
  const seq=++busArrivalSequence;
  const current=() => seq===busArrivalSequence && $('arrivalMode').value==='bus' && norm($('arrivalQuery').value).toUpperCase()===stop;
  const controller=new AbortController();
  lastSubmittedBusStop=stop;
  pendingBusArrival={seq,stop,controller};
  resetArrivalDirection();
  if(liveArrivalData?.code!==busNorm(stop))liveArrivalData=null;
  renderArrivalScheduled();
  status.setAttribute('aria-busy','true');
  showRedWait('Consultando RED…');
  if(box.dataset.redStop!==stop&&!scheduledArrivalData){
    delete box.dataset.redStop;
    box.textContent='Buscando próximas llegadas en '+stop+'…';
  }
  let timedOut=false;
  const waitingTimer=setTimeout(()=>{if(current())showRedWait('Esperando a RED; el servidor podría estar iniciándose…');},8000);
  const deadline=setTimeout(()=>{timedOut=true;controller.abort();},RED_DEADLINE_MS);
  const aborted=new Promise((_,reject)=>controller.signal.addEventListener('abort',()=>reject(new Error('Consulta cancelada')),{once:true}));
  try{
    if(navigator.onLine===false)throw new TypeError('Sin conexión');
    const request=(async()=>{
      const response=await fetch('https://red-transporte-backend.onrender.com/api/predictions/'+encodeURIComponent(stop),{signal:controller.signal});
      if(!response.ok)throw new Error('RED no disponible (HTTP '+response.status+')');
      const data=await response.json();
      if(!Array.isArray(data.services))throw new Error('Respuesta inválida');
      return data;
    })();
    const data=await Promise.race([request,aborted]);
    if(!current())return;
    const update=[data.date,data.time].filter(Boolean).join(' ')||new Date().toLocaleTimeString('es-CL',{timeZone:SANTIAGO_TZ,hour:'2-digit',minute:'2-digit'});
    liveArrivalData={code:busNorm(stop),services:data.services,stale:false,update};
    renderUnifiedBusArrivals();
    box.dataset.redStop=stop;
    status.textContent=(data.services.length?'Predicción RED: ':'RED no informó servicios para el paradero. Actualización: ')+update+' (hora de Santiago).';
  }catch(error){
    if(!current())return;
    const message=timedOut?'RED no respondió en 30 segundos.':navigator.onLine===false?'Sin conexión a internet.':error instanceof TypeError?'No fue posible conectar con RED.':'El proveedor RED no entregó predicciones válidas.';
    if(liveArrivalData?.code===busNorm(stop)){
      liveArrivalData.stale=true;
      renderUnifiedBusArrivals();
    }else if(!($('arrivalScheduled').checked&&scheduledArrivalData?.code===busNorm(stop))){
      delete box.dataset.redStop;
      box.textContent='Predicciones en vivo no disponibles.';
    }
    status.textContent=message+(liveArrivalData?' Las predicciones guardadas no están actualizadas.':'')+' Puedes usar «Actualizar ahora» para reintentar.';
  }finally{
    clearTimeout(deadline);
    clearTimeout(waitingTimer);
    if(pendingBusArrival?.seq===seq)pendingBusArrival=null;
    if(seq===busArrivalSequence)status.removeAttribute('aria-busy');
  }
}
async function renderArrivals(restoredDirection){
  if($('arrivalMode').value==='bus')return renderBusArrivals();
  cancelPendingBusArrival();
  ++busArrivalSequence;
  delete $('arrivalResults').dataset.redStop;
  $('arrivalStatus').removeAttribute('aria-busy');
  $('arrivalStatus').querySelector('.red-wait-spinner')?.remove();
  if(!gtfs){$('arrivalResults').innerHTML='<div class="loading">Cargando datos de transporte…</div>';return;}
  return renderTrainArrivals(restoredDirection);
}

let busDataPromise=null;
function ensureBusData(){
  if(busData){renderBus();return Promise.resolve(busData);}
  if(busDataPromise)return busDataPromise;
  $('busResults').innerHTML='<div class="loading">Cargando horarios de buses…</div>';
  busDataPromise=Promise.all([loadBusData(),ensureSpecialPoData()]).then(async ([data,special])=>{busData=data;if(special?.packages.length)await ensurePoData();renderBus();return data;}).catch(error=>{
    console.warn('No se pudieron cargar los datos de buses:',error);
    busDataPromise=null;
    $('busResults').innerHTML='<div class="empty-state"><strong>No se pudieron cargar los horarios de buses</strong><span>Revisa tu conexión y vuelve a abrir esta pestaña para reintentar.</span></div>';
  });
  return busDataPromise;
}
let plannerTimeEdited=false;
function setCurrentPlannerTime(){if(!plannerTimeEdited)$('plannerTime').value=formatTime(santiagoNow().seconds);}
setCurrentPlannerTime();
$('plannerTime').addEventListener('input',()=>{plannerTimeEdited=true;});
function setMode(mode){
  if(mode!=='arrivals'&&pendingBusArrival){
    cancelPendingBusArrival();
    $('arrivalStatus').textContent='Consulta en pausa. Usa «Actualizar ahora» al volver.';
    if(!$('arrivalResults').dataset.redStop)$('arrivalResults').textContent='Consulta en pausa.';
  }
  if(mode==='planner')setCurrentPlannerTime();
  if(['planner','daily','last','bus'].includes(mode)||(mode==='arrivals'&&$('arrivalMode').value!=='bus'))ensureRailGtfs();
  if(mode==='bus')ensureBusData();
  if(mode==='sheets')ensureMetroWorkbook();
  if(mode==='redts')ensureRedWorkbook();
  ['arrivals','daily','po','planner','last','bus','sheets','redts','avisos'].forEach(key=>$(key+'Panel').hidden=key!==mode);
  document.querySelectorAll('.mode-button').forEach(button=>{const active=button.dataset.mode===mode;button.classList.toggle('active',active);button.setAttribute('aria-pressed',String(active));});
}
function initializeQueryDates(){
  // La fecha solicitada nunca se sustituye por una fecha cubierta por el GTFS.
  // Una fecha sin vigencia debe poder seleccionarse para informar qué fuente falta.
  ['plannerDate','lastDate','busDate','dailyDate'].forEach(id=>{const el=$(id);if(!el.value)el.value=dateISO();});
}
// La fecha de vigencia se puede mostrar sin descargar todo el horario.
function feedDateLabel(value){
  const iso=String(value??'').replace(/^(\d{4})(\d{2})(\d{2})$/,'$1-$2-$3');
  if(!/^\d{4}-\d{2}-\d{2}$/.test(iso))return '';
  const date=new Date(iso+'T00:00:00Z');
  return Number.isFinite(date.getTime())&&date.toISOString().slice(0,10)===iso?iso.slice(8)+'/'+iso.slice(5,7)+'/'+iso.slice(0,4):'';
}
function showEfeCoverage(feed,failed=false){
  const el=$('efeFeedCoverage');
  if(!el)return;
  const date=feedDateLabel(feed?.date);
  if(!date){el.textContent=failed?'EFE: datos no disponibles.':'EFE: fecha no disponible.';return;}
  const fetched=typeof feed.fetchedAt==='string'&&Number.isFinite(Date.parse(feed.fetchedAt))?santiagoNow(new Date(feed.fetchedAt)):null;
  el.textContent='EFE: horarios para '+date+(fetched?' · consulta '+feedDateLabel(fetched.date)+' '+formatTime(fetched.seconds)+' h':'');
}
function feedCoverageLabel(version,start,end){
  const a=feedDateLabel(start),b=feedDateLabel(end);
  return typeof version==='string'&&version.trim()&&a&&b?version+' · '+a+' a '+b:'Vigencia no disponible.';
}
let busFeedCoverageKnown=false,busFeedCoverageLoaded=false;
function showBusGtfsCoverage(meta,failed=false,loaded=true){
  const el=$('busFeedCoverage');
  if(!el||(!loaded&&busFeedCoverageLoaded)||(failed&&busFeedCoverageKnown))return;
  if(failed){el.textContent='GTFS de buses: '+(loaded?'datos no disponibles.':'vigencia no disponible.');return;}
  const label=feedCoverageLabel(meta?.source,meta?.feedStart,meta?.feedEnd);
  busFeedCoverageKnown=label!=='Vigencia no disponible.';
  if(loaded)busFeedCoverageLoaded=true;
  el.textContent='GTFS de buses'+(loaded?'':' (metadatos)')+': '+label;
}
function showGtfsCoverage(feed,loaded=true){
  const notice=$('feedNotice'),today=dateISO(),expired=today>feed.feedEnd,notStarted=today<feed.feedStart;
  if(notice){
    notice.hidden=!(expired||notStarted);
    notice.classList.toggle('feed-notice--expired',expired);
    const title=expired?'Aviso: el GTFS ferroviario disponible venció el '+feed.feedEnd+'.':notStarted?'Aviso: el GTFS ferroviario disponible comienza su vigencia el '+feed.feedStart+'.':'';
    const detail=expired?'No se mostrarán horarios ferroviarios GTFS fuera de vigencia. Puedes consultar fechas cubiertas; buses, EFE y RED en vivo tienen disponibilidad independiente.':'No se mostrarán horarios ferroviarios GTFS para fechas fuera de vigencia.';
    if(notice.dataset.warningTitle!==title){
      notice.innerHTML=title?operationalDisclosure(expired?'gtfs-expired':'gtfs-future','<strong>'+esc(title)+'</strong>','<p>'+detail+'</p>',true):'';
      notice.dataset.warningTitle=title;
    }
  }
  $('gtfsSource').textContent='GTFS '+feed.version+' · '+feed.feedStart+' a '+feed.feedEnd;
  const coverage=$('railFeedCoverage');
  if(coverage)coverage.textContent='GTFS ferroviario'+(loaded?'': ' (metadatos)')+': '+feedCoverageLabel(feed.version,feed.feedStart,feed.feedEnd);
}

let railGtfsRequest=null,railGtfsStarted=false;
function isStandalonePwa(){return window.matchMedia('(display-mode: standalone)').matches||window.navigator.standalone===true;}
function initRailStartup(){
  // El marcador de publicación es ligero y cubre ambos conjuntos GTFS.
  // La fuente realmente cargada siempre reemplaza el marcador de su modo.
  fetch('gtfs-source.json').then(response=>{
    if(!response.ok)throw Error('No se pudo cargar la vigencia del GTFS');
    return response.json();
  }).then(feed=>{
    if(!feed||typeof feed.version!=='string'||!feed.version.trim()||
       ![feed.feedStart,feed.feedEnd].every(date=>typeof date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(date)&&feedDateLabel(date))||
       feed.feedStart>feed.feedEnd)throw Error('Metadatos GTFS inválidos');
    if(!railGtfsStarted)showGtfsCoverage(feed,false);
    if(Number.isInteger(feed.busRoutes)&&feed.busRoutes>0)
      showBusGtfsCoverage({source:feed.version,feedStart:feed.feedStart,feedEnd:feed.feedEnd},false,false);
    else showBusGtfsCoverage(null,true,false);
  }).catch(()=>showBusGtfsCoverage(null,true,false));
  if(pendingAutoRefreshState||$('arrivalMode').value!=='bus'||navigator.onLine===false||isStandalonePwa()){
    ensureRailGtfs();
    return;
  }
  // Un arranque normal de RED no necesita horarios ferroviarios en la ruta
  // crítica. Después de la carga inicial, calentar la caché de la PWA.
  const warm=()=>{
    setTimeout(()=>{
      if(railGtfsStarted)return;
      if(typeof requestIdleCallback==='function')requestIdleCallback(()=>{if(!railGtfsStarted)ensureRailGtfs();},{timeout:1500});
      else ensureRailGtfs();
    },5000);
  };
  if(document.readyState==='complete')warm();
  else window.addEventListener('load',warm,{once:true});
}

// Ajuste temporal solo para V173: la fuente todavía contiene las paradas de L5
// anteriores al 14/12/2026. Mantener el GTFS original y señalar las estimaciones.
// No aplicar a otras versiones ni a patrones parciales/desconocidos.
function adaptL5Express(feed){
  if(feed.version!=='V173.20261226'||feed.feedStart!=='2026-12-26')return 'not-applicable';
  const name=row=>feed.stops[row[0]]?.[2];
  const settings={
    Roja:{add:['Pedrero'],remove:['Mirador'],old:['Camino Agrícola','Mirador']},
    Verde:{add:['Camino Agrícola','Mirador'],remove:['Pedrero'],old:['Pedrero']}
  };
  const affected=['Camino Agrícola','Mirador','Pedrero'];
  const express=feed.trips.filter(t=>t[0]==='L5'&&t[7]===1);
  const group=t=>JSON.stringify([t[1],t[3]]);
  const color=t=>/\(Ruta (Roja|Verde)\)$/.exec(t[2])?.[1];
  const includesExactly=(trip,expected)=>affected.every(s=>trip[4].some(r=>name(r)===s)===expected.includes(s));
  const groups=new Map();
  for(const trip of feed.trips){
    if(trip[0]!=='L5'||trip[7]!==0||trip[4].length!==30)continue;
    const key=group(trip);
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key).push(trip);
  }
  if(!express.length)return 'unverified';
  if(express.every(t=>settings[color(t)]&&includesExactly(t,color(t)==='Roja'?['Camino Agrícola','Pedrero']:['Camino Agrícola','Mirador'])))return express.some(t=>t[8]==='L5-2026-12-14-estimado')?'estimated':'official';
  const changes=[];
  const validRows=rows=>rows.every((r,i)=>name(r)&&Number.isSafeInteger(r[1])&&Number.isSafeInteger(r[2])&&r[1]>=0&&r[1]<=r[2]&&(!i||rows[i-1][2]<r[1]));
  for(const trip of express){
    const rule=settings[color(trip)],rows=trip[4],pool=groups.get(group(trip));
    if(!rule||!includesExactly(trip,rule.old)||!pool?.length||!validRows(rows))return 'unverified';
    // No regular pasa en parte de la franja expresa: usar el más cercano del
    // mismo calendario y sentido. No afirmar que el tiempo sea oficial.
    const reference=pool.reduce((best,current)=>Math.abs(current[4][0][2]-rows[0][2])<Math.abs(best[4][0][2]-rows[0][2])?current:best)[4];
    const order=reference.map(name),original=rows.map(name);
    if(!validRows(reference)||new Set(order).size!==30||original.some((s,i)=>!order.includes(s)||(i&&order.indexOf(s)<=order.indexOf(original[i-1])))||original[0]!==order[0]||original.at(-1)!==order.at(-1))return 'unverified';
    const desired=new Set([...original.filter(s=>!rule.remove.includes(s)),...rule.add]);
    const retained=rows.filter(r=>!rule.remove.includes(name(r)));
    const result=[retained[0].slice()];
    for(let i=1;i<retained.length;i++){
      const a=retained[i-1],b=retained[i],ai=order.indexOf(name(a)),bi=order.indexOf(name(b));
      const added=reference.slice(ai+1,bi).filter(r=>desired.has(name(r)));
      if(added.length){
        const indices=[ai,...added.map(r=>order.indexOf(name(r))),bi];
        // Sumar tiempos de marcha observados; excluir las detenciones que
        // no pertenecen al nuevo patrón. Conservar la detención de la nueva estación.
        const runs=indices.slice(1).map((end,j)=>{
          let seconds=0;
          for(let k=indices[j];k<end;k++)seconds+=reference[k+1][1]-reference[k][2];
          return seconds;
        });
        const dwells=added.map(r=>r[2]-r[1]);
        const totalRun=runs.reduce((sum,v)=>sum+v,0);
        // Las dos paradas del GTFS son anclas fijas: nunca trasladar su hora
        // ni la de las estaciones siguientes. Repartir el intervalo disponible
        // entre las marchas según la referencia, manteniendo las detenciones.
        const available=b[1]-a[2]-dwells.reduce((sum,v)=>sum+v,0);
        if(available<runs.length||totalRun<=0)return 'unverified';
        const distributable=available-runs.length;
        let time=a[2],elapsed=0,allocated=0;
        for(let j=0;j<added.length;j++){
          elapsed+=runs[j];
          const share=Math.round(distributable*elapsed/totalRun);
          time+=1+share-allocated;allocated=share;
          result.push([added[j][0],time,time+dwells[j],added[j][3],added[j][4],'L5-2026-12-14-estimado']);
          time+=dwells[j];
        }
      }
      result.push(b.slice());
    }
    if(!validRows(result)||result.length!==desired.size||result.some(r=>!desired.has(name(r)))||!includesExactly([null,null,null,null,result],color(trip)==='Roja'?['Camino Agrícola','Pedrero']:['Camino Agrícola','Mirador']))return 'unverified';
    // Todos los registros retenidos deben ser idénticos, incluso en las
    // estaciones cuyo patrón de parada cambió para el otro color.
    if(result.some(r=>{const previous=rows.find(old=>old[0]===r[0]);return previous&&JSON.stringify(previous)!==JSON.stringify(r);}))return 'unverified';
    changes.push([trip,result]);
  }
  // No alterar parcialmente un feed. Verificar que ningún tren cambie de orden
  // respecto de los que ya paraban en una estación común de su calendario/sentido.
  const replacements=new Map(changes);
  const stationTimes=new Map();
  for(const t of feed.trips){
    if(t[0]!=='L5')continue;
    const next=new Map((replacements.get(t)||t[4]).map(r=>[r[0],r[2]]));
    for(const row of t[4]){
      if(!next.has(row[0]))continue;
      const key=JSON.stringify([t[1],t[3],row[0]]);
      if(!stationTimes.has(key))stationTimes.set(key,[]);
      stationTimes.get(key).push([row[2],next.get(row[0])]);
    }
  }
  for(const list of stationTimes.values()){
    list.sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
    for(let i=1;i<list.length;i++)if(list[i-1][0]<list[i][0]&&list[i-1][1]>=list[i][1])return 'unverified';
  }
  for(const [trip,result] of changes){trip[4]=result;trip[8]='L5-2026-12-14-estimado';}
  return 'estimated';
}

function ensureRailGtfs(){
  if(railGtfsRequest)return railGtfsRequest;
  railGtfsStarted=true;
  railGtfsRequest=fetch('gtfs-data.json')
  .then(response => {
    if (!response.ok) throw new Error('No se pudo cargar gtfs-data.json (HTTP ' + response.status + ')');
    return response.json();
  })
  .then(async feed => {
    await loadEfe();
    if (!feed || !Array.isArray(feed.trips) || !Array.isArray(feed.stations) || !Array.isArray(feed.stops) || !Array.isArray(feed.routes)) {
      throw new Error('El archivo GTFS no contiene una estructura válida de viajes y estaciones.');
    }
    feed.l5ExpressAdjustment=adaptL5Express(feed);
    gtfs = feed;
    for(const station of gtfs.stations)station.name=displayStationName(station.name);
    for(const stop of gtfs.stops)stop[2]=displayStationName(stop[2]);
    gtfs.routeMap = Object.fromEntries(gtfs.routes.map(route => [route.id, route]));
    stationByKey = new Map(gtfs.stations.map(station => [station.key, station]));
    integrateEfe();
    const names = [...new Set(gtfs.stations.map(station => station.name))].sort((a, b) => a.localeCompare(b, 'es'));
    ['stationOptions', 'lastStationOptions'].forEach(id => {
      const list = $(id);
      list.replaceChildren();
      names.forEach(name => {
        addStationOption(list,name);
      });
    });
    showGtfsCoverage(gtfs);
    $('searchRoute').disabled = false;
    $('showLastTrains').disabled = false;
    for(const id of ['locatePlanner','locateLastTrains','locateDaily'])$(id).disabled=false;
    const scheduledCount = gtfs.trips.filter(trip => trip[5] === 0&&trip[1]!=='EFE-DATED').length;
    const estimatedCount = gtfs.trips.filter(trip => trip[5] === 1).length;
    $('plannerStatus').textContent = scheduledCount.toLocaleString('es-CL') + ' viajes con base GTFS de Metro y Tren Rancagua · ' + estimatedCount.toLocaleString('es-CL') + ' salidas estimadas por frecuencia de Tren Nos.'+(efeFeed?' EFE: '+efeFeed.tripCount+' trenes para '+efeFeed.date+'.':'');
    $('lastStatus').textContent = 'Selecciona estación y fecha para consultar el primer o último servicio por línea y sentido.';
    if($('arrivalMode').value!=='bus')arrivalOptions();
    dailyOptions();
    updateLastExpressVisibility();
    $('dailySearch').disabled=false;
    resumeAutoRefreshQuery();
    if(!pendingAutoRefreshState){
      if(!$('busPanel').hidden&&busData)renderBus();
      if(!$('dailyPanel').hidden&&$('dailyStation').value.trim())renderDaily();
      if(!$('arrivalsPanel').hidden&&$('arrivalMode').value!=='bus'&&$('arrivalQuery').value.trim())renderArrivals();
    }
  })
  .catch(error => {
    railGtfsRequest=null; // Una nueva visita explícita a una pestaña dependiente puede reintentar.
    console.error('No se pudo inicializar el GTFS:', error);
    const message = esc(error.message || 'Error desconocido al cargar los horarios.');
    $('gtfsSource').textContent = 'GTFS no disponible';
    const coverage=$('railFeedCoverage');
    if(coverage)coverage.textContent='GTFS ferroviario: datos no disponibles.';
    $('plannerStatus').textContent = 'No fue posible inicializar los horarios ferroviarios.';
    $('lastStatus').textContent = 'No fue posible inicializar los horarios ferroviarios.';
    $('plannerResults').innerHTML = '<div class="no-route"><strong>No fue posible cargar los horarios</strong><p>' + message + '</p><small>Comprueba la conexión y pulsa Recargar para volver a intentarlo.</small></div>';
    $('lastTrainResults').innerHTML = '<div class="no-route"><strong>No fue posible cargar los horarios</strong><p>' + message + '</p></div>';
    $('dailyResults').textContent='No fue posible cargar los horarios GTFS.';
    if($('arrivalMode').value!=='bus')$('arrivalStatus').textContent='Horarios ferroviarios no disponibles.';
    if($('arrivalMode').value!=='bus')$('arrivalResults').innerHTML = '<div class="no-route"><strong>No fue posible cargar los horarios</strong><p>' + message + '</p></div>';
  });
  return railGtfsRequest;
}

// La tabla Excel se carga por separado y conserva su disponibilidad aunque falle GTFS.
let metroWorkbookRequest;
function ensureMetroWorkbook(){
  if(metroWorkbookRequest)return metroWorkbookRequest;
  metroWorkbookRequest=fetch('data.json')
  .then(response => {
    if (!response.ok) throw new Error('No se pudo cargar data.json (HTTP ' + response.status + ')');
    return response.json();
  })
  .then(data => {
    if (!data || !Array.isArray(data.sheets)) throw new Error('La estructura del Excel no es válida.');
    excelData = data;
    select.replaceChildren();
    excelData.sheets.forEach((sheet, index) => {
      const option = document.createElement('option');
      option.value = index;
      option.textContent = sheet.name;
      select.appendChild(option);
    });
    const savedSheet=pendingAutoRefreshState?.fields.sheetSelect?.value;
    const sheetIndex=Number(savedSheet);
    renderSheet(Number.isInteger(sheetIndex)&&sheetIndex>=0&&sheetIndex<excelData.sheets.length?sheetIndex:0);
    if(pendingAutoRefreshState?.mode==='sheets')applySearch();
  })
  .catch(error => {
    console.warn('No se pudo cargar la tabla Excel:', error);
    metroWorkbookRequest=null;
    title.textContent = 'Tabla Excel no disponible';
    wrap.innerHTML = '<div class="empty-state"><strong>No se pudo cargar la tabla Excel</strong><span>' + esc(error.message) + '</span></div>';
  });

  return metroWorkbookRequest;
}

// Los libros se cargan solo al abrir su panel; los datos de buses ya eran diferidos.
let redWorkbookRequest;
function ensureRedWorkbook(){
  if(redWorkbookRequest)return redWorkbookRequest;
  const wrap=$('redtsTableWrap');
  const loading=document.createElement('div');
  loading.className='loading';
  loading.textContent='Cargando tabla RED…';
  wrap.replaceChildren(loading);
  redWorkbookRequest=Promise.all([loadRedts(),ensureSpecialPoData()]).then(([sheet]) => {
    redts = sheet;configureRedtsSpecialDates();
    renderRedts();
    if(pendingAutoRefreshState?.mode==='redts')applyRedtsSearch();
  }).catch(error => {
    redWorkbookRequest=null;
    const notice=document.createElement('div');
    notice.className='empty-state';
    const heading=document.createElement('strong');
    heading.textContent='No se pudo cargar la tabla RED';
    const retry=document.createElement('button');
    retry.type='button';
    retry.textContent='Reintentar';
    retry.addEventListener('click',()=>{ensureRedWorkbook();},{once:true});
    notice.append(heading,retry);
    wrap.replaceChildren(notice);
    console.warn('No se pudo cargar la tabla RED:', error);
  });
  return redWorkbookRequest;
}

select.addEventListener('change',()=>renderSheet(Number(select.value)));
search.addEventListener('input',applySearch);
$('clearSearch').addEventListener('click',()=>{search.value='';applySearch();search.focus();});
document.querySelectorAll('.mode-button').forEach(button=>button.addEventListener('click',()=>setMode(button.dataset.mode)));
$('searchRoute').addEventListener('click',runPlanner);
$('plannerDate').addEventListener('change',()=>{$('plannerResults').textContent='Consulta el recorrido para la fecha seleccionada.';});
$('latestDepartureMode').addEventListener('change',()=>{$('plannerTime').disabled=$('latestDepartureMode').checked;$('plannerTime').closest('.field').classList.toggle('field-disabled',$('latestDepartureMode').checked);$('plannerTime').title=$('latestDepartureMode').checked?'La hora se calcula automáticamente':'Indica la hora de salida';});

$('dailyMode').addEventListener('change',()=>{$('dailyStation').value='';$('dailyLine').value='';dailyOptions();renderDaily();});
$('dailySearch').addEventListener('click',renderDaily);
$('dailyStation').addEventListener('change',()=>{$('dailyLine').value='';$('dailyDirection').value='';renderDaily();});
$('dailyStation').addEventListener('keydown',e=>{if(e.key==='Enter')renderDaily();});
$('dailyDate').addEventListener('change',renderDaily);
$('dailyLine').addEventListener('change',()=>{$('dailyDirection').value='';renderDaily();});
$('dailyDirection').addEventListener('change',renderDaily);
$('dailyExpress').addEventListener('change',renderDaily);

$('arrivalMode').addEventListener('change',()=>{++busLocationSequence;cancelPendingBusArrival();lastSubmittedBusStop='';++busArrivalSequence;liveArrivalData=null;scheduledArrivalData=null;delete $('arrivalResults').dataset.redStop;$('arrivalStatus').removeAttribute('aria-busy');arrivalEmptyState();$('arrivalNearby').hidden=true;arrivalLastMode=$('arrivalMode').value;if(arrivalLastMode!=='bus')ensureRailGtfs();arrivalOptions();$('arrivalQuery').value='';resetArrivalDirection();});
$('searchArrivals').addEventListener('click',renderArrivals);
$('refreshArrivals').addEventListener('click',renderArrivals);
$('locatePlanner').addEventListener('click',()=>useCurrentLocation('locatePlanner',null,(station,distance,accuracy)=>{
  $('originInput').value=station.name;
  $('plannerStatus').textContent='Estación seleccionada: '+station.name+' ('+Math.round(distance)+' m aprox.; precisión ±'+(Number.isFinite(accuracy)?Math.round(accuracy)+' m':'desconocida')+'). Elige tu destino para planificar el viaje.';
}));
$('locateArrival').addEventListener('click',()=> $('arrivalMode').value==='bus'?locateBusArrivals():useCurrentLocation('locateArrival',$('arrivalMode').value,(station,distance,accuracy)=>{
  $('arrivalQuery').value=station.name;
  $('arrivalStatus').textContent='Estación seleccionada: '+station.name+' ('+Math.round(distance)+' m aprox.; precisión ±'+(Number.isFinite(accuracy)?Math.round(accuracy)+' m':'desconocida')+').';
  renderArrivals();
}));
$('locateLastTrains').addEventListener('click',()=>useCurrentLocation('locateLastTrains','last',(station,distance,accuracy)=>{
  $('lastStationInput').value=station.name;
  $('lastStatus').textContent='Estación seleccionada: '+station.name+' ('+Math.round(distance)+' m aprox.; precisión ±'+(Number.isFinite(accuracy)?Math.round(accuracy)+' m':'desconocida')+'). Consultando horarios…';
  handleLastTrains();
}));

$('arrivalQuery').addEventListener('input',()=>{
  if($('arrivalMode').value==='bus'){resetEditedBusArrival();return;}
  if(!gtfs)return;
  const mode=$('arrivalMode').value,station=panelStation($('arrivalQuery').value.trim(),mode);
  if(station&&(mode==='all'?isRailInterchange(station):station.routes.some(route=>arrivalRouteMatches(route,mode))))renderArrivals();
  else resetArrivalDirection();
});
$('arrivalQuery').addEventListener('change',()=>{if(gtfs&&$('arrivalMode').value!=='bus')renderArrivals();});
$('arrivalDirection').addEventListener('change',()=>renderArrivals());
$('arrivalQuery').addEventListener('keydown',e=>{if(e.key==='Enter')renderArrivals();});
$('showLastTrains').addEventListener('click',handleLastTrains);
$('showExpress').addEventListener('change',()=>{timetableCache.clear();if($('lastStationInput').value.trim())handleLastTrains();});
$('trainDepartureMode').addEventListener('change',handleLastTrains);
$('lastStationInput').addEventListener('keydown',e=>{if(e.key==='Enter')handleLastTrains();});
$('lastDate').addEventListener('change',()=>{updateLastExpressVisibility();if($('lastStationInput').value.trim())handleLastTrains();});
$('busSearchInput').addEventListener('input',()=>{const d=$('busDestinationSelect');d.value='';const stop=$('busStopFilterInput');if(stop)stop.value='';renderBus();});$('busStopFilterInput').addEventListener('input',renderBus);$('busDestinationSelect').addEventListener('change',renderBus);$('busExactSearch').addEventListener('change',renderBus);$('busSearchMode').addEventListener('change',()=>{$('busSearchInput').value='';$('busStopFilterInput').value='';renderBus();});$('busDepartureMode').addEventListener('change',()=>{const first=document.getElementById('busDepartureMode').value==='first';document.getElementById('busQueryTitle').textContent='¿A qué hora pasa el '+(first?'primer':'último')+' bus?';document.querySelector('#busPanel .sheet-label').textContent=first?'PRIMERAS SALIDAS PROGRAMADAS':'ÚLTIMAS SALIDAS PROGRAMADAS';renderBus();});$('busDate').addEventListener('change',renderBus);
restoreAutoRefreshState();
initializeQueryDates();
arrivalOptions();
initRailStartup();
loadEfe();
$('redtsSpecialDate')?.addEventListener('change',()=>{setRedtsDateDay();if(redts)renderRedts();});
$('redtsSearchInput').addEventListener('input',applyRedtsSearch);$('redtsExactSearch')?.addEventListener('change',applyRedtsSearch);$('redtsDaySelect').addEventListener('change',()=>{if(redts)renderRedts();});$('redtsClearSearch').addEventListener('click',()=>{$('redtsSearchInput').value='';applyRedtsSearch();});
$('swapStations').addEventListener('click',()=>{const a=$('originInput'),b=$('destinationInput');[a.value,b.value]=[b.value,a.value];});
['originInput','destinationInput','plannerTime'].forEach(id=>$(id).addEventListener('keydown',e=>{if(e.key==='Enter')runPlanner();}));


// Instalación PWA. Tras la primera visita, el service worker deja los horarios disponibles sin conexión.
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
  const isStandalone = isStandalonePwa();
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
    saveAutoRefreshState();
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


// Actualizar Próximas Llegadas cada 60 segundos, sin recargar la página.
// Solo se ejecuta mientras esa pestaña está visible y existe una estación consultada.
// Evitar anuncios repetitivos durante el refresco automático.
function refreshArrivalsInBackground(){
  if(document.hidden||$('arrivalsPanel').hidden||!$('arrivalQuery').value.trim())return;
  if($('arrivalMode').value==='bus'&&(!lastSubmittedBusStop||lastSubmittedBusStop!==norm($('arrivalQuery').value).toUpperCase()||pendingBusArrival))return;
  const regions=[$('arrivalResults'),$('arrivalStatus')];
  const previous=regions.map(el=>el.getAttribute('aria-live'));
  regions.forEach(el=>el.setAttribute('aria-live','off'));
  return Promise.resolve().then(renderArrivals).catch(error=>console.warn('No se pudieron actualizar las llegadas:',error)).finally(()=>{
    regions.forEach((el,i)=>previous[i]===null?el.removeAttribute('aria-live'):el.setAttribute('aria-live',previous[i]));
  });
}
window.setInterval(refreshArrivalsInBackground,60000);
document.addEventListener('visibilitychange',()=>{
  if(document.hidden&&pendingBusArrival){
    cancelPendingBusArrival();
    $('arrivalStatus').textContent='Consulta en pausa. Usa «Actualizar ahora» al volver.';
    if(!$('arrivalResults').dataset.redStop)$('arrivalResults').textContent='Consulta en pausa.';
  }
  if(!document.hidden)refreshArrivalsInBackground();
});

const cleanUrl=new URL(window.location.href);
if(cleanUrl.searchParams.has('refresh')){
  cleanUrl.searchParams.delete('refresh');
  window.history.replaceState(window.history.state,'',cleanUrl.pathname+cleanUrl.search+cleanUrl.hash);
}

var poRoutes=null, poLoading=null, poHistory=null;
var poSpecialData=null, poSpecialRequest=null, poColorData=null;
function poIdentity(r){return String(r.unit).trim().replace(/^U/i,'')+'|'+String(r.ts).trim().toUpperCase();}
function poSpecialGroups(data,date){
  return (data?.packages||[]).flatMap(p=>(p.groups||[]).filter(g=>g.dates.includes(date)).map(g=>({...g,source:p.source,label:p.label,downloadedAt:p.downloadedAt}))).sort((a,b)=>b.dates.length-a.dates.length);
}
function poSpecialDayRoutes(data,date,day){
  return poSpecialGroups(data,date).flatMap(g=>g.routes.filter(r=>['Diurno','Nocturno'].some(period=>(r.groups[day+'|'+period]||[]).some(row=>row.some(Boolean)))).map(r=>({...r,special:{label:g.label,source:g.source,date,previous:(g.reassignments||[]).filter(x=>poIdentity(x.to)===poIdentity(r)).map(x=>x.from)}})));
}
function mergeSpecialPoRoutes(base,data,date,day){
  if(!poSpecialGroups(data,date).length)return base;
  const mapped=new Map(base.map(r=>[poIdentity(r),r]));
  for(const incoming of poSpecialDayRoutes(data,date,day)){
    const key=poIdentity(incoming),old=mapped.get(key);
    const directions=[0,1].filter(i=>['Diurno','Nocturno'].some(p=>(incoming.groups[day+'|'+p]||[]).some(row=>row[i])));
    if(!directions.length)continue;
    for(const previous of incoming.special.previous||[]){
      const fromKey=poIdentity(previous),prior=mapped.get(fromKey);
      if(!prior||fromKey===key)continue;
      const remaining={...prior.groups};
      for(const period of ['Diurno','Nocturno']){
        const k=day+'|'+period;
        remaining[k]=(remaining[k]||[]).map(row=>row.map((v,i)=>directions.includes(i)?null:v)).filter(row=>row.some(Boolean));
      }
      if(['Diurno','Nocturno'].some(period=>(remaining[day+'|'+period]||[]).some(row=>row.some(Boolean))))mapped.set(fromKey,{...prior,groups:remaining,specialPartial:true});
      else mapped.delete(fromKey);
    }
    const groups={...(old?.groups||incoming.groups)};
    for(const period of ['Diurno','Nocturno']){
      const k=day+'|'+period,ordinary=old?.groups[k]||[],special=incoming.groups[k]||[];
      const sides=[0,1].map(i=>(directions.includes(i)?special:ordinary).map(row=>row[i]).filter(Boolean));
      groups[k]=Array.from({length:Math.max(...sides.map(a=>a.length))},(_,i)=>sides.map(a=>a[i]??null));
    }
    mapped.set(key,{...(old||{}),...incoming,groups,special:{...incoming.special,directions:[...new Set([...(old?.special?.directions||[]),...directions])]}});
  }
  // An ambiguous TS is never reclassified as a validated special timetable.
  for(const g of poSpecialGroups(data,date))for(const issue of [...(g.issues||[]),...(g.unmappedVariants||[])]){
    const key=poIdentity({unit:issue.unit,ts:issue.ts}),old=mapped.get(key);
    if(old&&!old.special)mapped.set(key,{...old,specialUnverified:true});
  }
  return [...mapped.values()];
}
function showPoSpecialCoverage(data,failed=false){
  const el=$('poSpecialCoverage');if(!el)return;
  if(failed){el.textContent='PO especial: no disponible; no se ha confirmado una actualización.';return;}
  const today=dateISO(),groups=poSpecialGroups(data,today);
  if(!groups.length){const upcoming=(data?.packages||[]).flatMap(p=>p.dates.filter(d=>d>today).map(date=>({date,p}))).sort((a,b)=>a.date.localeCompare(b.date))[0];el.textContent=upcoming?'PO especial: próximo '+feedDateLabel(upcoming.date)+' · descarga '+feedDateLabel(upcoming.p.downloadedAt.slice(0,10)):'PO especial: sin documento validado para hoy.';return;}
  const labels=[...new Set(groups.map(g=>g.label))],dates=[...new Set(groups.map(g=>feedDateLabel(String(g.downloadedAt||'').slice(0,10))).filter(Boolean))];
  const issues=groups.reduce((n,g)=>n+(g.issues||[]).length+(g.unmappedVariants||[]).length,0);
  el.textContent='PO especial: '+labels.join(' / ')+(dates.length?' · descarga '+dates.join(', '):'')+(issues?' · '+issues+' códigos en revisión':'');
}
function ensureSpecialPoData(){
  if(poSpecialData)return Promise.resolve(poSpecialData);
  if(poSpecialRequest)return poSpecialRequest;
  poSpecialRequest=fetch('po-special-data.json.gz').then(r=>{if(!r.ok)throw Error('PO especial no disponible');return r.arrayBuffer();})
    .then(bytes=>new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).json())
    .then(data=>{if(data.schema!==1||!Array.isArray(data.packages))throw Error('PO especial inválido');poSpecialData=data;showPoSpecialCoverage(data);if(poColorData)refreshPoOperatorColors(poColorData);if(redts){configureRedtsSpecialDates();renderRedts();}return data;})
    .catch(()=>{showPoSpecialCoverage(null,true);return null;}).finally(()=>{poSpecialRequest=null;});
  return poSpecialRequest;
}
function showPoCoverage(meta,failed=false){
  const el=$('poFeedCoverage');if(!el)return;
  const value=String(meta?.downloadedAt||'');
  const day=feedDateLabel(value.slice(0,10));
  el.textContent='PO ordinario: '+(day?'descarga '+day:failed?'fecha de descarga no disponible.':'fecha de descarga no informada.');
}
function poRouteValidityText(r){return r.special?'PO especial · '+dateLabel(r.special.date)+' · '+r.special.label+(r.special.previous?.length?' · TS anterior: '+r.special.previous.map(p=>p.ts).join(' / '):''):r.specialUnverified?'PO ordinario · variante especial sin equivalencia confirmada · '+r.validity:r.specialPartial?'PO ordinario · sentido no sustituido · '+r.validity:'Vigencia PO: '+r.validity;}
// La insignia del itinerario corresponde a la unidad de la fecha consultada,
// no al mapa de operadores de hoy utilizado para las predicciones en vivo.
function poTransportBadge(r){return transportBadge(r.route,RED_UNIT_COLORS[String(r.unit).replace(/^U/i,'')]||'#AF2B1E');}

function poOrdinaryLineage(r,data){
  const explicit={'U15_B03':'U8_B03','U15_B30N':'U8_B30N','U15_105':'U8_105',
    'U15_B20':'U8_B20','U15_B29':'U8_B29','U4_105C':'U8_105C','U15_B04':'U9_B04',
    'U4_F06':'U9_F06','U14_F25':'U9_F25','U15_F25E':'U9_F25E'};
  const id=String(r.id).trim().toUpperCase();
  return data.ordinary_lineages?.[poIdentity(r)]||r.lineage||explicit[id]||id;
}
function poOrdinaryForDate(data,date){
  const selected=new Map();
  for(const r of data.history||data.routes||[]){
    const m=String(r.validity).match(/^(\d{2})-(\d{2})-(\d{2}) al (\d{2})-(\d{2})-(\d{2})$/);
    const start=r.valid_from||(m?'20'+m[3]+'-'+m[1]+'-'+m[2]:null),end=r.valid_to||(m?'20'+m[6]+'-'+m[4]+'-'+m[5]:null);
    if(!start||!end||date<start||date>end)continue;
    const key=poIdentity(r),old=selected.get(key);
    if(!old||start>=old.start)selected.set(key,{start,route:r});
  }
  const families=new Map();
  for(const item of selected.values()){
    const key=poOrdinaryLineage(item.route,data);
    if(!families.has(key))families.set(key,[]);
    families.get(key).push(item);
  }
  const ordinary=[];
  for(const [key,rows] of families){
    const assigned=(data.ordinary_assignments?.[key]||[]).filter(e=>e.from<=date).sort((a,b)=>b.from.localeCompare(a.from))[0];
    if(assigned){ordinary.push(...rows.filter(x=>poIdentity(x.route)===assigned.identity).map(x=>x.route));continue;}
    if(rows.length>1){
      const latest=rows.map(x=>x.start).sort().at(-1);
      ordinary.push(...rows.filter(x=>x.start===latest).map(x=>x.route));
    }else ordinary.push(...rows.map(x=>x.route));
  }
  return ordinary;
}
function poRoutesForDate(date,day,snapshot=null){
  const data=snapshot||(typeof poColorData!=='undefined'&&poColorData?poColorData:{routes:poRoutes||[],history:poHistory||undefined});
  const ordinary=poOrdinaryForDate(data,date);
  if(typeof poSpecialData==='undefined'||!poSpecialData)return ordinary;
  const actual=poDayInfo(date).day;
  return day&&day!==actual?ordinary:mergeSpecialPoRoutes(ordinary,poSpecialData,date,actual);
}
function refreshPoOperatorColors(snapshot){
  if(!snapshot?.routes)return;
  // Operator colors reflect today, never a future dated PO or an
  // expired replacement. An unavailable assignment does not imply a bus.
  setRedRouteUnits(poRoutesForDate(dateISO(),null,snapshot));
}
var poDestinations=null,poDestinationsLoading=null,poGtfs=null;
function ensurePoDestinations(){
  if(poDestinations||poDestinationsLoading)return poDestinationsLoading;
  poDestinationsLoading=(busData?Promise.resolve(busData):loadBusData()).then(data=>{
    poGtfs=data;
    poDestinations=data.poDestinations||{};
    renderPo();
  }).catch(()=>{}).finally(()=>{poDestinationsLoading=null;});
  return poDestinationsLoading;
}
function poDestinationHeader(route,sense,label){
  const code=route.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]/g,'');
  const names=poDestinations?.[code]?.[sense];
  return esc(label)+(Array.isArray(names)&&names.length?'<span class="po-destination">Hacia '+esc(names.join(' / '))+'</span>':'');
}
function findPoRoutes(routes,query){
  const input=String(query??'').trim();
  if(!input)return [];
  const explicit=input.match(/^TS\s*[:-]?\s*([0-9][0-9a-z]*)$/i);
  if(!explicit){
    const routeKey=busNorm(input);
    if(!routeKey)return [];
    const byRoute=routes.filter(r=>busNorm(r.route)===routeKey);
    if(byRoute.length)return byRoute; // Un recorrido existente tiene prioridad sobre un TS sin prefijo.
  }
  const short=input.match(/^T([0-9][0-9a-z]*)$/i);
  const ts=(explicit?.[1]??short?.[1]??input).toUpperCase();
  if(!/^[0-9][0-9A-Z]*$/.test(ts))return [];
  const direct=routes.filter(r=>String(r.ts??'').trim().toUpperCase()===ts);
  return direct.length?direct:routes.filter(r=>r.special?.previous?.some(p=>String(p.ts).trim().toUpperCase()===ts));
}
function ensurePoData(){
  ensurePoDestinations();
  if(poRoutes){renderPo();return;}
  if(poLoading)return poLoading;
  $('poResults').setAttribute('aria-busy','true');$('poResults').textContent='Cargando itinerarios PO…';
  poLoading=Promise.all([fetch('po-data.json').then(r=>{if(!r.ok)throw Error('PO no disponible');return r.json();}),ensureSpecialPoData()]).then(([data])=>{
    if(!Array.isArray(data.routes))throw Error('PO inválido');
    poRoutes=data.routes;
    poHistory=Array.isArray(data.history)?data.history:null;
    poColorData=data;refreshPoOperatorColors(data);
    const selectable=[...(poHistory||poRoutes),...(poSpecialData?.packages||[]).flatMap(p=>p.groups.flatMap(g=>g.routes))];
    const codes=[...new Set(selectable.map(r=>r.route))].sort((a,b)=>a.localeCompare(b,'es',{numeric:true}));
    const routeKeys=new Set(codes.map(busNorm));
    const tsRoutes=new Map();
    for(const {ts,route} of selectable){
      const key=String(ts??'').trim().toUpperCase();
      if(!/^[0-9][0-9A-Z]*$/.test(key))continue;
      if(!tsRoutes.has(key))tsRoutes.set(key,new Set());
      tsRoutes.get(key).add(route);
    }
    const tsOptions=[...tsRoutes].sort(([a],[b])=>a.localeCompare(b,'es',{numeric:true}))
      .map(([ts,routes])=>new Option('Código TS '+ts+' · '+[...routes].join(' / '),routeKeys.has(busNorm('T'+ts))?'TS '+ts:'T'+ts));
    $('poOptions').replaceChildren(...codes.map(c=>new Option(c,c)),...tsOptions);
    renderPo();
  }).catch(()=>{$('poResults').textContent='Itinerarios PO aún no disponibles. Vuelve a abrir esta pestaña para reintentar.';}).finally(()=>{poLoading=null;$('poResults').removeAttribute('aria-busy');});
  return poLoading;
}
function combinePoDepartures(diurnal,nocturnal){
  const seconds=value=>value.split(':').reduce((total,part)=>total*60+Number(part),0)*(value.split(':').length===2?60:1);
  const all=[...diurnal,...nocturnal];
  const directions=[0,1].map(i=>all.map(row=>row[i]).filter(value=>value!=null&&value!=='').sort((a,b)=>seconds(a)-seconds(b)));
  return Array.from({length:Math.max(...directions.map(d=>d.length))},(_,i)=>directions.map(d=>d[i]??null));
}
// Calendario nacional local; los feriados extraordinarios requieren actualización.
function poHoliday(date){
  const year=Number(date.slice(0,4)),md=date.slice(5);
  const fixed={'01-01':'Año Nuevo','05-01':'Día del Trabajo','05-21':'Glorias Navales','07-16':'Virgen del Carmen','08-15':'Asunción de la Virgen','09-18':'Independencia Nacional','09-19':'Glorias del Ejército','11-01':'Todos los Santos','12-08':'Inmaculada Concepción','12-25':'Navidad'};
  if(fixed[md])return fixed[md];
  const weekday=d=>new Date(d+'T12:00:00Z').getUTCDay();
  const mondayHoliday=(monthDay)=>{
    const d=year+'-'+monthDay,w=weekday(d);
    return shiftDate(d,w===2||w===3||w===4?1-w:w===5?3:0);
  };
  if(date===mondayHoliday('06-29'))return 'San Pedro y San Pablo';
  if(date===mondayHoliday('10-12'))return 'Encuentro de Dos Mundos';
  const reformation=year+'-10-31',rw=weekday(reformation);
  if(date===shiftDate(reformation,rw===2?-4:rw===3?2:0))return 'Día de las Iglesias Evangélicas y Protestantes';
  if(md==='01-02'&&weekday(year+'-01-01')===0)return 'Feriado adicional de Año Nuevo';
  if(md==='09-17'&&weekday(year+'-09-18')===2||md==='09-20'&&weekday(year+'-09-18')===3)return 'Feriado adicional de Fiestas Patrias';
  // Pascua gregoriana: Viernes Santo y Sábado Santo.
  const a=year%19,b=Math.floor(year/100),c=year%100,d=Math.floor(b/4),e=b%4,f=Math.floor((b+8)/25),g=Math.floor((b-f+1)/3),h=(19*a+b-d-g+15)%30,i=Math.floor(c/4),k=c%4,l=(32+2*e+2*i-h-k)%7,m=Math.floor((a+11*h+22*l)/451),n=h+l-7*m+114;
  const easter=year+'-'+String(Math.floor(n/31)).padStart(2,'0')+'-'+String(n%31+1).padStart(2,'0');
  if(date===shiftDate(easter,-2))return 'Viernes Santo';
  if(date===shiftDate(easter,-1))return 'Sábado Santo';
  const solstice={2026:'06-21',2027:'06-21',2028:'06-20'};
  if(md===solstice[year])return 'Día Nacional de los Pueblos Indígenas';
  return '';
}
function poDayInfo(date){
  const holiday=poHoliday(date),weekday=new Date(date+'T12:00:00Z').getUTCDay();
  return {holiday,day:holiday||weekday===0?'Domingo y Festivos':weekday===6?'Sábado':'Laboral'};
}
function poDayLabel(day){return day==='Laboral'?'DLN':day;}
const poTableOpen=new Map();
function poStopTable(rows,route,day,date,onlyMatches=false,options={}){
  const data=poGtfs,code=busNorm(options.code??$('poStop').value),sense=options.sense??$('poSense').value;
  if(!data?.poPatterns||!data?.poStopOffsets)return '<p>Índice PO + GTFS pendiente de actualización.</p>';
  const stops=data.s.filter(s=>busNorm(s[2])===code||busNorm(s[0])===code);
  if(!stops.length)return '<p>Paradero no encontrado en GTFS.</p>';
  let reference=date;
  if(poDayInfo(date).day!==day){
    const start=data.m.feedStart||'',end=data.m.feedEnd||'';
    reference=start.slice(0,4)+'-'+start.slice(4,6)+'-'+start.slice(6);
    let found=false;
    for(let i=0;i<370&&busDateKey(reference)<=end;i++,reference=shiftDate(reference,1)){
      if(poDayInfo(reference).day===day){found=true;break;}
    }
    if(!found)return '<p>No hay calendario GTFS compatible.</p>';
  }
  const key=busDateKey(reference);
  if((data.m.feedStart&&key<data.m.feedStart)||(data.m.feedEnd&&key>data.m.feedEnd))return '<p>GTFS fuera de vigencia.</p>';
  const active=activeFrom(data.c,data.e,reference),offsets=new Map();
  for(const stop of stops)for(const [id,offset] of data.poStopOffsets[stop[6]]||[]){
    if(!offsets.has(id))offsets.set(id,new Set());
    offsets.get(id).add(offset);
  }
  const patterns=data.poPatterns.map((p,id)=>({p,id})).filter(({p})=>busNorm(data.r[p[0]][0])===busNorm(route)&&active.has(data.v[p[2]])&&(sense==='all'||Number(sense)===p[1]));
  const results=[];
  for(const row of rows)for(const direction of [0,1]){
    if(!row[direction]||(sense!=='all'&&Number(sense)!==direction))continue;
    const parts=String(row[direction]).split(':').map(Number),origin=parts[0]*3600+parts[1]*60+(parts[2]||0);
    if(!Number.isFinite(origin))continue;
    const candidates=patterns.filter(({p})=>p[1]===direction&&p[4].some(([a,b])=>origin>=a&&origin<b));
    const times=new Set(),visibleTimes=new Set(),destinations=new Set();let missing=false;
    for(const {p,id} of candidates){
      const values=offsets.get(id);
      if(!values?.size){missing=true;continue;}
      for(const offset of values){
        const time=origin+offset;
        times.add(time);
        if(scheduledTimeInWindow(time,options.windowStart)){
          visibleTimes.add(time);
          destinations.add(data.d[p[3]]);
        }
      }
    }
    if(!visibleTimes.size)continue;
    const sorted=[...visibleTimes].sort((a,b)=>a-b);
    results.push({origin,direction,destination:[...destinations].join(' / '),time:sorted[0],last:sorted.at(-1),uncertain:missing||times.size>1});
  }
  results.sort((a,b)=>a.time-b.time);
  const cutoff=options.cutoff??0;
  const filtered=results.filter(x=>x.last>=cutoff);
  if(options.raw)return filtered;
  results.splice(0,results.length,...filtered);
  if(onlyMatches&&!results.length)return '';
  const tableKey=JSON.stringify([code,route,day,date,sense,options.group||'',$('poPeriod').value]);
  const open=poTableOpen.get(tableKey)??results.length<=20;
  const destinations=[...new Set(results.map(x=>x.destination).filter(Boolean))].join(' / ');
  const disclosure='<details class="po-stop-disclosure" data-po-table="'+esc(tableKey)+'"'+(open?' open':'')+'><summary style="cursor:pointer;padding:12px 4px;font-weight:600">'+esc(route)+' · '+results.length+' horarios estimados'+(destinations?' · '+esc(destinations):'')+' <small class="po-disclosure-action"></small></summary>';
  const details='Calendario GTFS: '+esc(reference)+'. Se omiten salidas sin coincidencia GTFS. Un rango o asterisco indica variantes ambiguas; paso no confirmado.';
  if(options.sharedNote)options.sharedNote.details=details;
  const note=options.sharedNote?'':'<div class="method-note"><strong>Paradero '+esc(stops[0][2]||code)+' · '+esc(stops[0][1])+'</strong><p>PO + GTFS: horarios estimados, no tiempo real. '+details+'</p></div>';
  return note+(!results.length?'<p>No hay horarios estimables para este paradero y sentido.</p>':disclosure+'<div class="last-table-wrap"><table class="last-table"><thead><tr><th>Salida origen</th><th>Sentido / destino</th><th>Paso estimado</th></tr></thead><tbody>'+results.map(x=>'<tr><td>'+busFmtTime(x.origin)+'</td><td>'+esc((x.direction===0?'Ida':'Retorno')+' · '+x.destination)+'</td><td>'+busFmtTime(x.time)+(x.last!==x.time?' – '+busFmtTime(x.last):'')+(x.uncertain?' *':'')+'</td></tr>').join('')+'</tbody></table></div></details>');
}
function poDisplayTime(value){
  if(value==null||value==='')return '—';
  const time=String(value);
  const parts=time.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if(parts&&Number(parts[1])>=24)return String(Number(parts[1])%24).padStart(2,'0')+':'+parts[2]+':'+(parts[3]||'00')+' (+'+Math.floor(Number(parts[1])/24)+' día)';
  return /^\d{1,2}:\d{2}$/.test(time)?time+':00':time;
}
function renderPo(){
  const onlyStop=!$('poRoute').value.trim()&&!!$('poStop').value.trim();
  $('poFromNow').closest('label').hidden=!onlyStop;
  if(!onlyStop)$('poFromNow').checked=false;
  if(!poRoutes)return;
  const code=$('poRoute').value.trim().toUpperCase(),selected=$('poDay').value,period=$('poPeriod').value;
  const now=santiagoNow(),date=$('poDate').value||now.date,today=poDayInfo(date),day=selected==='auto'?today.day:selected;
  $('poFromNow').disabled=!onlyStop||date!==now.date||day!==today.day;
  const windowStart=$('poFromNow').checked&&!$('poFromNow').disabled?now.seconds:null;
  const future=value=>value!=null&&value!==''&&String(value).split(':').map(Number).reduce((a,b,i,arr)=>a+b*60**(2-i),0)>=0;
  const stopCode=busNorm($('poStop').value),stopOnly=!code&&!!stopCode;
  let selectedStop;
  const activePo=poRoutesForDate(date,day);
  let matches=findPoRoutes(activePo,code);
  if(stopOnly){
    if(!poGtfs?.poPatterns||!poGtfs?.poStopOffsets){$('poResults').textContent='Índice PO + GTFS no disponible o cargando…';return;}
    const stops=poGtfs.s.filter(s=>busNorm(s[2])===stopCode||busNorm(s[0])===stopCode);
    if(!stops.length){$('poResults').textContent='Paradero no encontrado en GTFS.';return;}
    selectedStop=stops[0];
    const routes=new Set();
    for(const stop of stops)for(const [id] of poGtfs.poStopOffsets[stop[6]]||[]){const p=poGtfs.poPatterns[id];if(p)routes.add(busNorm(poGtfs.r[p[0]][0]));}
    matches=activePo.filter(r=>routes.has(busNorm(r.route)));
  }
  const available=[0,1].filter(i=>matches.some(r=>Object.values(r.groups).some(rows=>rows.some(row=>row[i]!=null&&row[i]!==''))));
  const selector=$('poSense');
  for(const option of selector.options){const allowed=option.value==='all'?available.length!==1:available.includes(Number(option.value));option.hidden=!allowed;option.disabled=!allowed;}
  if(selector.selectedOptions[0]?.disabled)selector.value=available.length===1?String(available[0]):'all';
  const sense=selector.value;
  for(const option of $('poSense').options){if(option.value==='all')continue;const names=code?[...new Set(matches.flatMap(r=>poDestinations?.[busNorm(r.route)]?.[option.value]||[]))]:[];option.textContent=(option.value==='0'?'Ida':'Retorno')+(names?.length?' · '+names.join(' / '):'');}
  if(!matches.length){$('poResults').textContent=code?(findPoRoutes(poHistory||poRoutes,code).length?'Sin itinerario PO vigente para este recorrido o Código TS en la fecha consultada.':'Recorrido o Código TS no encontrado.'):stopOnly?'No hay itinerarios PO vigentes asociados a este paradero en la fecha consultada.':'Ingresa un recorrido, Código TS o código de parada.';return;}
  if(stopOnly){
    const box=$('poResults'),previous=$('poEstimateDetails'),sharedNote={};
    const keepOpen=previous?.open&&previous.dataset.stop===stopCode;
    const sections=matches.map(r=>{
      const rows=period==='Ambos'?combinePoDepartures(r.groups[day+'|Diurno']||[],r.groups[day+'|Nocturno']||[]):r.groups[day+'|'+period]||[];
      const table=poStopTable(rows,r.route,day,date,true,{group:r.ts+'|'+r.unit,windowStart,sharedNote});
      return table?'<div class="results-heading"><strong>'+poTransportBadge(r)+' · Unidad '+esc(r.unit)+'</strong><span>Código TS: '+esc(r.ts)+'</span></div><p>'+esc(poRouteValidityText(r))+'</p>'+table:'';
    }).filter(Boolean);
    const label=poNearbyStopLabel(String(selectedStop[2]||selectedStop[0]).toUpperCase(),selectedStop[1]);
    const footer=sharedNote.details?'<details id="poEstimateDetails" class="method-note po-estimate-details" data-stop="'+esc(stopCode)+'"'+(keepOpen?' open':'')+'><summary>Cómo leer los horarios estimados</summary><p>'+sharedNote.details+'</p></details>':'';
    box.innerHTML='<div class="method-note"><strong>Fecha de consulta: '+esc(dateLabel(date))+'</strong><p>Tipo de día: <b>'+esc(poDayLabel(day))+'</b> · Servicio: '+esc(period==='Ambos'?'Diurno y Nocturno':period)+'</p>'+(today.holiday?'<p>Feriado de hoy: '+esc(today.holiday)+'</p>':'')+'</div><p class="po-stop-context"><strong>Paradero '+esc(label)+'</strong><br>Pasos estimados (PO + GTFS), no en vivo.</p>'+(sections.join('')||(windowStart==null?'<p>No hay horarios estimables para este paradero y filtros.</p>':'<p>No hay pasos estimados en la próxima hora para este paradero y filtros.</p>'))+footer;return;
  }
  $('poResults').innerHTML='<div class="method-note"><strong>Fecha de consulta: '+esc(dateLabel(date))+'</strong><p>Tipo de día: <b>'+esc(poDayLabel(day))+'</b> · Servicio: '+esc(period==='Ambos'?'Diurno y Nocturno':period)+'</p>'+(today.holiday?'<p>Feriado de hoy: '+esc(today.holiday)+'</p>':'')+(day!==today.day?'<p>Estás consultando un itinerario distinto al tipo de día de hoy ('+esc(poDayLabel(today.day))+').</p>':'')+'</div>'+matches.map(r=>'<div class="results-heading"><strong>'+poTransportBadge(r)+' · Unidad '+esc(r.unit)+'</strong><span>Código TS: '+esc(r.ts)+'</span></div><p>'+esc(poRouteValidityText(r))+'</p>'+ [period].map(p=>{
    const rows=p==='Ambos'?combinePoDepartures(r.groups[day+'|Diurno']||[],r.groups[day+'|Nocturno']||[]):r.groups[day+'|'+p]||[];
    if($('poStop').value.trim())return '<h3>'+esc(p)+'</h3>'+poStopTable(rows,r.route,day,date,false,{group:r.ts+'|'+r.unit});
    if(sense!=='all'){const i=Number(sense);return '<h3>'+esc(p)+'</h3><div class="last-table-wrap"><table class="last-table"><thead><tr><th>N.º salida</th><th>'+poDestinationHeader(r.route,sense,i===0?'Ida':'Retorno')+'</th></tr></thead><tbody>'+rows.filter(row=>future(row[i])).map((row,n)=>'<tr><td>'+(n+1)+'</td><td>'+esc(poDisplayTime(row[i]))+'</td></tr>').join('')+'</tbody></table></div>';}
    return '<h3>'+esc(p)+'</h3>'+ (rows.length?'<div class="last-table-wrap"><table class="last-table"><thead><tr><th>N.º salida</th><th>'+poDestinationHeader(r.route,'0','Ida')+'</th><th>'+poDestinationHeader(r.route,'1','Retorno')+'</th></tr></thead><tbody>'+rows.filter(row=>row.some(future)).map((row,i)=>'<tr><td>'+(i+1)+'</td><td>'+esc(poDisplayTime(future(row[0])?row[0]:null))+'</td><td>'+esc(poDisplayTime(future(row[1])?row[1]:null))+'</td></tr>').join('')+'</tbody></table></div>':'<p>Sin salidas programadas.</p>');
  }).join('')).join('');
}
$('poSearch').addEventListener('click',ensurePoData);
['poRoute','poStop'].forEach(id=>$(id).addEventListener('keydown',e=>{if(e.key==='Enter')ensurePoData();}));
['poRoute','poDay','poPeriod','poStop','poSense','poDate'].forEach(id=>$(id).addEventListener(['poRoute','poStop'].includes(id)?'input':'change',renderPo));
document.querySelector('[data-mode="po"]').addEventListener('click',ensurePoData);

 // El nombre del GTFS puede venir con el código del paradero como prefijo.
function poNearbyStopLabel(code,name){
  const label=String(name??'').trim();
  const prefixed=label.match(/^([a-z0-9]+)(?:\s*[-–—·:]\s*|\s+)(.*)$/i);
  const key=code.toUpperCase();
  const plain=prefixed?.[1].toUpperCase()===key?prefixed[2].trim():label;
  return code+' · '+(plain&&plain.toUpperCase()!==key?plain:'Paradero');
}
// Ubicación de salidas programadas: solo tras una acción explícita.
const scheduledGeo={daily:{active:false,busy:false,seq:0},po:{active:false,busy:false,seq:0}};
function scheduledGeoButton(kind){return kind==='daily'?'locateDaily':'locatePo';}
function stopScheduledGeo(kind){
  const state=scheduledGeo[kind],id=scheduledGeoButton(kind);
  state.active=false;state.seq++;$(id).removeAttribute('aria-busy');
  $(id).textContent=kind==='daily'?'Buscar estaciones cercanas':'Buscar paradas cercanas';
  $(id+'Nearby').hidden=true;$(id+'Status').textContent='';
}
async function refreshScheduledGeo(kind){
  const state=scheduledGeo[kind],id=scheduledGeoButton(kind),status=$(id+'Status'),nearby=$(id+'Nearby');
  if(!state.active||state.busy||$(kind+'Panel').hidden||document.hidden)return;
  if(!window.isSecureContext||!navigator.geolocation){stopScheduledGeo(kind);status.textContent='Ubicación no disponible. Usa la búsqueda manual.';return;}
  state.busy=true;const seq=++state.seq,mode=kind==='daily'?$('dailyMode').value:null;
  const current=()=>state.active&&state.seq===seq&&!$(kind+'Panel').hidden&&(kind!=='daily'||$('dailyMode').value===mode);
  $(id).setAttribute('aria-busy','true');
  status.textContent='Buscando ubicación…';
  try{
    const [position,data]=await Promise.all([requestBrowserPosition(navigator.geolocation),kind==='po'?ensureBusData():Promise.resolve(gtfs)]);
    if(!current())return;
    const {latitude,longitude,accuracy}=position.coords;
    if(!Number.isFinite(latitude)||!Number.isFinite(longitude)||!data)throw Error('Datos no disponibles');
    let results,initial,expanded;
    if(kind==='po'){
      results=nearestBusStops(data.s,latitude,longitude).map(x=>({...x,value:x.code,label:poNearbyStopLabel(x.code,x.name)}));
      initial=500;expanded=1000;
    }else{
      results=nearbyRailStations(latitude,longitude,mode).map(x=>({...x,value:x.station.name,label:x.station.name}));
      initial=5000;expanded=5000;
    }
    const radius=results.some(x=>x.distance<=initial)?initial:expanded;
    results=results.filter(x=>x.distance<=radius);
    const focused=kind==='daily'?focusedRailStation(nearby):null;
    nearby.replaceChildren();nearby.hidden=!results.length;
    status.textContent=(results.length?'Resultados dentro de '+radius+' m':'Sin resultados dentro de '+radius+' m. Usa la búsqueda manual.')+(Number.isFinite(accuracy)?' · precisión ±'+Math.round(accuracy)+' m':' · precisión desconocida');
    for(const result of results){
      const option=document.createElement('button');option.type='button';option.className='geo-button';option.textContent=result.label+' · '+Math.round(result.distance)+' m';
      option.addEventListener('click',()=>{
        if(!current())return;
        if(kind==='po'){$('poStop').value=result.value;ensurePoData();}
        else{$('dailyStation').value=result.value;$('dailyLine').value='';$('dailyDirection').value='';renderDaily();}
      });
      nearby.appendChild(kind==='daily'?railGeoCard(result.station,result.distance,()=>option.click()):option);
    }
    if(kind==='daily')restoreRailStationFocus(nearby,focused,$(id));
  }catch(error){
    if(current()){const focused=kind==='daily'?focusedRailStation(nearby):null;stopScheduledGeo(kind);if(focused)$(id).focus({preventScroll:true});status.textContent=error?.code===1?'Permiso de ubicación denegado. Usa la búsqueda manual.':'No fue posible obtener la ubicación. Reintenta o usa la búsqueda manual.';}
  }finally{state.busy=false;$(id).removeAttribute('aria-busy');}
}
for(const kind of ['daily','po']){
  const id=scheduledGeoButton(kind);
  $(id).addEventListener('click',()=>{
    if(scheduledGeo[kind].active){stopScheduledGeo(kind);return;}
    scheduledGeo[kind].active=true;$(id).textContent='Detener ubicación';refreshScheduledGeo(kind);
  });
}
$('dailyMode').addEventListener('change',()=>{if(scheduledGeo.daily.active){scheduledGeo.daily.seq++;$('locateDailyNearby').hidden=true;refreshScheduledGeo('daily');}});
document.querySelectorAll('.mode-button').forEach(button=>button.addEventListener('click',()=>{for(const kind of ['daily','po'])if(button.dataset.mode!==kind&&scheduledGeo[kind].active)stopScheduledGeo(kind);}));
window.setInterval(()=>{for(const kind of ['daily','po'])refreshScheduledGeo(kind);},60000);

let scheduledArrivalSeq=0,liveArrivalData=null,scheduledArrivalData=null;
function addScheduledArrivalSteps(groups,route,steps){
  for(const step of steps){
    const key=JSON.stringify([route,step.direction,step.destination]);
    if(!groups.has(key))groups.set(key,{route,direction:step.direction,destination:step.destination,steps:[]});
    groups.get(key).steps.push(step);
  }
}
async function renderArrivalScheduled(){
  const seq=++scheduledArrivalSeq,box=$('arrivalScheduledResults'),code=busNorm($('arrivalQuery').value);
  box.hidden=$('arrivalMode').value!=='bus'||!$('arrivalScheduled').checked||!code;
  if(box.hidden){renderUnifiedBusArrivals();return;}
  box.hidden=true;
  if(scheduledArrivalData?.code!==code)scheduledArrivalData=null;
  if(!poRoutes||!poGtfs){scheduledArrivalData={code,groups:[],note:'Cargando horarios programados PO + GTFS…'};renderUnifiedBusArrivals();await Promise.all([ensurePoData(),ensurePoDestinations()]);}
  if(seq!==scheduledArrivalSeq||$('arrivalMode').value!=='bus'||!$('arrivalScheduled').checked||code!==busNorm($('arrivalQuery').value))return;
  if(!poRoutes||!poGtfs?.poPatterns||!poGtfs?.poStopOffsets){scheduledArrivalData={code,groups:[],note:'Horarios programados no disponibles.'};renderUnifiedBusArrivals();return;}
  const date=dateISO(),day=poDayInfo(date).day,cutoff=santiagoNow().seconds,key=busDateKey(date);
  if(key<poGtfs.m.feedStart||key>poGtfs.m.feedEnd){scheduledArrivalData={code,groups:[],note:'Horarios programados: GTFS fuera de vigencia.'};renderUnifiedBusArrivals();return;}
  const stops=poGtfs.s.filter(s=>busNorm(s[0])===code||busNorm(s[2])===code),routes=new Set();
  for(const stop of stops)for(const [id] of poGtfs.poStopOffsets[stop[6]]||[]){const p=poGtfs.poPatterns[id];if(p)routes.add(busNorm(poGtfs.r[p[0]][0]));}
  const groups=new Map();let hasSpecial=false,hasUnverified=false;
  for(const r of poRoutesForDate(date).filter(r=>routes.has(busNorm(r.route)))){
    hasSpecial ||= !!r.special;hasUnverified ||= !!r.specialUnverified;
    const rows=combinePoDepartures(r.groups[day+'|Diurno']||[],r.groups[day+'|Nocturno']||[]);
    const steps=poStopTable(rows,r.route,day,date,true,{code,sense:'all',cutoff,raw:true});
    if(!Array.isArray(steps))continue;
    addScheduledArrivalSteps(groups,r.route,steps);
  }
  const previousDate=shiftDate(date,-1),previousDay=poDayInfo(previousDate).day;
  let carried=false;
  // Las horas 24+ pertenecen al día operacional anterior. Nunca
  // reinterpretarlas como salidas de la madrugada de esa misma fecha.
  if(cutoff<6*3600&&poSpecialGroups(poSpecialData,previousDate).length){
    for(const r of poRoutesForDate(previousDate).filter(r=>r.special&&routes.has(busNorm(r.route)))){
      const rows=combinePoDepartures(r.groups[previousDay+'|Diurno']||[],r.groups[previousDay+'|Nocturno']||[])
        .map(row=>row.map(v=>v&&Number(v.split(':')[0])>=24?v:null)).filter(row=>row.some(Boolean));
      const steps=poStopTable(rows,r.route,previousDay,previousDate,true,{code,sense:'all',cutoff:86400+cutoff,raw:true});
      if(!Array.isArray(steps)||!steps.length)continue;
      carried=true;addScheduledArrivalSteps(groups,r.route,steps.map(x=>({...x,time:x.time-86400,last:x.last-86400})));
    }
  }
  scheduledArrivalData={code,groups:[...groups.values()],note:'PO + GTFS · '+dateLabel(date)+' · '+poDayLabel(day)+' · Estimaciones independientes de RED. * Variante ambigua.'+(hasSpecial?' Se aplicó PO especial a los servicios confirmados.':'')+(hasUnverified?' Hay códigos del PO especial no verificables; se conserva el ordinario.':'')+(carried?' Incluye salidas extendidas del día operacional anterior.':'')};
  renderUnifiedBusArrivals();
}
$('arrivalScheduled').addEventListener('change',renderArrivalScheduled);
$('arrivalMode').addEventListener('change',renderArrivalScheduled);
$('arrivalQuery').addEventListener('input',()=>{++scheduledArrivalSeq;$('arrivalScheduledResults').hidden=true;});
$('dailyFromNow').addEventListener('change',renderDaily);
$('poFromNow').addEventListener('change',renderPo);
window.setInterval(()=>{if(document.hidden)return;if(!$('dailyPanel').hidden&&$('dailyFromNow').checked)renderDaily();if(!$('poPanel').hidden&&!$('poFromNow').disabled&&$('poFromNow').checked)renderPo();if(!$('arrivalsPanel').hidden&&$('arrivalScheduled').checked)renderArrivalScheduled();},60000);

// Animación de señal RED; se detiene cuando las predicciones quedan desactualizadas.
const redSignalStyle=document.createElement('style');
redSignalStyle.textContent='.red-live-signal path{animation:redSignalPulse 1.8s ease-in-out infinite;transform-origin:center;transform-box:view-box}.red-live-signal.red-signal-stale{opacity:.55}.red-live-signal.red-signal-stale path{animation:none}@keyframes redSignalPulse{0%,100%{opacity:.45;transform:scale(.85)}50%{opacity:1;transform:scale(1)}}@media(prefers-reduced-motion:reduce){.red-live-signal path{animation:none}}';
document.head.appendChild(redSignalStyle);

$('poResults').addEventListener('toggle',event=>{const el=event.target;if(el.matches?.('details[data-po-table]')&&el.isConnected)poTableOpen.set(el.dataset.poTable,el.open);},true);
const poDisclosureStyle=document.createElement('style');poDisclosureStyle.textContent='.po-stop-disclosure{margin:8px 0 16px}.po-stop-disclosure .po-disclosure-action::after{content:" · Ver horarios"}.po-stop-disclosure[open] .po-disclosure-action::after{content:" · Ocultar horarios"}';document.head.appendChild(poDisclosureStyle);

// Conservar ambos orígenes cuando el sentido o destino no se pueden asociar.
function redDestinationKey(destination, expandOrient=false){
  const label=String(destination||'').trim();
  if(!label||label.includes('/'))return ''; // PO puede describir varias variantes en una sola fila.
  const words=label.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().match(/[a-z0-9]+/g)||[];
  // Abreviatura observada en RED: solo como última palabra independiente,
  // no se altera una palabra como Lote, ni se sustituyen destinos completos.
  if(expandOrient&&words.length>1&&words.at(-1)==='ote')words[words.length-1]='oriente';
  return words.join(' ');
}
function redNamedDirection(value){
  const name=String(value??'').trim().toLowerCase();
  if(name==='ida')return 0;
  if(name==='retorno'||name==='regreso')return 1;
  return null; // No equiparar las numeraciones de las dos fuentes.
}
// Expandir solo abreviaturas explícitas; nunca eliminar Metro/Estación.
function redDestinationAliasKey(destination,route=''){
  const label=String(destination||'').trim()
    .replace(/^\(m\)\s*/i,'Metro ')
    .replace(/^\(e\)\s*/i,'Estación ');
  const key=redDestinationKey(label,true).split(' ').map(word=>word==='pque'?'parque':word==='hosp'?'hospital':word==='pza'?'plaza':word==='sn'?'san':word).join(' ');
  // Equivalencias documentadas en la auditoría, no coincidencias por prefijo
  // ni una regla general de plurales. Se comprueban contra GTFS del paradero.
  if(key==='metro b de la florida'||key==='metro bellavista la florida')return 'metro bellavista de la florida';
  if(route==='d10'&&key==='metro carlos valdovino')return 'metro carlos valdovinos';
  if(route==='i12'&&key==='pueblito la farfan')return 'pueblito la farfana';
  // RED y GTFS V171/V173 comparten terminal de ida. Verificar también
  // la pertenencia del patrón al paradero terminal antes de unir.
  if(route==='f03'&&key==='san bernardo')return 'plaza san bernardo';
  if(route==='228'&&key==='angelmo')return 'estacion san bernardo';
  if(route==='g12'&&key==='cementerio metropolitano')return 'av lo espejo';
  return key;
}
function redIndexedStopPatterns(data,stop){
  if(!data?.poPatterns||!data?.poStopOffsets)return [];
  const ids=new Set();
  for(const entry of data.s){
    if(busNorm(entry[0])!==stop&&busNorm(entry[2])!==stop)continue;
    for(const [id] of data.poStopOffsets[entry[6]]||[])ids.add(id);
  }
  return [...ids].map(id=>data.poPatterns[id]).filter(Boolean);
}
// El índice es inmutable durante la vida de poGtfs. Calcular, una sola vez
// por feed, el último desplazamiento de los patrones de ida del 103. Una
// parada intermedia (o empate entre terminales) no acredita la equivalencia.
function route103TerminalPatterns(data){
  const cache=route103TerminalPatterns.cache??=new WeakMap();
  if(cache.has(data))return cache.get(data);
  const terminalIds=new Set(data.s.filter(s=>busNorm(s[0])==='pd620'||busNorm(s[2])==='pd620').map(s=>String(s[6])));
  const ends=new Map();
  data.poPatterns.forEach((p,id)=>{
    if(busNorm(data.r[p[0]]?.[0])==='103'&&p[1]===0&&redDestinationKey(data.d[p[3]])==='san luis de macul')
      ends.set(id,{max:-1,terminal:false,invalid:false});
  });
  if(terminalIds.size&&ends.size)for(const [stop,offsets] of Object.entries(data.poStopOffsets)){
    const terminal=terminalIds.has(stop);
    for(const [id,offset] of offsets){
      const end=ends.get(id);if(!end)continue;
      if(!Number.isFinite(offset)||offset<0){end.invalid=true;continue;}
      if(offset>end.max){end.max=offset;end.terminal=terminal;}
      else if(offset===end.max&&!terminal)end.terminal=false;
    }
  }
  const proven=new Set([...ends].filter(([,end])=>end.terminal&&!end.invalid).map(([id])=>data.poPatterns[id]));
  cache.set(data,proven);
  return proven;
}
// RED publica San Joaquín como ida del 103; en V173 los patrones
// correspondientes a San Luis de Macul terminan en PD620. Revalidar
// sentido, destino y terminal final del patrón en cada paradero.
function hasRoute103DestinationProof(data,stop){
  const patterns=redIndexedStopPatterns(data,stop).filter(p=>busNorm(data.r[p[0]]?.[0])==='103');
  if(!patterns.length||!patterns.every(p=>p[1]===0&&redDestinationKey(data.d[p[3]])==='san luis de macul'))return false;
  const proven=route103TerminalPatterns(data);
  return patterns.every(p=>proven.has(p));
}
function redStopDestinationAliasProof(data,stop){
  let patterns;
  return (route,direction,destination,wholeRoute=false)=>{
    if((direction!==0&&direction!==1)||!destination)return false;
    patterns??=redIndexedStopPatterns(data,stop);
    const routePatterns=patterns.filter(p=>busNorm(data.r[p[0]]?.[0])===route);
    const matching=routePatterns.filter(p=>redDestinationAliasKey(data.d[p[3]],route)===destination);
    // Solo estos tres pares se respaldan con terminales documentados.
    // Si un nuevo GTFS cambia el sentido o deja de servir el terminal,
    // no asociar por nombre: conservar filas independientes.
    const terminal=({'f03|plaza san bernardo':'pg1222','228|estacion san bernardo':'pg741','g12|av lo espejo':'ph72'})[route+'|'+destination];
    if(terminal){
      if(direction!==0)return false;
      const terminalPatterns=new Set(redIndexedStopPatterns(data,terminal));
      if(!matching.every(p=>terminalPatterns.has(p)))return false;
    }
    // Un alias puede identificar un solo destino aun si el paradero recibe
    // ambos sentidos. Para el circuito con etiquetas distintas se exige la
    // prueba más estricta de todos los patrones del servicio.
    return matching.length>0&&matching.every(p=>p[1]===direction)&&(!wholeRoute||matching.length===routePatterns.length);
  };
}
function mergeDuplicateRedServices(services){
  const positions=new Map(),result=[],byIdentity=new Map();
  for(const service of services){
    const route=String(service.service??'').trim().toUpperCase();
    const destination=redDestinationKey(service.destination);
    const direction=String(service.direction??'').trim().toLowerCase();
    // Sin destino/sentido no hay identidad suficiente. No juntar variantes
    // distintas ni eliminar estados contradictorios por defecto.
    const identityKey=/^[A-Z0-9]+$/.test(route)&&destination&&direction?
      JSON.stringify([route,destination,direction]):'';
    const key=identityKey?JSON.stringify([identityKey,service.status??null,service.code??null]):'';
    if(!key||!positions.has(key)){
      if(key){
        positions.set(key,result.length);
        if(!byIdentity.has(identityKey))byIdentity.set(identityKey,[]);
        byIdentity.get(identityKey).push(result.length);
      }
      result.push(service);continue;
    }
    const i=positions.get(key),previous=result[i];
    const buses=[...(previous.buses||[])];
    const identity=bus=>bus.plate?JSON.stringify([bus.plate,bus.eta,bus.distance]):null;
    const seen=new Set(buses.map(identity).filter(Boolean));
    for(const bus of service.buses||[]){
      const id=identity(bus);
      if(!id||!seen.has(id))buses.push(bus);
      if(id)seen.add(id);
    }
    result[i]={...previous,buses};
  }
  // RED puede devolver el mismo recorrido (incluidas diferencias de caja)
  // con código 00/01 y predicción, más una fila 10 inequívocamente vacía.
  // Preferir la respuesta positiva solo si es la única y las demás son
  // exclusivamente «sin buses». No resolver otros conflictos de estados.
  const hasPrediction=row=>['00','01'].includes(String(row.code))&&
    (row.buses||[]).some(bus=>typeof bus.eta==='string'&&bus.eta.trim());
  const hasNoBuses=row=>String(row.code)==='10'&&!(row.buses||[]).length&&
    String(row.status||'').trim()==='No hay buses que se dirijan al paradero';
  const omit=new Set();
  for(const indices of byIdentity.values()){
    if(indices.length<2)continue;
    const positives=indices.filter(i=>hasPrediction(result[i]));
    if(positives.length!==1||!indices.every(i=>i===positives[0]||hasNoBuses(result[i])))continue;
    const first=indices[0];
    result[first]=result[positives[0]];
    for(const i of indices)if(i!==first)omit.add(i);
  }
  return result.filter((_,i)=>!omit.has(i));
}
function matchRedArrivalRows(services,groups,route103DestinationProof=false,aliasProof=()=>false){
  const rows=mergeDuplicateRedServices(services).map(service=>({service:service.service||'',destination:service.destination||'',live:service,po:null}));
  const candidates=groups.map(group=>rows.flatMap((row,index)=>{
    const live=row.live, route=busNorm(row.service);
    if(!route||route!==busNorm(group.route))return [];
    const direction=redNamedDirection(live.direction);
    if(direction!==null&&direction!==group.direction)return [];
    const liveKey=redDestinationKey(row.destination),poKey=redDestinationKey(group.destination);
    if(!liveKey||!poKey)return [];
    const exact=liveKey===poKey;
    const abbr=(group.direction===0||group.direction===1)&&redDestinationKey(row.destination,true)===redDestinationKey(group.destination,true);
    const aliasKey=!exact&&!abbr?redDestinationAliasKey(group.destination,route):'';
    const verifiedAlias=aliasKey&&redDestinationAliasKey(row.destination,route)===aliasKey&&aliasProof(route,group.direction,aliasKey);
    // La numeración 1 solo se acepta para esta equivalencia comprobada del 103.
    const observed103Ida=direction===0||String(live.direction??'').trim()==='1';
    const historical=route103DestinationProof&&observed103Ida&&route==='103'&&group.direction===0&&
      liveKey==='san joaquin'&&poKey==='san luis de macul'&&
      rows.filter(other=>busNorm(other.service)==='103').length===1&&
      groups.filter(other=>busNorm(other.route)==='103').length===1;
    // Los circuitos tienen una etiqueta GTFS de recorrido completo (©), mientras
    // RED puede nombrar un sector intermedio distinto. Solo asociar si el índice
    // del paradero demuestra un único sentido y destino del servicio completo,
    // y hay exactamente una fila por fuente para ese código (incluidas variantes).
    const circular=String(group.destination||'').trim().startsWith('©')&&
      aliasProof(route,group.direction,redDestinationAliasKey(group.destination,route),true)&&
      rows.filter(other=>busNorm(other.service)===route).length===1&&
      groups.filter(other=>busNorm(other.route)===route).length===1;
    return exact||abbr||verifiedAlias||historical||circular?[index]:[];
  }));
  const degree=new Map();
  for(const set of candidates)for(const index of set)degree.set(index,(degree.get(index)||0)+1);
  const unmatched=[];
  groups.forEach((group,i)=>{
    const set=candidates[i];
    if(set.length===1&&degree.get(set[0])===1){
      const row=rows[set[0]];
      row.po=group;
      row.distinctDestination=redDestinationAliasKey(row.destination)!==redDestinationAliasKey(group.destination);
    }
    else unmatched.push({service:group.route,destination:group.destination,live:null,po:group});
  });
  const unmatchedLive=new Set(rows.filter(row=>!row.po).map(row=>busNorm(row.service)));
  return {rows:rows.concat(unmatched),separate:unmatched.some(row=>unmatchedLive.has(busNorm(row.service)))};
}
function redArrivalDestinationLabels(row){
  return {
    primary:row.po?.destination||row.destination,
    redAlias:row.distinctDestination?row.destination:''
  };
}
function renderUnifiedBusArrivals(){
  if($('arrivalMode').value!=='bus')return;
  const code=busNorm($('arrivalQuery').value),box=$('arrivalResults'),show=$('arrivalScheduled').checked;
  if(!code)return;
  const previousTable=box.querySelector('.arrival-scroll');
  const sameStop=box.dataset.scrollStop===code;
  const previousScroll=sameStop?(previousTable?.scrollLeft||0):0;
  const restoreTableFocus=sameStop&&previousTable&&document.activeElement===previousTable;
  box.dataset.scrollStop=code;
  const live=liveArrivalData?.code===code?liveArrivalData:null,po=show&&scheduledArrivalData?.code===code?scheduledArrivalData:null;
  if(!live&&!po)return;
  const {rows,separate}=matchRedArrivalRows(live?.services||[],po?.groups||[],live&&po&&hasRoute103DestinationProof(poGtfs,code),redStopDestinationAliasProof(poGtfs,code));
  const signal='<svg class="red-live-signal" aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="#166534" stroke-width="2" stroke-linecap="round" style="vertical-align:middle;margin-right:6px"><circle cx="12" cy="12" r="2" fill="#166534"/><path d="M8 8a5.7 5.7 0 0 0 0 8m8-8a5.7 5.7 0 0 1 0 8M5 5a10 10 0 0 0 0 14M19 5a10 10 0 0 1 0 14"/></svg>';
  const clock='<svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="vertical-align:middle"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>';
  const redHeading=live?.stale?'Guardadas · RED':live?'En vivo · RED':'Predicciones RED';
  const savedUpdate=live?.stale&&live.update?'<span>Última respuesta RED: '+esc(live.update)+' (hora de Santiago)</span>':'';
  const body=rows.map(r=>{
    const buses=r.live?.buses||[],times=r.po?[...new Map(r.po.steps.slice().sort((a,b)=>a.time-b.time).map(x=>[x.time+'|'+x.last,x])).values()].slice(0,3):[];
    const labels=redArrivalDestinationLabels(r);
    return '<tr><td>'+transportBadge(r.service)+'<small style="display:block">'+esc(labels.primary)+(labels.redAlias?'<br><span>RED: '+esc(labels.redAlias)+'</span>':'')+'</small></td><td class="arrival-live-value">'+(buses.length?buses.map(b=>'<strong>'+esc(String(b.eta||''))+'</strong>'+(b.distance?' <small>· '+esc(b.distance)+' m</small>':'')).join('<br>'):esc(r.live?.status||'Sin predicción'))+'</td>'+(show?'<td class="arrival-po-value">'+(times.length?times.map(x=>busFmtTime(x.time)+(x.last!==x.time?' – '+busFmtTime(x.last):'')+(x.uncertain?' *':'')).join('<br>'):'—')+'</td>':'')+'</tr>';
  }).join('');
  box.innerHTML='<div class="results-heading"><strong>Próximos buses en '+esc($('arrivalQuery').value.toUpperCase())+'</strong>'+savedUpdate+'</div>'+(body?'<p id="redArrivalScrollHint" class="arrival-scroll-hint" hidden>Desliza o usa las flechas para ver todos los horarios.</p><div class="last-table-wrap arrival-scroll '+(show?'arrival-scroll-combined':'arrival-scroll-live')+'" tabindex="-1" role="region" aria-label="Próximas llegadas RED"><table class="last-table arrivals-table"><thead><tr><th scope="col">Servicio / destino</th><th scope="col" class="arrival-live-value">'+(live&&!live.stale?signal:'')+' '+redHeading+'</th>'+(show?'<th scope="col" class="arrival-po-value">'+clock+' Programado</th>':'')+'</tr></thead><tbody>'+body+'</tbody></table></div>':'<p>Sin servicios informados.</p>')+(show?'<p class="arrival-source-note">'+esc((po?.note||'Horarios programados pendientes.')+(rows.some(row=>row.distinctDestination)?' Los destinos por fuente pueden diferir aunque el sentido coincida en el paradero.':'')+(separate?' Cuando no se puede confirmar un destino y sentido comunes, los datos quedan en filas separadas.':''))+'</p>':'');
  const scroll=box.querySelector('.arrival-scroll'),hint=box.querySelector('.arrival-scroll-hint');
  box.arrivalResizeObserver?.disconnect();
  if(scroll){
    const updateHint=()=>{
      const overflow=scroll.scrollWidth>scroll.clientWidth+1;
      if(hint)hint.hidden=!overflow;
      scroll.tabIndex=overflow?0:-1;
      if(overflow)scroll.setAttribute('aria-describedby','redArrivalScrollHint');
      else scroll.removeAttribute('aria-describedby');
    };
    scroll.scrollLeft=previousScroll;
    updateHint();
    if(restoreTableFocus)scroll.focus({preventScroll:true});
    if(typeof ResizeObserver!=='undefined'){
      const observer=new ResizeObserver(()=>{if(!scroll.isConnected){observer.disconnect();return;}updateHint();});
      observer.observe(scroll);
      box.arrivalResizeObserver=observer;
    }
  }
}
const unifiedArrivalStyle=document.createElement('style');unifiedArrivalStyle.textContent='.arrival-live-value{color:#166534!important}.arrival-po-value{color:#1e40af!important}.arrival-source-note{color:#475569;font-size:.85rem;line-height:1.45}.arrival-live-value,.arrival-po-value{white-space:normal!important;overflow-wrap:anywhere;text-overflow:clip!important}';document.head.appendChild(unifiedArrivalStyle);


const poFilterStyle=document.createElement('style');poFilterStyle.textContent='.express-filter[hidden]{display:none!important}';document.head.appendChild(poFilterStyle);

const railGeoStyle=document.createElement('style');railGeoStyle.textContent='.rail-geo-card{display:flex!important;align-items:center;justify-content:space-between;gap:12px;width:100%;margin:8px 0;text-align:left}.rail-geo-info{display:flex;flex-direction:column;gap:6px;min-width:0}.rail-geo-lines{display:flex;flex-wrap:wrap;gap:4px}.rail-geo-lines .transport-badge{min-width:0;font-size:.75rem;padding:3px 7px}.rail-geo-distance{white-space:nowrap;font-size:.9rem}';document.head.appendChild(railGeoStyle);

// Load the operator mapping independently of the PO panel and without loading bus GTFS.
Promise.all([fetch('po-data.json').then(r=>{if(!r.ok)throw Error('PO unavailable');return r.json();}),ensureSpecialPoData()]).then(([d])=>{if(Array.isArray(d.routes)&&!poRoutes){poColorData=d;refreshPoOperatorColors(d);}}).catch(()=>{});

fetch('po-official-source.json').then(r=>{if(!r.ok)throw Error('PO no disponible');return r.json();}).then(meta=>showPoCoverage(meta)).catch(()=>showPoCoverage(null,true));
ensureSpecialPoData();

// El aviso también se actualiza al usar la navegación de respaldo,
// cambiar los filtros, recuperar la app o cruzar un límite horario.
const newYearNav=document.querySelector('.mode-switch');
if(newYearNav)new MutationObserver(renderNewYearNotice).observe(newYearNav,{subtree:true,attributes:true,attributeFilter:['aria-pressed']});
document.addEventListener('change',event=>{
  if(['arrivalMode','dailyMode','dailyDate','poDate','plannerDate','lastDate','busDate','redtsSpecialDate'].includes(event.target.id))renderNewYearNotice();
});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)renderNewYearNotice();});
window.addEventListener('pageshow',renderNewYearNotice);
renderNewYearNotice();
window.setInterval(renderNewYearNotice,60000);

$('noticeOperator')?.addEventListener('change',renderNewYearNotice);
let displayedSpecialDay=dateISO();
window.setInterval(()=>{const date=dateISO();if(date!==displayedSpecialDay){displayedSpecialDay=date;if(poSpecialData)showPoSpecialCoverage(poSpecialData);if(poColorData)refreshPoOperatorColors(poColorData);if(redts&&($('redtsSpecialDate')?.value==='auto'||($('redtsSpecialDate')?.value===''&&$('redtsDaySelect')?.value==='auto'))){renderRedts();}}},60000);

// Capturar toggles en la interfaz, fuera de las funciones puras de horarios.
document.addEventListener('toggle',event=>{
  const key=event.target.dataset?.warningKey;
  if(key)operationalDisclosureState.set(key,event.target.open);
},true);
