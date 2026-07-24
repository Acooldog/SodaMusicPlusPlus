'use strict';

const assert = require('assert');
const {
  friendlyRestoreError,
  normalizeCacheQuality,
  normalizeRestoreInput,
} = require('../src/bridge/restore-input');

const normalized = normalizeRestoreInput({
  trackId: '',
  title: '  \u6d4b\u8bd5\u6b4c\u66f2 VIP  ',
  artist: '\u7532\u3001\u4e59',
  album: '\u6d4b\u8bd5\u4e13\u8f91',
  quality: 'hi_res',
  outputDir: 'C:/QiShuiDownload',
});

assert.strictEqual(normalized.quality, 'highest');
assert.strictEqual(normalized.title, '\u6d4b\u8bd5\u6b4c\u66f2');
assert.strictEqual(normalized.artist, '\u7532');
assert.strictEqual(normalized.album, '\u6d4b\u8bd5\u4e13\u8f91');
assert.strictEqual(normalizeCacheQuality('hi_res'), 'highest');
assert.match(friendlyRestoreError('No matching resourceId or chunkId', 'lossless'), /chunkId/);
assert.throws(
  () => normalizeRestoreInput({ quality: 'highest', outputDir: 'C:/QiShuiDownload' }),
  /trackId or metadata is required/,
);

console.log('bridge restore-input tests passed');
