import { readFile, mkdir, writeFile, copyFile } from 'node:fs/promises';
const root = new URL('../', import.meta.url);
const source = await readFile(new URL('src/looker-source.js', root), 'utf8');
const handler = (await readFile(new URL('src/index.js', root), 'utf8')).replace(/^import[^\n]+\n/, '');
await mkdir(new URL('dist/server/', root), { recursive: true });
await mkdir(new URL('dist/.openai/', root), { recursive: true });
await writeFile(new URL('dist/server/index.js', root), source + '\n' + handler);
await copyFile(new URL('.openai/hosting.json', root), new URL('dist/.openai/hosting.json', root));
console.log('Serviço A4 preparado em dist/server/index.js');
