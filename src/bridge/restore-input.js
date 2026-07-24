'use strict';

function requiredText(value, name, maxLength = 32768) {
  if (typeof value !== 'string' || !value.trim() || value.length > maxLength) {
    throw new Error(`${name} is invalid`);
  }
  return value.trim();
}

function normalizeCacheQuality(value) {
  return value === 'hi_res' ? 'highest' : value;
}

function normalizeMetadataText(value) {
  return String(value || '')
    .replace(/\s+/g, ' ')
    .replace(/\s+(?:SVIP|VIP)$/i, '')
    .trim();
}

function normalizeCacheArtist(value) {
  const normalized = normalizeMetadataText(value);
  const primary = normalized.split(/\s*[,\uFF0C\u3001|&]\s*/).filter(Boolean)[0];
  return primary || normalized;
}

function normalizeRestoreInput(input) {
  const requestedQuality = requiredText(input.quality, 'quality', 64);
  const quality = normalizeCacheQuality(requestedQuality);
  const outputDir = requiredText(input.outputDir, 'outputDir');
  const trackId = typeof input.trackId === 'string' ? input.trackId.trim() : '';
  const requestedTitle = typeof input.title === 'string' ? input.title.trim() : '';
  const requestedArtist = typeof input.artist === 'string' ? input.artist.trim() : '';
  const requestedAlbum = typeof input.album === 'string' ? input.album.trim() : '';
  const title = normalizeMetadataText(requestedTitle);
  const artist = normalizeCacheArtist(requestedArtist);
  const album = normalizeMetadataText(requestedAlbum);
  if (!trackId && !title && !artist && !album) {
    throw new Error('trackId or metadata is required');
  }
  return {
    requestedQuality,
    quality,
    outputDir,
    trackId,
    requestedTitle,
    requestedArtist,
    requestedAlbum,
    title,
    artist,
    album,
  };
}

function friendlyRestoreError(message, quality = '') {
  if (String(message).includes('No matching resourceId or chunkId')) {
    const label = quality === 'lossless' ? '\u65e0\u635f\u97f3\u8d28' : quality;
    return label
      ? `\u6c7d\u6c34\u5c1a\u672a\u751f\u6210\u5f53\u524d\u6b4c\u66f2\u7684${label}\u7f13\u5b58\uff0c\u672a\u627e\u5230\u5bf9\u5e94\u7684 chunkId`
      : '\u6c7d\u6c34\u5c1a\u672a\u751f\u6210\u5f53\u524d\u6b4c\u66f2\u7f13\u5b58\uff0c\u672a\u627e\u5230\u5bf9\u5e94\u7684 chunkId';
  }
  return message;
}

module.exports = {
  friendlyRestoreError,
  normalizeCacheQuality,
  normalizeRestoreInput,
  requiredText,
};
