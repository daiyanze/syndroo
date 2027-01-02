#!/usr/bin/env node
// `npx syndroo@latest new my-game` makes a folder with a small game in it that runs at once.
// `npx syndroo wasm src/mind.ts` compiles heavy sums of a game, see wasm.js.
// It is plain JavaScript that needs nothing installed: npm runs this very file.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { wasm } from './wasm.js';

// In the package this is bin/, in the repository npm/new/, where `bunx syndroo` of a game that has the engine from GitHub finds it.
const here = dirname(fileURLToPath(import.meta.url)), packed = existsSync(join(here, '../package.json')), root = join(here, packed ? '..' : '../..');
const { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));

const HELP = `syndroo ${version}

  npx syndroo@latest new my-game     make a game in the folder my-game

  --lang en|zh     the language of the game, otherwise that of your system
  --no-install     only write the files

  npx syndroo wasm src/mind.ts       compile heavy sums into src/mind.wasm.ts

  --check          write nothing, and fail if src/mind.wasm.ts is out of date

https://syndroo.com
`;
const stop = (why) => { console.error(`${why}\n\n${HELP}`); process.exit(1); };

let args;
try {
  args = parseArgs({ allowPositionals: true, options: { lang: { type: 'string' }, 'no-install': { type: 'boolean' }, check: { type: 'boolean' }, help: { type: 'boolean', short: 'h' }, version: { type: 'boolean', short: 'v' } } });
} catch (e) { stop(e.message); }
const { values, positionals: [command, folder, ...rest] } = args;

if (values.version) { console.log(version); process.exit(); }
if (values.help || !command) { console.log(HELP); process.exit(); }
if (command === 'wasm') {
  if (!folder) stop('Which file?');
  process.exit(wasm([folder, ...rest], !!values.check, join(here, packed ? 'flat.ts' : '../flat.ts')) ? 0 : 1);
}
if (command !== 'new') stop(`There is no command "${command}".`);
if (!folder || rest.length) stop(folder ? 'One folder, please. A name with spaces goes in quotes.' : 'How shall the folder be called?');
if (values.lang && !['en', 'zh'].includes(values.lang)) stop('--lang is en or zh.');
const zh = (values.lang ?? Intl.DateTimeFormat().resolvedOptions().locale).startsWith('zh');
const say = (en, cn) => (zh ? cn : en);

// Nothing that is there already is ever touched. A new repository is as good as empty.
const to = resolve(folder);
const has = existsSync(to) ? (() => { try { return readdirSync(to).filter((f) => f !== '.git' && f !== '.DS_Store'); } catch { return [folder]; } })() : [];
if (has.length) { console.error(say(`${to} is not empty. Choose another name.`, `${to} 里已经有东西了，请换一个名字。`)); process.exit(1); }

// Whoever came with pnpm, yarn or bun goes on with it.
const pm = /^(pnpm|yarn|bun)\//.exec(process.env.npm_config_user_agent ?? '')?.[1] ?? 'npm';

const title = basename(to);
/** What npm takes for a name. */
const name = title.toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '') || 'my-game';
const html = (s) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const from = join(here, packed ? '../template' : 'template');
const copy = (dir) => {
  mkdirSync(join(to, dir), { recursive: true });
  for (const f of readdirSync(join(from, dir), { withFileTypes: true })) {
    const path = join(dir, f.name);
    if (f.isDirectory()) { copy(path); continue; }
    const text = readFileSync(join(from, path), 'utf8')
      .replace(/\{\{([^|}]*)\|([^}]*)\}\}/g, zh ? '$2' : '$1')
      .replaceAll('__NAME__', name).replaceAll('__PM__', pm).replaceAll('__TITLE__', () => (f.name.endsWith('.html') ? html(title) : title));
    // npm leaves out a file called .gitignore, so it goes without the dot.
    writeFileSync(join(to, dir, f.name === 'gitignore' ? '.gitignore' : f.name), text);
  }
};
copy('');

let ready = false;
if (!values['no-install']) {
  console.log(say(`Installing with ${pm}…`, `正在用 ${pm} 安装…`));
  // On Windows these are scripts, which only a shell can start. Nothing of the user's is in the line.
  ready = spawnSync(`${pm} install`, { cwd: to, stdio: 'inherit', shell: true }).status === 0;
  if (!ready) console.error(say('\nThe files are there, but installing did not work. Try it again in the folder.', '\n文件已经写好，但没装成功。请到文件夹里再装一次。'));
}
const where = relative(process.cwd(), to);
const lines = [...(where ? [`cd ${/[^\w./\\-]/.test(where) ? `"${where}"` : where}`] : []), ...(ready ? [] : [`${pm} install`]), `${pm} run dev`];
console.log(`\n${say('Your game is ready. Play it:', '游戏建好了。这样打开：')}\n\n${lines.map((l) => `  ${l}`).join('\n')}\n\n${say('Then change src/rules.ts and src/main.ts. Docs: https://syndroo.com/en/', '然后改 src/rules.ts 和 src/main.ts。文档：https://syndroo.com/zh/')}`);
if (!ready && !values['no-install']) process.exit(1);
