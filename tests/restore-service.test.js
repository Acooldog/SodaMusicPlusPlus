'use strict';

const assert = require('assert');
const { EventEmitter } = require('events');
const { RestoreService } = require('../src/bridge/restore-service');

const events = [];
const argsSeen = [];
const fakeChild = () => {
  const child = new EventEmitter();
  child.stdout = new EventEmitter();
  child.stderr = new EventEmitter();
  child.kill = () => {};
  process.nextTick(() => {
    child.stdout.emit('data', Buffer.from(JSON.stringify({
      ok: true,
      chunkId: 'test-chunk',
      output: 'C:/QiShuiDownload/test.m4a',
      validated: true,
    }) + '\n'));
    child.emit('close', 0);
  });
  return child;
};

const service = new RestoreService({
  runtime: () => ({
    script: 'C:/restore_cache.js',
    lmdb: 'C:/lmdb',
    device: 'C:/device.node',
    ffmpeg: 'ffmpeg',
    cacheDir: 'C:/cache',
  }),
  events: { publish: (...payload) => events.push(payload) },
  logger: () => {},
  filesystem: { mkdirSync: () => {} },
  pathModule: { dirname: value => value.split('/').slice(0, -1).join('/') || '.' },
  spawnProcess: (_executable, args) => {
    argsSeen.push(args);
    return fakeChild();
  },
  processExecPath: 'node',
  timeoutMs: 1000,
});

service.restore({
  jobId: 'test-job',
  title: '\u6d4b\u8bd5\u6b4c\u66f2 VIP',
  artist: '\u7532\u3001\u4e59',
  album: '\u6d4b\u8bd5\u4e13\u8f91',
  quality: 'hi_res',
  outputDir: 'C:/QiShuiDownload',
}, 'test-job').then(result => {
  assert.strictEqual(result.chunkId, 'test-chunk');
  assert.ok(argsSeen[0].includes('--fuzzy'));
  assert.deepStrictEqual(argsSeen[0].slice(argsSeen[0].indexOf('--quality'), argsSeen[0].indexOf('--quality') + 2), ['--quality', 'highest']);
  assert.deepStrictEqual(argsSeen[0].slice(argsSeen[0].indexOf('--artist'), argsSeen[0].indexOf('--artist') + 2), ['--artist', '\u7532']);
  assert.ok(events.some(item => item[0] === 'download-completed'));
  console.log('restore service tests passed');
}).catch(error => {
  console.error(error);
  process.exitCode = 1;
});
