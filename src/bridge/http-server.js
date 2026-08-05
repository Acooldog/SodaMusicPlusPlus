'use strict';

const crypto = require('crypto');

function jobIdFor(input) {
  return typeof input?.jobId === 'string' && input.jobId.trim()
    ? input.jobId.trim()
    : crypto.randomUUID();
}

function sendJson(response, statusCode, payload) {
  const body = JSON.stringify(payload);
  response.writeHead(statusCode, {
    'content-type': 'application/json; charset=utf-8',
    'access-control-allow-origin': '*',
    'access-control-allow-headers': 'content-type',
    'access-control-allow-methods': 'POST, OPTIONS',
    'content-length': Buffer.byteLength(body),
  });
  response.end(body);
}

function readJson(request, maxBodyBytes) {
  return new Promise((resolve, reject) => {
    let size = 0;
    let body = '';
    request.setEncoding('utf8');
    request.on('data', chunk => {
      size += Buffer.byteLength(chunk);
      if (size > maxBodyBytes) {
        reject(new Error('request body is too large'));
        request.destroy();
        return;
      }
      body += chunk;
    });
    request.on('end', () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch (_) {
        reject(new Error('request body is not valid JSON'));
      }
    });
    request.on('error', reject);
  });
}

function createBridgeServer({ httpModule, host, port, maxBodyBytes, events, restoreService, logger, normalizeQuality, friendlyError, directoryPicker, toolRunner }) {
  return httpModule.createServer(async (request, response) => {
    let input = {};
    let jobId = '';
    if (request.method === 'OPTIONS') {
      sendJson(response, 204, {});
      return;
    }
    if (request.method === 'GET' && request.url === '/health') {
      sendJson(response, 200, { ok: true, service: 'qishui-local-bridge' });
      return;
    }
    if (request.method === 'POST' && request.url === '/run-tool') {
      if (typeof toolRunner !== 'function') {
        sendJson(response, 400, { ok: false, error: 'tool runner is not available' });
        return;
      }
      try {
        input = await readJson(request, maxBodyBytes);
        const result = toolRunner(String(input.tool || ''));
        sendJson(response, 200, { ok: true, result });
      } catch (error) {
        logger('run-tool-failed', { tool: input.tool, message: error?.message || String(error) });
        sendJson(response, 400, { ok: false, error: error?.message || String(error) });
      }
      return;
    }
    if (request.method === 'POST' && request.url === '/choose-directory') {
      if (typeof directoryPicker !== 'function') {
        sendJson(response, 400, { ok: false, error: 'directory picker is not available' });
        return;
      }
      try {
        input = await readJson(request, maxBodyBytes);
        const picked = await directoryPicker(input);
        sendJson(response, 200, { ok: true, result: picked });
      } catch (error) {
        logger('choose-directory-failed', { message: error?.message || String(error) });
        sendJson(response, 400, { ok: false, error: error?.message || String(error) });
      }
      return;
    }
    if (request.method === 'GET' && request.url === '/events') {
      response.writeHead(200, {
        'content-type': 'text/event-stream; charset=utf-8',
        'cache-control': 'no-cache, no-transform',
        connection: 'keep-alive',
        'access-control-allow-origin': '*',
        'x-accel-buffering': 'no',
      });
      events.connect(response, request);
      return;
    }
    if (request.method !== 'POST' || request.url !== '/restore') {
      sendJson(response, 404, { ok: false, error: 'not found' });
      return;
    }
    try {
      input = await readJson(request, maxBodyBytes);
      jobId = jobIdFor(input);
      const result = await restoreService.restore(input, jobId);
      sendJson(response, 200, { ok: true, result });
    } catch (error) {
      const message = friendlyError(
        error?.message || String(error),
        normalizeQuality(typeof input.quality === 'string' ? input.quality : ''),
      );
      if (jobId && !error?.waiting) {
        events.publish('download-failed', input, jobId, {
          status: 'failed',
          progress: 100,
          phase: '\u6062\u590d\u5931\u8d25',
          error: message,
        });
      }
      logger('request-failed', { jobId, message });
      sendJson(response, 400, { ok: false, error: message });
    }
  });
}

module.exports = { createBridgeServer };
