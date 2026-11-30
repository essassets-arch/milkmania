import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const rootEnv = path.resolve(import.meta.dirname, '../../../.env');
if (
  !process.env.DATABASE_URL &&
  fs.existsSync(rootEnv) &&
  typeof process.loadEnvFile === 'function'
) {
  process.loadEnvFile(rootEnv);
}

const args = process.argv.slice(2);
const res = spawnSync('prisma', args, {
  stdio: 'inherit',
  shell: process.platform === 'win32',
});
process.exit(res.status ?? 1);
