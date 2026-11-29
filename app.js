const select=document.getElementById('sheetSelect');
const title=document.getElementById('sheetTitle');
const wrap=document.getElementById('tableWrap');
const search=document.getElementById('searchInput');
const count=document.getElementById('resultCount');
let dataset=null, gtfs=null, redts=null, busData=null;
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function renderSheet(index){
  const sheet=dataset.sheets[index]; title.textContent=sheet.name; search.value='';
  let html='<table class="excel"><tbody>';
  sheet.rows.forEach((row,ri)=>{html+='<tr data-row="'+ri+'">';row.forEach((cell,ci)=>{
    const st=cell.s||{},css=[];if(st.bg)css.push('background:'+st.bg);if(st.color)css.push('color:'+st.color);if(st.fontSize)css.push('font-size:'+st.fontSize+'pt');if(st.align)css.push('text-align:'+st.align);if(st.valign)css.push('vertical-align:'+st.valign);
    if(sheet.widths){const letter=colLetter(ci+1),w=sheet.widths[letter];if(w)css.push('min-width:'+Math.max(45,Math.round(w*7))+'px')}
    const classes=[st.bold?'bold':'',st.italic?'italic':'',st.wrap?'wrap':''].filter(Boolean).join(' ');html+='<td class="'+classes+'" style="'+css.join(';')+'">'+esc(cell.v)+'</td>';
  });html+='</tr>'});html+='</tbody></table>';wrap.innerHTML=html;applySearch();
}
function colLetter(n){let s='';while(n){let r=(n-1)%26;s=String.fromCharCode(65+r)+s;n=Math.floor((n-1)/26)}return s}
function applySearch(){const q=search.value.trim().toLocaleLowerCase('es'),rows=[...wrap.querySelectorAll('tbody tr')];let shown=0;rows.forEach(row=>{const match=!q||row.textContent.toLocaleLowerCase('es').includes(q);row.hidden=!match;if(match)shown++});count.textContent=q?shown+' de '+rows.length+' filas':''}
function renderRedts(){
  const sheet=redts,target=document.getElementById('redtsTableWrap');
  document.getElementById('redtsSheetTitle').textContent=sheet.name;
  let html='<table class="excel redts-excel"><tbody>';
  sheet.rows.forEach((row,ri)=>{html+='<tr data-row="'+ri+'">';row.forEach((cell,ci)=>{
    const st=cell.s||{},css=[];
    if(st.bg)css.push('background:'+st.bg);if(st.color)css.push('color:'+st.color);
    if(st.fontSize)css.push('font-size:'+st.fontSize+'pt');if(st.align)css.push('text-align:'+st.align);
    if(st.valign)css.push('vertical-align:'+st.valign);
    const letter=colLetter(ci+1),w=sheet.widths&&sheet.widths[letter];if(w)css.push('min-width:'+Math.max(45,Math.round(w*7))+'px');
    const classes=[st.bold?'bold':'',st.italic?'italic':'',st.wrap?'wrap':''].filter(Boolean).join(' ');
    html+='<td class="'+classes+'" style="'+css.join(';')+'">'+esc(cell.v)+'</td>';
  });html+='</tr>'});html+='</tbody></table>';target.innerHTML=html;applyRedtsSearch();
}
function applyRedtsSearch(){
  const q=document.getElementById('redtsSearchInput').value.trim().toLocaleLowerCase('es');
  const rows=[...document.querySelectorAll('#redtsTableWrap tbody tr')];let shown=0;
  rows.forEach(row=>{const match=!q||row.textContent.toLocaleLowerCase('es').includes(q);row.hidden=!match;if(match)shown++});
  document.getElementById('redtsResultCount').textContent=q?shown+' de '+rows.length+' filas':'1.984 filas';
}
function loadRedts(){return fetch('redts-data.json.gz.b64').then(r=>{if(!r.ok)throw Error('No se pudo cargar redts-data.json.gz.b64');return r.text()}).then(async b64=>{const bytes=Uint8Array.from(atob(b64.trim()),c=>c.charCodeAt(0));const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));return await new Response(stream).json()})}
function localISODate(){const d=new Date(),off=d.getTimezoneOffset();return new Date(d.getTime()-off*60000).toISOString().slice(0,10)}
function dateKey(value){return value.replaceAll('-','')}
function activeServices(dateValue){
  const key=dateKey(dateValue),d=new Date(dateValue+'T12:00:00'),day=(d.getDay()+6)%7,active=new Set();
  Object.entries(gtfs.calendar).forEach(([id,c])=>{if(key>=c.start&&key<=c.end&&c.days[day])active.add(id)});
  Object.entries(gtfs.exceptions[key]||{}).forEach(([id,type])=>{if(type===1)active.add(id);else active.delete(id)});
  return active;
}
function fmtTime(sec){return String(Math.floor(sec/3600)).padStart(2,'0')+':'+String(Math.floor(sec%3600/60)).padStart(2,'0')+':'+String(sec%60).padStart(2,'0')}
function dayLabel(v){return ['lunes','martes','miércoles','jueves','viernes','sábado','domingo'][(new Date(v+'T12:00:00').getDay()+6)%7]}
function renderGTFS(){
  if(!gtfs)return;
  const id=document.getElementById('stationSelect').value,date=document.getElementById('serviceDate').value,station=gtfs.stations[id];
  if(!station||!date)return;
  const active=activeServices(date),note=document.getElementById('calendarNote');
  note.textContent='Servicio para '+dayLabel(date)+' '+date.split('-').reverse().join('-')+'. Calendarios activos: '+(active.size?[...active].sort().join(', '):'ninguno')+'.';
  document.getElementById('stationTitle').textContent=station.name;
  const lineNames=Object.keys(station.lines).sort((a,b)=>Number(a.slice(1))-Number(b.slice(1)));
  document.getElementById('gtfsCount').textContent=lineNames.length+' línea(s) identificada(s)';
  const html=lineNames.map(line=>{
    const dirs=station.lines[line],departures=dirs.map(dir=>{
      let latest=null;Object.entries(dir.services).forEach(([service,time])=>{if(active.has(service)&&(!latest||time>latest.time))latest={time,service}});
      return {direction:dir.direction,latest};
    });
    const has=departures.some(x=>x.latest);
    return '<article class="line-card"><div class="line-top"><span class="line-pill '+esc(line.toLowerCase())+'">'+esc(line)+'</span><strong>Línea '+esc(line.slice(1))+'</strong><span class="line-state '+(has?'available':'none')+'">'+(has?'Con servicio':'Sin servicio')+'</span></div><div class="directions">'+departures.map(x=>'<div class="direction-row"><div class="direction-name">Hacia '+esc(x.direction)+'</div>'+(x.latest?'<div class="last-time">'+fmtTime(x.latest.time)+'</div><div class="service-tag">Última salida · '+esc(x.latest.service)+'</div>':'<div class="no-service">Sin salidas programadas para esta fecha</div>')+'</div>').join('')+'</div></article>';
  }).join('');
  document.getElementById('lineResults').innerHTML=html||'<div class="empty-state">No hay líneas ferroviarias registradas para esta estación.</div>';
}
function activeFrom(calendar,exceptions,dateValue){
  const key=dateKey(dateValue),d=new Date(dateValue+'T12:00:00'),day=(d.getDay()+6)%7,active=new Set();
  Object.entries(calendar).forEach(([id,c])=>{if(key>=c.start&&key<=c.end&&c.days[day])active.add(id)});
  Object.entries(exceptions[key]||{}).forEach(([id,type])=>{if(type===1)active.add(id);else active.delete(id)});
  return active;
}
function busMode(){return document.getElementById('busSearchMode').value}
function busSearchText(){return document.getElementById('busSearchInput').value.trim().toLocaleLowerCase('es')}
function busRoute(routeIndex){return busData.r[routeIndex]}
function busDirection(dirIndex){return busData.d[dirIndex]||'Destino no informado'}
function busService(serviceIndex){return busData.v[serviceIndex]}
function busActive(date){return activeFrom(busData.c,busData.e,date)}
function busTimeForStop(stop,active){
  const grouped=new Map();
  stop[5].forEach(dep=>{
    if(!active.has(busService(dep[2])))return;
    const key=dep[0]+'|'+dep[1],old=grouped.get(key);
    if(!old||dep[3]>old.time)grouped.set(key,{routeIndex:dep[0],dirIndex:dep[1],time:dep[3]});
  });
  return [...grouped.values()];
}
function busRow(stop,entry){
  const route=busRoute(entry.routeIndex);
  return '<tr><td><strong>'+esc(route[0])+'</strong><small>'+esc(route[1])+'</small></td><td>'+esc(busDirection(entry.dirIndex))+'</td><td><strong class="bus-time">'+fmtTime(entry.time)+'</strong><small>Último horario estimado</small></td><td>'+esc(stop[0])+'</td><td>'+esc(stop[1])+'</td></tr>';
}
function renderBus(){
  const target=document.getElementById('busResults'),date=document.getElementById('busDate').value,q=busSearchText();
  if(!date)return;
  if(!busData){target.innerHTML='<div class="empty-state">Los datos de buses están preparados, pero falta incorporar <strong>bus-data.json.gz</strong> al repositorio. Descarga el archivo desde el enlace que te entregaré y súbelo a la carpeta principal del sitio.</div>';return}
  if(!q){target.innerHTML='<div class="empty-state">Ingresa un código de parada (por ejemplo, PA1) o un servicio (por ejemplo, 506) para consultar sus últimas salidas.</div>';document.getElementById('busCount').textContent='';return}
  const active=busActive(date),mode=busMode(),rows=[];
  if(mode==='stop'){
    const matches=busData.s.filter(s=>[s[0],s[2]||''].some(v=>v.toLocaleLowerCase('es')===q));
    const found=matches.length?matches:busData.s.filter(s=>[s[0],s[2]||''].some(v=>v.toLocaleLowerCase('es').includes(q))).slice(0,15);
    found.forEach(stop=>busTimeForStop(stop,active).forEach(e=>rows.push({stop,e})));
    rows.sort((a,b)=>b.e.time-a.e.time||busRoute(a.e.routeIndex)[0].localeCompare(busRoute(b.e.routeIndex)[0],'es'));
    document.getElementById('busResultsTitle').textContent=found.length===1?found[0][1]+' · '+found[0][0]:'Paradas coincidentes';
    document.getElementById('busCount').textContent=rows.length+' combinación(es) servicio/destino';
    if(!found.length){target.innerHTML='<div class="empty-state">No se encontró una parada con ese código. Prueba con el identificador GTFS, por ejemplo PA1 o PB2.</div>';return}
    target.innerHTML='<div class="bus-table-wrap"><table class="bus-table"><thead><tr><th>Servicio</th><th>Destino</th><th>Última salida</th><th>Código GTFS</th><th>Parada</th></tr></thead><tbody>'+rows.map(x=>busRow(x.stop,x.e)).join('')+'</tbody></table></div>';
    if(!rows.length)target.innerHTML='<div class="empty-state">No hay salidas programadas para esta parada en la fecha seleccionada.</div>';
  }else{
    const routeMatches=busData.r.map((r,i)=>({r,i})).filter(x=>x.r[0].toLocaleLowerCase('es')===q);
    const found=routeMatches.length?routeMatches:busData.r.map((r,i)=>({r,i})).filter(x=>(x.r[0]+' '+x.r[1]).toLocaleLowerCase('es').includes(q)).slice(0,12);
    const indexes=new Set(found.map(x=>x.i));
    busData.s.forEach(stop=>busTimeForStop(stop,active).forEach(e=>{if(indexes.has(e.routeIndex))rows.push({stop,e})}));
    rows.sort((a,b)=>busRoute(a.e.routeIndex)[0].localeCompare(busRoute(b.e.routeIndex)[0],'es')||busDirection(a.e.dirIndex).localeCompare(busDirection(b.e.dirIndex),'es')||b.e.time-a.e.time);
    document.getElementById('busResultsTitle').textContent=found.length===1?'Servicio '+found[0].r[0]+' · '+found[0].r[1]:'Servicios coincidentes';
    document.getElementById('busCount').textContent=rows.length+' paradas con horario';
    if(!found.length){target.innerHTML='<div class="empty-state">No se encontró ese servicio. Busca por número o nombre, por ejemplo 506 o Maipú.</div>';return}
    target.innerHTML='<div class="bus-table-wrap"><table class="bus-table"><thead><tr><th>Servicio</th><th>Destino</th><th>Última salida</th><th>Código GTFS</th><th>Parada</th></tr></thead><tbody>'+rows.map(x=>busRow(x.stop,x.e)).join('')+'</tbody></table></div>';
    if(!rows.length)target.innerHTML='<div class="empty-state">No hay salidas programadas para estos servicios en la fecha seleccionada.</div>';
  }
  document.getElementById('busCalendarNote').textContent='Calendarios GTFS aplicados para '+dayLabel(date)+' '+date.split('-').reverse().join('-')+'. Las horas son estimaciones derivadas de frecuencias, no horarios exactos de paso.';
}
function switchTab(which){
  const panels={gtfs:'gtfsPanel',bus:'busPanel',metro:'excelMetroPanel',redts:'excelRedtsPanel'};
  Object.entries(panels).forEach(([key,id])=>{document.getElementById(id).hidden=key!==which});
  document.getElementById('tabGtfs').classList.toggle('active',which==='gtfs');
  document.getElementById('tabBus').classList.toggle('active',which==='bus');
  document.getElementById('tabExcelMetro').classList.toggle('active',which==='metro');
  document.getElementById('tabExcelRedts').classList.toggle('active',which==='redts');
}
const loadGtfs=()=>fetch('gtfs-data.json.gz.b64').then(r=>{if(!r.ok)throw Error('No se pudo cargar gtfs-data.json.gz.b64');return r.text()}).then(async b64=>{const bytes=Uint8Array.from(atob(b64.trim()),c=>c.charCodeAt(0));const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));return await new Response(stream).json()});
const loadBusData=()=>fetch('bus-data.json.gz').then(r=>{if(!r.ok)throw Error('No se pudo cargar bus-data.json.gz');return r.arrayBuffer()}).then(async bytes=>{const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));return await new Response(stream).json()});
Promise.all([fetch('data.json').then(r=>{if(!r.ok)throw Error('No se pudo cargar data.json');return r.json()}),loadGtfs(),loadRedts(),loadBusData().catch(()=>null)]).then(([data,gtfsData,redtsData,busDataFile])=>{
  dataset=data;gtfs=gtfsData;redts=redtsData;busData=busDataFile;renderRedts();renderBus();
  dataset.sheets.forEach((s,i)=>{const o=document.createElement('option');o.value=i;o.textContent=s.name;select.appendChild(o)});renderSheet(0);
  const stationSelect=document.getElementById('stationSelect');Object.entries(gtfs.stations).sort((a,b)=>a[1].name.localeCompare(b[1].name,'es')).forEach(([id,s])=>{const o=document.createElement('option');o.value=id;o.textContent=s.name;stationSelect.appendChild(o)});
  const date=document.getElementById('serviceDate');date.value=localISODate();if(date.value<date.min)date.value=date.min;if(date.value>date.max)date.value=date.max;document.getElementById('busDate').value=date.value;renderBus();
  const sanPablo=Object.entries(gtfs.stations).find(([,s])=>s.name==='San Pablo');if(sanPablo)stationSelect.value=sanPablo[0];renderGTFS();
}).catch(err=>{document.getElementById('lineResults').innerHTML='<div class="loading">No fue posible cargar los horarios GTFS. '+esc(err.message)+'</div>';wrap.innerHTML='<div class="loading">No fue posible cargar los datos del Excel. '+esc(err.message)+'</div>'});
select.addEventListener('change',()=>renderSheet(Number(select.value)));search.addEventListener('input',applySearch);document.getElementById('clearSearch').addEventListener('click',()=>{search.value='';applySearch();search.focus()});
document.getElementById('stationSelect').addEventListener('change',renderGTFS);document.getElementById('serviceDate').addEventListener('change',renderGTFS);
document.getElementById('tabGtfs').addEventListener('click',()=>switchTab('gtfs'));document.getElementById('tabExcelMetro').addEventListener('click',()=>switchTab('metro'));document.getElementById('tabExcelRedts').addEventListener('click',()=>switchTab('redts'));
document.getElementById('busSearchInput').addEventListener('input',renderBus);document.getElementById('busSearchMode').addEventListener('change',()=>{document.getElementById('busSearchInput').value='';renderBus()});document.getElementById('busDate').addEventListener('change',renderBus);document.getElementById('tabBus').addEventListener('click',()=>switchTab('bus'));
document.getElementById('redtsSearchInput').addEventListener('input',applyRedtsSearch);document.getElementById('redtsClearSearch').addEventListener('click',()=>{document.getElementById('redtsSearchInput').value='';applyRedtsSearch()});
