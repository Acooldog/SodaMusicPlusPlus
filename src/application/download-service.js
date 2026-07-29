import { createDownloadRecord } from '../domain/download-record.js';
import { createDownloadScheduler } from './download-scheduler.js';

export function createDownloadApplicationService(deps) {
  let nativeTaskTail = Promise.resolve();
  const scheduler = createDownloadScheduler({
    concurrency: 1,
    run: task => run(task.playable, task.row, task.qualityOverride, task.activate),
    onChange: snapshot => { deps.state.downloading = snapshot.active > 0; },
  });

  function serializeNativeTask(jobId, task) {
    const queuedAt = Date.now();
    const next = nativeTaskTail.then(async () => {
      deps.log('native-cache-queue-start', { jobId, waitedMs: Date.now() - queuedAt });
      try {
        return await task();
      } finally {
        deps.log('native-cache-queue-end', { jobId });
      }
    });
    nativeTaskTail = next.catch(() => undefined);
    return next;
  }

  async function run(playable, row, qualityOverride, activate) {
  return {
    async execute() {
      if (!playable) return;
      if (deps.bridgeReady && !(await deps.bridgeReady())) {
        deps.log('download-blocked-bridge-off', { playable: deps.summarize(playable) });
        deps.notify('\u8bf7\u5728\u63d2\u4ef6\u4e2d\u5f00\u542f\u4e0b\u8f7d\u5fc5\u8981\u6865\u63a5');
        return;
      }
      const jobId = deps.makeJobId();
      const title = deps.cleanText(playable.name) || '\u672a\u77e5\u6b4c\u66f2';
      const artist = deps.cleanText((playable.artists || []).map(item => item?.name).filter(Boolean).join(' / '));
      const album = deps.cleanText(playable.album?.name || '');
      const availableQualities = deps.availableQualityKeys
        ? deps.availableQualityKeys(playable)
        : (Array.isArray(playable.bit_rates) ? deps.qualityOptions(playable).map(option => option.key) : []);
      const adaptiveQuality = qualityOverride === 'dom_adaptive'
        || (!qualityOverride && deps.state.qualityMode === 'dom');
      const requestedQuality = adaptiveQuality
        ? 'dom_adaptive'
        : deps.normalizeQuality(qualityOverride || deps.state.quality);
      const qualityCandidates = (adaptiveQuality ? ['dom_adaptive'] : (deps.qualityFallbackChain
        ? deps.qualityFallbackChain(availableQualities, requestedQuality, deps.state.fallbackStrategy)
        : [requestedQuality])).filter(Boolean);
      deps.log('quality-plan', {
        jobId,
        title,
        requested: requestedQuality,
        available: availableQualities,
        candidates: qualityCandidates,
        strategy: deps.state.fallbackStrategy,
      });
      const selectedQuality = qualityCandidates[0] || requestedQuality;
      if (selectedQuality !== requestedQuality) {
        deps.log('download-quality-unavailable', {
          title,
          requested: requestedQuality,
          selected: selectedQuality,
          available: availableQualities,
        });
        deps.notify(`\u5f53\u524d\u6b4c\u66f2\u4e0d\u652f\u6301${deps.qualityLabels[requestedQuality] || requestedQuality}\uff0c\u5df2\u56de\u9000\u5230${deps.qualityLabels[selectedQuality] || selectedQuality}`);
      }
      const record = createDownloadRecord({
        jobId,
        title,
        artist,
        album,
        trackId: playable.id,
        cover: playable.cover_url || null,
        quality: selectedQuality,
        status: 'downloading',
        progress: 0,
        phase: '\u6b63\u5728\u4e0b\u8f7d',
      });
      deps.setRecords([record, ...deps.records()].slice(0, 100));
      deps.render();
      deps.notify(`\u6b63\u5728\u4e0b\u8f7d\uff1a${title}`);
      let lyricsText = '';
      let coverData = '';
      let coverSource = '';
      let attemptedQuality = selectedQuality;
      let finalError;
      for (let index = 0; index < qualityCandidates.length; index += 1) {
        attemptedQuality = qualityCandidates[index];
        try {
          deps.update(jobId, {
            quality: attemptedQuality,
            phase: index ? `\u5207\u6362\u5230${deps.qualityLabels[attemptedQuality] || attemptedQuality}` : '\u6b63\u5728\u4e0b\u8f7d',
          });
          deps.log('quality-candidate-start', {
            jobId,
            candidate: attemptedQuality,
            index: index + 1,
            total: qualityCandidates.length,
            available: availableQualities,
          });
          const result = await serializeNativeTask(jobId, async () => {
            const cacheResult = await deps.cache.prepare(playable, row, attemptedQuality, { activate });
            const effectiveQuality = deps.normalizeQuality(cacheResult?.quality || attemptedQuality);
            if (effectiveQuality !== attemptedQuality) {
              deps.log('dom-quality-resolved', { jobId, requested: attemptedQuality, resolved: effectiveQuality });
              attemptedQuality = effectiveQuality;
              deps.update(jobId, { quality: effectiveQuality, phase: `\u6b63\u5728\u4e0b\u8f7d${deps.qualityLabels[effectiveQuality] || effectiveQuality}` });
            }
            const resolvedCoverSource = deps.getCoverUrl?.(playable, row)
              || deps.coverUrl?.(playable, 1024) || '';
            if (/^https?:\/\//i.test(resolvedCoverSource)) coverSource = resolvedCoverSource;
            if (!coverData && !coverSource) {
              coverData = await deps.getCoverData?.(playable, row) || '';
              if (coverData) deps.update(jobId, { coverData });
              deps.log(coverData ? 'cover-retry-success' : 'cover-retry-missing', {
                jobId,
                title,
                trackId: playable.id || playable.track?.id || '',
                quality: attemptedQuality,
              });
            }
            if (!lyricsText) {
              lyricsText = await deps.getLyrics?.(playable, row) || '';
              deps.log(lyricsText ? 'lyrics-source' : 'lyrics-missing', {
                jobId,
                title,
                trackId: playable.id || playable.track?.id || '',
                row: Boolean(row),
                enabled: deps.state.lyricsDownload,
                length: lyricsText.length,
                quality: attemptedQuality,
              });
            }
            deps.log('restore-start', {
              jobId,
              trackId: playable.id || playable.track?.id || '',
              quality: attemptedQuality,
              outputDir: deps.state.directory,
              outputFormat: deps.state.qualityFormats?.[attemptedQuality] || 'source',
            });
            return deps.bridge.restore({
              jobId,
              trackId: playable.id || playable.track?.id || '',
              quality: attemptedQuality,
              outputDir: deps.state.directory,
              title,
              artist,
              album,
              coverUrl: coverSource,
              lyricsEnabled: deps.state.lyricsDownload,
              lyricsText,
              coverData,
              outputFormat: deps.state.qualityFormats?.[attemptedQuality] || 'source',
              waitMs: index < qualityCandidates.length - 1 ? 20000 : 120000,
              emitWaiting: index === qualityCandidates.length - 1,
            });
          });
          deps.log('restore-finished', {
            jobId,
            trackId: playable.id || playable.track?.id || '',
            chunkId: result.chunkId || '',
            quality: attemptedQuality,
            output: result.output || '',
          });
          deps.update(jobId, {
            status: 'completed',
            progress: 100,
            phase: '\u4e0b\u8f7d\u5b8c\u6210',
            chunkId: result.chunkId || '',
            output: result.output || '',
            lyrics: result.lyrics || '',
            validated: result.validated === true,
          });
          deps.notify(`\u4e0b\u8f7d\u5b8c\u6210\uff1a${result.output || title}`, true);
          return;
        } catch (error) {
          const waiting = error?.waiting === true || String(error?.message || '').includes('\u7f13\u5b58');
          const nextQuality = qualityCandidates[index + 1];
          if (waiting && nextQuality) {
            deps.log('quality-candidate-miss', {
              jobId,
              failed: attemptedQuality,
              next: nextQuality,
              message: error?.message || String(error),
            });
            deps.update(jobId, {
              status: 'downloading',
              progress: 0,
              phase: `\u672a\u627e\u5230${deps.qualityLabels[attemptedQuality] || attemptedQuality}\uff0c\u964d\u7ea7\u67e5\u627e${deps.qualityLabels[nextQuality] || nextQuality}`,
              error: '',
            });
            continue;
          }
          finalError = error;
          break;
        }
      }
      if (finalError) {
        const waiting = finalError?.waiting === true || String(finalError?.message || '').includes('\u7f13\u5b58');
        deps.update(jobId, {
          status: waiting ? 'waiting' : 'failed',
          progress: waiting ? 0 : 100,
          phase: waiting ? '\u7b49\u5f85\u7f13\u5b58' : '\u4e0b\u8f7d\u5931\u8d25',
          error: finalError?.message || String(finalError),
        });
        deps.log('download-error', {
          jobId,
          message: finalError?.message || String(finalError),
          playable: deps.summarize(playable),
          quality: attemptedQuality,
        });
        deps.notify(waiting ? `\u7b49\u5f85\u6c7d\u6c34\u751f\u6210\u7f13\u5b58\uff1a${title}` : `\u4e0b\u8f7d\u5931\u8d25\uff1a${finalError?.message || String(finalError)}`);
      }
    },
  }.execute();
  }

  return {
    start(playable, row, options = {}) {
      if (!playable) return Promise.resolve();
      return scheduler.enqueue({
        playable,
        row,
        qualityOverride: options.qualityOverride,
        activate: options.activate,
      });
    },
    pause() { scheduler.pause(); },
    resume() { scheduler.resume(); },
    cancelQueued() { scheduler.cancelQueued(); },
    isPaused() { return scheduler.snapshot().paused; },
    snapshot: () => scheduler.snapshot(),
  };
}
