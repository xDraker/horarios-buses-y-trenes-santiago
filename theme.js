// Tema solar local de Santiago. Sin geolocalización ni peticiones externas.
// Ecuaciones de posición solar NOAA (Meeus); horizonte aparente estándar -0.833°.
// https://gml.noaa.gov/grad/solcalc/calcdetails.html
const SolarTheme=(()=>{
  const dayMs=86400000,minuteMs=60000,latitude=-33.45,longitude=-70.6667;
  const rad=Math.PI/180;
  const localDate=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Santiago',year:'numeric',month:'2-digit',day:'2-digit'});
  const degrees=value=>value/rad;
  function solarPosition(time){
    const t=(time/dayMs+2440587.5-2451545)/36525;
    const meanLongitude=(280.46646+t*(36000.76983+t*.0003032))%360;
    const anomaly=357.52911+t*(35999.05029-.0001537*t);
    const eccentricity=.016708634-t*(.000042037+.0000001267*t);
    const center=Math.sin(anomaly*rad)*(1.914602-t*(.004817+.000014*t))+
      Math.sin(2*anomaly*rad)*(.019993-.000101*t)+Math.sin(3*anomaly*rad)*.000289;
    const omega=(125.04-1934.136*t)*rad;
    const apparentLongitude=(meanLongitude+center-.00569-.00478*Math.sin(omega))*rad;
    const obliquity=(23+(26+(21.448-t*(46.815+t*(.00059-t*.001813)))/60)/60+.00256*Math.cos(omega))*rad;
    const declination=Math.asin(Math.sin(obliquity)*Math.sin(apparentLongitude));
    const y=Math.tan(obliquity/2)**2,L=meanLongitude*rad,M=anomaly*rad;
    const equation=4*degrees(y*Math.sin(2*L)-2*eccentricity*Math.sin(M)+4*eccentricity*y*Math.sin(M)*Math.cos(2*L)-
      .5*y*y*Math.sin(4*L)-1.25*eccentricity*eccentricity*Math.sin(2*M));
    return {declination,equation};
  }
  function utcDateForSantiago(time){
    const parts=Object.fromEntries(localDate.formatToParts(new Date(time)).map(p=>[p.type,p.value]));
    return Date.UTC(Number(parts.year),Number(parts.month)-1,Number(parts.day));
  }
  function eventsForDate(utcDate){
    // Los resultados son instantes UTC: el ocaso puede quedar en el día UTC
    // siguiente. No se usa un offset fijo ni la zona horaria del dispositivo.
    function event(direction){
      let minutes=720-4*longitude;
      for(let iteration=0;iteration<3;iteration++){
        const {declination,equation}=solarPosition(utcDate+minutes*minuteMs);
        const cosHour=(Math.cos(90.833*rad)-Math.sin(latitude*rad)*Math.sin(declination))/(Math.cos(latitude*rad)*Math.cos(declination));
        const hour=degrees(Math.acos(Math.max(-1,Math.min(1,cosHour))));
        minutes=720-4*longitude-equation+direction*4*hour;
      }
      return Math.round(utcDate+minutes*minuteMs);
    }
    return {sunrise:event(-1),sunset:event(1)};
  }
  function state(time){
    const utcDate=utcDateForSantiago(time),{sunrise,sunset}=eventsForDate(utcDate);
    return {theme:time>=sunrise&&time<sunset?'light':'dark',sunrise,sunset,
      next:time<sunrise?sunrise:time<sunset?sunset:eventsForDate(utcDate+dayMs).sunrise};
  }
  return {state,eventsForDate};
})();

// Cargar antes del CSS en portada y aviso legal; mantener el tema al retomar la PWA.
if(typeof document!=='undefined')(()=>{
  // Una nueva preferencia explícita sustituye la selección anterior al
  // adoptar el automático por defecto, sin borrar otros datos almacenados.
  const key='horarios-theme-preference-v2',root=document.documentElement;
  const labels={auto:'Automático',light:'Claro',dark:'Oscuro'};
  const read=()=>{try{const saved=localStorage.getItem(key);return saved==='dark'||saved==='light'?saved:'auto';}catch{return 'auto';}};
  let preference=read(),timer;
  function apply(){
    clearTimeout(timer);
    const now=Date.now(),solar=SolarTheme.state(now);
    const theme=preference==='auto'?solar.theme:preference;
    root.dataset.theme=theme;root.dataset.themePreference=preference;
    // La barra superior sigue siendo roja en ambos modos; conservar theme-color.
    const toggle=document.getElementById('themeToggle');
    if(toggle){
      const label='Tema: '+labels[preference]+(preference==='auto'?' ('+labels[theme].toLowerCase()+')':'');
      toggle.setAttribute('aria-label',label);toggle.title=label;
      for(const button of document.querySelectorAll('#themeOptions [data-theme-choice]'))button.setAttribute('aria-pressed',String(button.dataset.themeChoice===preference));
    }
    if(preference==='auto'&&!document.hidden){
      // Recalcular al cruzar la frontera y revisar cada minuto por cambios de reloj.
      timer=setTimeout(apply,Math.max(1,Math.min(60000,solar.next-now)));
    }
  }
  apply();
  document.addEventListener('DOMContentLoaded',()=>{
    const toggle=document.getElementById('themeToggle'),options=document.getElementById('themeOptions');
    if(toggle&&options){
      const close=(restore=false)=>{
        options.hidden=true;toggle.setAttribute('aria-expanded','false');
        if(restore)toggle.focus({preventScroll:true});
      };
      toggle.addEventListener('click',()=>{
        if(!options.hidden){close();return;}
        options.hidden=false;toggle.setAttribute('aria-expanded','true');
        options.querySelector('[aria-pressed=true]')?.focus({preventScroll:true});
      });
      options.addEventListener('click',event=>{
        const choice=event.target.closest('[data-theme-choice]')?.dataset.themeChoice;
        if(!Object.hasOwn(labels,choice))return;
        preference=choice;
        try{localStorage.setItem(key,preference);}catch{}
        apply();close(true);
      });
      document.addEventListener('keydown',event=>{
        if(event.key==='Escape'&&!options.hidden){event.preventDefault();close(true);}
      });
      document.addEventListener('pointerdown',event=>{
        if(!options.hidden&&!options.contains(event.target)&&!toggle.contains(event.target))close();
      });
      document.addEventListener('focusin',event=>{
        if(!options.hidden&&!options.contains(event.target)&&!toggle.contains(event.target))close();
      });
    }
    apply();
  },{once:true});
  document.addEventListener('visibilitychange',apply);
  window.addEventListener('pageshow',apply);
  window.addEventListener('focus',apply);
  window.addEventListener('storage',event=>{if(event.key===key||event.key===null){preference=read();apply();}});
})();
