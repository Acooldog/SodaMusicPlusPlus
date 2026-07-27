import { createDownloadRecord } from '../domain/download-record.js';

export function createDownloadApplicationService(deps) {
  return {
    async start(playable, row) {
      if (!playable) return;
      if (deps.bridgeReady && !(await deps.bridgeReady())) {
        deps.log('download-blocked-bridge-off', { playable: deps.summarize(playable) });
        deps.notify('\u8bf7\u5728\u63d2\u4ef6\u4e2d\u5f00\u542f\u4e0b\u8f7d\u5fc5\u8981\u6865\u63a5');
        return;
      }
      if (deps.state.downloading) {
        deps.log('download-skipped-busy', { playable: deps.summarize(playable) });
        deps.notify('\u4e0a\u4e00\u4e2a\u4e0b\u8f7d\u4ecd\u5728\u8fdb\u884c');
        return;
      }
      deps.state.downloading = true;
      const jobId = deps.makeJobId();
      const title = deps.cleanText(playable.name) || '\u672a\u77e5\u6b4c\u66f2';
      const artist = deps.cleanText((playable.artists || []).map(item => item?.name).filter(Boolean).join(' / '));
      const album = deps.cleanText(playable.album?.name || '');
      const availableQualities = Array.isArray(playable.bit_rates)
        ? deps.qualityOptions(playable).map(option => option.key)
        : [];
      const requestedQuality = deps.normalizeQuality(deps.state.quality);
      const selectedQuality = availableQualities.length && !availableQualities.includes(requestedQuality)
        ? deps.bestAvailableQuality(availableQualities)
        : requestedQuality;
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
      try {
        await deps.cache.prepare(playable, row);
        deps.log('restore-start', {
          jobId,
          trackId: playable.id,
          quality: selectedQuality,
          outputDir: deps.state.directory,
        });
        const result = await deps.bridge.restore({
          jobId,
          trackId: playable.id,
          quality: selectedQuality,
          outputDir: deps.state.directory,
          title,
          artist,
          album,
          lyricsEnabled: deps.state.lyricsDownload,
          lyricsText: deps.getLyrics?.(playable) || '',
          coverData: await deps.getCoverData?.(playable) || '',
          outputFormat: deps.state.outputFormat,
        });
        deps.log('restore-finished', {
          jobId,
          trackId: playable.id,
          chunkId: result.chunkId || '',
          quality: selectedQuality,
          output: result.output || '',
        });
        deps.update(jobId, {
          status: 'completed',
          progress: 100,
          phase: '\u4e0b\u8f7d\u5b8c\u6210',
          chunkId: result.chunkId || '',
          output: result.output || '',
          validated: result.validated === true,
        });
        deps.notify(`\u4e0b\u8f7d\u5b8c\u6210\uff1a${result.output || title}`, true);
      } catch (error) {
        deps.update(jobId, {
          status: 'failed',
          progress: 100,
          phase: '\u4e0b\u8f7d\u5931\u8d25',
          error: error?.message || String(error),
        });
        deps.log('download-error', {
          jobId,
          message: error?.message || String(error),
          playable: deps.summarize(playable),
          quality: selectedQuality,
        });
        deps.notify(`\u4e0b\u8f7d\u5931\u8d25\uff1a${error?.message || String(error)}`);
      } finally {
        deps.state.downloading = false;
      }
    },
  };
}
