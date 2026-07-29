'use strict';

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createRuntimeResolver, resolveDeviceNode } = require('../src/bridge/runtime');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'qishui-runtime-'));
try {
  const device = path.join(root, '3.6.0', 'resources', 'app.asar.unpacked', 'device.node');
  fs.mkdirSync(path.dirname(device), { recursive: true });
  fs.writeFileSync(path.join(root, 'launcher_config.json'), JSON.stringify({ cur_path: '3.6.0' }));
  fs.writeFileSync(device, 'device');

  assert.strictEqual(resolveDeviceNode(root, ''), device);
  const runtime = createRuntimeResolver({
    env: { QISHUI_SODA_ROOT: root, QISHUI_PLUGIN_ROOT: path.join(root, 'QiShuiMusicPlugins') },
    home: root,
    temp: root,
  })();
  assert.strictEqual(runtime.device, device);
  console.log('runtime tests passed');
} finally {
  fs.rmSync(root, { recursive: true, force: true });
}
