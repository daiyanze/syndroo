// The docs as plain Markdown, for AI assistants: docs/build.mjs puts them on the site, next to every page
// and in llms.txt, and npm/build.mjs into the package, as a skill. All of it comes from docs/zh, docs/en,
// docs/demos and the comments in src/, so there is nothing to keep up to date by hand but docs/skill.md.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
const root = join(here, '..');
const read = (...p) => readFileSync(join(here, ...p), 'utf8');
export const REPO = 'https://github.com/daiyanze/syndroo';
export const SITE = 'https://syndroo.com';

/** The menu: every page under the heading it belongs to. A new page only has to be named here. */
export const GROUPS = [
  { zh: '开始', en: 'Begin', pages: ['index', 'start', 'rules'] },
  { zh: '通用部分', en: 'For every game', pages: ['shell', 'choice', 'shortcuts', 'pager', 'touch', 'settings', 'controls', 'guide', 'hud', 'sense', 'sound', 'assets', 'save', 'mods', 'wasm', 'draw'] },
  { zh: '世界', en: 'Worlds', pages: ['collide', 'ball', 'grid', 'bots', 'solid', 'page'] },
  { zh: '一起玩', en: 'Together', pages: ['lan', 'nearby', 'teams', 'server', 'remote'] },
  { zh: '查阅', en: 'Look up', pages: ['api', 'help'] },
];
export const PAGES = GROUPS.flatMap((g) => g.pages);

/** The files of an example, with its words in one language. */
export const demoFiles = (name, lang) => readdirSync(join(here, 'demos')).filter((f) => f.startsWith(`${name}.`)).sort().reverse()
  .map((f) => [f, read('demos', f).replace(/\{\{([^|}]*)\|([^}]*)\}\}/g, lang === 'en' ? '$1' : '$2').trim()]);

let found;
/** Every part with its comments, straight from the source, so that it is never out of date. */
export function api() {
  if (found) return found;
  const dir = mkdtempSync(join(tmpdir(), 'api-'));
  execFileSync(join(root, 'node_modules/.bin/tsc'), ['--noEmit', 'false', '--declaration', '--emitDeclarationOnly', '--stripInternal', '--rootDir', root, '--outDir', dir], { cwd: root });
  const names = (file) => {
    const text = readFileSync(join(root, 'src', file), 'utf8'), from = new Map();
    for (const [, list, f] of text.matchAll(/export (?:type )?\{([^}]+)\} from '\.\/(\w+)'/g)) from.set(f, [...(from.get(f) ?? []), ...list.split(',').map((s) => s.trim())]);
    return from;
  };
  found = [['syndroo', 'index.ts', ''], ['syndroo/solid', 'solid/index.ts', 'solid/'], ['syndroo/solid/webgpu', 'solid/webgpu.ts', 'solid/'], ['syndroo/lan', 'lan/index.ts', 'lan/'], ['syndroo/server', 'lan/serve.ts', 'lan/'], ['syndroo/mods', 'mods/index.ts', 'mods/'], ['syndroo/wasm', 'wasm/index.ts', 'wasm/']].map(([title, index, sub]) => {
    const parts = [];
    for (const [f, list] of names(index)) {
      const text = readFileSync(join(dir, 'src', sub, `${f}.d.ts`), 'utf8');
      for (const name of list) {
        const m = new RegExp(`((?:^/\\*\\*(?:(?!\\*/)[\\s\\S])*\\*/\\n)?)^export (?:declare )?(?:class|function|const|interface|type) ${name}\\b[\\s\\S]*?(?=\\n(?:export|/\\*\\*|declare|interface|type|import)|$(?![\\s\\S]))`, 'm').exec(text);
        if (!m) throw new Error(`no declaration of ${name} in ${f}`);
        const code = m[0].slice(m[1].length).replace(/(?:^ +\/\*\*(?:(?!\*\/)[\s\S])*\*\/\n)?^ +private [^\n]*(?:\{[\s\S]*?^ {4}\})?[^\n]*\n/gm, '').replace(/export (declare )?/, '').replace(/^( +)/gm, (s) => ' '.repeat(s.length / 2 | 0) + (s.length % 2 ? ' ' : '')).trim();
        const about = m[1].replace(/^\/\*\*|\*\/\s*$/g, '').replace(/^\s*\* ?/gm, '').trim();
        parts.push({ name, about, code, file: `src/${sub}${f}.ts` });
      }
    }
    return { title, parts };
  });
  rmSync(dir, { recursive: true });
  return found;
}

