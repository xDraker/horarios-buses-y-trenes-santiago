// Avisos operativos: nunca confundir una consulta fallida con servicio normal.
(() => {
  const panel=document.getElementById('avisosPanel');
  const filter=document.getElementById('noticeOperator');
  const status=document.getElementById('noticeLoadStatus');
  const results=document.getElementById('noticeResults');
  const refresh=document.getElementById('noticeRefresh');
  const key='horarios-notices-v1';
  const endpoint='https://red-transporte-backend.onrender.com/api/notices';
  const metroPage='https://www.metro.cl/';
  const names={metro:'Metro',efe:'EFE',red:'RED Movilidad'};
  const labels={active:'Vigente según fuente',published:'Publicado, sin fecha de término',upcoming:'Programado',resolved:'Normalización observada','scheduled-ended':'Fecha de término cumplida',unconfirmed:'Vigencia no confirmada'};
  let snapshot=null, saved=false, pending=false, lastAttempt=0;
  const expanded=new Map();
  let redOpenEndedExpanded=false;
  const format=value=>{
    if(!Number.isFinite(Date.parse(value)))return 'Hora no informada';
    return new Intl.DateTimeFormat('es-CL',{timeZone:'America/Santiago',day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(value));
  };
  const element=(tag,text,cls)=>{
    const node=document.createElement(tag);
    if(text)node.textContent=text;
    if(cls)node.className=cls;
    return node;
  };
  const safeLink=(url,title)=>{
    try{
      const parsed=new URL(url);
      if(parsed.protocol!=='https:'||!['www.metro.cl','www.red.cl','x.com','www.efe.cl'].includes(parsed.hostname))return element('span',title);
      const link=element('a',title);link.href=parsed.href;link.target='_blank';link.rel='noopener noreferrer';return link;
    }catch{return element('span',title);}
  };
  function sourceValid(source){
    return source && ['ok','stale','unavailable'].includes(source.status) && Array.isArray(source.notices) && source.notices.length<=500 &&
      source.notices.every(n=>n && typeof n.title==='string' && typeof n.detail==='string' && Object.hasOwn(labels,n.status));
  }
  function valid(data){return data?.schema===1&&sourceValid(data.metro)&&sourceValid(data.red);}
  function noticeId(operator,n){return operator+':'+(n.id||n.url+'|'+n.title);}
  function santiagoDay(){
    const parts=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'America/Santiago',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date()).map(p=>[p.type,p.value]));
    return parts.year+'-'+parts.month+'-'+parts.day;
  }
  // El período de RED contiene la fecha de inicio; observedAt es la consulta,
  // no la fecha de publicación. Si no se puede interpretar, no ocultar el aviso.
  function redPeriodDate(value){
    const start=String(value||'').trim().toLowerCase().replace(/\./g,'').replace(/\s+/g,' ');
    const m=start.match(/^(\d{1,2}) ([a-z]{3}) (\d{4})$/);
    if(!m)return '';
    const month=['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'].indexOf(m[2])+1;
    if(!month)return '';
    const iso=m[3]+'-'+String(month).padStart(2,'0')+'-'+m[1].padStart(2,'0');
    const date=new Date(iso+'T12:00:00Z');
    return Number.isFinite(date.getTime())&&date.toISOString().slice(0,10)===iso?iso:'';
  }
  function redPeriodStart(n){return redPeriodDate(String(n.period||'').split(' - ')[0]);}
  function visibleNotice(operator,n,today){
    if(!['active','published','upcoming','unconfirmed'].includes(n.status))return false;
    // Una fecha explícita y válida de término también caduca en caché.
    // No asumir una fecha para períodos indefinidos o ambiguos.
    if(operator==='red'){
      const start=redPeriodStart(n),end=redPeriodDate(String(n.period||'').split(' - ')[1]);
      if(start&&end&&end>=start&&end<today)return false;
    }
    return true;
  }
  function redToday(n,today){
    return ['active','published'].includes(n.status)&&redPeriodStart(n)===today;
  }
  // RED no entrega gravedad estructurada: una vigencia por fecha no implica urgencia.
  // Mantener a la vista incidentes activos Metro y contingencias RED explícitas del día.
  function priority(operator,n,usable,today){
    if(operator==='metro'&&n.status==='active')return true;
    if(operator!=='red'||!usable||!redToday(n,today))return false;
    const detail=(n.detail||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
    return /\b(urgente|emergencia|incendio|procedimiento policial|accidente|servicio suspendido|suspension del servicio|interrupcion del servicio)\b/.test(detail);
  }
  function redOpenEnded(n,today){
    const start=redPeriodStart(n);
    // El backend sólo marca published cuando reconoce un fin indefinido.
    return n.status==='published'&&Boolean(start)&&start<today;
  }
  // El API de Metro es la fuente técnica, no una página para pasajeros.
  // Agrupar solamente incidencias activas de una misma línea; conservar cada
  // estado y hora original al presentar las estaciones afectadas.
  function metroDisplayNotices(notices){
    const groups=new Map();
    for(const n of notices){
      const match=n.title.match(/^(Línea [1-6]A?)(?: · (.+))?$/i);
      if(n.status!=='active'||!match)continue;
      if(!groups.has(match[1]))groups.set(match[1],[]);
      groups.get(match[1]).push({notice:n,station:match[2]||''});
    }
    const emitted=new Set();
    return notices.flatMap(n=>{
      const match=n.title.match(/^(Línea [1-6]A?)(?: · (.+))?$/i);
      const rows=match&&n.status==='active'?groups.get(match[1]):null;
      if(!rows||rows.length<2)return [n];
      if(emitted.has(match[1]))return [];
      emitted.add(match[1]);
      const stationCount=new Set(rows.filter(r=>r.station).map(r=>r.station)).size;
      const title=stationCount?match[1]+' · '+stationCount+' '+(stationCount===1?'estación afectada':'estaciones afectadas'):match[1];
      return [{...n,id:'group:'+match[1],title,members:rows}];
    });
  }
  function metroRows(n,stamp){
    const body=element('div',null,'metro-group-rows');
    const grouped=new Map();
    for(const {notice,station} of n.members){
      if(!station){
        body.append(element('p',notice.detail,'metro-line-detail'));
        body.append(element('p','Detectado/consultado: '+format(notice.observedAt||stamp)+' h','notice-muted'));
        continue;
      }
      const key=JSON.stringify([notice.detail,notice.observedAt||stamp]);
      if(!grouped.has(key))grouped.set(key,{detail:notice.detail,at:notice.observedAt||stamp,stations:[]});
      if(!grouped.get(key).stations.includes(station))grouped.get(key).stations.push(station);
    }
    const list=element('ul',null,'metro-station-list');
    for(const row of grouped.values()){
      const item=element('li');item.append(element('strong',row.detail),element('p',row.stations.join(' · ')),element('p','Detectado/consultado: '+format(row.at)+' h','notice-muted'));list.append(item);
    }
    if(list.children.length)body.append(list);
    return body;
  }
  function renderDetails(operator,n,stamp){
    const body=element('div',null,'notice-detail');
    if(n.members)body.append(metroRows(n,stamp));
    else{
      body.append(element('p',n.detail));
      if(n.period)body.append(element('p',n.period,'notice-muted'));
      body.append(element('p','Detectado/consultado: '+format(n.observedAt||stamp)+' h','notice-muted'));
    }
    body.append(operator==='metro'?safeLink(metroPage,'Consultar estado en Metro'):safeLink(n.url,'Ver aviso oficial'));return body;
  }
  function toggleLabels(){
    const show=element('span','Mostrar','notice-toggle-show'),hide=element('span','Ocultar','notice-toggle-hide');
    show.setAttribute('aria-hidden','true');hide.setAttribute('aria-hidden','true');
    return [show,hide];
  }
  function section(operator){
    const list=element('section',null,'notice-section');list.dataset.operator=operator;list.append(element('h3',names[operator]));
    const source=operator==='efe'?snapshot?.red:snapshot?.[operator];
    const usable=source?.status==='ok'&&!saved;
    const stamp=source?.observedAt;
    const note=element('p',null,'notice-muted');
    if(operator==='efe'){
      list.append(element('h4','Estado general de Tren Nos'));
      note.textContent=source?.nos?.state?(usable?'Informado por RED: ':'Última información guardada de RED, no confirma el estado actual: ')+source.nos.state+'. '+(source.nos.detail||''):'Estado de Tren Nos no disponible.';
      list.append(note);
      list.append(element('p','Rancagua y San Fernando: sin fuente automatizada verificada. Consulta los canales oficiales.','notice-muted'));
      const links=element('p',null,'notice-links');links.append(safeLink('https://x.com/EFENos_','EFE Nos'),document.createTextNode(' · '),safeLink('https://x.com/EFE_Rancagua','EFE Rancagua'),document.createTextNode(' · '),safeLink('https://www.efe.cl/','Sitio EFE'));list.append(links);
      if(stamp)list.append(element('p',(usable?'Consultado: ':'Última consulta guardada: ')+format(stamp)+' h','notice-muted'));
      return list;
    }
    note.textContent=usable?'Consulta a la fuente: '+format(stamp)+' h':stamp?'Información guardada, puede estar desactualizada · '+format(stamp)+' h':'Fuente sin datos disponibles.';
    list.append(note);
    const link=safeLink(operator==='metro'?metroPage:'https://www.red.cl/estado-del-servicio/','Fuente oficial');list.append(link);
    const all=source?.notices||[];
    const today=santiagoDay();
    const selected=all.filter(n=>visibleNotice(operator,n,today));
    if(!selected.length){
      list.append(element('p',usable?(operator==='metro'?'Sin incidencias informadas en la última consulta.':'No hay avisos vigentes o publicados en la última consulta.'):'No se puede confirmar el estado actual.','notice-muted'));
      return list;
    }
    const ranked=(operator==='metro'?metroDisplayNotices(selected):[...selected]).sort((a,b)=>{
      const rank=n=>priority(operator,n,usable,today)?2:operator==='red'&&redToday(n,today)?1:0;
      return rank(b)-rank(a);
    });
    const items=element('ul',null,'notice-list'),indefinite=element('ul',null,'notice-list');
    for(const n of ranked){
      const item=element('li');const kind=element('strong',(usable?'':'Guardado · ')+labels[n.status],'notice-kind');
      const body=renderDetails(operator,n,stamp);
      const urgent=priority(operator,n,usable,today),startsToday=operator==='red'&&redToday(n,today);
      item.className=urgent?'notice-priority':'notice-ordinary';
      const disclosure=element('details',null,'notice-disclosure');
      disclosure.dataset.noticeId=noticeId(operator,n);
      disclosure.dataset.disclosureKey=disclosure.dataset.noticeId+':'+urgent+(n.members?':'+JSON.stringify(n.members.map(r=>noticeId(operator,r.notice)).sort()):'');
      disclosure.open=expanded.get(disclosure.dataset.disclosureKey)??urgent;
      const summary=element('summary'),copy=element('span',null,'notice-summary-copy');
      const title=element('strong',n.title,'notice-summary-title');
      if(operator==='metro'){
        const line=n.title.match(/^Línea ([1-6]A?)(?: · |$)/i)?.[1];
        if(line){
          const badge=element('span',null,'metro-line-badge metro-line-decoration notice-metro-line');badge.dataset.line=line.toUpperCase();badge.setAttribute('aria-hidden','true');const numeral=element('span',null,'metro-line-number');numeral.dataset.number=line.toUpperCase();numeral.setAttribute('aria-hidden','true');badge.append(numeral);title.prepend(badge);
        }
      }
      copy.append(title);
      if(urgent){
        const label=element('strong',usable?'Incidencia operativa':'Incidencia guardada','notice-priority-label');
        const symbol=element('span',operator==='metro'&&(/cierre temporal/i.test(n.detail)||n.members?.some(r=>/cierre temporal/i.test(r.notice.detail)))?'×':'!','notice-alert-symbol');symbol.setAttribute('aria-hidden','true');
        label.prepend(symbol);copy.append(label);
      }
      else if(startsToday)copy.append(element('strong',usable?'Inicio hoy según RED':'Inicio hoy · información guardada','notice-today-label'));
      copy.append(kind);
      summary.append(copy,...toggleLabels());
      const arrow=element('span',null,'notice-chevron');arrow.setAttribute('aria-hidden','true');
      summary.append(arrow);disclosure.append(summary,body);item.append(disclosure);
      (operator==='red'&&!urgent&&!startsToday&&redOpenEnded(n,today)?indefinite:items).append(item);
    }
    if(items.children.length)list.append(items);
    if(indefinite.children.length){
      const group=element('details',null,'notice-group');
      group.id='redOpenEndedNotices';group.dataset.noticeId='red:open-ended-group';
      group.open=redOpenEndedExpanded;
      const summary=element('summary'),copy=element('span',null,'notice-summary-copy');
      copy.append(element('strong','Avisos sin fecha de término ('+indefinite.children.length+')','notice-summary-title'));
      copy.append(element('span','Iniciados antes de hoy','notice-muted'));
      summary.append(copy,...toggleLabels());
      const arrow=element('span',null,'notice-chevron');arrow.setAttribute('aria-hidden','true');
      summary.append(arrow);group.append(summary,indefinite);list.append(group);
    }
    return list;
  }
  // Mostrar solo incidencias Metro del día actual; las consultas futuras no
  // deben heredar un estado de operación que puede cambiar antes del viaje.
  function contextualTarget(){
    const today=santiagoDay();
    const visible=id=>!document.getElementById(id)?.hidden;
    const metroMode=id=>['metro','all'].includes(document.getElementById(id)?.value);
    const todaySelected=id=>document.getElementById(id)?.value===today;
    if(visible('arrivalsPanel')&&metroMode('arrivalMode'))return document.getElementById('arrivalResults');
    if(visible('dailyPanel')&&metroMode('dailyMode')&&todaySelected('dailyDate'))return document.getElementById('dailyResults');
    if(visible('plannerPanel')&&todaySelected('plannerDate'))return document.getElementById('plannerResults');
    if(visible('lastPanel')&&todaySelected('lastDate'))return document.getElementById('lastTrainResults');
    if(visible('sheetsPanel'))return document.getElementById('tableWrap');
    return null;
  }
  // Guardar la identidad lógica, no un índice que cambia al ordenar avisos.
  function captureFocus(root){
    const active=document.activeElement;
    if(!root||!root.contains(active))return null;
    const disclosure=active.closest('details[data-notice-id]');
    const rect=active.getBoundingClientRect();
    return {active,top:rect.top,wasVisible:rect.bottom>0&&rect.top<innerHeight,id:disclosure?.dataset.noticeId,group:active.closest('.notice-group')?.dataset.noticeId,
      operator:active.closest('.notice-section')?.dataset.operator,tag:active.tagName,href:active.getAttribute('href')};
  }
  function canFocus(node){
    if(!node||!node.isConnected||node.closest('[hidden]')||!node.getClientRects().length)return false;
    for(let parent=node.parentElement;parent;parent=parent.parentElement){
      if(parent.tagName==='DETAILS'&&!parent.open&&!parent.querySelector(':scope > summary')?.contains(node))return false;
    }
    return true;
  }
  function alignFocus(capture,node){
    if(!capture?.wasVisible||!canFocus(node))return;
    const delta=node.getBoundingClientRect().top-capture.top;
    if(Math.abs(delta)>1)window.scrollBy({top:delta,behavior:'instant'});
  }
  // El mensaje de carga está por encima de los resultados. Si su altura
  // cambia, compensar antes de reconstruir los avisos (también en WebKit).
  function setStatus(value){
    const focus=captureFocus(results);
    status.textContent=value;
    if(focus&&document.activeElement===focus.active)alignFocus(focus,focus.active);
  }
  function restoreFocus(capture,...candidates){
    if(!capture)return;
    // No mover el foco si ya está en otro control (ni siquiera dentro de Avisos).
    const current=document.activeElement;
    if(current!==capture.active&&current!==document.body&&current!==document.documentElement)return;
    if(current===capture.active&&canFocus(current))return;
    const next=candidates.find(canFocus);
    if(!next)return;
    next.focus({preventScroll:true});
    // Al sustituir la lista, el navegador puede cambiar el anclaje de scroll
    // incluso con preventScroll. Mantener el elemento equivalente en la
    // misma posición visual, sin desplazar si el foco estaba fuera de pantalla.
    if(capture.wasVisible){
      if(next===candidates[0]){
        alignFocus(capture,next);
      }else{
        const rect=next.getBoundingClientRect();
        if(rect.top<0||rect.bottom>innerHeight)next.scrollIntoView({block:'nearest',behavior:'instant'});
      }
    }
  }
  const summaryOf=node=>node?.querySelector(':scope > summary');
  const findLink=(root,href)=>href&&Array.from(root?.querySelectorAll('a[href]')||[]).find(a=>a.getAttribute('href')===href);
  let contextNotice;
  let contextIncidentKey='';
  function renderMetroContext(){
    const target=contextualTarget(),source=snapshot?.metro,focus=captureFocus(contextNotice);
    const fallback=document.querySelector('.mode-button.active');
    const incidents=source?.notices?.filter(n=>n.status==='active')||[];
    if(!incidents.length){contextIncidentKey='';if(contextNotice){contextNotice.hidden=true;delete contextNotice.dataset.key;}restoreFocus(focus,fallback);return;}
    if(!target){if(contextNotice)contextNotice.hidden=true;restoreFocus(focus,fallback);return;}
    if(!contextNotice){
      contextNotice=element('aside',null,'metro-context operational-warning');
      contextNotice.setAttribute('aria-label','Incidencias de Metro');
      contextNotice.setAttribute('aria-live','polite');
    }
    const usable=source.status==='ok'&&!saved;
    const label=usable?'Incidencias actuales de Metro':'Incidencias de Metro guardadas';
    const key=JSON.stringify([usable,source.observedAt,incidents.map(n=>[n.title,n.detail,n.observedAt])]);
    if(contextNotice.dataset.key!==key){
      const identities=JSON.stringify(incidents.map(n=>noticeId('metro',n)).sort());
      const open=contextIncidentKey!==identities||contextNotice.querySelector('details')?.open!==false;
      contextIncidentKey=identities;
      const details=element('details',null,'operational-disclosure');details.open=open;
      const display=metroDisplayNotices(incidents);
      const knownLines=incidents.map(n=>n.title.match(/^(Línea [1-6]A?)(?: · |$)/i)?.[1]);
      const lineCount=new Set(knownLines).size;
      const count=knownLines.every(Boolean)?lineCount+' '+(lineCount===1?'línea afectada':'líneas afectadas'):incidents.length+' avisos';
      const summary=element('summary'),title=element('strong',label+' ('+count+')');
      summary.append(title,...toggleLabels());
      const content=element('div',null,'operational-details');
      const list=element('ul',null,'metro-context-list');
      for(const n of display){
        const li=element('li'),title=element('b',n.title);
        const line=n.title.match(/^Línea ([1-6]A?)(?: · |$)/i)?.[1];
        if(line){
          const badge=element('span',null,'metro-line-badge metro-line-decoration notice-metro-line');badge.dataset.line=line.toUpperCase();badge.setAttribute('aria-hidden','true');const numeral=element('span',null,'metro-line-number');numeral.dataset.number=line.toUpperCase();numeral.setAttribute('aria-hidden','true');badge.append(numeral);title.prepend(badge);
        }
        const symbol=element('span',/cierre temporal/i.test(n.detail)||n.members?.some(r=>/cierre temporal/i.test(r.notice.detail))?'×':'!','notice-alert-symbol');
        symbol.setAttribute('aria-hidden','true');
        li.append(title,document.createTextNode(' '),symbol);
        if(n.members)li.append(metroRows(n,source.observedAt));
        else li.append(document.createTextNode(': '+n.detail));
        list.append(li);
      }
      const time=element('p',(usable?'Consulta a la fuente: ':'Última consulta guardada: ')+format(source.observedAt)+' h'+(usable?'':' · Estado actual no confirmado.'));
      const foot=element('p','Los horarios y el planificador no se recalculan con estas incidencias.');
      const link=safeLink(metroPage,'Fuente oficial Metro');
      const all=element('button','Ver todos los avisos','metro-notices-link');
      all.type='button';all.addEventListener('click',()=>document.querySelector('[data-mode="avisos"]')?.click());
      content.append(list,time,foot,link,all);details.append(summary,content);contextNotice.replaceChildren(details);contextNotice.dataset.key=key;
    }
    const newYear=document.getElementById('newYearNotice');
    const anchor=newYear&&!newYear.hidden&&newYear.nextElementSibling===target?newYear:target;
    if(contextNotice.nextElementSibling!==anchor)anchor.before(contextNotice);
    contextNotice.hidden=false;
    const equivalent=focus?.tag==='A'?findLink(contextNotice,focus.href):focus?.tag==='BUTTON'?contextNotice.querySelector('.metro-notices-link'):contextNotice.querySelector('summary');
    restoreFocus(focus,equivalent,contextNotice.querySelector('summary'),fallback);
  }
  let renderedDay;
  function render(){
    renderedDay=santiagoDay();
    const focus=captureFocus(results);
    const redGroup=results.querySelector('#redOpenEndedNotices');
    if(redGroup)redOpenEndedExpanded=redGroup.open;
    results.querySelectorAll('details.notice-disclosure').forEach(d=>{
      expanded.set(d.dataset.disclosureKey,d.open);
    });
    results.replaceChildren(...Object.keys(names).filter(operator=>filter.value==='all'||filter.value===operator).map(section));
    if(focus){
      const dialogs=Array.from(results.querySelectorAll('details[data-notice-id]'));
      const disclosure=dialogs.find(d=>d.dataset.noticeId===focus.id);
      const section=Array.from(results.querySelectorAll('.notice-section')).find(d=>d.dataset.operator===focus.operator);
      const group=disclosure?.closest('.notice-group')||dialogs.find(d=>d.dataset.noticeId===focus.group);
      const equivalent=focus.tag==='A'?findLink(focus.id?disclosure:section||results,focus.href):summaryOf(disclosure);
      restoreFocus(focus,equivalent,summaryOf(disclosure),summaryOf(group),filter);
    }
    renderMetroContext();
  }
  try{const cached=JSON.parse(localStorage.getItem(key));if(valid(cached)){snapshot=cached;saved=true;render();}}catch{/* Storage can be disabled. */}
  async function load(force=false){
    if((panel.hidden&&!contextualTarget())||pending||(!force&&Date.now()-lastAttempt<120000))return;
    if(!navigator.onLine){saved=true;setStatus('Sin conexión. Los avisos guardados no confirman el estado actual.');render();return;}
    pending=true;lastAttempt=Date.now();refresh.setAttribute('aria-disabled','true');setStatus('Consultando avisos oficiales…');
    const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),35000);
    try{
      // Una PWA recuperada de caché puede seguir indicando onLine=true
      // (por ejemplo, cuando el origen no responde). HEAD no pasa por la
      // caché del service worker y no descarga ningún horario.
      if(navigator.serviceWorker?.controller){
        const probe=await fetch(new URL('avisos.js',document.baseURI),{method:'HEAD',cache:'no-store',signal:controller.signal});
        if(!probe.ok||!navigator.onLine)throw Error('origin unavailable');
      }
      const response=await fetch(endpoint,{signal:controller.signal,cache:'no-store'});
      if(!response.ok)throw Error('notices unavailable');
      const next=await response.json();
      if(!valid(next))throw Error('invalid notices');
      for(const operator of ['metro','red']){
        if(next[operator].status==='unavailable'&&snapshot?.[operator]?.observedAt){
          next[operator]={...snapshot[operator],status:'stale'};
        }
      }
      snapshot=next;saved=false;
      setStatus(next.metro.status==='ok'&&next.red.status==='ok'?'Avisos consultados. Las horas indicadas corresponden a la fuente o a la consulta.':'Una o más fuentes no están disponibles; se distingue la última información guardada.');
      try{localStorage.setItem(key,JSON.stringify(next));}catch{/* Keep the in-memory result. */}
    }catch{saved=true;setStatus('No se pudieron actualizar los avisos. Consulta los canales oficiales.');}
    finally{clearTimeout(timeout);pending=false;refresh.removeAttribute('aria-disabled');render();}
  }
  filter.addEventListener('change',render);
  refresh.addEventListener('click',()=>load(true));
  let noticesVisible=!panel.hidden;
  const onViewChange=()=>{
    const entered=!panel.hidden&&!noticesVisible;
    noticesVisible=!panel.hidden;
    render();
    // Una consulta fallida de la vista contextual no debe impedir reintentar
    // al entrar en Avisos. Evitar duplicados durante la misma petición.
    const stale=saved||!snapshot||snapshot.metro.status!=='ok'||snapshot.red.status!=='ok';
    if(!panel.hidden||contextualTarget())load(entered&&(stale||Date.now()-lastAttempt>=3000));
  };
  document.querySelector('[data-mode="avisos"]')?.addEventListener('click',()=>{
    if(noticesVisible&&!pending&&Date.now()-lastAttempt>=3000)load(true);
  });
  const observer=new MutationObserver(onViewChange);
  for(const id of ['avisosPanel','arrivalsPanel','dailyPanel','plannerPanel','lastPanel','sheetsPanel','poPanel','busPanel','redtsPanel']){
    const view=document.getElementById(id);if(view)observer.observe(view,{attributes:true,attributeFilter:['hidden']});
  }
  for(const id of ['arrivalMode','dailyMode','dailyDate','plannerDate','lastDate']){
    document.getElementById(id)?.addEventListener('change',onViewChange);
  }
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)onViewChange();});
  window.addEventListener('online',()=>load(true));
  window.addEventListener('offline',()=>{saved=true;setStatus('Sin conexión. Estado actual no confirmado.');render();});
  setInterval(()=>{if(!document.hidden){if(renderedDay!==santiagoDay())render();else renderMetroContext();load();}},120000);
  onViewChange();
})();
