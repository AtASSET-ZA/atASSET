// Exercise the same TypeScript renderers in node:test and the browser label checks.
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

module.exports = function load(file, mocks = {}) {
  const filename = path.resolve(file);
  const { outputText } = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020,
      jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true,
    },
  });
  function resolve(name) {
    if (Object.hasOwn(mocks, name)) return mocks[name];
    if (name.startsWith('.')) return load(path.resolve(path.dirname(filename), name + '.ts'), mocks);
    return require(name);
  }
  const fixture = { exports: {} };
  new Function('require', 'exports', 'module', outputText)(resolve, fixture.exports, fixture);
  return fixture.exports;
};