/** An entrance of the package gets an API file of its own, so that nobody reads all of it for one name. */
const apiFile = (title) => `${title.replace('syndroo', 'api').replaceAll('/', '-')}.md`;

/** Every file of one language: its name, title, what it is about, its headings and its text. */
export function markdown(lang) {
  const files = [];
  for (const page of PAGES) {
    let text = read(lang, `${page}.md`)
      .replace(/^<!-- given:[\s\S]*?-->\n/gm, '')
      // Buttons, and the words about them, are for a browser.
      .replace(/^<p class="try">.*\n\n.*\n\n/gm, '');
    const demos = [];
    text = text.replace(/^::demo (\S+)(?: open)? (.*)$/gm, (_, name, caption) => {
      demos.push(`### ${name}\n\n${caption}\n\n${demoFiles(name, lang).map(([f, code]) => `\`${f}\`:\n\n\`\`\`${f.split('.')[1]}\n${code}\n\`\`\``).join('\n\n')}`);
      return lang === 'en' ? `Example \`${name}\`, source at the end of this page: ${caption}` : `例子 \`${name}\`，源码在本页末尾：${caption}`;
    });
    if (demos.length) text = `${text.trim()}\n\n## ${lang === 'en' ? 'Source of the examples' : '例子的源码'}\n\n${demos.join('\n\n')}\n`;
    const parts = [];
    if (/^::api$/m.test(text)) {
      for (const { title, parts: list } of api()) parts.push({ file: apiFile(title), title: `API: ${title}`, about: '', heads: list.map((p) => p.name), text: `# API: ${title}\n\n${list.map((p) => `## ${p.name}\n\n${p.about ? `${p.about}\n\n` : ''}\`\`\`ts\n${p.code}\n\`\`\``).join('\n\n')}\n` });
      // The page itself only lists names, and the first entrance has its file name.
      files.push(...parts);
      continue;
    }
    if (/^::/m.test(text)) throw new Error(`${lang}/${page}: something was not filled in`);
    // Headings, but not the lines of a script that begin with #.
    const plain = text.replace(/^```[\s\S]*?^```/gm, '');
    const first = plain.slice(plain.indexOf('\n')).trim().split('\n\n')[0];
    const about = /^(#|::|Example `|例子 `|\||- )/.test(first) ? '' : lang === 'en' ? /^.*?[.:](?= |$)/s.exec(first)[0].replace(/:$/, '.') : first;
    files.push({ file: `${page}.md`, title: /^# (.*)/.exec(text)[1], about: about.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1'), heads: [...plain.matchAll(/^## (.*)/gm)].map((m) => m[1]).filter((h) => !demos.length || !/^(Source of the examples|例子的源码)$/.test(h)), text });
  }
  return files;
}

const line = (f, at) => `- [${f.title}](${at}${f.file}): ${[f.about, f.heads.length ? `${f.file.startsWith('api') ? 'Has' : 'Sections:'} ${f.heads.join(', ')}.` : ''].filter(Boolean).join(' ')}`;

/** What goes to the site: each page as Markdown, llms.txt that lists them, and all of the English ones in one file. */
export function site() {
  const en = markdown('en'), zh = markdown('zh'), about = read('skill.md').split('\n---\n')[1];
  const files = [...en.map((f) => [`en/${f.file}`, f.text]), ...zh.map((f) => [`zh/${f.file}`, f.text])];
  files.push(['llms.txt', `# Syndroo

> A small web game engine in TypeScript: 2D, 3D with WebGL or WebGPU, sound, input, web pages as maps, and LAN play. \`npm install syndroo\`, MIT licence, runs in the browser.

${about.replace(/^# .*\n/m, '').replace(/^::files$/m, `Everything below in one file: ${SITE}/llms-full.txt`).trim()}

## Docs

${en.map((f) => line(f, `${SITE}/en/`)).join('\n')}

## Optional

${zh.filter((f) => !f.file.startsWith('api')).map((f) => `- [${f.title}](${SITE}/zh/${f.file})`).join('\n')}
- [What changed in each version](${REPO}/releases)
`]);
  files.push(['llms-full.txt', en.map((f) => `<!-- ${SITE}/en/${f.file} -->\n\n${f.text.trim()}\n`).join('\n')]);
  return files;
}

/** What goes into the package: one skill, https://agentskills.io, with the English pages as its references. */
export function skill(version) {
  const en = markdown('en');
  return [
    ['SKILL.md', read('skill.md').replace('{{version}}', version).replace(/^::files$/m, `The files, all of version ${version}:\n\n${en.map((f) => line(f, 'references/')).join('\n')}`)],
    ...en.map((f) => [`references/${f.file}`, f.text]),
  ];
}
