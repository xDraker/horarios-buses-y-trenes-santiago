const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
assert.match(html,/class="skip-link" href="#inicio"/);
assert.match(html,/<main id="inicio" tabindex="-1">/);
for(const [,id] of html.matchAll(/class="mode-button(?: active)?" data-mode="\w+" aria-controls="(\w+)"/g)){
  assert.ok(html.includes('id="'+id+'"'));
}
const panels=Array.from(html.matchAll(/aria-controls="(\w+Panel)"/g),m=>m[1]);
assert.deepEqual(panels.sort(),["arrivalsPanel","avisosPanel","busPanel","dailyPanel","lastPanel","plannerPanel","poPanel","redtsPanel","sheetsPanel"].sort());
