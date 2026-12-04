// Vercel "api" service: rewrite ESM-only packages that CommonJS code require()s into CommonJS.
// Vercel's Node runtime does not load ES modules through require() (Node's require(esm)), and @fastify/static
// does `require('content-disposition')`, which is ESM-only since v3. These packages are single files with only
// `export function` declarations, so the rewrite is a plain text change, checked below.
// Usage: node vercel-esm-to-cjs.cjs <node_modules dir>
const fs = require('fs');
const path = require('path');

const PACKAGES = { 'content-disposition': 'dist/index.js' };
const root = process.argv[2];

for (const [name, file] of Object.entries(PACKAGES)) {
  const dir = path.join(root, name);
  const pkgPath = path.join(dir, 'package.json');
  if (!fs.existsSync(pkgPath)) continue;
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
  if (pkg.type !== 'module') continue;

  const filePath = path.join(dir, file);
  let src = fs.readFileSync(filePath, 'utf8');
  if (/^\s*(import\s|export\s+(default|\{|\*|const|let|var|class))/m.test(src)) {
    throw new Error(`${name}: unexpected module syntax in ${file}; convert it by hand`);
  }
  const names = [];
  src = src.replace(/^export function (\w+)/gm, (_, fn) => {
    names.push(fn);
    return `function ${fn}`;
  });
  if (names.length === 0) throw new Error(`${name}: no exports found in ${file}`);
  src = src.replace(/^\/\/# sourceMappingURL=.*$/m, '');
  src += `\nmodule.exports = { ${names.join(', ')} };\n`;
  fs.writeFileSync(filePath, src);

  pkg.type = 'commonjs';
  fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2));
  console.log(`vercel-esm-to-cjs: ${name}@${pkg.version} -> CommonJS (${names.join(', ')})`);
}
