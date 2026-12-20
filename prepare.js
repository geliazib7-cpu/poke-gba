// Descarga EmulatorJS y el núcleo mGBA desde npm y los deja en la carpeta emu/ (se ejecuta solo antes de compilar)
const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const V = '4.2.3';
const root = __dirname;
const out = path.join(root, 'emu');
const linkOut = path.join(root, 'link');
if (fs.existsSync(path.join(out, 'cores', 'mgba-wasm.data')) && fs.existsSync(path.join(linkOut, 'mgba.wasm')) && !process.argv.includes('--force')) { console.log('emu/ ya está listo'); process.exit(0); }
const tmp = path.join(root, '.tmp');
fs.rmSync(tmp, { recursive: true, force: true }); fs.mkdirSync(tmp, { recursive: true });
fs.rmSync(out, { recursive: true, force: true });
const get = (pkg, name) => {
  execSync(`npm pack ${pkg}@${V} --silent`, { cwd: tmp, stdio: 'inherit' });
  const tgz = fs.readdirSync(tmp).find((f) => f.endsWith('.tgz') && f.includes(name));
  const dir = path.join(tmp, name + '-x'); fs.mkdirSync(dir, { recursive: true });
  execSync(`tar -xzf "${path.join(tmp, tgz)}" -C "${dir}"`, { stdio: 'inherit' });
  return path.join(dir, 'package');
};
const fe = get('@emulatorjs/emulatorjs', 'emulatorjs-emulatorjs');
const core = get('@emulatorjs/core-mgba', 'core-mgba');
fs.cpSync(path.join(fe, 'data'), out, { recursive: true });
fs.mkdirSync(path.join(out, 'cores'), { recursive: true });
for (const f of ['mgba-wasm.data', 'mgba-legacy-wasm.data']) fs.copyFileSync(path.join(core, f), path.join(out, 'cores', f));
// Modo cable (intercambio): mGBA para web con cable virtual local
execSync('npm pack @thenick775/mgba-wasm@2.7.1 --silent', { cwd: tmp, stdio: 'inherit' });
const lt = fs.readdirSync(tmp).find((f) => f.includes('mgba-wasm'));
const ld = path.join(tmp, 'link-x'); fs.mkdirSync(ld, { recursive: true });
execSync(`tar -xzf "${path.join(tmp, lt)}" -C "${ld}"`, { stdio: 'inherit' });
fs.rmSync(linkOut, { recursive: true, force: true }); fs.mkdirSync(linkOut, { recursive: true });
for (const f of ['mgba.js', 'mgba.wasm', 'mgba.data', 'mgba.wrapper.js']) fs.copyFileSync(path.join(ld, 'package', 'dist', f), path.join(linkOut, f));
fs.rmSync(tmp, { recursive: true, force: true });
console.log('emu/ y link/ listos');
