import { createDownloadRecord } from '../domain/download-record.js';

export function createDownloadApplicationService(deps) {
  return {
    async start(playable, row) {
      if (!playable) return;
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
      const selectedQuality = deps.state.quality === 'hi_res' ? 'highest' : deps.state.quality;
      if (availableQualities.length && !availableQualities.includes(selectedQuality)) {
        deps.log('download-quality-unavailable', {
          title,
          selected: selectedQuality,
          available: availableQualities,
        });
        deps.state.downloading = false;
        deps.notify(`\u5f53\u524d\u6b4c\u66f2\u4e0d\u652f\u6301${deps.qualityLabels[selectedQuality] || selectedQuality}`);
        return;
      }
      const record = createDownloadRecord({
        jobId,
        title,
        artist,
        album,
        cover: playable.cover_url || null,
        quality: deps.state.quality,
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
          quality: deps.state.quality,
          outputDir: deps.state.directory,
        });
        const result = await deps.bridge.restore({
          jobId,
          trackId: playable.id,
          quality: deps.state.quality,
          outputDir: deps.state.directory,
          title,
          artist,
          album,
        });
        deps.log('restore-finished', {
          jobId,
          trackId: playable.id,
          chunkId: result.chunkId || '',
          quality: deps.state.quality,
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
          quality: deps.state.quality,
        });
        deps.notify(`\u4e0b\u8f7d\u5931\u8d25\uff1a${error?.message || String(error)}`);
      } finally {
        deps.state.downloading = false;
      }
    },
  };
}
