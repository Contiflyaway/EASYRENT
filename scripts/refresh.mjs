import { readFile, writeFile, rename } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';

const snapshots = [
  { id:'rentals', field:'listings', hours:0.75, cmd:'node', script:'scripts/rentals.mjs' },
  { id:'places', field:'places', hours:7*24, cmd:'node', script:'scripts/places.mjs' },
  { id:'market', field:'boroughs', hours:24, cmd:'python', script:'scripts/market.py' },
  { id:'transport', field:'stops', hours:7*24, cmd:'python', script:'scripts/transport.py' },
];
async function read(path, field) {
  try {
    const raw = await readFile(path,'utf8'), json = JSON.parse(raw), time = Date.parse(json.fetchedAt);
    if (Array.isArray(json[field]) && Number.isFinite(time)) return {raw,time};
  } catch (error) { if (error.code !== 'ENOENT') console.warn(path, error.message); }
}
for (const s of snapshots) {
  const path = 'site/data/'+s.id+'.json';
  let best = await read(path,s.field);
  if (process.env.SNAPSHOT_DIR) {
    const saved = await read(join(process.env.SNAPSHOT_DIR,s.id+'.json'),s.field);
    if (saved && (!best || saved.time>best.time)) {
      await writeFile(path+'.tmp',saved.raw); await rename(path+'.tmp',path); best=saved;
    }
  }
  if (!process.argv.includes('--force') && best && Date.now()-best.time < s.hours*3600000) continue;
  console.log('Checking '+s.id);
  const proc = spawnSync(s.cmd,[s.script,path],{stdio:'inherit',timeout:360000});
  if (proc.status !== 0 || !await read(path,s.field)) {
    console.error('Refresh failed for '+s.id+'. Last successful snapshot retained.');
    process.exitCode=1;
  }
}
