// The rules of the repository itself, most of them because something once went wrong; AGENTS.md tells what.
// Needs no browser and takes a second.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

let failures = 0;
const check = (name, odd) => { if (odd.length) failures++; console.log(`${odd.length ? 'FAIL' : 'PASS'}  ${name}${odd.length ? `  ${odd.join(' | ')}` : ''}`); };
const read = (f) => readFileSync(f, 'utf8');
/** A file with `//` in front of a line of its own left out, so that it may be read as JSON. */
const json = (f) => JSON.parse(read(f).replace(/^\s*\/\/.*$/gm, ''));
const src = readdirSync('src', { recursive: true }).filter((f) => f.endsWith('.ts')).map((f) => join('src', f));
const pkg = json('package.json');

// ---- tests that nobody runs ----
const tests = readdirSync('test').filter((f) => f.endsWith('.mjs')).map((f) => f.slice(0, -4));
{
  /** No tests of their own. */
  const helpers = ['webkit'];
  const all = Object.values(pkg.scripts).join(' ');
  check('`bun run test` runs every test', tests.filter((t) => !helpers.includes(t) && !all.includes(`bun test/${t}.mjs`)));

  /** What WebKit cannot run, and why. */
  const not = {
    webkit: 'is what brings the others there',
    solid: 'needs WebGPU',
    senses: 'needs made up devices', crowd: 'needs a made up microphone',
    lan: 'no connection comes about', 'lan-page': 'no connection comes about', back: 'no connection comes about', handover: 'no connection comes about', nearby: 'no connection comes about', together: 'no connection comes about', remote: 'no connection comes about',
  };
  const there = /for t in ([\w ]+); do/.exec(read('.github/workflows/browsers.yml'))?.[1].split(' ') ?? [];
  const asks = tests.filter((t) => t !== 'repo' && read(`test/${t}.mjs`).includes('playwright'));
  check('every test with a browser also runs in WebKit, or it is said here why not', [
    ...asks.filter((t) => !there.includes(t) && !not[t]),
    ...there.filter((t) => !tests.includes(t) || not[t]).map((t) => `${t} does not belong there`),
  ]);
}

// ---- src/ ----
{
  /** Voice listens for the end of a press by itself, and Mic is only opened from a button. */
  const own = ['src/lan/voice.ts', 'src/mic.ts'];
  check('whatever makes a sound begins it by way of wake.ts or quiet.ts', src.filter((f) => /new AudioContext/.test(read(f)) && !own.includes(f) && !/from '(\.\.?\/)+(wake|quiet)'/.test(read(f))));
  const only = (what, ...files) => src.filter((f) => what.test(read(f)) && !files.includes(f));
  check('only painter.ts and sea.ts have shaders that WebGPU cannot use', only(/ShaderMaterial|onBeforeCompile/, 'src/solid/painter.ts', 'src/solid/sea.ts'));
  const hot = ['src/math.ts', 'src/ball.ts', 'src/grid.ts', 'src/mind.ts', 'src/pad.ts', 'src/platforms.ts', 'src/steer.ts'];
  check('what runs in every step measures with hyp() of math.ts, not with Math.hypot, which leaves rubbish', hot.filter((f) => /Math\.hypot\(\w/.test(read(f).replace(/^ *\/[/*].*$/gm, ''))));
  check('canvases take their pixels from picture.scale()', only(/devicePixelRatio/, 'src/picture.ts', 'src/settings.ts'));
}

// ---- names that others rely on ----
{
  const odd = [], want = (what, ok) => { if (!ok) odd.push(what); };
  want('package.json is private, so that nobody publishes the sources', pkg.private === true);
  want('the package is called syndroo', pkg.name === 'syndroo');
  want('no script is called npm', !('npm' in pkg.scripts));
  want('publish.yml publishes to npm', existsSync('.github/workflows/publish.yml') && read('.github/workflows/publish.yml').includes('npm publish'));
  const site = json('wrangler.jsonc');
  want('the Workers are syndroo and syndroo-staging', site.name === 'syndroo' && site.env.staging.name === 'syndroo-staging');
  want('the meeting service is browsiegine-meet', json('services/meet/wrangler.jsonc').name === 'browsiegine-meet');
  check('the names that npm and Cloudflare know are the same', odd.map((w) => `not true: ${w}`));
}
{
  const notes = `releases/${pkg.version.split('-')[0]}.md`;
  check('this version has notes in both languages', !existsSync(notes) ? [`no ${notes}`] : [/\p{Script=Han}/u, /^## English$/m].filter((r) => !r.test(read(notes))).map((r) => `${notes} has no ${r}`));
}

// ---- the front pages ----
{
  const [en, zh] = ['README.md', 'README.zh.md'].map(read), odd = [];
  // The list of tests used to be in README.md, so a merge may bring lines of it back.
  if (/\p{Script=Han}/u.test(en.replace('[中文](README.zh.md)', ''))) odd.push('README.md is in English; what is for those who change the engine goes into CONTRIBUTING.md');
  for (const part of [/^#+ /gm, /^```\w*/gm, /^- /gm, /^\|/gm, /\]\((?!https:)[^)]+\)/g]) if (en.match(part)?.length !== zh.match(part)?.length) odd.push(`not as many ${part} in both`);
  for (const text of [en, zh, read('CONTRIBUTING.md')]) for (const [, to] of text.matchAll(/\]\((?!https?:)([^)#]+)[^)]*\)/g)) if (!existsSync(to)) odd.push(`no ${to}`);
  for (const [, lang, page] of (en + zh).matchAll(/https:\/\/syndroo\.com\/(en|zh)\/([\w-]+)/g)) if (!existsSync(`docs/${lang}/${page}.md`)) odd.push(`no page ${lang}/${page}`);
  check('the front pages are in two languages, say the same and lead somewhere', odd);
}

// ---- AGENTS.md ----
{
  const text = read('AGENTS.md'), made = /^(docs\/out|dist|test\/out)/;
  check('CLAUDE.md only leads to AGENTS.md', read('CLAUDE.md').trim() === '@AGENTS.md' ? [] : ['write it in AGENTS.md']);
  const files = [...text.replace(/^```[\s\S]*?^```/gm, '').matchAll(/`((?:\.github|src|test|docs|examples|services|npm|releases)\/[\w./-]*|[\w-]+\.(?:md|json|jsonc))`/g)].map((m) => m[1]);
  check('every file that AGENTS.md names is there', files.length > 20 ? [...new Set(files)].filter((f) => !made.test(f) && !existsSync(f)) : ['it names hardly any']);
}

process.exit(failures ? 1 : 0);
