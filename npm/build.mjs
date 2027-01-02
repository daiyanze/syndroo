// Makes dist/npm, what goes to npm: every file of src/ as JavaScript with its types beside it. Whoever
// installs the engine from GitHub still gets src/ itself, so the package.json of the repository stays as it is.
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { skill } from '../docs/markdown.mjs';

const out = 'dist/npm';
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
execFileSync('node_modules/.bin/tsc', ['-p', 'npm/tsconfig.json'], { stdio: 'inherit' });

// Node and TypeScript's NodeNext want the ending of a file, which src/ leaves out.
for (const f of readdirSync(join(out, 'dist'), { recursive: true })) if (/\.(js|d\.ts)$/.test(f)) {
  const path = join(out, 'dist', f);
  writeFileSync(path, readFileSync(path, 'utf8').replace(/^((?:import|export)\b[^'"]*?\bfrom |import )(['"])(\.\.?\/[^'"]+)\2/gm, '$1$2$3.js$2'));
}

const { name, version, license, type, sideEffects, dependencies, devDependencies, exports } = JSON.parse(readFileSync('package.json', 'utf8'));
writeFileSync(join(out, 'package.json'), JSON.stringify({
  name, version,
  description: 'A small web game engine in TypeScript: 2D, 3D with WebGL or WebGPU, sound, input, web pages as maps, and LAN play.',
  keywords: ['game', 'game-engine', 'canvas', 'webgl', 'webgpu', 'webrtc', 'three', 'typescript'],
  homepage: 'https://syndroo.com',
  bugs: 'https://github.com/daiyanze/syndroo/issues',
  // npm checks this against the repository that publishes.
  repository: { type: 'git', url: 'git+https://github.com/daiyanze/syndroo.git' },
  license, type, sideEffects,
  exports: Object.fromEntries(Object.entries(exports).map(([k, f]) => {
    const to = f.replace('./src/', './dist/').replace(/\.ts$/, '');
    return [k, { types: `${to}.d.ts`, default: `${to}.js` }];
  })),
  bin: { syndroo: 'bin/syndroo.js' },
  files: ['dist', 'skills', 'bin', 'template'],
  dependencies,
  publishConfig: { access: 'public' },
}, null, 2) + '\n');
cpSync('LICENSE', join(out, 'LICENSE'));
cpSync('npm/README.md', join(out, 'README.md'));

// The docs of this very version, where an AI assistant that works on a game finds them.
mkdirSync(join(out, 'skills/syndroo/references'), { recursive: true });
for (const [f, text] of skill(version)) writeFileSync(join(out, 'skills/syndroo', f), text);

// `npx syndroo new`, and the game it makes: with this very engine and the tools it was tested with.
mkdirSync(join(out, 'bin'));
cpSync('npm/new/syndroo.js', join(out, 'bin/syndroo.js'));
// `npx syndroo wasm`, and what stands in for syndroo/wasm there.
cpSync('npm/new/wasm.js', join(out, 'bin/wasm.js'));
cpSync('npm/flat.ts', join(out, 'bin/flat.ts'));
cpSync('npm/new/template', join(out, 'template'), { recursive: true });
const game = join(out, 'template/package.json');
writeFileSync(game, readFileSync(game, 'utf8').replace('__SYNDROO__', `^${version}`).replace('__ESBUILD__', devDependencies.esbuild).replace('__TYPESCRIPT__', devDependencies.typescript));
