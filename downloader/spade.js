'use strict';
// spade.js —— 用汽水音乐自带的 device.node 把 spade 解密成 AES-128 密钥
// 用法: node spade.js <device.node路径> <spade字符串>
const device = require(process.argv[2]);
const key = device.decodeSpade(process.argv[3]);
if (typeof key !== 'string' || !/^[0-9a-f]{32}$/i.test(key)) {
  process.stderr.write('BAD_KEY: ' + String(key));
  process.exit(1);
}
process.stdout.write(key.toLowerCase());
