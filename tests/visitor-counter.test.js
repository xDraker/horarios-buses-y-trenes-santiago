const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const {test} = require('node:test');
const source = fs.readFileSync(require('node:path').join(__dirname, '../visitor-counter.js'), 'utf8');
const production = 'https://horariosbustrenmetrostgo.runs-on.dev';
function fixture({site = 'fixture', origin = production, pathname = '/', deny = false, dnt = false, framed = false, prerender = false, fail = false} = {}) {
  const reads = [];
  const panel = {hidden: true, dataset: {goatcounterSite: site}};
  const nodes = {visitorStats: panel, visitorTotal: {}, visitorToday: {}};
  const location = {origin, pathname, search: '?paradero=EXAMPLE', hash: '#arrival'};
  const document = {prerendering: prerender, getElementById: id => nodes[id]};
  const window = {self:1, top:framed?2:1};
  const context = vm.createContext({
    document, location, navigator: {globalPrivacyControl: deny, doNotTrack:dnt?'1':'0'},
    window, URLSearchParams,
    Date: class extends Date { constructor() {super('2026-12-17T01:00:00Z');} },
    fetch: async (url, options) => {
      reads.push({url, options});
      if (fail) throw Error('unavailable');
      return {ok:true, json:async () => ({count:url.includes('?start')?'15':'1,230', count_unique:'999'})};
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
test('un registro por documento, solo ruta exclusiva, fechas de Santiago',async()=>{
  for(const pathname of ['/','/index.html']){
    const f=fixture({pathname});f.run();f.location.hash='#otro';f.run();
    assert.equal(f.reads.length,3);
    const [pixel,total,today]=f.reads;
    assert.equal(new URL(pixel.url).pathname,'/count');
    assert.deepEqual([...new URL(pixel.url).searchParams],[['p','/horarios-santiago/inicio']]);
    assert.equal(pixel.options.mode,'no-cors');
    assert.equal(total.url,'https://fixture.goatcounter.com/counter/%2Fhorarios-santiago%2Finicio.json');
    assert.equal(today.url,total.url+'?start=2026-12-16&end=2026-12-16');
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
