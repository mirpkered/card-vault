import { readFile, writeFile } from 'node:fs/promises';

const buildId = (process.env.GITHUB_SHA || process.env.VITE_APP_BUILD_ID || 'local').slice(0, 12);
if (!/^[A-Za-z0-9._-]+$/.test(buildId)) throw new Error(`Invalid application build identifier: ${buildId}`);

const workerPath = new URL('../dist/sw.js', import.meta.url);
const template = await readFile(workerPath, 'utf8');
const placeholder = "const BUILD_ID = '__APP_BUILD_ID__';";
if (!template.includes(placeholder)) throw new Error('Service worker build identifier placeholder is missing.');
await writeFile(workerPath, template.replace(placeholder, `const BUILD_ID = ${JSON.stringify(buildId)};`));
console.log(`Stamped service worker build ${buildId}`);
