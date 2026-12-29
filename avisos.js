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
  const names={metro:'Metro',red:'RED Movilidad',efe:'EFE'};
  const labels={active:'Vigente según fuente',published:'Publicado, sin fecha de término',upcoming:'Programado',resolved:'Normalización observada','scheduled-ended':'Fecha de término cumplida',unconfirmed:'Vigencia no confirmada'};
  let snapshot=null, saved=false, pending=false, lastAttempt=0;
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
  function section(operator){
    const list=element('section',null,'notice-section');list.append(element('h3',names[operator]));
    const source=operator==='efe'?snapshot?.red:snapshot?.[operator];
    const usable=source?.status==='ok'&&!saved;
    const stamp=source?.observedAt;
    const note=element('p',null,'notice-muted');
    if(operator==='efe'){
      note.textContent=source?.nos?.state?(usable?'Tren Nos (estado general informado por RED): ':'Tren Nos (última información guardada, no confirma el estado actual): ')+source.nos.state+'. '+(source.nos.detail||''):'Estado de Tren Nos no disponible.';
      list.append(note);
      list.append(element('p','Rancagua y San Fernando: sin fuente automatizada verificada. Consulta los canales oficiales.','notice-muted'));
      const links=element('p',null,'notice-links');links.append(safeLink('https://x.com/EFENos_','EFE Nos'),document.createTextNode(' · '),safeLink('https://x.com/EFE_Rancagua','EFE Rancagua'),document.createTextNode(' · '),safeLink('https://www.efe.cl/','Sitio EFE'));list.append(links);
      if(stamp)list.append(element('p',(usable?'Consultado: ':'Última consulta guardada: ')+format(stamp)+' h','notice-muted'));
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
    const items=element('ul',null,'notice-list');
    for(const n of selected){
      const item=element('li');const title=element('h4',n.title);item.append(title);
      item.append(element('strong',(usable?'':'Guardado · ')+labels[n.status],'notice-kind'));
      item.append(element('p',n.detail));
      if(n.period)item.append(element('p',n.period,'notice-muted'));
      item.append(element('p',(n.resolvedAt?'Normalización observada: ':'Detectado/consultado: ')+format(n.resolvedAt||n.observedAt||stamp)+' h','notice-muted'));
      item.append(safeLink(n.url,'Ver aviso oficial'));
      items.append(item);
    }
    list.append(items);return list;
  }
  function render(){
    results.replaceChildren(...Object.keys(names).filter(operator=>filter.value==='all'||filter.value===operator).map(section));
  }
  try{const cached=JSON.parse(localStorage.getItem(key));if(valid(cached)){snapshot=cached;saved=true;render();}}catch{/* Storage can be disabled. */}
  async function load(force=false){
    if(panel.hidden||pending||(!force&&Date.now()-lastAttempt<120000))return;
    if(!navigator.onLine){saved=true;status.textContent='Sin conexión. Los avisos guardados no confirman el estado actual.';render();return;}
    pending=true;lastAttempt=Date.now();refresh.disabled=true;status.textContent='Consultando avisos oficiales…';
    const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),15000);
    try{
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
  new MutationObserver(()=>{if(!panel.hidden){render();load();}}).observe(panel,{attributes:true,attributeFilter:['hidden']});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)load();});
  window.addEventListener('online',()=>load(true));
  window.addEventListener('offline',()=>{saved=true;status.textContent='Sin conexión. Estado actual no confirmado.';render();});
  setInterval(()=>{if(!document.hidden)load();},120000);
  render();if(!panel.hidden)load();
})();
