'use strict';

const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const TOOL_SCRIPTS = {
  monitor: 'monitor-download.bat',
  sync: 'sync-upload.bat',
  downloadAll: 'download-all.bat',
};

function createToolRunner({ resolveRuntime } = {}) {
  return function runTool(tool) {
    const script = TOOL_SCRIPTS[tool];
    if (!script) throw new Error('unknown tool: ' + tool);
    const runtime = typeof resolveRuntime === 'function' ? resolveRuntime() : null;
    const pluginRoot = runtime?.pluginRoot || '';
    if (!pluginRoot) throw new Error('plugin root was not resolved');
    const batPath = path.join(pluginRoot, 'downloader', script);
    if (!fs.existsSync(batPath)) throw new Error('tool script was not found: ' + batPath);
    const child = spawn('cmd.exe', ['/c', 'start', '""', batPath], {
      cwd: path.dirname(batPath),
      detached: true,
      stdio: 'ignore',
    });
    child.unref();
    return { ok: true, tool, script: batPath };
  };
}

module.exports = { createToolRunner };
