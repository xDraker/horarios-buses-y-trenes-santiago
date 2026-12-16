const assert=require('node:assert/strict');
const fs=require('node:fs');
const source=fs.readFileSync(require('node:path').join(__dirname,'../app.js'),'utf8');
const cancellation=source.slice(source.indexOf('let busArrivalSequence'),source.indexOf('function showRedWait'));
const elements={arrivalStatus:{removeAttribute:(name)=>assert.equal(name,'aria-busy'),querySelector:()=>null}};
const helper=new Function('$',cancellation+`
return {set(controller){pendingBusArrival={controller,stop:'AB1'};}, cancelPendingBusArrival, get(){return [busArrivalSequence,pendingBusArrival];}};
`)(id=>elements[id]);
const controller=new AbortController();
helper.set(controller);helper.cancelPendingBusArrival();
assert.equal(controller.signal.aborted,true);
assert.deepEqual(helper.get(),[1,null]);
helper.cancelPendingBusArrival();assert.deepEqual(helper.get(),[1,null]);
