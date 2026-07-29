import { normalizeAudioQuality } from '../domain/audio-quality.js';
import { normalizeAudioFormat } from '../domain/audio-format.js';

export function createSettingsStore(storage, key, defaults, qualityLabels = {}) {
  const qualityFormatDefaults = defaults.qualityFormats || {};
  const readQualityFormats = value => Object.fromEntries(
    Object.keys(qualityFormatDefaults).map(quality => [
      quality,
      normalizeAudioFormat(value?.[quality] || qualityFormatDefaults[quality]),
    ]),
  );
  const read = () => {
    try {
      const stored = JSON.parse(storage.getItem(key) || '{}');
      if (!stored || typeof stored !== 'object' || Array.isArray(stored)) {
        return { ...defaults, qualityFormats: readQualityFormats() };
      }
      const storedQuality = normalizeAudioQuality(stored.quality);
      const storedBatchQuality = normalizeAudioQuality(stored.batchQuality);
      return {
        enabled: stored.enabled === true,
        devTools: stored.devTools === true,
        lyricsDownload: stored.lyricsDownload === true,
        fullscreenBeta: stored.fullscreenBeta === true,
        batchMode: ['highest', 'dom', 'specified'].includes(stored.batchMode)
          ? stored.batchMode
          : (defaults.batchMode || 'highest'),
        batchQuality: typeof storedBatchQuality === 'string' && qualityLabels[storedBatchQuality]
          ? storedBatchQuality
          : defaults.batchQuality,
        fallbackStrategy: stored.fallbackStrategy === 'adaptive' ? 'adaptive' : (defaults.fallbackStrategy || 'highest'),
        qualityMode: stored.qualityMode === 'specified' ? 'specified' : (defaults.qualityMode || 'dom'),
        qualityFormats: readQualityFormats(stored.qualityFormats),
        quality: typeof storedQuality === 'string' && qualityLabels[storedQuality]
          ? storedQuality
          : defaults.quality,
        directory: typeof stored.directory === 'string'
          && stored.directory.trim().length <= 32768
          && stored.directory.trim()
          ? stored.directory.trim()
          : defaults.directory,
      };
    } catch (_) {
      return { ...defaults, qualityFormats: readQualityFormats() };
    }
  };
  const write = value => {
    try {
      storage.setItem(key, JSON.stringify({
        enabled: Boolean(value.enabled),
        devTools: Boolean(value.devTools),
        lyricsDownload: Boolean(value.lyricsDownload),
        fullscreenBeta: Boolean(value.fullscreenBeta),
        batchMode: ['highest', 'dom', 'specified'].includes(value.batchMode) ? value.batchMode : 'highest',
        batchQuality: normalizeAudioQuality(value.batchQuality),
        fallbackStrategy: value.fallbackStrategy === 'adaptive' ? 'adaptive' : 'highest',
        qualityMode: value.qualityMode === 'specified' ? 'specified' : 'dom',
        qualityFormats: readQualityFormats(value.qualityFormats),
        quality: value.quality,
        directory: value.directory,
      }));
    } catch (_) {}
  };
  return { read, write };
}
