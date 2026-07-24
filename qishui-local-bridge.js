'use strict';

const http = require('http');
const path = require('path');
const { createLogger } = require('./src/bridge/logger');
const { createRuntimeResolver } = require('./src/bridge/runtime');
const { DownloadEventBus } = require('./src/bridge/events');
const { RestoreService } = require('./src/bridge/restore-service');
const { createBridgeServer } = require('./src/bridge/http-server');
const { friendlyRestoreError, normalizeCacheQuality } = require('./src/bridge/restore-input');

const HOST = '127.0.0.1';
const PORT = 18765;
const MAX_BODY_BYTES = 256 * 1024;
const RESTORE_TIMEOUT_MS = 180000;

function createBridgeApplication({ httpModule = http, resolveRuntime = createRuntimeResolver() } = {}) {
  // Composition root: infrastructure is assembled here, while services remain injectable in tests.
  const logger = createLogger(path.join(__dirname, 'debug', 'qishui-bridge.log'));
  const events = new DownloadEventBus({ logger });
  const restoreService = new RestoreService({
    runtime: resolveRuntime,
    events,
    logger,
    timeoutMs: RESTORE_TIMEOUT_MS,
  });
  const server = createBridgeServer({
    httpModule,
    host: HOST,
    port: PORT,
    maxBodyBytes: MAX_BODY_BYTES,
    events,
    restoreService,
    logger,
    normalizeQuality: normalizeCacheQuality,
    friendlyError: friendlyRestoreError,
  });
  const heartbeat = setInterval(() => events.heartbeat(), 15000);
  heartbeat.unref?.();
  return {
    server,
    events,
    restoreService,
    close() {
      clearInterval(heartbeat);
      return new Promise(resolve => server.close(() => resolve()));
    },
    start() {
      server.on('error', error => {
        if (error.code !== 'EADDRINUSE') console.error('[QiShuiBridge]', error);
        process.exitCode = error.code === 'EADDRINUSE' ? 0 : 1;
      });
      server.listen(PORT, HOST, () => {
        logger('bridge-started', { host: HOST, port: PORT });
        console.log(`[QiShuiBridge] listening on http://${HOST}:${PORT}`);
      });
    },
  };
}

if (require.main === module) createBridgeApplication().start();

module.exports = { createBridgeApplication };
