  const version = '1.4.0';
  const sectionMarker = 'data-soda-plugin-poc';
  const navMarker = 'data-soda-plugin-poc-nav';
  const rowMarker = 'data-soda-plugin-row';
  const menuMarker = 'data-soda-plugin-download-menu';
  const pluginActiveMarker = 'data-soda-plugin-active';
  const settingScope = 'data-v-71484893';
  const itemScope = 'data-v-fd51c153';
  const cardScope = 'data-v-3210cc0c';
  const pluginTitle = '\u63d2\u4ef6';
  const repositoryUrl = 'https://github.com/Acooldog/QiShuiMusicPlugins';
  const sponsorUrl = 'https://www.ifdian.net/a/Acooldog?utm_source=copylink&utm_medium=link';
  const downloadIconUrl = 'app://resources/soda-plugin-download.png';
  const downloadListIconUrl = 'app://resources/soda-plugin-list.png';
  const localBridgeUrl = 'http://127.0.0.1:18765';
  const downloadEventsUrl = `${localBridgeUrl}/events`;
  const localBridgeLauncherFallbackUrl = 'file:///M:/Soda%20Music/QiShuiMusicPlugins/qishui-start-bridge.vbs';
  const nativeMenuScope = 'data-v-6f2a15b2';
  const storageKey = 'soda-plugin-download-settings-v2';
  const downloadsStorageKey = 'soda-plugin-downloads-v1';
  const sidebarSectionMarker = 'data-soda-plugin-download-section';
  const sidebarItemMarker = 'data-soda-plugin-download-item';
  const downloadPageMarker = 'data-soda-plugin-download-page';
  const qualityOrder = audioQualityOrder();
  const qualityLabels = audioQualityLabelMap();
  const audioFormatDefaults = {
    batchMode: 'highest',
    batchQuality: 'highest',
    fallbackStrategy: 'highest',
    qualityMode: 'dom',
    qualityFormats: {
      medium: 'source',
      highest: 'source',
      lossless: 'source',
      spatial: 'source',
      hi_res: 'source',
    },
  };
  const visualModeStorageKey = 'soda-plugin-visual-mode-v1';
  const visualSettingsStorageKey = 'soda-plugin-visual-settings-v1';
  const audioSettingsStorageKey = 'soda-plugin-audio-settings-v1';
  const audioBandFrequencies = [31, 63, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
  const audioPresetOptions = [
    { key: 'none', label: '\u65e0', values: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
    { key: 'pop', label: '\u6d41\u884c', values: [1, 1, 0, -1, -1, 0, 1, 2, 2, 1] },
    { key: 'rock', label: '\u6447\u6eda', values: [4, 3, 1, -1, -2, -1, 1, 3, 4, 4] },
    { key: 'classical', label: '\u53e4\u5178', values: [3, 2, 1, 0, -1, -1, 0, 2, 3, 4] },
    { key: 'electronic', label: '\u7535\u5b50', values: [3, 2, 0, -1, -2, 1, 2, 3, 3, 2] },
  ];
  const nativeAudioEffectOptions = [
    ['none', '\u65e0'],
    ['intelligent', '\u667a\u80fd\u97f3\u6548'],
    ['super-bass', '\u8d85\u91cd\u4f4e\u97f3'],
    ['surround-360', '360\u73af\u7ed5'],
    ['clear-vocal', '\u6e05\u6f88\u4eba\u58f0'],
    ['three-d', '3D\u97f3\u6548'],
    ['hifi-live', 'HIFI\u73b0\u573a'],
    ['dynamic-electronic', '\u52a8\u611f\u7535\u97f3'],
    ['rock', '\u6447\u6eda\u97f3\u6548'],
    ['retro', '\u590d\u53e4\u5531\u7247'],
  ];
  const visualNativeModeKey = 'native';
  const visualModeKey = 'mineradio-lite';
  const visualDrawerMarker = 'data-soda-plugin-visual-drawer';
  const visualTriggerMarker = 'data-soda-plugin-visual-trigger';
  const visualStageMarker = 'data-soda-plugin-mineradio-stage';
  const visualFullscreenIconUrl = 'app://resources/soda-plugin-fullscreen.png';
  const visualShrinkIconUrl = 'app://resources/soda-plugin-shrink.png';
  const visualFullscreenMarker = 'data-soda-plugin-visual-fullscreen';
  const visualWallpaperDefaultPath = 'E:/SteamLibrary/steamapps/workshop/content/431960/876411152/FirstLove.mp4';
  const visualWallpaperPreviewPath = 'E:/SteamLibrary/steamapps/workshop/content/431960/876411152/preview.jpg';
  const visualRhythmEffects = [
    { key: 'ripple', label: '\u6c34\u6ce2\u7eb9' },
    { key: 'wave', label: '\u6ce2\u6d6a' },
    { key: 'pulse', label: '\u8109\u51b2' },
    { key: 'vortex', label: '\u65cb\u6da1' },
  ];
  const visualFullscreenDefaults = {
    coverX: 0,
    coverY: 0,
    lyricFont: 'Inter, "Noto Sans SC", "PingFang SC", "Microsoft YaHei", Arial, sans-serif',
    lyricColor: '#ffffff',
    lyricSize: 58,
    particleCount: 4096,
    rhythmEffect: 'ripple',
  };

  const settingsStore = createSettingsStore(window.localStorage, storageKey, {
    enabled: false,
    devTools: false,
    lyricsDownload: false,
    fullscreenBeta: false,
    batchMode: audioFormatDefaults.batchMode,
    batchQuality: audioFormatDefaults.batchQuality,
    fallbackStrategy: audioFormatDefaults.fallbackStrategy,
    qualityMode: audioFormatDefaults.qualityMode,
    qualityFormats: audioFormatDefaults.qualityFormats,
    quality: 'highest',
    directory: 'C:/QiShuiDownload',
  }, qualityLabels);
  const downloadRepository = createDownloadRepository(window.localStorage, downloadsStorageKey);
  const state = settingsStore.read();
  let downloads = downloadRepository.list();
  let downloadApplication;
  let lastPlayable;
  let lastRow;
  let lastMoreButton;
  let choiceMenu;
  let choiceAnchor;
  let boundPageHooks = false;
  let lastMenuDebugKey;
  let bridgeStatus = 'checking';
  let bridgeStatusTimer;
  let devToolsAutoOpenRequested = false;
  let downloadController;
  let taskbarController;
  let visualDrawer;
  let visualMode = loadVisualMode();
  let visualSettings = loadVisualSettings();
  let visualSettingsOpen = false;
  let visualStage;
  let visualStageCanvas;
  let visualStageCanvasWidth = 0;
  let visualStageCanvasHeight = 0;
  let visualStageCanvasRatio = 0;
  let visualStageImage;
  let visualStageImageSource;
  let visualBackground;
  let visualBackgroundSource;
  let visualStageCoverElement;
  let visualCoveredImage;
  let visualCoverContainer;
  let visualVirtualCoverAnchor;
  const visualCoverInlineStyleSnapshots = new Map();
  let visualCoverSourceRect;
  let visualStageMissingSince;
  let visualStageFrame;
  let visualStageResizeFrame;
  let visualStageLastFrame = 0;
  let visualStageHostElement;
  let visualStageTransitionProbeAt = 0;
  let visualStageParticles = [];
  let visualParticleBuildSignature;
  let visualParticleDensityFullscreen = false;
  let visualFullscreenCanvas;
  let visualFullscreenSurface;
  let visualFullscreenCanvasWidth = 0;
  let visualFullscreenCanvasHeight = 0;
  let visualFullscreenCanvasRatio = 0;
  let visualNativeCoverSyncAt = 0;
  let visualFullscreenLyricText = '';
  let visualFullscreenReferenceCoverRect;
  let visualFullscreenLyricStartedAt = 0;
  let visualFullscreenLyricRect;
  let visualFullscreenMineradioStage;
  let visualFullscreenMineradioWrap;
  let visualFullscreenMineradioLine;
  let visualFullscreenMineradioLineText = '';
  let visualLyricsStageSurface;
  let visualLyricsStageViewport;
  let visualLyricsStageHost;
  let visualLyricsStageLines = [];
  let visualLyricsStageExitLine;
  let visualLyricsStageText = '';
  let visualLyricsStageStartedAt = 0;
  let visualLyricsStageFrame;
  let visualLyricsStageBeat = 0;
  let visualLyricsStagePulse = 0;
  let visualNoLyricsActive = false;
  let visualNoLyricsCandidateSince;
  let visualNoLyricsHost;
  let visualNoLyricsDetails = [];
  const visualFullscreenMineradioLive = {
    lift: 0,
    scale: 1,
    glow: 0,
    spark: 0,
  };
  let visualFullscreenLyricOffset = { x: 0, y: 0 };
  let visualSelectionBox;
  let visualSelectedElement;
  let visualSelectedKind;
  let visualSelectionDrag;
  let visualSelectionCoverOffset = { x: 0, y: 0 };
  let visualSelectionReferenceCoverOffset = { x: 0, y: 0 };
  let visualSelectionLyricOffset = { x: 0, y: 0 };
  let visualSelectionLyricOriginalTransform;
  let visualSelectionSaveFrame;
  let visualSelectionBound = false;
  let visualAudioContext;
  let visualAudioSource;
  let visualAudioAnalyser;
  let visualAudioData;
  let visualAudioElement;
  let visualAudioUnavailable = false;
  let visualAudioPreviousSpectrum;
  let visualAudioPreviousEnergy = 0;
  let visualAudioPulse = 0;
  let visualAudioLowShelf;
  let visualAudioHighShelf;
  let visualAudioFilters = [];
  let visualAudioDryGain;
  let visualAudioWetGain;
  let visualAudioDelay;
  let visualAudioFeedback;
  let visualAudioOutputGain;
  let audioDialog;
  let visualResizeBound = false;
  let visualFullscreenButton;
  let visualFullscreenProgress = 0;
  let visualFullscreenTarget = false;
  let visualFullscreenAnimating = false;
  let visualFullscreenTransitionFrom = 0;
  let visualFullscreenTransitionStartedAt = 0;
  let visualFullscreenFinishTimer;
  const visualFullscreenTransitionDuration = 420;
  const visualFullscreenParticleMultiplier = 2.4;
  const visualStageRerenderGraceMs = 3500;
  const visualRhythmPoints = [
    { seed: 0.17, speed: 0.82, radius: 0.13 },
    { seed: 1.31, speed: -0.67, radius: 0.16 },
    { seed: 2.73, speed: 1.11, radius: 0.11 },
    { seed: 4.02, speed: -0.94, radius: 0.14 },
    { seed: 5.41, speed: 0.58, radius: 0.1 },
  ];
