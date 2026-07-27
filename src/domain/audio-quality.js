const definitions = [
  { key: 'medium', label: '\u6807\u51c6\u97f3\u8d28', aliases: ['medium', 'standard'] },
  { key: 'higher', label: '\u9ad8\u97f3\u8d28', aliases: ['higher'] },
  { key: 'highest', label: '\u6781\u9ad8\u97f3\u8d28', aliases: ['highest'] },
  { key: 'hi_res', label: 'Hi-Res\u97f3\u8d28', aliases: ['hi_res', 'hi-res', 'hires'] },
  { key: 'lossless', label: '\u65e0\u635f\u97f3\u8d28', aliases: ['lossless', 'flac'] },
  { key: 'spatial', label: '\u7a7a\u95f4\u97f3\u9891', aliases: ['spatial'] },
  { key: 'adapt', label: '\u81ea\u9002\u5e94', aliases: ['adapt'] },
  { key: 'adapt_lower', label: '\u81ea\u9002\u5e94\uff08\u4f4e\uff09', aliases: ['adapt_lower'] },
  { key: 'adapt_lowest', label: '\u81ea\u9002\u5e94\uff08\u6700\u4f4e\uff09', aliases: ['adapt_lowest'] },
];

const definitionByKey = new Map(definitions.map(item => [item.key, item]));
const aliasToKey = new Map(definitions.flatMap(item => item.aliases.map(alias => [alias, item.key])));

export function audioQualityOrder() {
  return definitions.map(item => item.key);
}

export function audioQualityLabelMap() {
  return Object.fromEntries(definitions.map(item => [item.key, item.label]));
}

export function normalizeAudioQuality(value) {
  const raw = String(value || '').trim().toLowerCase();
  return aliasToKey.get(raw) || raw;
}

export function audioQualityLabel(value) {
  const key = normalizeAudioQuality(value);
  return definitionByKey.get(key)?.label || key;
}

export function audioQualityOptions(playable) {
  const raw = Array.isArray(playable?.bit_rates)
    ? playable.bit_rates.map(item => item?.quality).filter(Boolean)
    : [];
  const available = [...new Set(raw.map(normalizeAudioQuality))]
    .filter(key => definitionByKey.has(key));
  const keys = available.length ? available : audioQualityOrder();
  return keys.map(key => ({ key, label: audioQualityLabel(key) }));
}

export function audioQualityMatches(actual, requested) {
  return normalizeAudioQuality(actual) === normalizeAudioQuality(requested);
}

export function bestAvailableAudioQuality(keys = []) {
  const available = new Set(keys.map(normalizeAudioQuality));
  const preference = ['spatial', 'lossless', 'hi_res', 'highest', 'higher', 'medium', 'adapt', 'adapt_lower', 'adapt_lowest'];
  return preference.find(key => available.has(key)) || '';
}

export function fallbackAudioQuality(keys = [], strategy = 'highest') {
  const available = keys.map(normalizeAudioQuality);
  if (strategy === 'adaptive' && available.includes('adapt')) return 'adapt';
  return bestAvailableAudioQuality(available);
}
