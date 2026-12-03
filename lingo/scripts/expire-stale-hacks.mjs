#!/usr/bin/env node
/**
 * expire-stale-hacks.mjs
 *
 * One-off cleanup script that expires all stale pending hack attempts in
 * Hacker theme rooms (both Supabase `lingo_games` if configured, or local `data.json`).
 *
 * Usage:
 *   node scripts/expire-stale-hacks.mjs           # apply updates
 *   node scripts/expire-stale-hacks.mjs --dry-run # inspect only
 */
import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';
import { settleAllHacksForFinish, THEME_HACKER } from '../server/hackerEngine.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const dryRun = process.argv.includes('--dry-run');
const ts = Date.now();

function expirePendingInRoom(g) {
  if (!g || g.theme !== THEME_HACKER || !g.hacker?.hacks) return 0;
  let expiredCount = 0;
  for (const h of Object.values(g.hacker.hacks)) {
    if (h && h.state === 'pending') expiredCount += 1;
  }
  if (expiredCount === 0) return 0;
  settleAllHacksForFinish(g, ts);
  return expiredCount;
}

async function runSupabase() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return false;

  const supabase = createClient(url, key, { auth: { persistSession: false } });
  const { data: rows, error } = await supabase.from('lingo_games').select('id, payload');
  if (error) throw new Error(`Failed reading lingo_games: ${error.message}`);

  let roomsScanned = 0;
  let roomsUpdated = 0;
  let hacksExpired = 0;

  for (const row of (rows || [])) {
    roomsScanned += 1;
    const g = row?.payload;
    const count = expirePendingInRoom(g);
    if (count > 0) {
      roomsUpdated += 1;
      hacksExpired += count;
      if (!dryRun) {
        const { error: upErr } = await supabase.from('lingo_games').upsert({ id: row.id, payload: g });
        if (upErr) throw new Error(`Failed updating room ${row.id}: ${upErr.message}`);
      }
      console.log(`${dryRun ? '[DRY-RUN] ' : ''}Room ${row.id}: expired ${count} pending hack(s)`);
    }
  }

  console.log(`[Supabase] Scanned ${roomsScanned} room(s), ${dryRun ? 'would update' : 'updated'} ${roomsUpdated} room(s), expired ${hacksExpired} pending hack(s).`);
  return true;
}

function runLocal() {
  const dataPath = process.env.DATA_PATH
    ? path.resolve(process.env.DATA_PATH)
    : path.join(root, 'data.json');
  if (!fs.existsSync(dataPath)) {
    console.log(`[Local] No data file found at ${dataPath}. 0 pending hacks expired.`);
    return;
  }
  const local = JSON.parse(fs.readFileSync(dataPath, 'utf8'));
  const games = local.games || {};
  let roomsScanned = 0;
  let roomsUpdated = 0;
  let hacksExpired = 0;

  for (const [id, g] of Object.entries(games)) {
    roomsScanned += 1;
    const count = expirePendingInRoom(g);
    if (count > 0) {
      roomsUpdated += 1;
      hacksExpired += count;
      console.log(`${dryRun ? '[DRY-RUN] ' : ''}Room ${id}: expired ${count} pending hack(s)`);
    }
  }

  if (roomsUpdated > 0 && !dryRun) {
    fs.writeFileSync(dataPath + '.tmp', JSON.stringify(local));
    fs.renameSync(dataPath + '.tmp', dataPath);
  }

  console.log(`[Local] Scanned ${roomsScanned} room(s), ${dryRun ? 'would update' : 'updated'} ${roomsUpdated} room(s), expired ${hacksExpired} pending hack(s).`);
}

try {
  const usedSupabase = await runSupabase();
  if (!usedSupabase) runLocal();
} catch (err) {
  console.error('Cleanup failed:', err.message);
  process.exit(1);
}
