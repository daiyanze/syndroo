// The package for npm: only what belongs in it, and a project that has nothing but the package can load
// it in Node, type-check against it and bundle it. Keeps the package at dist/npm/engine.tgz.
import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

let failures = 0;
const check = (name, ok, extra = '') => { if (!ok) failures++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || extra === '' ? '' : `  ${extra}`}`); };
const run = (cmd, args, cwd) => { try { return [true, execFileSync(cmd, args, { cwd, encoding: 'utf8', stdio: 'pipe' })]; } catch (e) { return [false, `${e.stdout}${e.stderr}`]; } };

const [info] = JSON.parse(execFileSync('npm', ['pack', '--json'], { cwd: 'dist/npm', encoding: 'utf8' }));
const tgz = resolve('dist/npm/engine.tgz');
renameSync(join('dist/npm', info.filename), tgz);

const root = JSON.parse(readFileSync('package.json', 'utf8'));
const names = info.files.map((f) => f.path);
const odd = names.filter((f) => !/^(package\.json|LICENSE|README\.md|dist\/.+\.(js|d\.ts)|skills\/syndroo\/(SKILL|references\/[\w-]+)\.md|bin\/(syndroo\.js|wasm\.js|flat\.ts)|template\/.+)$/.test(f));
const guides = names.filter((f) => f.startsWith('skills/')).length;
const game = names.filter((f) => f.startsWith('template/')).length;
const sources = readdirSync('src', { recursive: true }).filter((f) => f.endsWith('.ts')).length;
check('only the code, its types, the docs, the game to begin with, the licence and a README are in it', !odd.length && game === readdirSync('npm/new/template', { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).length
  && names.length === sources * 2 + guides + game + 6, `${names.length} files, ${odd.join(' ')}`);
check('it has the version of the repository', info.version === root.version && info.name === root.name);

const dir = mkdtempSync(join(tmpdir(), 'syndroo-npm-'));
try {
  const home = join(dir, 'node_modules', root.name);
  mkdirSync(home, { recursive: true });
  execFileSync('tar', ['-xzf', tgz, '-C', home, '--strip-components=1']);
  for (const d of Object.keys(root.dependencies)) {
    mkdirSync(join(dir, 'node_modules', d, '..'), { recursive: true });
    symlinkSync(resolve('node_modules', d), join(dir, 'node_modules', d));
  }
  const pkg = JSON.parse(readFileSync(join(home, 'package.json'), 'utf8'));
  check('every entrance of the repository is there', Object.keys(root.exports).join() === Object.keys(pkg.exports).join()
    && Object.values(pkg.exports).every((e) => existsSync(join(home, e.types)) && existsSync(join(home, e.default))));

  // The limits are those of https://agentskills.io/specification.
  const skill = join(home, 'skills/syndroo'), text = readFileSync(join(skill, 'SKILL.md'), 'utf8');
  const [, name, about] = /^---\nname: (.+)\ndescription: (.+)\n[\s\S]*?\n---\n/.exec(text) ?? [];
  const links = [...text.matchAll(/\]\((references\/[^)]+)\)/g)].map((m) => m[1]);
  check('the skill for AI assistants is one they accept, and it lists every page', name === 'syndroo' && about.length <= 1024 && !about.includes(': ') && text.split('\n').length < 500 && text.includes(`version: "${root.version}"`)
    && !/^::|\{\{/m.test(text) && links.length === guides - 1 && links.every((f) => existsSync(join(skill, f))), `${links.length} links, ${guides} files`);
  const known = readdirSync(join(skill, 'references')).filter((f) => f.startsWith('api')).map((f) => readFileSync(join(skill, 'references', f), 'utf8')).join('\n');
  const missing = Object.values(root.exports).flatMap((f) => [...readFileSync(f, 'utf8').matchAll(/\{([^}]+)\}/g)].flatMap((m) => m[1].split(',').map((s) => s.trim()))).filter((n) => !known.includes(`\n## ${n}\n`));
  check('it knows everything the engine exports', !missing.length, missing.join(' '));

  const all = Object.keys(root.exports).map((k) => root.name + k.slice(1));
  writeFileSync(join(dir, 'package.json'), '{ "type": "module" }');

  // three/webgpu asks for a browser as it loads, so Node leaves that one out.
  writeFileSync(join(dir, 'load.js'), all.filter((m) => !m.endsWith('/webgpu')).map((m) => `if (!Object.keys(await import('${m}')).length) throw new Error('${m} is empty');`).join('\n'));
  const loaded = run('node', ['load.js'], dir);
  check('Node loads it', ...loaded);

  writeFileSync(join(dir, 'game.ts'), `import { Loop } from '${root.name}';
import { Stage } from '${root.name}/solid';
import { openWebGPU } from '${root.name}/solid/webgpu';
import { Room } from '${root.name}/lan';
export const loop: Loop = new Loop((dt: number) => { dt.toFixed(); });
// @ts-expect-error: a clock takes no words, so the types are really there
new Loop('fast');
export const parts = [Stage, openWebGPU, Room];
`);
  for (const [module, moduleResolution] of [['ESNext', 'Bundler'], ['NodeNext', 'NodeNext']]) {
    writeFileSync(join(dir, 'tsconfig.json'), JSON.stringify({ compilerOptions: { target: 'ES2022', module, moduleResolution, lib: ['ES2022', 'DOM', 'DOM.Iterable'], strict: true, noEmit: true, types: [], skipLibCheck: true }, files: ['game.ts'] }));
    check(`its types work with ${moduleResolution}`, ...run(resolve('node_modules/.bin/tsc'), ['-p', dir], dir));
  }

  const size = async (code) => (await build({ stdin: { contents: code, resolveDir: dir }, bundle: true, minify: true, format: 'esm', write: false })).outputFiles[0].contents.length;
  const whole = await size(all.map((m, i) => `export * as m${i} from '${m}';`).join('\n'));
  const small = await size(`import { Loop } from '${root.name}'; new Loop().start();`);
  check('a bundler takes all of it, or only what a game uses', whole > 100_000 && small < 3_000, `${whole} and ${small} bytes`);
} finally { rmSync(dir, { recursive: true, force: true }); }

console.log(`${names.length} files, ${(info.size / 1024).toFixed(0)} KB to download, ${(info.unpackedSize / 1024).toFixed(0)} KB unpacked`);
process.exit(failures ? 1 : 0);
