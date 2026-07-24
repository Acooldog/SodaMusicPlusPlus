'use strict';

const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { friendlyRestoreError, normalizeRestoreInput } = require('./restore-input');

class RestoreService {
  constructor({ runtime, events, logger, filesystem = fs, pathModule = path, spawnProcess = spawn, processExecPath = process.execPath, timeoutMs = 180000 } = {}) {
    this.runtime = runtime;
    this.events = events;
    this.logger = logger || (() => {});
    this.filesystem = filesystem;
    this.path = pathModule;
    this.spawn = spawnProcess;
    this.processExecPath = processExecPath;
    this.timeoutMs = timeoutMs;
  }

  restore(input, jobId) {
    const normalized = normalizeRestoreInput(input);
    this.logger('restore-start', { jobId, ...normalized });
    this.events.publish('download-started', input, jobId, {
      status: 'downloading',
      progress: 0,
      phase: '\u51c6\u5907\u6062\u590d\u7f13\u5b58',
    });

    const runtime = this.runtime();
    if (!runtime.script || !runtime.lmdb || !runtime.device) {
      this.logger('restore-dependencies-missing', {
        jobId,
        script: Boolean(runtime.script),
        lmdb: Boolean(runtime.lmdb),
        device: Boolean(runtime.device),
      });
      throw new Error('local restore dependencies are missing');
    }

    this.filesystem.mkdirSync(normalized.outputDir, { recursive: true });
    this.events.publish('download-progress', input, jobId, {
      status: 'downloading',
      progress: 12,
      phase: '\u7b49\u5f85\u7f13\u5b58\u6587\u4ef6',
    });
    const args = [
      runtime.script,
      '--cache-dir', runtime.cacheDir,
      '--output-dir', normalized.outputDir,
      '--lmdb-module', runtime.lmdb,
      '--device-node', runtime.device,
      '--quality', normalized.quality,
      '--fuzzy',
      '--wait-ms', '120000',
      '--ffmpeg', runtime.ffmpeg,
    ];
    if (normalized.trackId) args.push('--track-id', normalized.trackId);
    for (const [name, value] of [['title', normalized.title], ['artist', normalized.artist], ['album', normalized.album]]) {
      if (value) args.push(`--${name}`, value);
    }

    return new Promise((resolve, reject) => {
      let stdout = '';
      let stderr = '';
      let settled = false;
      const startedAt = Date.now();
      const child = this.spawn(this.processExecPath, args, {
        cwd: this.path.dirname(runtime.script),
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      const progressTimer = setInterval(() => {
        if (settled) return;
        const elapsed = Date.now() - startedAt;
        const progress = Math.min(55, 18 + Math.floor(Math.min(1, elapsed / 120000) * 37));
        this.events.publish('download-progress', input, jobId, {
          status: 'downloading',
          progress,
          phase: '\u7b49\u5f85\u6c7d\u6c34\u751f\u6210\u7f13\u5b58\u5e76\u6062\u590d\u97f3\u9891',
        });
      }, 500);
      const stopProgress = () => clearInterval(progressTimer);
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        stopProgress();
        child.kill();
        this.events.publish('download-failed', input, jobId, {
          status: 'failed',
          progress: 100,
          phase: '\u6062\u590d\u8d85\u65f6',
          error: '\u672c\u5730\u6062\u590d\u8d85\u65f6',
        });
        this.logger('restore-timeout', { jobId, outputDir: normalized.outputDir });
        reject(new Error('local restore timed out'));
      }, this.timeoutMs);
      child.stdout.on('data', data => { stdout += data.toString(); });
      child.stderr.on('data', data => { stderr += data.toString(); });
      child.once('error', error => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        stopProgress();
        this.events.publish('download-failed', input, jobId, {
          status: 'failed',
          progress: 100,
          phase: '\u542f\u52a8\u6062\u590d\u8fdb\u7a0b\u5931\u8d25',
          error: error?.message || String(error),
        });
        this.logger('restore-process-error', { jobId, message: error?.message || String(error) });
        reject(error);
      });
      child.once('close', code => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        stopProgress();
        const lines = stdout.trim().split(/\r?\n/).filter(Boolean);
        let result;
        try { result = lines.length ? JSON.parse(lines[lines.length - 1]) : undefined; } catch (_) {}
        if (code === 0 && result?.ok !== false) {
          this.events.publish('download-progress', input, jobId, {
            status: 'downloading',
            progress: 92,
            phase: '\u5199\u5165\u97f3\u9891\u6807\u7b7e',
            chunkId: result?.chunkId || '',
          });
          this.events.publish('download-completed', input, jobId, {
            status: 'completed',
            progress: 100,
            phase: '\u4e0b\u8f7d\u5b8c\u6210',
            chunkId: result?.chunkId || '',
            output: result?.output || '',
            validated: result?.validated === true,
            size: result?.size || 0,
          });
          this.logger('restore-finished', {
            jobId,
            chunkId: result?.chunkId || '',
            output: result?.output || '',
            validated: result?.validated === true,
            size: result?.size || 0,
          });
          resolve(result || { ok: true });
          return;
        }
        const error = result?.error || stderr.trim() || `restore exited with code ${code}`;
        const friendlyError = friendlyRestoreError(error, normalized.quality);
        this.events.publish('download-failed', input, jobId, {
          status: 'failed',
          progress: 100,
          phase: '\u6062\u590d\u5931\u8d25',
          error: friendlyError,
        });
        this.logger('restore-failed', { jobId, error, friendlyError, outputDir: normalized.outputDir });
        reject(new Error(friendlyError));
      });
    });
  }
}

module.exports = { RestoreService };
