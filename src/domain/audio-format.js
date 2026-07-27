const formats = [
  { key: 'source', label: '\u9ed8\u8ba4\uff08\u6c7d\u6c34\u97f3\u4e50\u5bb9\u5668\uff09' },
  { key: 'm4a', label: 'M4A' },
  { key: 'mp3', label: 'MP3' },
  { key: 'flac', label: 'FLAC' },
  { key: 'wav', label: 'WAV' },
  { key: 'ogg', label: 'OGG' },
];

export function audioFormatOptions() {
  return formats.map(item => ({ ...item }));
}

export function normalizeAudioFormat(value) {
  const key = String(value || '').trim().toLowerCase();
  return formats.some(item => item.key === key) ? key : 'source';
}

export function audioFormatLabel(value) {
  const key = normalizeAudioFormat(value);
  return formats.find(item => item.key === key)?.label || formats[0].label;
}
