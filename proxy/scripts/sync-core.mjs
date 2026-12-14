import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const proxyRoot = path.resolve(__dirname, '..');
const srcCoreDir = path.resolve(proxyRoot, '..', 'core', 'src');
const destCoreDir = path.resolve(proxyRoot, 'src', 'core');

if (!fs.existsSync(srcCoreDir)) {
  if (fs.existsSync(destCoreDir)) {
    console.log('src/core already present; skipping sync from ../core/src');
    process.exit(0);
  }
  throw new Error(`Missing core source directory at ${srcCoreDir}`);
}

fs.mkdirSync(destCoreDir, { recursive: true });
for (const entry of fs.readdirSync(srcCoreDir)) {
  if (entry.endsWith('.ts')) {
    fs.copyFileSync(path.join(srcCoreDir, entry), path.join(destCoreDir, entry));
  }
}
console.log('Synced core TypeScript modules to src/core/');
