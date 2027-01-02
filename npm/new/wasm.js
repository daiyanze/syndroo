// `npx syndroo wasm src/mind.ts` compiles a file with heavy sums into src/mind.wasm.ts, a text that the game is bundled with. With
// `--check` it writes nothing and only says whether that text still belongs to the file. The language stays TypeScript, as far as
// AssemblyScript understands it: see the page "Heavy sums" of the docs.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';

const LIB = /(['"])(?:syndroo|@syndroo\/engine)\/wasm\1/;
/** The text for a file. `flat` is the file that stands in for syndroo/wasm there. */
export function compiled(file, flat) {
  let asc = '';
  for (let d = resolve('.'); !asc; d = dirname(d)) {
    const f = join(d, 'node_modules/assemblyscript/bin/asc.js');
    if (existsSync(f)) asc = f; else if (d === dirname(d)) throw new Error('AssemblyScript is missing. Install it in your game: npm install --save-dev assemblyscript');
  }
  const from = dirname(resolve(file)), at = mkdtempSync(join(tmpdir(), 'syndroo-wasm-')), seen = new Set();
  const take = (path) => {
    const name = relative(from, path);
    if (seen.has(path)) return;
    seen.add(path);
    if (name.startsWith('..')) throw new Error(`${name} lies outside the folder of ${file}. What is compiled has to be in there.`);
    const text = readFileSync(path, 'utf8').replace(/^import\s*\{([^}]*)\}\s*from\s*(['"][^'"]+['"])/gm, (all, names, where) => {
      if (LIB.test(where)) return `import {${names.split(',').filter((n) => n.trim() && n.trim() !== 'memory').join(',')}} from '${`${'../'.repeat(name.split(/[\\/]/).length - 1) || './'}flat.syndroo`}'`;
      const to = where.slice(1, -1);
      if (!to.startsWith('.')) throw new Error(`${name} imports ${to}. What is compiled can only import syndroo/wasm and files next to it.`);
      take(resolve(dirname(path), to.endsWith('.ts') ? to : `${to}.ts`));
      return all;
    });
    mkdirSync(dirname(join(at, name)), { recursive: true });
    writeFileSync(join(at, name), text);
  };
  try {
    take(resolve(file));
    writeFileSync(join(at, 'flat.syndroo.ts'), readFileSync(flat, 'utf8'));
    try {
      execFileSync(process.execPath, [asc, relative(from, resolve(file)), '-O3', '--runtime', 'stub', '--noAssert', '--use', 'abort=', '-o', 'out.wasm'], { cwd: at, encoding: 'utf8', stdio: 'pipe' });
    } catch (e) { throw new Error(`${file} could not be compiled.\n${e.stderr}${e.stdout}`); }
    return `// Made from ${relative(from, resolve(file))} by \`npx syndroo wasm\`. Do not change it by hand.\nexport const WASM = '${readFileSync(join(at, 'out.wasm')).toString('base64')}';\n`;
  } finally { rmSync(at, { recursive: true, force: true }); }
}
/** The command. True if all went well. */
export function wasm(files, check, flat) {
  let ok = true;
  for (const file of files) {
    const to = file.replace(/\.ts$/, '.wasm.ts');
    if (!file.endsWith('.ts') || file.endsWith('.wasm.ts') || !existsSync(file)) { console.error(`There is no TypeScript file ${file}.`); ok = false; continue; }
    try {
      const text = compiled(file, flat), same = existsSync(to) && readFileSync(to, 'utf8').replaceAll('\r\n', '\n') === text;
      if (check && !same) { ok = false; console.error(`${to} is not what ${file} makes. Run: npx syndroo wasm ${file}`); continue; }
      if (!same) writeFileSync(to, text);
      console.log(`${to}  ${((text.length * 3) / 4 / 1024).toFixed(1)} KB${same ? ', as it was' : ''}`);
    } catch (e) { ok = false; console.error(e.message); }
  }
  return ok;
}
