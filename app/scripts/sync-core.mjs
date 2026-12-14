import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const appRoot = path.resolve(__dirname, '..');
const srcCoreDir = path.resolve(appRoot, '..', 'core', 'src');
const destCoreDir = path.resolve(appRoot, 'src', 'core');

if (!fs.existsSync(srcCoreDir)) {
  if (fs.existsSync(destCoreDir)) {
    console.log('src/core already present; skipping sync');
    process.exit(0);
  }
  throw new Error(`Missing core source directory at ${srcCoreDir}`);
}

fs.mkdirSync(destCoreDir, { recursive: true });
for (const entry of fs.readdirSync(srcCoreDir)) {
  if (entry.endsWith('.ts')) {
    const raw = fs.readFileSync(path.join(srcCoreDir, entry), 'utf8');
    // Metro bundler resolves extensionless TS imports instead of .js ESM suffixes
    const transformed = raw.replace(/(from\s+['"]\.\/[^'"]+)\.js(['"])/g, '$1$2');
    fs.writeFileSync(path.join(destCoreDir, entry), transformed, 'utf8');
  }
}
console.log('Synced core modules to app/src/core/');
