// Formatting and calendar arithmetic shared by the Santiago schedules.
globalThis.TransitClock = (() => {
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
  const SANTIAGO_TZ='America/Santiago';
  const santiagoFormatter=new Intl.DateTimeFormat('en-CA',{timeZone:SANTIAGO_TZ,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
  // Fecha y hora actuales en Santiago, sin depender de la zona horaria del dispositivo.
  function santiagoNow(now=new Date()){
    const p=Object.fromEntries(santiagoFormatter.formatToParts(now).map(x=>[x.type,x.value]));
    return {date:p.year+'-'+p.month+'-'+p.day,seconds:Number(p.hour)*3600+Number(p.minute)*60+Number(p.second)};
  }
  function dateISO(){return santiagoNow().date;}
  function shiftDate(dateValue,days){
    const d=new Date(dateValue+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+days);
    return d.toISOString().slice(0,10);
  }
  return Object.freeze({formatTime,parseTime,SANTIAGO_TZ,santiagoNow,dateISO,shiftDate});
})();
