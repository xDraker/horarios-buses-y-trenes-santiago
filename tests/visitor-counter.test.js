const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const {test} = require('node:test');
const source = fs.readFileSync(require('node:path').join(__dirname, '../visitor-counter.js'), 'utf8');
const production = 'https://horariosbustrenmetrostgo.runs-on.dev';
function fixture({site = 'fixture', origin = production, pathname = '/', deny = false, dnt = false, framed = false, prerender = false, fail = false, todayMissing = false, totalMissing = false, totalCount = "1,230", todayCount = "15"} = {}) {
  const reads = [];
  const panel = {hidden: true, dataset: {goatcounterSite: site}};
  const nodes = {visitorStats: panel, visitorTotal: {textContent:"Cargando…",dataset:{visitorState:"loading"}}, visitorToday: {textContent:"Cargando…",dataset:{visitorState:"loading"}}};
  const location = {origin, pathname, search: '?paradero=EXAMPLE', hash: '#arrival'};
  const document = {prerendering: prerender, getElementById: id => nodes[id]};
  const window = {self:1, top:framed?2:1};
  const context = vm.createContext({
    document, location, navigator: {globalPrivacyControl: deny, doNotTrack:dnt?'1':'0'},
    window, URLSearchParams,
    Date: class extends Date { constructor() {super('2026-12-19T01:00:00Z');} },
    fetch: async (url, options) => {
      reads.push({url, options});
      if (fail) throw Error('unavailable');
      const start = new URL(url).searchParams.get('start');
      if ((todayMissing && start === '2026-12-19') || (totalMissing && start === '2026-12-18')) return {ok:false, status:404, json:async () => ({count:'0'})};
      return {ok:true, json:async () => ({count:start === '2026-12-19'?todayCount:totalCount, count_unique:'999'})};
    },
  });
  return {run: () => vm.runInContext(source, context), location, panel, nodes, reads};
}
const settle = () => new Promise(resolve => setImmediate(resolve));
test('inactivo, preview, otras páginas, iframe y privacidad no contactan GoatCounter', () => {
  for (const option of [{site:''}, {site:'fake.test'}, {origin:'https://preview.onrender.com'}, {origin:'http://horariosbustrenmetrostgo.runs-on.dev'}, {pathname:'/aviso-legal.html'}, {deny:true}, {dnt:true}, {framed:true}, {prerender:true}]) {
    const f=fixture(option);f.run();
    assert.equal(f.reads.length,0);
    assert.equal(f.panel.hidden,true);
  }
});
test('un registro por documento, solo ruta exclusiva, rango total explícito y hoy UTC',async()=>{
  for(const pathname of ['/','/index.html']){
    const f=fixture({pathname});f.run();f.location.hash='#otro';f.run();
    assert.equal(f.reads.length,3);
    const [pixel,total,today]=f.reads;
    assert.equal(new URL(pixel.url).pathname,'/count');
    assert.deepEqual([...new URL(pixel.url).searchParams],[['p','/horarios-santiago/inicio']]);
    assert.equal(pixel.options.mode,'no-cors');
    const endpoint = 'https://fixture.goatcounter.com/counter/%2Fhorarios-santiago%2Finicio.json';
    assert.equal(total.url,endpoint+'?start=2026-12-18');
    assert.equal(today.url,endpoint+'?start=2026-12-19');
    assert.ok(f.reads.every(x=>x.options.credentials==='omit'&&x.options.referrerPolicy==='no-referrer'));
    await settle();
    assert.equal(f.panel.hidden,false);
    assert.equal(f.nodes.visitorTotal.textContent,'1,230');
    assert.equal(f.nodes.visitorToday.textContent,'15');
  }
});
test('la caída del proveedor no muestra conteos ni rompe la página',async()=>{
  const f=fixture({fail:true});f.run();await settle();assert.equal(f.panel.hidden,true);
});

test('un 404 de hoy no oculta el total ni se muestra como cero',async()=>{
  const f=fixture({todayMissing:true});
  f.run(); await settle();
  assert.equal(f.panel.hidden,false);
  assert.equal(f.nodes.visitorTotal.textContent,'1,230');
  assert.equal(f.nodes.visitorToday.textContent,'Sin datos');
  assert.equal(f.nodes.visitorToday.dataset.visitorState,'unavailable');
  assert.equal(f.nodes.visitorTotal.dataset.visitorState,'available');
});

test('si falta el total, la cifra diaria válida sigue visible',async()=>{
  const f=fixture({totalMissing:true});f.run();await settle();
  assert.equal(f.panel.hidden,false);
  assert.equal(f.nodes.visitorTotal.textContent,'Sin datos');
  assert.equal(f.nodes.visitorToday.textContent,'15');
});
test('cero válido no se confunde con ausencia y se preservan los formatos agrupados',async()=>{
  for(const [totalCount,todayCount] of [[0,'0'],['1.230','12 345'],['1,234,567','1\u202f234']]){
    const f=fixture({totalCount,todayCount});f.run();await settle();
    assert.equal(f.panel.hidden,false);
    assert.equal(f.nodes.visitorTotal.textContent,String(totalCount));
    assert.equal(f.nodes.visitorToday.textContent,String(todayCount));
    assert.equal(f.nodes.visitorToday.dataset.visitorState,'available');
  }
});
test('respuestas inválidas no simulan cifras y no ocultan la otra métrica',async()=>{
  for(const todayCount of [-1,1.5,null,'','NaN','1..2','1,2','0,','9,999.012',{}]){
    const f=fixture({todayCount});f.run();await settle();
    assert.equal(f.panel.hidden,false);
    assert.equal(f.nodes.visitorTotal.textContent,'1,230');
    assert.equal(f.nodes.visitorToday.textContent,'Sin datos');
  }
  const f=fixture({totalCount:null,todayCount:null});f.run();await settle();
  assert.equal(f.panel.hidden,true);
});

test('un elemento opcional ausente no genera un error ni impide la otra lectura',async()=>{
  const f=fixture();delete f.nodes.visitorTotal;f.run();await settle();
  assert.equal(f.panel.hidden,false);
  assert.equal(f.nodes.visitorToday.textContent,'15');
});
