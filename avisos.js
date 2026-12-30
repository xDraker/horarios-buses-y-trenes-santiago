// Avisos operativos: nunca confundir una consulta fallida con servicio normal.
(() => {
  const panel=document.getElementById('avisosPanel');
  const filter=document.getElementById('noticeOperator');
  const state=document.getElementById('noticeStatusFilter');
  const status=document.getElementById('noticeLoadStatus');
  const results=document.getElementById('noticeResults');
  const refresh=document.getElementById('noticeRefresh');
  const key='horarios-notices-v1';
  const endpoint='https://red-transporte-backend.onrender.com/api/notices';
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
  function redPeriodStart(n){
    const start=String(n.period||'').split(' - ')[0].trim().toLowerCase().replace(/\./g,'').replace(/\s+/g,' ');
    const m=start.match(/^(\d{1,2}) ([a-z]{3}) (\d{4})$/);
    if(!m)return '';
    const month=['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'].indexOf(m[2])+1;
    if(!month)return '';
    const iso=m[3]+'-'+String(month).padStart(2,'0')+'-'+m[1].padStart(2,'0');
    const date=new Date(iso+'T12:00:00Z');
    return Number.isFinite(date.getTime())&&date.toISOString().slice(0,10)===iso?iso:'';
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
  function renderDetails(n,stamp){
    const body=element('div',null,'notice-detail');
    body.append(element('p',n.detail));
    if(n.period)body.append(element('p',n.period,'notice-muted'));
    body.append(element('p',(n.resolvedAt?'Normalización observada: ':'Detectado/consultado: ')+format(n.resolvedAt||n.observedAt||stamp)+' h','notice-muted'));
    body.append(safeLink(n.url,'Ver aviso oficial'));return body;
  }
  function toggleLabels(){
    const show=element('span','Mostrar','notice-toggle-show'),hide=element('span','Ocultar','notice-toggle-hide');
    show.setAttribute('aria-hidden','true');hide.setAttribute('aria-hidden','true');
    return [show,hide];
  }
  function section(operator){
    const list=element('section',null,'notice-section');list.append(element('h3',names[operator]));
    const source=operator==='efe'?snapshot?.red:snapshot?.[operator];
    const usable=source?.status==='ok'&&!saved;
    const stamp=source?.observedAt;
    const note=element('p',null,'notice-muted');
    if(operator==='efe'){
      if(state.value==='ended'){
        list.append(element('p','No hay un historial verificado de avisos finalizados de EFE.','notice-muted'));
      }else{
        list.append(element('h4','Estado general de Tren Nos'));
        note.textContent=source?.nos?.state?(usable?'Informado por RED: ':'Última información guardada de RED, no confirma el estado actual: ')+source.nos.state+'. '+(source.nos.detail||''):'Estado de Tren Nos no disponible.';
        list.append(note);
        if(state.value==='all')list.append(element('p','No hay un historial verificado de avisos finalizados de EFE.','notice-muted'));
      }
      list.append(element('p','Rancagua y San Fernando: sin fuente automatizada verificada. Consulta los canales oficiales.','notice-muted'));
      const links=element('p',null,'notice-links');links.append(safeLink('https://x.com/EFENos_','EFE Nos'),document.createTextNode(' · '),safeLink('https://x.com/EFE_Rancagua','EFE Rancagua'),document.createTextNode(' · '),safeLink('https://www.efe.cl/','Sitio EFE'));list.append(links);
      if(stamp&&state.value!=='ended')list.append(element('p',(usable?'Consultado: ':'Última consulta guardada: ')+format(stamp)+' h','notice-muted'));
      return list;
    }
    note.textContent=usable?'Consulta a la fuente: '+format(stamp)+' h':stamp?'Información guardada, puede estar desactualizada · '+format(stamp)+' h':'Fuente sin datos disponibles.';
    list.append(note);
    const link=safeLink(operator==='metro'?'https://www.metro.cl/':'https://www.red.cl/estado-del-servicio/','Fuente oficial');list.append(link);
    const all=source?.notices||[];
    const selected=all.filter(n=>state.value==='all'||(state.value==='current'&&['active','published','upcoming','unconfirmed'].includes(n.status))||(state.value==='ended'&&['resolved','scheduled-ended'].includes(n.status)));
    if(!selected.length){
      list.append(element('p',usable?(operator==='metro'&&state.value!=='ended'?'Sin incidencias informadas en la última consulta.':'No hay avisos en este filtro.'):'No se puede confirmar el estado actual.','notice-muted'));
      return list;
    }
    const today=santiagoDay();
    const ranked=[...selected].sort((a,b)=>{
      const rank=n=>priority(operator,n,usable,today)?2:operator==='red'&&redToday(n,today)?1:0;
      return rank(b)-rank(a);
    });
    const items=element('ul',null,'notice-list'),indefinite=element('ul',null,'notice-list');
    for(const n of ranked){
      const item=element('li');const kind=element('strong',(usable?'':'Guardado · ')+labels[n.status],'notice-kind');
      const body=renderDetails(n,stamp);
      const urgent=priority(operator,n,usable,today),startsToday=operator==='red'&&redToday(n,today);
      item.className=urgent?'notice-priority':'notice-ordinary';
      const disclosure=element('details',null,'notice-disclosure');
      disclosure.dataset.noticeId=noticeId(operator,n);
      disclosure.dataset.disclosureKey=disclosure.dataset.noticeId+':'+urgent;
      disclosure.open=expanded.get(disclosure.dataset.disclosureKey)??urgent;
      const summary=element('summary'),copy=element('span',null,'notice-summary-copy');
      copy.append(element('strong',n.title,'notice-summary-title'));
      if(urgent)copy.append(element('strong',usable?'Incidencia operativa':'Incidencia guardada','notice-priority-label'));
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
  let contextNotice;
  let contextIncidentKey='';
  function renderMetroContext(){
    const target=contextualTarget(),source=snapshot?.metro;
    const incidents=source?.notices?.filter(n=>n.status==='active')||[];
    if(!incidents.length){contextIncidentKey='';if(contextNotice){contextNotice.hidden=true;delete contextNotice.dataset.key;}return;}
    if(!target){if(contextNotice)contextNotice.hidden=true;return;}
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
      const summary=element('summary'),title=element('strong',label+' ('+incidents.length+')');
      summary.append(title,...toggleLabels());
      const content=element('div',null,'operational-details');
      const list=element('ul',null,'metro-context-list');
      for(const n of incidents){
        const li=element('li');li.append(element('b',n.title),document.createTextNode(': '+n.detail));list.append(li);
      }
      const time=element('p',(usable?'Consulta a la fuente: ':'Última consulta guardada: ')+format(source.observedAt)+' h'+(usable?'':' · Estado actual no confirmado.'));
      const foot=element('p','Los horarios y el planificador no se recalculan con estas incidencias.');
      const link=safeLink('https://www.metro.cl/','Fuente oficial Metro');
      const all=element('button','Ver todos los avisos','metro-notices-link');
      all.type='button';all.addEventListener('click',()=>document.querySelector('[data-mode="avisos"]')?.click());
      content.append(list,time,foot,link,all);details.append(summary,content);contextNotice.replaceChildren(details);contextNotice.dataset.key=key;
    }
    const newYear=document.getElementById('newYearNotice');
    const anchor=newYear&&!newYear.hidden&&newYear.nextElementSibling===target?newYear:target;
    if(contextNotice.nextElementSibling!==anchor)anchor.before(contextNotice);
    contextNotice.hidden=false;
  }
  function render(){
    const focus=document.activeElement?.closest('summary')?.parentElement?.dataset.noticeId;
    const redGroup=results.querySelector('#redOpenEndedNotices');
    if(redGroup)redOpenEndedExpanded=redGroup.open;
    results.querySelectorAll('details.notice-disclosure').forEach(d=>{
      expanded.set(d.dataset.disclosureKey,d.open);
    });
    results.replaceChildren(...Object.keys(names).filter(operator=>filter.value==='all'||filter.value===operator).map(section));
    if(focus)Array.from(results.querySelectorAll('details[data-notice-id]')).find(d=>d.dataset.noticeId===focus)?.querySelector('summary')?.focus({preventScroll:true});
    renderMetroContext();
  }
  try{const cached=JSON.parse(localStorage.getItem(key));if(valid(cached)){snapshot=cached;saved=true;render();}}catch{/* Storage can be disabled. */}
  async function load(force=false){
    if((panel.hidden&&!contextualTarget())||pending||(!force&&Date.now()-lastAttempt<120000))return;
    if(!navigator.onLine){saved=true;status.textContent='Sin conexión. Los avisos guardados no confirman el estado actual.';render();return;}
    pending=true;lastAttempt=Date.now();refresh.disabled=true;status.textContent='Consultando avisos oficiales…';
    const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),15000);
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
      status.textContent=next.metro.status==='ok'&&next.red.status==='ok'?'Avisos consultados. Las horas indicadas corresponden a la fuente o a la consulta.':'Una o más fuentes no están disponibles; se distingue la última información guardada.';
      try{localStorage.setItem(key,JSON.stringify(next));}catch{/* Keep the in-memory result. */}
    }catch{saved=true;status.textContent='No se pudieron actualizar los avisos. Consulta los canales oficiales.';}
    finally{clearTimeout(timeout);pending=false;refresh.disabled=false;render();}
  }
  filter.addEventListener('change',render);state.addEventListener('change',render);
  refresh.addEventListener('click',()=>load(true));
  const onViewChange=()=>{render();if(!panel.hidden||contextualTarget())load();};
  const observer=new MutationObserver(onViewChange);
  for(const id of ['avisosPanel','arrivalsPanel','dailyPanel','plannerPanel','lastPanel','sheetsPanel','poPanel','busPanel','redtsPanel']){
    const view=document.getElementById(id);if(view)observer.observe(view,{attributes:true,attributeFilter:['hidden']});
  }
  for(const id of ['arrivalMode','dailyMode','dailyDate','plannerDate','lastDate']){
    document.getElementById(id)?.addEventListener('change',onViewChange);
  }
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)onViewChange();});
  window.addEventListener('online',()=>load(true));
  window.addEventListener('offline',()=>{saved=true;status.textContent='Sin conexión. Estado actual no confirmado.';render();});
  setInterval(()=>{if(!document.hidden){renderMetroContext();load();}},120000);
  onViewChange();
})();
