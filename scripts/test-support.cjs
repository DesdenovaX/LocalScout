const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
function fragment(file, name) {
  const source = ts.createSourceFile(file, fs.readFileSync(file,'utf8'), ts.ScriptTarget.Latest, true);
  const node = source.statements.find(n => n.name?.text === name || n.declarationList?.declarations.some(d => d.name?.text === name));
  if (!node) throw new Error(`Missing declaration: ${name}`);
  return node.getText(source).replace(/^export /, '');
}
function evaluate(source, globals = {}) {
  const context = { exports: {}, TextEncoder, TextDecoder, Uint8Array, setTimeout, clearTimeout, ...globals };
  vm.runInNewContext(ts.transpileModule(source, {compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText, context);
  return context.exports;
}
function functions(file, names, globals = {}) {
  return evaluate(names.map(name=>fragment(file,name)).join('\n') + '\n' + names.map(name=>`exports.${name}=${name};`).join('\n'),globals);
}
const deferred = () => { let resolve, reject; const promise=new Promise((a,b)=>{resolve=a;reject=b;}); return {promise,resolve,reject}; };
const tick = async () => { for(let i=0;i<20;i++) await Promise.resolve(); };
module.exports={fragment,evaluate,functions,deferred,tick};
