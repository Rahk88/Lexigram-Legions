// Loads the pure rules (word list + core) into a fresh sandbox, from the built page if present.
const fs = require('fs'); const vm = require('vm'); const path = require('path');
const root = path.join(__dirname, '..');
function source() {
  if (process.env.WF_SRC || !fs.existsSync(path.join(root, 'word-forge-2.html'))) return fs.readFileSync(path.join(root, 'src', 'enable.js'), 'utf8') + '\n' + fs.readFileSync(path.join(root, 'src', 'words.js'), 'utf8') + '\n' + fs.readFileSync(path.join(root, 'src', 'core.js'), 'utf8') + '\n' + fs.readFileSync(path.join(root, 'src', 'duel.js'), 'utf8');
  return fs.readFileSync(path.join(root, 'word-forge-2.html'), 'utf8').split('// <core>')[1].split('// </core>')[0];
}
module.exports = function load() {
  const m = { exports: {} };
  vm.runInNewContext(source() + '\n;module.exports = { WF };', { module: m, Math, Object, Array, Infinity, String, Number, Set, Map, JSON, console });
  return m.exports.WF;
};
