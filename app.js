const select=document.getElementById('sheetSelect');
const title=document.getElementById('sheetTitle');
const wrap=document.getElementById('tableWrap');
const search=document.getElementById('searchInput');
const count=document.getElementById('resultCount');
let dataset=null;
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function renderSheet(index){
  const sheet=dataset.sheets[index];
  title.textContent=sheet.name;
  search.value='';
  let html='<table class="excel"><tbody>';
  sheet.rows.forEach((row,ri)=>{
    html+='<tr data-row="'+ri+'">';
    row.forEach((cell,ci)=>{
      const st=cell.s||{}, css=[];
      if(st.bg)css.push('background:'+st.bg);
      if(st.color)css.push('color:'+st.color);
      if(st.fontSize)css.push('font-size:'+st.fontSize+'pt');
      if(st.align)css.push('text-align:'+st.align);
      if(st.valign)css.push('vertical-align:'+st.valign);
      if(sheet.widths){
        const letter=colLetter(ci+1), w=sheet.widths[letter];
        if(w)css.push('min-width:'+Math.max(45,Math.round(w*7))+'px');
      }
      const classes=[st.bold?'bold':'',st.italic?'italic':'',st.wrap?'wrap':''].filter(Boolean).join(' ');
      html+='<td class="'+classes+'" style="'+css.join(';')+'">'+esc(cell.v)+'</td>';
    });
    html+='</tr>';
  });
  html+='</tbody></table>';
  wrap.innerHTML=html;
  applySearch();
}
function colLetter(n){let s='';while(n){let r=(n-1)%26;s=String.fromCharCode(65+r)+s;n=Math.floor((n-1)/26)}return s}
function applySearch(){
  const q=search.value.trim().toLocaleLowerCase('es');
  const rows=[...wrap.querySelectorAll('tbody tr')];
  let shown=0;
  rows.forEach(row=>{
    const match=!q||row.textContent.toLocaleLowerCase('es').includes(q);
    row.hidden=!match;if(match)shown++;
  });
  count.textContent=q?shown+' de '+rows.length+' filas':'';
}
fetch('data.json').then(r=>{if(!r.ok)throw new Error('No se pudo cargar data.json');return r.json()}).then(data=>{
  dataset=data;
  dataset.sheets.forEach((s,i)=>{const o=document.createElement('option');o.value=i;o.textContent=s.name;select.appendChild(o)});
  renderSheet(0);
}).catch(err=>{wrap.innerHTML='<div class="loading">No fue posible cargar los datos. '+esc(err.message)+'</div>'});
select.addEventListener('change',()=>renderSheet(Number(select.value)));
search.addEventListener('input',applySearch);
document.getElementById('clearSearch').addEventListener('click',()=>{search.value='';applySearch();search.focus()});
