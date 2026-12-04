const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = name => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');
const css = read('styles.css').replace(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'/g, '""');
assert(!/\\n/.test(css), 'styles.css contiene saltos escapados fuera de cadenas');
assert.equal((css.match(/\{/g)||[]).length,(css.match(/\}/g)||[]).length,'Llaves CSS desequilibradas');
assert(!/\\n/.test(read('index.html')), 'index.html contiene saltos escapados');
for(const name of ['app.js','service-worker.js']){
  read(name).split('\n').forEach((line,index)=>{
    if(/^\s*\/\//.test(line))assert(!/\\n/.test(line),name+':'+(index+1)+' contiene saltos escapados en comentario');
  });
}
console.log('source-hygiene: OK');
