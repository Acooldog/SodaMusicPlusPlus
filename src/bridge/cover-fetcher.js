'use strict';

const http = require('http');
const https = require('https');

function contentType(headers = {}, url = '') {
  const declared = String(headers['content-type'] || '').split(';')[0].trim().toLowerCase();
  if (declared.startsWith('image/')) return declared;
  if (/\.png(?:$|\?)/i.test(url)) return 'image/png';
  if (/\.webp(?:$|\?)/i.test(url)) return 'image/webp';
  return 'image/jpeg';
}

function fetchCoverData(url, options = {}) {
  const timeoutMs = Math.max(1000, Number(options.timeoutMs) || 8000);
  const maxBytes = Math.max(1024, Number(options.maxBytes) || 8 * 1024 * 1024);
  const redirects = Math.max(0, Number(options.redirects) || 3);
  const clients = options.clients || { http, https };

  return new Promise((resolve, reject) => {
    let parsed;
    try { parsed = new URL(String(url || '')); } catch (_) {
      reject(new Error('cover URL is invalid'));
      return;
    }
    const client = clients[parsed.protocol.replace(':', '')];
    if (!client || !['http:', 'https:'].includes(parsed.protocol)) {
      reject(new Error('cover URL protocol is unsupported'));
      return;
    }
    const request = client.get(parsed, response => {
      const status = Number(response.statusCode) || 0;
      const location = response.headers?.location;
      if (status >= 300 && status < 400 && location && redirects > 0) {
        response.resume?.();
        const nextUrl = new URL(location, parsed).toString();
        fetchCoverData(nextUrl, { timeoutMs, maxBytes, redirects: redirects - 1, clients })
          .then(resolve, reject);
        return;
      }
      if (status < 200 || status >= 300) {
        response.resume?.();
        reject(new Error(`cover request failed with HTTP ${status}`));
        return;
      }
      const chunks = [];
      let size = 0;
      response.on('data', chunk => {
        size += chunk.length;
        if (size > maxBytes) {
          request.destroy(new Error('cover response is too large'));
          return;
        }
        chunks.push(chunk);
      });
      response.once('end', () => {
        const buffer = Buffer.concat(chunks);
        if (!buffer.length) {
          reject(new Error('cover response is empty'));
          return;
        }
        resolve(`data:${contentType(response.headers, parsed.toString())};base64,${buffer.toString('base64')}`);
      });
    });
    request.setTimeout(timeoutMs, () => request.destroy(new Error('cover request timed out')));
    request.once('error', reject);
  });
}

module.exports = { fetchCoverData };
