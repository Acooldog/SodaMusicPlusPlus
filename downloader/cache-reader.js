'use strict';
/*
 * cache-reader.js —— 用 node-lmdb 读取汽水音乐缓存数据库，输出完整记录。
 * 用法: node cache-reader.js --cache-dir <LunaCacheV2目录> --lmdb-module <lmdb包路径>
 * 输出: 每行一个 JSON（缓存里的完整 value）
 */
const path = require('path');
const fs = require('fs');

let lmdbSpec = 'lmdb';
let cacheDir = path.join(process.env.APPDATA || '', 'SodaMusic', 'LunaCacheV2');

const args = process.argv.slice(2);
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--cache-dir' && args[i + 1]) { cacheDir = args[i + 1]; i++; }
  else if (args[i] === '--lmdb-module' && args[i + 1]) { lmdbSpec = args[i + 1]; i++; }
}

const dbPath = path.join(cacheDir, 'entries.db');
if (!fs.existsSync(dbPath)) {
  process.exit(0);
}
const lmdb = require(lmdbSpec);
const db = lmdb.open({ path: dbPath, readOnly: true });
for (const row of db.getRange({})) {
  process.stdout.write(JSON.stringify({ key: row.key, value: row.value || {} }) + '\n');
}
db.close();
