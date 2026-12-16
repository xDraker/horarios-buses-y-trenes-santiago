const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const {test} = require('node:test');
const source = fs.readFileSync(require('node:path').join(__dirname, '../visitor-counter.js'), 'utf8');
const production = 'https://horariosbustrenmetrostgo.runs-on.dev';
function fixture({site = 'fixture', origin = production, pathname = '/', deny = false, fail = false} = {}) {
  const views = [], scripts = [], reads = [];
  const panel = {hidden: true, dataset: {goatcounterSite: site}};
  const nodes = {visitorStats: panel, visitorTotal: {}, visitorToday: {}};
  const location = {origin, pathname, search: '?paradero=EXAMPLE', hash: '#arrival'};
  const document = {
    getElementById: id => nodes[id],
    createElement: () => ({dataset: {}, addEventListener(_, fn) { this.load = fn; }}),
    head: {appendChild: node => scripts.push(node)},
  };
  const context = vm.createContext({
    document, location, navigator: {globalPrivacyControl: deny},
    window: {goatcounter: {count: item => views.push(item)}},
    Date: class extends Date { constructor() {super('2026-12-17T01:00:00Z');} },
    fetch: async (url, options) => {
      reads.push({url, options});
      if (fail) throw Error('unavailable');
      return {ok: true, json: async () => ({count: '1,230', count_unique: '999'})};
    },
  });
  return {run: () => vm.runInContext(source, context), location, panel, nodes, views, reads, scripts};
}
const settle = () => new Promise(resolve => setImmediate(resolve));
test('disabled, preview, non-home and privacy opt-out generate no network activity', () => {
  for (const option of [{site:''}, {site:'fake.test'}, {origin:'https://preview.onrender.com'}, {pathname:'/aviso-legal.html'}, {deny:true}]) {
    const f = fixture(option);
    f.run();
    assert.equal(f.scripts.length + f.reads.length + f.views.length, 0);
    assert.equal(f.panel.hidden, true);
  }
});
test('one canonical visit per document, local tabs do not duplicate, Santiago date', async () => {
  const f = fixture();
  f.run();
  f.location.hash = '#otro';
  f.run();
  assert.equal(f.scripts.length, 1);
  f.scripts[0].load();
  f.scripts[0].load();
  assert.equal(f.views.length, 1);
  assert.equal(f.views[0].path, '/');
  assert.equal(f.views[0].referrer, '');
  assert.equal(f.reads.length, 2);
  assert.match(f.reads[1].url, /start=2026-12-16&end=2026-12-16$/);
  assert.equal(f.reads[0].options.credentials, 'omit');
  await settle();
  assert.equal(f.panel.hidden, false);
  assert.equal(f.nodes.visitorTotal.textContent, '1,230');
});
test('provider failure leaves counter hidden without throwing', async () => {
  const f = fixture({fail:true});
  f.run();
  await settle();
  assert.equal(f.panel.hidden, true);
});
