const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const map = new Map();
const handlers = {};
const origin = 'https://example.org';
let outcome;
let release;
const waitForWrite = new Promise(resolve => { release = resolve; });
const env = {URL, Promise, setTimeout, clearTimeout,
  self:{location:{origin}, registration:{scope:origin+'/app/'},addEventListener:(type, fn)=>{handlers[type]=fn;}},
  fetch: async ()=> {if(outcome instanceof Error)throw outcome;return outcome;},
  caches:{open:async()=>({match:async key=>map.get(key),put:async(key,r)=>{await waitForWrite;map.set(key,r);}})}
};
vm.runInNewContext(fs.readFileSync(require('node:path').join(__dirname, '../service-worker.js'),'utf8'),env);
const response = (body,status=200)=>({body,status,ok:status===200,type:'basic',clone(){return {...this}}});
const read = (path,mode='navigate')=>{
  let reply, background;
  handlers.fetch({request:{method:'GET',mode,url:origin+path},respondWith(p){reply=p;},waitUntil(p){background=p;}});
  return {reply,background};
};
(async()=>{
  outcome=response('home');
  let first=read('/app/index.html?refresh=1');
  assert.equal((await first.reply).body,'home');
  assert.equal(map.size,0);
  release();
  await first.background;
  outcome=response('legal');
  await read('/app/aviso-legal.html').background;
  outcome=new Error('offline');
  assert.equal((await read('/app/').reply).body,'home');
  assert.equal((await read('/app/aviso-legal.html').reply).body,'legal');
  await assert.rejects(read('/app/missing.html').reply,/offline/);
  outcome=response('upstream error',503);
  assert.equal((await read('/app/').reply).body,'home');
  outcome=response('not found',404);
  assert.equal((await read('/app/').reply).status,404);
  console.log('Navigation cache regression passed.');
})().catch(error=>{console.error(error);process.exitCode=1;});
