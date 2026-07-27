export function createDownloadRecord(input = {}) {
  return {
    ...input,
    jobId: String(input.jobId || ''),
    title: String(input.title || '\u672a\u77e5\u6b4c\u66f2'),
    artist: String(input.artist || ''),
    album: String(input.album || ''),
    trackId: String(input.trackId || ''),
    cover: input.cover || null,
    quality: String(input.quality || ''),
    status: input.status || 'downloading',
    progress: Number.isFinite(Number(input.progress)) ? Number(input.progress) : 0,
    phase: String(input.phase || '\u6b63\u5728\u4e0b\u8f7d'),
    createdAt: Number(input.createdAt) || Date.now(),
  };
}
