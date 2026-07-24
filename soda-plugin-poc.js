(() => {
  var __require = /* @__PURE__ */ ((x) => typeof require !== "undefined" ? require : typeof Proxy !== "undefined" ? new Proxy(x, {
    get: (a, b) => (typeof require !== "undefined" ? require : a)[b]
  }) : x)(function(x) {
    if (typeof require !== "undefined") return require.apply(this, arguments);
    throw Error('Dynamic require of "' + x + '" is not supported');
  });

  // src/domain/download-record.js
  function createDownloadRecord(input = {}) {
    return {
      ...input,
      jobId: String(input.jobId || ""),
      title: String(input.title || "\u672A\u77E5\u6B4C\u66F2"),
      artist: String(input.artist || ""),
      album: String(input.album || ""),
      cover: input.cover || null,
      quality: String(input.quality || ""),
      status: input.status || "downloading",
      progress: Number.isFinite(Number(input.progress)) ? Number(input.progress) : 0,
      phase: String(input.phase || "\u6B63\u5728\u4E0B\u8F7D"),
      createdAt: Number(input.createdAt) || Date.now()
    };
  }

  // src/application/download-service.js
  function createDownloadApplicationService(deps) {
    return {
      async start(playable, row) {
        if (!playable) return;
        if (deps.state.downloading) {
          deps.log("download-skipped-busy", { playable: deps.summarize(playable) });
          deps.notify("\u4E0A\u4E00\u4E2A\u4E0B\u8F7D\u4ECD\u5728\u8FDB\u884C");
          return;
        }
        deps.state.downloading = true;
        const jobId = deps.makeJobId();
        const title = deps.cleanText(playable.name) || "\u672A\u77E5\u6B4C\u66F2";
        const artist = deps.cleanText((playable.artists || []).map((item) => item?.name).filter(Boolean).join(" / "));
        const album = deps.cleanText(playable.album?.name || "");
        const availableQualities = Array.isArray(playable.bit_rates) ? deps.qualityOptions(playable).map((option) => option.key) : [];
        const selectedQuality = deps.state.quality === "hi_res" ? "highest" : deps.state.quality;
        if (availableQualities.length && !availableQualities.includes(selectedQuality)) {
          deps.log("download-quality-unavailable", {
            title,
            selected: selectedQuality,
            available: availableQualities
          });
          deps.state.downloading = false;
          deps.notify(`\u5F53\u524D\u6B4C\u66F2\u4E0D\u652F\u6301${deps.qualityLabels[selectedQuality] || selectedQuality}`);
          return;
        }
        const record = createDownloadRecord({
          jobId,
          title,
          artist,
          album,
          cover: playable.cover_url || null,
          quality: deps.state.quality,
          status: "downloading",
          progress: 0,
          phase: "\u6B63\u5728\u4E0B\u8F7D"
        });
        deps.setRecords([record, ...deps.records()].slice(0, 100));
        deps.render();
        deps.notify(`\u6B63\u5728\u4E0B\u8F7D\uFF1A${title}`);
        try {
          await deps.cache.prepare(playable, row);
          deps.log("restore-start", {
            jobId,
            trackId: playable.id,
            quality: deps.state.quality,
            outputDir: deps.state.directory
          });
          const result = await deps.bridge.restore({
            jobId,
            trackId: playable.id,
            quality: deps.state.quality,
            outputDir: deps.state.directory,
            title,
            artist,
            album
          });
          deps.log("restore-finished", {
            jobId,
            trackId: playable.id,
            chunkId: result.chunkId || "",
            quality: deps.state.quality,
            output: result.output || ""
          });
          deps.update(jobId, {
            status: "completed",
            progress: 100,
            phase: "\u4E0B\u8F7D\u5B8C\u6210",
            chunkId: result.chunkId || "",
            output: result.output || "",
            validated: result.validated === true
          });
          deps.notify(`\u4E0B\u8F7D\u5B8C\u6210\uFF1A${result.output || title}`, true);
        } catch (error) {
          deps.update(jobId, {
            status: "failed",
            progress: 100,
            phase: "\u4E0B\u8F7D\u5931\u8D25",
            error: error?.message || String(error)
          });
          deps.log("download-error", {
            jobId,
            message: error?.message || String(error),
            playable: deps.summarize(playable),
            quality: deps.state.quality
          });
          deps.notify(`\u4E0B\u8F7D\u5931\u8D25\uFF1A${error?.message || String(error)}`);
        } finally {
          deps.state.downloading = false;
        }
      }
    };
  }

  // src/infrastructure/settings-store.js
  function createSettingsStore(storage, key, defaults, qualityLabels = {}) {
    const read = () => {
      try {
        const stored = JSON.parse(storage.getItem(key) || "{}");
        if (!stored || typeof stored !== "object" || Array.isArray(stored)) return { ...defaults };
        const storedQuality = stored.quality === "hi_res" ? "highest" : stored.quality;
        return {
          enabled: stored.enabled === true,
          quality: typeof storedQuality === "string" && qualityLabels[storedQuality] ? storedQuality : defaults.quality,
          directory: typeof stored.directory === "string" && stored.directory.trim().length <= 32768 && stored.directory.trim() ? stored.directory.trim() : defaults.directory
        };
      } catch (_) {
        return { ...defaults };
      }
    };
    const write = (value) => {
      try {
        storage.setItem(key, JSON.stringify({
          enabled: Boolean(value.enabled),
          quality: value.quality,
          directory: value.directory
        }));
      } catch (_) {
      }
    };
    return { read, write };
  }

  // src/infrastructure/download-repository.js
  function createDownloadRepository(storage, key) {
    let records = [];
    try {
      const stored = JSON.parse(storage.getItem(key) || "[]");
      if (Array.isArray(stored)) {
        records = stored.filter((item) => item && typeof item.jobId === "string").slice(0, 100).map(createDownloadRecord);
      }
    } catch (_) {
    }
    return {
      list: () => records,
      replace(next) {
        records = Array.isArray(next) ? next.slice(0, 100) : [];
        try {
          storage.setItem(key, JSON.stringify(records));
        } catch (_) {
        }
      }
    };
  }

  // src/infrastructure/bridge-client.js
  function createBridgeClient(request) {
    return {
      restore(input) {
        return request("restore", input);
      }
    };
  }
  function createNativeCacheGateway(prepare) {
    return { prepare };
  }

  // src/infrastructure/taskbar-controller.js
  function createTaskbarController(deps) {
    const state = {
      signature: "",
      windowHandle: void 0,
      originalTitle: "",
      coverSource: ""
    };
    function marker(element) {
      return [
        element?.className,
        element?.getAttribute?.("aria-label"),
        element?.getAttribute?.("title"),
        element?.getAttribute?.("data-testid"),
        element?.textContent
      ].map((value) => String(value || "")).join(" ").toLowerCase();
    }
    function getWindowHandle() {
      if (state.windowHandle && (typeof state.windowHandle.isDestroyed !== "function" || !state.windowHandle.isDestroyed())) {
        return state.windowHandle;
      }
      const electron = deps.getNodeRuntime?.()?.electron;
      const candidates = [
        () => electron?.remote?.getCurrentWindow?.(),
        () => electron?.BrowserWindow?.getFocusedWindow?.(),
        () => electron?.BrowserWindow?.getAllWindows?.()?.[0],
        () => deps.window?.electronAPI?.getCurrentWindow?.()
      ];
      for (const resolve of candidates) {
        try {
          const handle = resolve();
          if (handle && typeof handle.setThumbarButtons === "function") {
            state.windowHandle = handle;
            return handle;
          }
        } catch (_) {
        }
      }
      return void 0;
    }
    function icon(svg2) {
      const nativeImage = deps.getNodeRuntime?.()?.electron?.nativeImage;
      if (!nativeImage?.createFromDataURL) return void 0;
      try {
        return nativeImage.createFromDataURL(`data:image/svg+xml;base64,${deps.window.btoa(svg2)}`);
      } catch (_) {
        return void 0;
      }
    }
    function svg(kind, active = false) {
      const paths = {
        previous: '<path d="M7 4v16M19 5l-8 7 8 7z"/>',
        next: '<path d="M17 4v16M5 5l8 7-8 7z"/>',
        play: '<path d="M8 4l11 8-11 8z" fill="#f7f7f7" stroke="none"/>',
        pause: '<path d="M7 5h4v14H7zM13 5h4v14h-4z" fill="#f7f7f7" stroke="none"/>',
        heart: '<path d="M12 20S4 15.4 4 9.7C4 6.9 5.9 5 8.3 5c1.5 0 2.9.8 3.7 2 0.8-1.2 2.2-2 3.7-2C18.1 5 20 6.9 20 9.7 20 15.4 12 20 12 20z"/>'
      };
      const heart = kind === "heart";
      return `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="${heart && active ? "#f04268" : "none"}" stroke="#f7f7f7" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${paths[kind] || paths.play}</svg>`;
    }
    function findControl(action, player) {
      const patterns = {
        previous: /previous|prev|skip[-_ ]?back|\u4e0a\u4e00\u9996|\u4e0a\u4e00\u66f2|\u4e0a\u4e00\u4e2a/i,
        next: /next|skip[-_ ]?forward|\u4e0b\u4e00\u9996|\u4e0b\u4e00\u66f2|\u4e0b\u4e00\u4e2a/i,
        toggle: /pause|play|\u6682\u505c|\u64ad\u653e/i,
        like: /like|favorite|heart|\u559c\u6b22|\u6536\u85cf|\u70b9\u8d5e/i
      };
      const pattern = patterns[action];
      return pattern && player ? [...player.querySelectorAll('button, [role="button"], .button, .icon')].filter((button) => !button.closest(".soda-plugin")).find((button) => pattern.test(marker(button))) : void 0;
    }
    function clickControl(action) {
      const player = deps.document.querySelector('.bottom-player, [class*="bottom-player"]');
      const button = findControl(action, player);
      if (!button) {
        deps.debugLog("taskbar-control-missing", { action, player: deps.describeElement(player) });
        return false;
      }
      button.click();
      deps.debugLog("taskbar-control-click", { action, button: deps.describeElement(button) });
      return true;
    }
    function isLiked(player) {
      const button = findControl("like", player);
      return Boolean(button && (button.getAttribute("aria-pressed") === "true" || button.classList.contains("active") || button.classList.contains("liked") || /filled|liked|active|selected|pink|red/i.test(marker(button))));
    }
    async function updateCover(windowHandle, playable, source) {
      if (!source || source === state.coverSource) return;
      state.coverSource = source;
      try {
        const response = await deps.window.fetch(source, { cache: "force-cache" });
        if (!response.ok) return;
        const blob = await response.blob();
        const reader = new deps.window.FileReader();
        const dataUrl = await new Promise((resolve, reject) => {
          reader.onload = () => resolve(reader.result);
          reader.onerror = reject;
          reader.readAsDataURL(blob);
        });
        const nativeImage = deps.getNodeRuntime?.()?.electron?.nativeImage;
        const overlay = nativeImage?.createFromDataURL?.(String(dataUrl));
        if (overlay && typeof windowHandle.setOverlayIcon === "function") {
          windowHandle.setOverlayIcon(overlay, playable.name || "\u6B4C\u66F2\u5C01\u9762");
        }
      } catch (error) {
        deps.debugLog("taskbar-cover-error", { message: error?.message || String(error) });
      }
    }
    function sync() {
      const player = deps.document.querySelector('.bottom-player, [class*="bottom-player"]');
      const playable = deps.playableFromPlayer(player) || deps.getLastPlayable?.();
      const windowHandle = getWindowHandle();
      if (!windowHandle || !playable) {
        if (!windowHandle && state.signature !== "unavailable") {
          state.signature = "unavailable";
          deps.debugLog("taskbar-preview-unavailable", { reason: "electron-window-api-missing" });
        }
        return;
      }
      const audio = deps.document.querySelector("audio");
      const playing = Boolean(audio && !audio.paused && !audio.ended) || Boolean(findControl("toggle", player)?.getAttribute("aria-label")?.match(/\u6682\u505c|pause/i)) || /playing|playing-state|is-playing/i.test(marker(player));
      const liked = isLiked(player);
      const signature = `${playable.name}|${playing ? "playing" : "paused"}|${liked ? "liked" : "plain"}`;
      if (signature === state.signature) return;
      state.signature = signature;
      if (!state.originalTitle) state.originalTitle = deps.document.title || "\u6C7D\u6C34\u97F3\u4E50";
      try {
        windowHandle.setTitle?.(playable.name || state.originalTitle);
        const buttons = [
          { tooltip: "\u4E0A\u4E00\u9996", icon: icon(svg("previous")), click: () => clickControl("previous") },
          { tooltip: playing ? "\u6682\u505C" : "\u64AD\u653E", icon: icon(svg(playing ? "pause" : "play")), click: () => clickControl("toggle") },
          { tooltip: "\u4E0B\u4E00\u9996", icon: icon(svg("next")), click: () => clickControl("next") },
          { tooltip: liked ? "\u53D6\u6D88\u70B9\u8D5E" : "\u70B9\u8D5E", icon: icon(svg("heart", liked)), click: () => clickControl("like") }
        ].filter((button) => button.icon);
        if (buttons.length === 4) windowHandle.setThumbarButtons(buttons);
        const playerImage = player?.querySelector("img[src], img[currentSrc]");
        const lastPlayable = deps.getLastPlayable?.();
        const matchingPlayable = lastPlayable && deps.cleanSongText(lastPlayable.name) === deps.cleanSongText(playable.name) ? lastPlayable : playable;
        const cover = deps.coverUrl(matchingPlayable, 256) || playerImage?.currentSrc || playerImage?.src;
        updateCover(windowHandle, playable, cover);
        deps.debugLog("taskbar-preview-sync", { title: playable.name, playing, liked, hasCover: Boolean(cover) });
      } catch (error) {
        deps.debugLog("taskbar-preview-error", { message: error?.message || String(error) });
      }
    }
    return { sync };
  }

  // src/presentation/plugin-runtime.js
  (() => {
    const version = "11";
    const sectionMarker = "data-soda-plugin-poc";
    const navMarker = "data-soda-plugin-poc-nav";
    const rowMarker = "data-soda-plugin-row";
    const menuMarker = "data-soda-plugin-download-menu";
    const pluginActiveMarker = "data-soda-plugin-active";
    const settingScope = "data-v-71484893";
    const itemScope = "data-v-fd51c153";
    const cardScope = "data-v-3210cc0c";
    const pluginTitle = "\u63D2\u4EF6";
    const repositoryUrl = "https://github.com/Acooldog/QiShuiMusicPlugins";
    const downloadIconUrl = "app://resources/soda-plugin-download.png";
    const downloadListIconUrl = "app://resources/soda-plugin-list.png";
    const localBridgeUrl = "http://127.0.0.1:18765";
    const downloadEventsUrl = `${localBridgeUrl}/events`;
    const localBridgeLauncherUrl = "file:///D:/A_python/QISHUI/qishui-start-bridge.vbs";
    const nativeMenuScope = "data-v-6f2a15b2";
    const storageKey = "soda-plugin-download-settings-v2";
    const downloadsStorageKey = "soda-plugin-downloads-v1";
    const sidebarSectionMarker = "data-soda-plugin-download-section";
    const sidebarItemMarker = "data-soda-plugin-download-item";
    const downloadPageMarker = "data-soda-plugin-download-page";
    const topSettingsMarker = "data-soda-plugin-top-settings";
    const qualityOrder = ["medium", "higher", "highest", "lossless", "spatial", "adapt", "adapt_lower", "adapt_lowest"];
    const qualityLabels = {
      medium: "\u6807\u51C6\u97F3\u8D28",
      higher: "\u9AD8\u97F3\u8D28",
      highest: "\u6781\u9AD8\u97F3\u8D28",
      lossless: "\u65E0\u635F\u97F3\u8D28",
      spatial: "\u7A7A\u95F4\u97F3\u9891",
      adapt: "\u81EA\u9002\u5E94",
      adapt_lower: "\u81EA\u9002\u5E94\uFF08\u4F4E\uFF09",
      adapt_lowest: "\u81EA\u9002\u5E94\uFF08\u6700\u4F4E\uFF09"
    };
    const visualModeStorageKey = "soda-plugin-visual-mode-v1";
    const visualSettingsStorageKey = "soda-plugin-visual-settings-v1";
    const audioSettingsStorageKey = "soda-plugin-audio-settings-v1";
    const audioBandFrequencies = [31, 63, 125, 250, 500, 1e3, 2e3, 4e3, 8e3, 16e3];
    const audioPresetOptions = [
      { key: "none", label: "\u65E0", values: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
      { key: "pop", label: "\u6D41\u884C", values: [1, 1, 0, -1, -1, 0, 1, 2, 2, 1] },
      { key: "rock", label: "\u6447\u6EDA", values: [4, 3, 1, -1, -2, -1, 1, 3, 4, 4] },
      { key: "classical", label: "\u53E4\u5178", values: [3, 2, 1, 0, -1, -1, 0, 2, 3, 4] },
      { key: "electronic", label: "\u7535\u5B50", values: [3, 2, 0, -1, -2, 1, 2, 3, 3, 2] }
    ];
    const nativeAudioEffectOptions = [
      ["none", "\u65E0"],
      ["intelligent", "\u667A\u80FD\u97F3\u6548"],
      ["super-bass", "\u8D85\u91CD\u4F4E\u97F3"],
      ["surround-360", "360\u73AF\u7ED5"],
      ["clear-vocal", "\u6E05\u6F88\u4EBA\u58F0"],
      ["three-d", "3D\u97F3\u6548"],
      ["hifi-live", "HIFI\u73B0\u573A"],
      ["dynamic-electronic", "\u52A8\u611F\u7535\u97F3"],
      ["rock", "\u6447\u6EDA\u97F3\u6548"],
      ["retro", "\u590D\u53E4\u5531\u7247"]
    ];
    const visualNativeModeKey = "native";
    const visualModeKey = "mineradio-lite";
    const visualDrawerMarker = "data-soda-plugin-visual-drawer";
    const visualTriggerMarker = "data-soda-plugin-visual-trigger";
    const visualStageMarker = "data-soda-plugin-mineradio-stage";
    const visualSettingsIconUrl = "app://resources/soda-plugin-settings.png";
    const visualFullscreenIconUrl = "app://resources/soda-plugin-fullscreen.png";
    const visualShrinkIconUrl = "app://resources/soda-plugin-shrink.png";
    const visualFullscreenMarker = "data-soda-plugin-visual-fullscreen";
    const visualWallpaperDefaultPath = "E:/SteamLibrary/steamapps/workshop/content/431960/876411152/FirstLove.mp4";
    const visualWallpaperPreviewPath = "E:/SteamLibrary/steamapps/workshop/content/431960/876411152/preview.jpg";
    const visualRhythmEffects = [
      { key: "ripple", label: "\u6C34\u6CE2\u7EB9" },
      { key: "wave", label: "\u6CE2\u6D6A" },
      { key: "pulse", label: "\u8109\u51B2" },
      { key: "vortex", label: "\u65CB\u6DA1" }
    ];
    const visualFullscreenDefaults = {
      coverX: 0,
      coverY: 0,
      lyricFont: 'Inter, "Noto Sans SC", "PingFang SC", "Microsoft YaHei", Arial, sans-serif',
      lyricColor: "#ffffff",
      lyricSize: 58,
      particleCount: 4096,
      rhythmEffect: "ripple"
    };
    const settingsStore = createSettingsStore(window.localStorage, storageKey, {
      enabled: false,
      quality: "highest",
      directory: "C:/QiShuiDownload"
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
    let bridgeStatus = "checking";
    let bridgeStatusTimer;
    let devToolsAutoOpenRequested = false;
    let downloadEvents;
    let downloadEventsRetryTimer;
    let downloadPage;
    let downloadTab = "downloading";
    let downloadSidebar;
    let downloadContextMenu;
    let topSettingsButton;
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
    const visualCoverInlineStyleSnapshots = /* @__PURE__ */ new Map();
    let visualCoverSourceRect;
    let visualStageMissingSince;
    let visualStageFrame;
    let visualStageLastFrame = 0;
    let visualStageHostElement;
    let visualStageTransitionProbeAt = 0;
    let visualStageParticles = [];
    let visualParticleBuildSignature;
    let visualParticleDensityFullscreen = false;
    let visualFullscreenCanvas;
    let visualFullscreenSurface;
    let visualFullscreenParticles = [];
    let visualFullscreenCanvasWidth = 0;
    let visualFullscreenCanvasHeight = 0;
    let visualFullscreenCanvasRatio = 0;
    let visualNativeCoverSyncAt = 0;
    let visualFullscreenLyricText = "";
    let visualFullscreenReferenceCoverRect;
    let visualFullscreenLyricStartedAt = 0;
    let visualFullscreenLyricRect;
    let visualFullscreenMineradioStage;
    let visualFullscreenMineradioWrap;
    let visualFullscreenMineradioLine;
    let visualFullscreenMineradioLineText = "";
    const visualFullscreenMineradioLive = {
      lift: 0,
      scale: 1,
      glow: 0,
      spark: 0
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
      { seed: 5.41, speed: 0.58, radius: 0.1 }
    ];
    const ignoredDownloadJobs = /* @__PURE__ */ new Set();
    function debugLog(event, detail = {}) {
      const record = { at: (/* @__PURE__ */ new Date()).toISOString(), event, detail };
      try {
        const previous = JSON.parse(localStorage.getItem("soda-plugin-debug-log-v1") || "[]");
        const entries = Array.isArray(previous) ? previous.slice(-79) : [];
        entries.push(record);
        localStorage.setItem("soda-plugin-debug-log-v1", JSON.stringify(entries));
      } catch (_) {
      }
      try {
        console.info("[SodaPlugin]", event, detail);
      } catch (_) {
      }
    }
    function loadState() {
      return settingsStore.read();
    }
    function loadDownloads() {
      return downloadRepository.list();
    }
    function saveDownloads() {
      downloadRepository.replace(downloads);
    }
    function makeJobId() {
      return `qishui-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    }
    function saveState() {
      settingsStore.write(state);
    }
    function delay(milliseconds) {
      return new Promise((resolve) => window.setTimeout(resolve, milliseconds));
    }
    function loadVisualMode() {
      try {
        const stored = localStorage.getItem(visualModeStorageKey);
        return stored === visualModeKey ? visualModeKey : visualNativeModeKey;
      } catch (_) {
        return visualNativeModeKey;
      }
    }
    function saveVisualMode() {
      try {
        if (visualMode) localStorage.setItem(visualModeStorageKey, visualMode);
        else localStorage.removeItem(visualModeStorageKey);
      } catch (_) {
      }
    }
    function loadVisualSettings() {
      const defaults = {
        coverX: 0,
        coverY: 0,
        lyricFont: "MiSans, -apple-system, BlinkMacSystemFont, sans-serif",
        lyricColor: "#ffffff",
        lyricSize: 30,
        particleCount: 2048,
        rhythmEffect: "ripple",
        backgroundPath: visualWallpaperDefaultPath,
        backgroundBlur: 12,
        disableNativeLyricsBackdrop: false
      };
      try {
        const stored = JSON.parse(localStorage.getItem(visualSettingsStorageKey) || "{}");
        return {
          coverX: Number.isFinite(Number(stored.coverX)) ? Math.max(-50, Math.min(50, Number(stored.coverX))) : defaults.coverX,
          coverY: Number.isFinite(Number(stored.coverY)) ? Math.max(-50, Math.min(50, Number(stored.coverY))) : defaults.coverY,
          lyricFont: typeof stored.lyricFont === "string" && stored.lyricFont ? stored.lyricFont : defaults.lyricFont,
          lyricColor: /^#[0-9a-f]{6}$/i.test(stored.lyricColor || "") ? stored.lyricColor : defaults.lyricColor,
          lyricSize: Number.isFinite(Number(stored.lyricSize)) ? Math.max(16, Math.min(64, Number(stored.lyricSize))) : defaults.lyricSize,
          particleCount: Number.isFinite(Number(stored.particleCount)) ? Math.max(256, Math.min(4096, Math.round(Number(stored.particleCount) / 128) * 128)) : defaults.particleCount,
          rhythmEffect: visualRhythmEffects.some((effect) => effect.key === stored.rhythmEffect) ? stored.rhythmEffect : defaults.rhythmEffect,
          backgroundPath: typeof stored.backgroundPath === "string" && stored.backgroundPath.trim() ? stored.backgroundPath.trim() : defaults.backgroundPath,
          backgroundBlur: Number.isFinite(Number(stored.backgroundBlur)) ? Math.max(0, Math.min(32, Math.round(Number(stored.backgroundBlur)))) : defaults.backgroundBlur,
          disableNativeLyricsBackdrop: stored.disableNativeLyricsBackdrop === true
        };
      } catch (_) {
        return defaults;
      }
    }
    function saveVisualSettings() {
      try {
        localStorage.setItem(visualSettingsStorageKey, JSON.stringify(visualSettings));
      } catch (_) {
      }
    }
    function defaultAudioSettings() {
      return {
        preset: "none",
        bands: audioBandFrequencies.map(() => 0),
        low: 0,
        high: 0,
        ambienceDepth: 0,
        ambienceStrength: 0,
        ambience: "none",
        nativeEffect: "none"
      };
    }
    function loadAudioSettings() {
      const defaults = defaultAudioSettings();
      try {
        const stored = JSON.parse(localStorage.getItem(audioSettingsStorageKey) || "{}");
        const bands = Array.isArray(stored.bands) && stored.bands.length === audioBandFrequencies.length ? stored.bands.map((value) => Math.max(-12, Math.min(12, Number(value) || 0))) : defaults.bands;
        return {
          preset: audioPresetOptions.some((option) => option.key === stored.preset) ? stored.preset : "none",
          bands,
          low: Math.max(-12, Math.min(12, Number(stored.low) || 0)),
          high: Math.max(-12, Math.min(12, Number(stored.high) || 0)),
          ambienceDepth: Math.max(0, Math.min(100, Number(stored.ambienceDepth) || 0)),
          ambienceStrength: Math.max(0, Math.min(100, Number(stored.ambienceStrength) || 0)),
          ambience: typeof stored.ambience === "string" && stored.ambience ? stored.ambience : "none",
          nativeEffect: nativeAudioEffectOptions.some(([key]) => key === stored.nativeEffect) ? stored.nativeEffect : "none"
        };
      } catch (_) {
        return defaults;
      }
    }
    const audioSettings = loadAudioSettings();
    function saveAudioSettings() {
      try {
        localStorage.setItem(audioSettingsStorageKey, JSON.stringify(audioSettings));
      } catch (_) {
      }
      applyAudioSettingsToGraph();
    }
    function clampAudioValue(value, min, max) {
      return Math.max(min, Math.min(max, Number(value) || 0));
    }
    function localPathToFileUrl(path) {
      const value = String(path || "").trim();
      if (!value) return "";
      if (/^(?:file|app|https?):\/\//i.test(value)) return value;
      return `file:///${value.replace(/\\/g, "/")}`;
    }
    function stopVisualBackground() {
      if (!visualBackground) return;
      visualBackground.pause();
      visualBackground.removeAttribute("src");
      visualBackground.load();
      visualBackground.remove();
      visualBackground = void 0;
      visualBackgroundSource = void 0;
    }
    function syncVisualBackground() {
      if (visualMode !== visualModeKey) {
        stopVisualBackground();
        return;
      }
      const source = localPathToFileUrl(visualSettings.backgroundPath);
      if (!source) {
        stopVisualBackground();
        return;
      }
      if (!visualBackground) {
        visualBackground = document.createElement("video");
        visualBackground.className = "soda-plugin-mineradio-background";
        visualBackground.muted = true;
        visualBackground.loop = true;
        visualBackground.autoplay = true;
        visualBackground.playsInline = true;
        visualBackground.preload = "auto";
        visualBackground.setAttribute("aria-hidden", "true");
        document.body.appendChild(visualBackground);
      }
      visualBackground.style.setProperty("--soda-plugin-background-blur", `${visualSettings.backgroundBlur}px`);
      visualBackground.poster = localPathToFileUrl(visualWallpaperPreviewPath);
      if (visualBackgroundSource !== source) {
        visualBackgroundSource = source;
        visualBackground.src = source;
        visualBackground.load();
        debugLog("visual-background-source", { source });
      }
      visualBackground.play().catch((error) => {
        debugLog("visual-background-play-error", { message: String(error?.message || error) });
      });
    }
    function syncNativeLyricsBackdrop(host = visibleLyricsHost()) {
      document.querySelectorAll(".soda-plugin-native-lyrics-backdrop-disabled").forEach((node) => {
        node.classList.remove("soda-plugin-native-lyrics-backdrop-disabled");
      });
      if (!visualSettings.disableNativeLyricsBackdrop || !host) return;
      const candidates = [host];
      let cursor = host.parentElement;
      for (let depth = 0; cursor && cursor !== document.body && depth < 6; depth += 1, cursor = cursor.parentElement) {
        candidates.push(cursor);
      }
      const applied = candidates.filter((node) => {
        if (!node || node === visualStage || node === visualBackground || node.hasAttribute(visualStageMarker)) return false;
        const rect = node.getBoundingClientRect();
        return rect.width >= window.innerWidth * 0.55 && rect.height >= window.innerHeight * 0.35;
      });
      applied.forEach((node) => node.classList.add("soda-plugin-native-lyrics-backdrop-disabled"));
      if (applied.length) {
        debugLog("native-lyrics-backdrop-disabled", {
          count: applied.length,
          nodes: applied.slice(0, 4).map((node) => describeElement(node))
        });
      }
    }
    function applyVisualSettings(host) {
      if (!host) return;
      const presentation = visualPresentationSettings();
      host.style.setProperty("--soda-plugin-lyrics-color", presentation.lyricColor);
      host.style.setProperty("--soda-plugin-lyrics-font", presentation.lyricFont);
      host.style.setProperty("--soda-plugin-lyrics-size", `${presentation.lyricSize}px`);
      syncNativeLyricsBackdrop(host);
      syncVisualBackground();
    }
    function createVisualSettingRow(labelText, control) {
      const row = document.createElement("label");
      row.className = "soda-plugin-visual-setting-row";
      const label = document.createElement("span");
      label.textContent = labelText;
      row.append(label, control);
      return row;
    }
    function closeVisualSettings() {
      visualSettingsOpen = false;
      if (!visualDrawer) return;
      visualDrawer.card?.classList.remove("settings-open");
      visualDrawer.settingsPanel.hidden = true;
    }
    function openVisualSettings() {
      if (!visualDrawer || shouldUseFullscreenParticleDensity()) return;
      visualSettingsOpen = true;
      visualDrawer.card?.classList.add("settings-open");
      visualDrawer.settingsPanel.hidden = false;
      visualDrawer.coverX.value = String(visualSettings.coverX);
      visualDrawer.coverY.value = String(visualSettings.coverY);
      visualDrawer.lyricFont.value = visualSettings.lyricFont;
      visualDrawer.lyricColor.value = visualSettings.lyricColor;
      visualDrawer.lyricSize.value = String(visualSettings.lyricSize);
      visualDrawer.particleCount.value = String(visualSettings.particleCount);
      visualDrawer.rhythmEffect.value = visualSettings.rhythmEffect;
      visualDrawer.backgroundPath.value = visualSettings.backgroundPath;
      visualDrawer.backgroundBlur.value = String(visualSettings.backgroundBlur);
      visualDrawer.nativeBackdrop.value = visualSettings.disableNativeLyricsBackdrop ? "disabled" : "keep";
    }
    function bindVisualSetting(control, key, transform = (value) => value) {
      const eventName = control.tagName === "SELECT" ? "change" : "input";
      control.addEventListener(eventName, () => {
        if (shouldUseFullscreenParticleDensity() && key !== "backgroundPath" && key !== "backgroundBlur") return;
        visualSettings[key] = transform(control.value);
        saveVisualSettings();
        applyVisualSettings(visibleLyricsHost());
        if (key === "backgroundPath" || key === "backgroundBlur") syncVisualBackground();
        if ((key === "coverX" || key === "coverY" || key === "particleCount") && visualStageImage) {
          buildCoverParticles(visualStageImage);
        }
      });
    }
    function visibleLyricsHost() {
      const candidates = [...document.querySelectorAll(
        '.lyric, .lyrics, [class*="lyric"], [class*="lyrics"], [data-testid*="lyric"]'
      )];
      return candidates.filter((element) => {
        if (!element || element.closest(".bottom-player")) return false;
        const rect = element.getBoundingClientRect();
        const style = window.getComputedStyle(element);
        return rect.width > 240 && rect.height > 120 && style.display !== "none" && style.visibility !== "hidden";
      }).sort((left, right) => {
        const leftRect = left.getBoundingClientRect();
        const rightRect = right.getBoundingClientRect();
        return rightRect.width * rightRect.height - leftRect.width * leftRect.height;
      })[0];
    }
    function visibleCoverElement(host) {
      const cachedCover = visualCoverContainer?.classList.contains("soda-plugin-particle-cover-source-hidden") ? visualCoverContainer?.querySelector("img[src], img[currentSrc]") || visualCoveredImage : void 0;
      const candidates = [...document.querySelectorAll("img[src], img[currentSrc]")].filter((element) => {
        if (!element || element.closest(".bottom-player") || element.closest(`[${visualDrawerMarker}]`)) return false;
        const rect = element.getBoundingClientRect();
        const style = window.getComputedStyle(element);
        const ratio = rect.width / Math.max(1, rect.height);
        return rect.width >= 160 && rect.height >= 160 && ratio > 0.72 && ratio < 1.38 && style.display !== "none" && (style.visibility !== "hidden" || element === visualCoveredImage);
      });
      if (!candidates.length) return cachedCover;
      return candidates.sort((left, right) => {
        const leftRect = left.getBoundingClientRect();
        const rightRect = right.getBoundingClientRect();
        const hostRect = host?.getBoundingClientRect();
        const leftDistance = hostRect ? Math.abs(leftRect.top - hostRect.top) : 0;
        const rightDistance = hostRect ? Math.abs(rightRect.top - hostRect.top) : 0;
        return rightRect.width * rightRect.height - leftRect.width * leftRect.height || leftDistance - rightDistance;
      })[0];
    }
    function visibleCoverContainer(host) {
      const hostRect = host?.getBoundingClientRect();
      return [...document.querySelectorAll('[class*="cover"], [class*="Cover"], .image')].filter((element) => {
        if (!element || element.closest(".bottom-player") || element.closest(`[${visualDrawerMarker}]`)) return false;
        if (element.matches(`[${visualStageMarker}], .soda-plugin-mineradio-fullscreen-surface`)) return false;
        const rect = element.getBoundingClientRect();
        const style = window.getComputedStyle(element);
        const ratio = rect.width / Math.max(1, rect.height);
        return rect.width >= 160 && rect.height >= 160 && ratio > 0.72 && ratio < 1.38 && style.display !== "none" && style.visibility !== "hidden";
      }).sort((left, right) => {
        const leftRect = left.getBoundingClientRect();
        const rightRect = right.getBoundingClientRect();
        const leftDistance = hostRect ? Math.abs(leftRect.top - hostRect.top) : 0;
        const rightDistance = hostRect ? Math.abs(rightRect.top - hostRect.top) : 0;
        return rightRect.width * rightRect.height - leftRect.width * leftRect.height || leftDistance - rightDistance;
      })[0];
    }
    function coverContainerForElement(image) {
      if (!image) return void 0;
      const candidate = image.closest('[class*="cover"], [class*="Cover"], .image');
      if (!candidate) return image;
      if (candidate.matches(".image")) return candidate;
      const imageRect = image.getBoundingClientRect();
      const candidateRect = candidate.getBoundingClientRect();
      const isNearCoverSize = candidateRect.width >= imageRect.width * 0.72 && candidateRect.width <= imageRect.width * 2.6 && candidateRect.height >= imageRect.height * 0.72 && candidateRect.height <= imageRect.height * 2.6;
      return isNearCoverSize ? candidate : image;
    }
    function restoreVisualCoverNodeStyle(node) {
      const snapshot = visualCoverInlineStyleSnapshots.get(node);
      if (!snapshot) return;
      Object.entries(snapshot).forEach(([property, [value, priority]]) => {
        if (value) node.style.setProperty(property, value, priority);
        else node.style.removeProperty(property);
      });
      visualCoverInlineStyleSnapshots.delete(node);
    }
    function setVisualCoverNodeHidden(node, hidden) {
      if (!node) return;
      const hiddenClass = "soda-plugin-particle-cover-source-hidden";
      if (hidden) {
        if (!visualCoverInlineStyleSnapshots.has(node)) {
          visualCoverInlineStyleSnapshots.set(node, {
            opacity: [node.style.getPropertyValue("opacity"), node.style.getPropertyPriority("opacity")],
            visibility: [node.style.getPropertyValue("visibility"), node.style.getPropertyPriority("visibility")],
            background: [node.style.getPropertyValue("background"), node.style.getPropertyPriority("background")],
            backgroundImage: [node.style.getPropertyValue("background-image"), node.style.getPropertyPriority("background-image")],
            pointerEvents: [node.style.getPropertyValue("pointer-events"), node.style.getPropertyPriority("pointer-events")]
          });
        }
        if (!node.classList.contains(hiddenClass)) node.classList.add(hiddenClass);
        const hiddenStyles = {
          opacity: "0",
          visibility: "hidden",
          background: "transparent",
          backgroundImage: "none",
          pointerEvents: "none"
        };
        Object.entries(hiddenStyles).forEach(([property, value]) => {
          const cssProperty = property.replace(/[A-Z]/g, (match) => `-${match.toLowerCase()}`);
          if (node.style.getPropertyValue(cssProperty) !== value || node.style.getPropertyPriority(cssProperty) !== "important") {
            node.style.setProperty(cssProperty, value, "important");
          }
        });
        return;
      }
      if (node.classList.contains(hiddenClass)) node.classList.remove(hiddenClass);
      restoreVisualCoverNodeStyle(node);
    }
    function restoreLegacyVisualCoverNodes(...exceptNodes) {
      const preservedNodes = new Set(exceptNodes.filter(Boolean));
      document.querySelectorAll(".soda-plugin-particle-cover-source-hidden").forEach((node) => {
        if (!preservedNodes.has(node)) setVisualCoverNodeHidden(node, false);
      });
      [...visualCoverInlineStyleSnapshots.keys()].filter((node) => !preservedNodes.has(node)).forEach((node) => setVisualCoverNodeHidden(node, false));
    }
    function setVisualCoverSourceHidden(hidden) {
      const nodes = new Set([visualCoveredImage, visualCoverContainer].filter(Boolean));
      nodes.forEach((node) => setVisualCoverNodeHidden(node, hidden));
      if (!hidden) {
        [...visualCoverInlineStyleSnapshots.keys()].filter((node) => !nodes.has(node)).forEach((node) => setVisualCoverNodeHidden(node, false));
      }
    }
    function syncNativeCoverFullscreenVisibility(host, fullscreen) {
      document.querySelectorAll(".soda-plugin-native-cover-visible-fullscreen").forEach((node2) => {
        node2.classList.remove("soda-plugin-native-cover-visible-fullscreen");
      });
      if (!fullscreen) return;
      let node = visualCoverContainer?.isConnected ? visualCoverContainer : visualCoveredImage?.isConnected ? visualCoveredImage : void 0;
      if (!node) return;
      while (node.parentElement && node.parentElement !== host && node.parentElement !== document.body) {
        node = node.parentElement;
      }
      node.classList.add("soda-plugin-native-cover-visible-fullscreen");
    }
    function syncNativeCoverVisibility(force = false) {
      const now = performance.now();
      if (!force && now - visualNativeCoverSyncAt < 600) return;
      visualNativeCoverSyncAt = now;
      const host = visualStageHostElement?.isConnected ? visualStageHostElement : visibleLyricsHost();
      const image = host && visibleCoverElement(host);
      const coverElement = image || host && visibleCoverContainer(host) || visualStageCoverElement;
      if (!coverElement) {
        syncNativeCoverFullscreenVisibility(host, shouldUseFullscreenParticleDensity());
        return;
      }
      const coverContainer = image ? coverContainerForElement(coverElement) : coverElement;
      const measuredRect = coverElement.getBoundingClientRect();
      const sourceRect = measuredRect.width && measuredRect.height ? measuredRect : visualCoverSourceRect;
      if (!sourceRect?.width || !sourceRect?.height) {
        syncNativeCoverFullscreenVisibility(host, shouldUseFullscreenParticleDensity());
        return;
      }
      if (visualStageCoverElement !== coverElement) {
        visualStageCoverElement = coverElement;
        visualCoveredImage = coverElement;
        visualCoverContainer = coverContainer;
        visualCoverSourceRect = {
          left: sourceRect.left,
          top: sourceRect.top,
          width: sourceRect.width,
          height: sourceRect.height,
          right: sourceRect.right,
          bottom: sourceRect.bottom
        };
      }
      const fullscreen = shouldUseFullscreenParticleDensity();
      if (visualStageParticles.length) {
        setVisualCoverNodeHidden(coverElement, true);
        setVisualCoverNodeHidden(coverContainer, true);
      }
      syncNativeCoverFullscreenVisibility(host, false);
      debugLog("visual-native-cover-visibility", {
        fullscreen,
        width: Math.round(sourceRect.width),
        height: Math.round(sourceRect.height)
      });
    }
    function createModePlaceholder() {
      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      svg.setAttribute("viewBox", "0 0 160 96");
      svg.setAttribute("aria-hidden", "true");
      svg.classList.add("soda-plugin-mode-placeholder");
      const background = document.createElementNS("http://www.w3.org/2000/svg", "rect");
      background.setAttribute("width", "160");
      background.setAttribute("height", "96");
      background.setAttribute("rx", "10");
      background.setAttribute("fill", "#151515");
      const wave = document.createElementNS("http://www.w3.org/2000/svg", "path");
      wave.setAttribute("d", "M12 60 C32 18 48 82 68 42 S105 26 119 52 S142 72 150 30");
      wave.setAttribute("fill", "none");
      wave.setAttribute("stroke", "#bdbdbd");
      wave.setAttribute("stroke-width", "3");
      wave.setAttribute("stroke-linecap", "round");
      const dot = document.createElementNS("http://www.w3.org/2000/svg", "circle");
      dot.setAttribute("cx", "80");
      dot.setAttribute("cy", "48");
      dot.setAttribute("r", "8");
      dot.setAttribute("fill", "#f1f1f1");
      svg.append(background, wave, dot);
      return svg;
    }
    function closeVisualDrawer() {
      if (!visualDrawer) return;
      visualDrawer.panel.classList.remove("is-open");
      visualDrawer.trigger?.setAttribute("aria-expanded", "false");
      window.setTimeout(() => {
        if (visualDrawer && !visualDrawer.panel.classList.contains("is-open")) visualDrawer.panel.hidden = true;
      }, 180);
    }
    function setVisualMode(nextMode) {
      visualMode = nextMode === visualModeKey ? visualModeKey : visualNativeModeKey;
      saveVisualMode();
      if (visualDrawer) {
        visualDrawer.panel.querySelectorAll("[data-soda-plugin-mode-card]").forEach((card) => {
          card.classList.toggle("active", card.dataset.sodaPluginModeCard === visualMode);
        });
      }
      if (visualMode !== visualModeKey) closeVisualSettings();
      syncVisualStage();
      debugLog("visual-mode-changed", { mode: visualMode });
      showPluginToast(visualMode === visualModeKey ? "\u5DF2\u5207\u6362\u5230 Mineradio \u8F7B\u91CF\u6B4C\u8BCD\u6A21\u5F0F" : "\u5DF2\u6062\u590D\u6C7D\u6C34\u539F\u751F\u6B4C\u8BCD", true);
    }
    function openVisualDrawer() {
      if (!visualDrawer) return;
      const opening = visualDrawer.panel.hidden || !visualDrawer.panel.classList.contains("is-open");
      if (!opening) {
        closeVisualDrawer();
        return;
      }
      visualDrawer.panel.hidden = false;
      window.requestAnimationFrame(() => {
        visualDrawer.panel.classList.add("is-open");
        visualDrawer.trigger?.setAttribute("aria-expanded", "true");
      });
    }
    function createVisualDrawer() {
      if (visualDrawer) return visualDrawer;
      const panel = document.createElement("section");
      panel.className = "soda-plugin-visual-settings-inline";
      const heading = document.createElement("div");
      heading.className = "soda-plugin-visual-drawer-title";
      heading.textContent = "\u64AD\u653E\u5668\u6A21\u5F0F";
      const grid = document.createElement("div");
      grid.className = "soda-plugin-visual-mode-grid";
      const nativeCard = document.createElement("div");
      nativeCard.className = "soda-plugin-visual-mode-card";
      nativeCard.setAttribute("role", "button");
      nativeCard.setAttribute("tabindex", "0");
      nativeCard.dataset.sodaPluginModeCard = visualNativeModeKey;
      nativeCard.title = "\u4F7F\u7528\u6C7D\u6C34\u539F\u751F\u64AD\u653E\u754C\u9762";
      const nativeImage = document.createElement("div");
      nativeImage.className = "soda-plugin-visual-mode-image";
      nativeImage.appendChild(createModePlaceholder());
      const nativeLabel = document.createElement("span");
      nativeLabel.textContent = "\u539F\u751F\u6A21\u5F0F";
      nativeCard.append(nativeImage, nativeLabel);
      nativeCard.addEventListener("click", (event) => {
        event.stopPropagation();
        setVisualMode(visualNativeModeKey);
      });
      nativeCard.addEventListener("keydown", (event) => {
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        setVisualMode(visualNativeModeKey);
      });
      const card = document.createElement("div");
      card.className = "soda-plugin-visual-mode-card";
      card.setAttribute("role", "button");
      card.setAttribute("tabindex", "0");
      card.dataset.sodaPluginModeCard = visualModeKey;
      card.title = "\u4F7F\u7528\u8F7B\u91CF\u7C92\u5B50\u548C\u6B4C\u8BCD\u821E\u53F0";
      const image = document.createElement("div");
      image.className = "soda-plugin-visual-mode-image";
      image.appendChild(createModePlaceholder());
      const label = document.createElement("span");
      label.textContent = "Mineradio \u6B4C\u8BCD\u821E\u53F0";
      const settingsButton = document.createElement("button");
      settingsButton.type = "button";
      settingsButton.className = "soda-plugin-visual-mode-settings";
      settingsButton.setAttribute("aria-label", "\u8BBE\u7F6E Mineradio \u6B4C\u8BCD\u821E\u53F0");
      settingsButton.title = "\u8BBE\u7F6E";
      const settingsIcon = document.createElement("img");
      settingsIcon.src = visualSettingsIconUrl;
      settingsIcon.alt = "";
      settingsIcon.setAttribute("aria-hidden", "true");
      settingsButton.appendChild(settingsIcon);
      settingsButton.addEventListener("click", (event) => {
        event.stopPropagation();
        openVisualSettings();
      });
      card.append(image, label, settingsButton);
      card.addEventListener("click", (event) => {
        event.stopPropagation();
        setVisualMode(visualMode === visualModeKey ? "" : visualModeKey);
      });
      card.addEventListener("keydown", (event) => {
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        setVisualMode(visualMode === visualModeKey ? "" : visualModeKey);
      });
      const settingsPanel = document.createElement("div");
      settingsPanel.className = "soda-plugin-visual-settings-panel";
      settingsPanel.hidden = true;
      const settingsTitle = document.createElement("div");
      settingsTitle.className = "soda-plugin-visual-settings-title";
      settingsTitle.textContent = "\u6A21\u5F0F\u8BBE\u7F6E";
      const coverTitle = document.createElement("div");
      coverTitle.className = "soda-plugin-visual-settings-group-title";
      coverTitle.textContent = "\u5C01\u9762\u7C92\u5B50";
      const coverX = document.createElement("input");
      coverX.type = "range";
      coverX.min = "-50";
      coverX.max = "50";
      coverX.step = "1";
      const coverY = document.createElement("input");
      coverY.type = "range";
      coverY.min = "-50";
      coverY.max = "50";
      coverY.step = "1";
      const lyricTitle = document.createElement("div");
      lyricTitle.className = "soda-plugin-visual-settings-group-title";
      lyricTitle.textContent = "\u6B4C\u8BCD\u6837\u5F0F";
      const lyricFont = document.createElement("select");
      for (const [value, text] of [
        ["MiSans, -apple-system, BlinkMacSystemFont, sans-serif", "MiSans"],
        ["Arial, sans-serif", "Arial"],
        ["Georgia, serif", "Georgia"]
      ]) {
        const option = document.createElement("option");
        option.value = value;
        option.textContent = text;
        lyricFont.appendChild(option);
      }
      const lyricColor = document.createElement("input");
      lyricColor.type = "color";
      const lyricSize = document.createElement("input");
      lyricSize.type = "range";
      lyricSize.min = "16";
      lyricSize.max = "64";
      lyricSize.step = "1";
      const particleCount = document.createElement("input");
      particleCount.type = "range";
      particleCount.min = "256";
      particleCount.max = "4096";
      particleCount.step = "128";
      const rhythmEffect = document.createElement("select");
      visualRhythmEffects.forEach((effect) => {
        const option = document.createElement("option");
        option.value = effect.key;
        option.textContent = effect.label;
        rhythmEffect.appendChild(option);
      });
      const backgroundPath = document.createElement("input");
      backgroundPath.type = "text";
      backgroundPath.value = visualSettings.backgroundPath;
      backgroundPath.spellcheck = false;
      const backgroundBlur = document.createElement("input");
      backgroundBlur.type = "range";
      backgroundBlur.min = "0";
      backgroundBlur.max = "32";
      backgroundBlur.step = "1";
      const nativeBackdrop = document.createElement("select");
      for (const [value, text] of [
        ["keep", "\u4FDD\u6301\u6C7D\u6C34\u80CC\u666F\u8272"],
        ["disabled", "\u5173\u95ED\u6C7D\u6C34\u80CC\u666F\u906E\u7F69"]
      ]) {
        const option = document.createElement("option");
        option.value = value;
        option.textContent = text;
        nativeBackdrop.appendChild(option);
      }
      const done = document.createElement("button");
      done.type = "button";
      done.className = "soda-plugin-visual-settings-done";
      done.textContent = "\u5B8C\u6210\u8BBE\u7F6E";
      done.addEventListener("click", (event) => {
        event.stopPropagation();
        closeVisualSettings();
      });
      bindVisualSetting(coverX, "coverX", Number);
      bindVisualSetting(coverY, "coverY", Number);
      bindVisualSetting(lyricFont, "lyricFont");
      bindVisualSetting(lyricColor, "lyricColor");
      bindVisualSetting(lyricSize, "lyricSize", Number);
      bindVisualSetting(particleCount, "particleCount", Number);
      bindVisualSetting(rhythmEffect, "rhythmEffect");
      bindVisualSetting(backgroundPath, "backgroundPath", (value) => String(value).trim());
      bindVisualSetting(backgroundBlur, "backgroundBlur", Number);
      bindVisualSetting(nativeBackdrop, "disableNativeLyricsBackdrop", (value) => value === "disabled");
      settingsPanel.append(
        settingsTitle,
        coverTitle,
        createVisualSettingRow("\u6C34\u5E73\u4F4D\u7F6E", coverX),
        createVisualSettingRow("\u5782\u76F4\u4F4D\u7F6E", coverY),
        lyricTitle,
        createVisualSettingRow("\u5B57\u4F53", lyricFont),
        createVisualSettingRow("\u989C\u8272", lyricColor),
        createVisualSettingRow("\u5927\u5C0F", lyricSize),
        createVisualSettingRow("\u7C92\u5B50\u6570\u91CF", particleCount),
        createVisualSettingRow("\u5F8B\u52A8\u6548\u679C", rhythmEffect),
        createVisualSettingRow("\u80CC\u666F\u89C6\u9891", backgroundPath),
        createVisualSettingRow("\u80CC\u666F\u6A21\u7CCA", backgroundBlur),
        createVisualSettingRow("\u6C7D\u6C34\u6B4C\u8BCD\u80CC\u666F\u906E\u7F69", nativeBackdrop),
        done
      );
      grid.append(nativeCard, card);
      panel.append(heading, grid, settingsPanel);
      createVisualFullscreenButton();
      visualDrawer = {
        panel,
        nativeCard,
        card,
        settingsPanel,
        coverX,
        coverY,
        lyricFont,
        lyricColor,
        lyricSize,
        particleCount,
        rhythmEffect,
        backgroundPath,
        backgroundBlur,
        nativeBackdrop
      };
      visualDrawer.panel.querySelectorAll("[data-soda-plugin-mode-card]").forEach((item) => {
        item.classList.toggle("active", item.dataset.sodaPluginModeCard === visualMode);
      });
      return visualDrawer;
    }
    function createVisualFullscreenButton() {
      if (visualFullscreenButton) return visualFullscreenButton;
      const button = document.createElement("button");
      button.type = "button";
      button.className = "soda-plugin-visual-fullscreen-button";
      button.setAttribute(visualFullscreenMarker, "");
      button.setAttribute("aria-label", "\u8FDB\u5165\u5168\u5C4F\u6B4C\u8BCD\u821E\u53F0");
      button.setAttribute("aria-pressed", "false");
      button.title = "\u8FDB\u5165\u5168\u5C4F\u6B4C\u8BCD\u821E\u53F0";
      const icon = document.createElement("img");
      icon.alt = "";
      icon.setAttribute("aria-hidden", "true");
      button.appendChild(icon);
      button.addEventListener("click", (event) => {
        event.stopPropagation();
        toggleVisualFullscreen();
      });
      document.body.appendChild(button);
      visualFullscreenButton = button;
      syncVisualFullscreenButton();
      return button;
    }
    function syncVisualFullscreenButton() {
      if (!visualFullscreenButton) return;
      const visible = Boolean(visibleLyricsHost()) && visualMode === visualModeKey;
      visualFullscreenButton.hidden = !visible;
      const fullscreen = visualFullscreenTarget || visualFullscreenProgress > 0.5;
      const icon = visualFullscreenButton.querySelector("img");
      if (icon) icon.src = fullscreen ? visualShrinkIconUrl : visualFullscreenIconUrl;
      visualFullscreenButton.setAttribute("aria-pressed", String(fullscreen));
      visualFullscreenButton.setAttribute("aria-label", fullscreen ? "\u9000\u51FA\u5168\u5C4F\u6B4C\u8BCD\u821E\u53F0" : "\u8FDB\u5165\u5168\u5C4F\u6B4C\u8BCD\u821E\u53F0");
      visualFullscreenButton.title = fullscreen ? "\u9000\u51FA\u5168\u5C4F\u6B4C\u8BCD\u821E\u53F0" : "\u8FDB\u5165\u5168\u5C4F\u6B4C\u8BCD\u821E\u53F0";
    }
    function requestWindowFullscreen(enabled) {
      const transport = window.transportPort;
      if (!transport || typeof transport.sendTransport !== "function") {
        debugLog("window-fullscreen-unavailable", { enabled, reason: "transportPort is not ready" });
        return false;
      }
      const requestId = `qishui-window-fullscreen-${Date.now()}-${Math.random().toString(36).slice(2)}`;
      try {
        transport.sendTransport({
          type: "method.invoke",
          fromWorkerId: "rendererMain",
          toServiceId: "window",
          methodName: "setFullscreen",
          requestId,
          arguments: ["main", Boolean(enabled)],
          callbacks: {}
        });
        debugLog("window-fullscreen-request", { enabled: Boolean(enabled), requestId });
        return true;
      } catch (error) {
        debugLog("window-fullscreen-error", { enabled, message: String(error?.message || error) });
        return false;
      }
    }
    function requestWindowDevTools() {
      if (devToolsAutoOpenRequested) return false;
      const transport = window.transportPort;
      if (!transport || typeof transport.sendTransport !== "function") return false;
      const requestId = `qishui-window-devtools-${Date.now()}-${Math.random().toString(36).slice(2)}`;
      try {
        transport.sendTransport({
          type: "method.invoke",
          fromWorkerId: "rendererMain",
          toServiceId: "window",
          methodName: "openDevTools",
          requestId,
          arguments: ["main"],
          callbacks: {}
        });
        devToolsAutoOpenRequested = true;
        debugLog("window-devtools-request", { requestId });
        return true;
      } catch (error) {
        debugLog("window-devtools-error", { message: String(error?.message || error) });
        return false;
      }
    }
    function fullscreenEase(value) {
      const clamped = Math.max(0, Math.min(1, value));
      return clamped * clamped * (3 - 2 * clamped);
    }
    function shouldUseFullscreenParticleDensity() {
      return visualFullscreenTarget || visualFullscreenProgress > 0.05;
    }
    function visualPresentationSettings() {
      return shouldUseFullscreenParticleDensity() ? visualFullscreenDefaults : visualSettings;
    }
    function syncVisualParticleDensity() {
      const useFullscreenDensity = shouldUseFullscreenParticleDensity();
      if (visualParticleDensityFullscreen === useFullscreenDensity) return;
      visualParticleDensityFullscreen = useFullscreenDensity;
      if (visualStageImage && visualStage) {
        visualParticleBuildSignature = void 0;
        buildCoverParticles(visualStageImage);
      }
    }
    function applyVisualFullscreenProgress(progress) {
      visualFullscreenProgress = Math.max(0, Math.min(1, progress));
      syncVisualParticleDensity();
      syncVisualFullscreenCanvas();
      syncNativeCoverVisibility();
      const host = visibleLyricsHost();
      if (host) {
        applyVisualSettings(host);
        const fullscreenActive = visualFullscreenTarget || visualFullscreenProgress > 0;
        host.classList.remove("soda-plugin-mineradio-fullscreen-host");
        host.classList.remove("soda-plugin-native-visual-suppressed");
        host.classList.remove("soda-plugin-native-lyrics-suppressed");
        host.style.removeProperty("--soda-plugin-fullscreen-scale");
        host.style.removeProperty("--soda-plugin-fullscreen-lyrics-opacity");
        if (fullscreenActive) host.classList.add("soda-plugin-native-lyrics-suppressed");
        else host.classList.remove("soda-plugin-native-lyrics-suppressed");
      }
      syncVisualFullscreenButton();
    }
    function finishVisualFullscreenTransition() {
      if (visualFullscreenFinishTimer) {
        window.clearTimeout(visualFullscreenFinishTimer);
        visualFullscreenFinishTimer = void 0;
      }
      visualFullscreenAnimating = false;
      visualFullscreenProgress = visualFullscreenTarget ? 1 : 0;
      if (visualFullscreenTarget) {
        applyVisualFullscreenProgress(1);
        return;
      }
      requestWindowFullscreen(false);
      syncNativeCoverVisibility(true);
      document.querySelectorAll(".soda-plugin-mineradio-fullscreen-host").forEach((host) => {
        host.classList.remove("soda-plugin-mineradio-fullscreen-host");
        host.classList.remove("soda-plugin-native-visual-suppressed");
        host.classList.remove("soda-plugin-native-lyrics-suppressed");
        host.style.removeProperty("--soda-plugin-fullscreen-scale");
        host.style.removeProperty("--soda-plugin-fullscreen-lyrics-opacity");
      });
      if (visualStage) resizeVisualStage();
      syncVisualFullscreenButton();
    }
    function clearVisualFullscreenTransition() {
      if (visualFullscreenFinishTimer) {
        window.clearTimeout(visualFullscreenFinishTimer);
        visualFullscreenFinishTimer = void 0;
      }
      visualFullscreenAnimating = false;
      if (visualFullscreenTarget) requestWindowFullscreen(false);
      visualFullscreenTarget = false;
      visualFullscreenProgress = 0;
      syncVisualParticleDensity();
      syncVisualFullscreenCanvas();
      syncNativeCoverVisibility(true);
      clearVisualSelection();
      document.querySelectorAll(".soda-plugin-mineradio-fullscreen-host").forEach((host) => {
        host.classList.remove("soda-plugin-mineradio-fullscreen-host");
        host.classList.remove("soda-plugin-native-visual-suppressed");
        host.style.removeProperty("--soda-plugin-fullscreen-scale");
        host.style.removeProperty("--soda-plugin-fullscreen-lyrics-opacity");
      });
      if (visualStage) resizeVisualStage();
      syncVisualFullscreenButton();
    }
    function toggleVisualFullscreen() {
      if (visualMode !== visualModeKey || !visibleLyricsHost()) return;
      const target = !visualFullscreenTarget;
      if (target && !requestWindowFullscreen(true)) {
        showPluginToast("\u65E0\u6CD5\u8C03\u7528\u6C7D\u6C34\u7A97\u53E3\u5168\u5C4F\u63A5\u53E3", false);
        return;
      }
      if (target) closeVisualSettings();
      visualFullscreenTarget = target;
      syncVisualParticleDensity();
      syncNativeCoverVisibility(true);
      visualFullscreenTransitionFrom = visualFullscreenProgress;
      visualFullscreenTransitionStartedAt = performance.now();
      visualFullscreenAnimating = true;
      if (visualFullscreenFinishTimer) window.clearTimeout(visualFullscreenFinishTimer);
      const transitionDistance = Math.abs((target ? 1 : 0) - visualFullscreenTransitionFrom);
      const transitionDuration = Math.max(240, visualFullscreenTransitionDuration * transitionDistance);
      visualFullscreenFinishTimer = window.setTimeout(() => {
        if (visualFullscreenAnimating) finishVisualFullscreenTransition();
      }, transitionDuration + 500);
      if (target) {
        const host = visibleLyricsHost();
        host?.classList.remove("soda-plugin-mineradio-fullscreen-host");
        host?.classList.remove("soda-plugin-native-visual-suppressed");
        host?.classList.add("soda-plugin-native-lyrics-suppressed");
      }
      syncVisualFullscreenButton();
      debugLog("visual-fullscreen-transition", { target });
      if (!visualStageFrame) visualStageFrame = window.requestAnimationFrame(drawVisualParticles);
    }
    function updateVisualFullscreenTransition(now) {
      if (visualFullscreenAnimating) {
        const targetProgress = visualFullscreenTarget ? 1 : 0;
        const distance = Math.abs(targetProgress - visualFullscreenTransitionFrom);
        const duration = Math.max(240, visualFullscreenTransitionDuration * distance);
        const elapsed = Math.min(1, (now - visualFullscreenTransitionStartedAt) / duration);
        const progress = visualFullscreenTransitionFrom + (targetProgress - visualFullscreenTransitionFrom) * fullscreenEase(elapsed);
        applyVisualFullscreenProgress(progress);
        if (elapsed >= 1) finishVisualFullscreenTransition();
      }
    }
    function resizeVisualStage() {
      if (!visualStageCanvas || !visualStage) return;
      if (visualStageCoverElement?.isConnected) positionVisualStage(visualStageCoverElement);
      const rect = visualStage.getBoundingClientRect();
      const ratio = Math.min(window.devicePixelRatio || 1, 1.5);
      const width = Math.max(1, Math.round(rect.width));
      const height = Math.max(1, Math.round(rect.height));
      const pixelWidth = Math.max(1, Math.floor(width * ratio));
      const pixelHeight = Math.max(1, Math.floor(height * ratio));
      const resized = visualStageCanvasWidth !== width || visualStageCanvasHeight !== height || visualStageCanvasRatio !== ratio || visualStageCanvas.width !== pixelWidth || visualStageCanvas.height !== pixelHeight;
      visualStageCanvas.style.width = `${width}px`;
      visualStageCanvas.style.height = `${height}px`;
      if (resized) {
        visualStageCanvas.width = pixelWidth;
        visualStageCanvas.height = pixelHeight;
        visualStageCanvasWidth = width;
        visualStageCanvasHeight = height;
        visualStageCanvasRatio = ratio;
        visualStageCanvas.getContext("2d").setTransform(ratio, 0, 0, ratio, 0, 0);
      }
      if (resized && visualStageImage) buildCoverParticles(visualStageImage);
    }
    function stopVisualStage() {
      clearVisualFullscreenTransition();
      stopVisualFullscreenCanvas();
      if (visualStageFrame) window.cancelAnimationFrame(visualStageFrame);
      visualStageFrame = void 0;
      visualStageLastFrame = 0;
      visualStageParticles = [];
      visualParticleBuildSignature = void 0;
      visualStageCanvasWidth = 0;
      visualStageCanvasHeight = 0;
      visualStageCanvasRatio = 0;
      visualStageImage = void 0;
      visualStageImageSource = void 0;
      visualStageMissingSince = void 0;
      visualStageHostElement = void 0;
      visualStageTransitionProbeAt = 0;
      setVisualCoverSourceHidden(false);
      restoreLegacyVisualCoverNodes();
      visualCoveredImage = void 0;
      visualStageCoverElement = void 0;
      visualCoverContainer = void 0;
      visualCoverSourceRect = void 0;
      if (visualStage) visualStage.remove();
      visualStage = void 0;
      visualStageCanvas = void 0;
      if (visualResizeBound) {
        window.removeEventListener("resize", resizeVisualStage);
        visualResizeBound = false;
      }
    }
    function positionVisualStage(coverElement) {
      if (!visualStage || !coverElement) return;
      const measuredRect = coverElement.getBoundingClientRect();
      const rect = measuredRect.width && measuredRect.height ? measuredRect : visualCoverSourceRect;
      if (!rect?.width || !rect?.height) return;
      visualStage.style.left = `${Math.round(rect.left)}px`;
      visualStage.style.top = `${Math.round(rect.top)}px`;
      visualStage.style.width = `${Math.round(rect.width)}px`;
      visualStage.style.height = `${Math.round(rect.height)}px`;
    }
    function followVisualStageTransition(now) {
      const coverElement = visualStageCoverElement;
      if (!coverElement?.isConnected) {
        if (now - visualStageTransitionProbeAt >= 80) {
          visualStageTransitionProbeAt = now;
          syncVisualStage();
        }
        return;
      }
      positionVisualStage(coverElement);
      if (now - visualStageTransitionProbeAt < 80) return;
      const rect = coverElement.getBoundingClientRect();
      const outsideViewport = rect.bottom < -8 || rect.top > window.innerHeight + 8 || rect.right < -8 || rect.left > window.innerWidth + 8;
      if (outsideViewport) {
        visualStageTransitionProbeAt = now;
        syncVisualStage();
      }
    }
    function syncVisualStageShape(coverElement, coverContainer) {
      if (!visualStage || !coverElement) return;
      const imageStyle = window.getComputedStyle(coverElement);
      const containerStyle = coverContainer ? window.getComputedStyle(coverContainer) : void 0;
      const imageRadius = imageStyle.borderRadius;
      const containerRadius = containerStyle?.borderRadius;
      visualStage.style.borderRadius = imageRadius && imageRadius !== "0px" ? imageRadius : containerRadius || "0px";
    }
    function buildCoverParticles(image) {
      if (!image || !visualStage) {
        const hadParticles = visualStageParticles.length > 0;
        visualStageParticles = [];
        setVisualCoverSourceHidden(false);
        if (hadParticles || visualParticleBuildSignature !== "empty") {
          debugLog("visual-cover-particles-empty", {
            hasImage: Boolean(image),
            hasStage: Boolean(visualStage)
          });
          visualParticleBuildSignature = "empty";
        }
        return;
      }
      const imageWidth = image.naturalWidth || image.width || 1;
      const imageHeight = image.naturalHeight || image.height || 1;
      const presentation = visualPresentationSettings();
      const configuredParticleCount = Math.max(256, Math.min(4096, Number(presentation.particleCount) || 2048));
      const requestedCount = Math.max(256, Math.min(
        8192,
        Math.round(configuredParticleCount * (visualParticleDensityFullscreen ? visualFullscreenParticleMultiplier : 1))
      ));
      const rect = visualStage.getBoundingClientRect();
      const displayRatio = rect.width > 0 && rect.height > 0 ? rect.width / rect.height : 1;
      const sourceRatio = imageWidth / imageHeight;
      let cropX = 0;
      let cropY = 0;
      let cropWidth = imageWidth;
      let cropHeight = imageHeight;
      if (sourceRatio > displayRatio) {
        cropWidth = imageHeight * displayRatio;
        cropX = (imageWidth - cropWidth) * 0.5;
      } else {
        cropHeight = imageWidth / displayRatio;
        cropY = (imageHeight - cropHeight) * 0.5;
      }
      const gridX = Math.max(8, Math.round(Math.sqrt(requestedCount * displayRatio)));
      const gridY = Math.max(8, Math.round(gridX / displayRatio));
      const areaWidth = rect.width;
      const areaHeight = rect.height;
      const originX = (rect.width - areaWidth) * 0.5;
      const originY = (rect.height - areaHeight) * 0.5;
      const offsetX = rect.width * (presentation.coverX / 100);
      const offsetY = rect.height * (presentation.coverY / 100);
      const stepX = areaWidth / gridX;
      const stepY = areaHeight / gridY;
      const pointSize = Math.max(1.4, Math.min(5.5, Math.min(stepX, stepY) * 0.94));
      visualStageParticles = Array.from({ length: gridX * gridY }, (_, index) => {
        const particleX = index % gridX;
        const particleY = Math.floor(index / gridX);
        const normalX = (particleX + 0.5) / gridX;
        const normalY = (particleY + 0.5) / gridY;
        const curveX = normalX * 2 - 1;
        const curveY = normalY * 2 - 1;
        const curveDistance = Math.min(1, curveX * curveX * 0.84 + curveY * curveY * 0.84);
        const depth = Math.sqrt(Math.max(0.1, 1 - curveDistance));
        return {
          baseX: originX + (particleX + 0.5) * stepX + offsetX,
          baseY: originY + (particleY + 0.5) * stepY + offsetY,
          sampleX: cropX + normalX * cropWidth,
          sampleY: cropY + normalY * cropHeight,
          sampleWidth: Math.max(1, cropWidth / gridX),
          sampleHeight: Math.max(1, cropHeight / gridY),
          baseSize: pointSize * (0.88 + index % 5 * 0.035),
          alpha: 0.72 + index % 7 * 0.035,
          normalX,
          normalY,
          depth,
          perspective: 0.76 + depth * 0.3,
          random: (index * 1664525 + 1013904223 >>> 0) / 4294967296,
          phase: index * 0.63
        };
      });
      const buildSignature = [
        image.src || visualStageImageSource || "",
        visualStageParticles.length,
        Math.round(rect.width),
        Math.round(rect.height),
        visualParticleDensityFullscreen ? "fullscreen" : "normal"
      ].join(":");
      if (visualParticleBuildSignature !== buildSignature) {
        debugLog("visual-cover-particles-built", {
          count: visualStageParticles.length,
          stageWidth: rect.width,
          stageHeight: rect.height
        });
        visualParticleBuildSignature = buildSignature;
      }
      setVisualCoverSourceHidden(true);
    }
    function findPlayingAudio() {
      const audios = [...document.querySelectorAll("audio")];
      return audios.find((audio) => !audio.paused && !audio.ended) || audios[0];
    }
    function applyAudioSettingsToGraph() {
      if (!visualAudioContext) return;
      const setParam = (node, name, value) => {
        try {
          if (node?.[name]) node[name].setTargetAtTime(value, visualAudioContext.currentTime, 0.012);
        } catch (_) {
        }
      };
      setParam(visualAudioLowShelf, "gain", clampAudioValue(audioSettings.low, -12, 12));
      setParam(visualAudioHighShelf, "gain", clampAudioValue(audioSettings.high, -12, 12));
      visualAudioFilters.forEach((filter, index) => {
        setParam(filter, "gain", clampAudioValue(audioSettings.bands[index], -12, 12));
      });
      setParam(visualAudioDelay, "delayTime", 0.045 + clampAudioValue(audioSettings.ambienceDepth, 0, 100) / 100 * 0.18);
      setParam(visualAudioFeedback, "gain", audioSettings.ambience === "none" ? 0 : 0.04 + clampAudioValue(audioSettings.ambienceStrength, 0, 100) / 100 * 0.28);
      setParam(visualAudioWetGain, "gain", audioSettings.ambience === "none" ? 0 : clampAudioValue(audioSettings.ambienceStrength, 0, 100) / 100 * 0.22);
      setParam(visualAudioDryGain, "gain", 1);
      setParam(visualAudioOutputGain, "gain", 1);
    }
    function ensureVisualAudioAnalyser(audio) {
      if (!audio || visualAudioUnavailable) return visualAudioAnalyser;
      if (visualAudioElement === audio && visualAudioAnalyser) {
        if (visualAudioContext?.state === "suspended") visualAudioContext.resume().catch(() => {
        });
        return visualAudioAnalyser;
      }
      const AudioContextConstructor = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextConstructor) {
        visualAudioUnavailable = true;
        debugLog("visual-audio-analyser-unavailable", { reason: "AudioContext is not supported" });
        return void 0;
      }
      try {
        visualAudioContext = visualAudioContext || new AudioContextConstructor();
        visualAudioSource = visualAudioContext.createMediaElementSource(audio);
        visualAudioAnalyser = visualAudioContext.createAnalyser();
        visualAudioAnalyser.fftSize = 128;
        visualAudioAnalyser.smoothingTimeConstant = 0.78;
        visualAudioLowShelf = visualAudioContext.createBiquadFilter();
        visualAudioLowShelf.type = "lowshelf";
        visualAudioLowShelf.frequency.value = 120;
        visualAudioHighShelf = visualAudioContext.createBiquadFilter();
        visualAudioHighShelf.type = "highshelf";
        visualAudioHighShelf.frequency.value = 8e3;
        visualAudioFilters = audioBandFrequencies.map((frequency) => {
          const filter = visualAudioContext.createBiquadFilter();
          filter.type = "peaking";
          filter.frequency.value = frequency;
          filter.Q.value = 1.05;
          return filter;
        });
        visualAudioDryGain = visualAudioContext.createGain();
        visualAudioWetGain = visualAudioContext.createGain();
        visualAudioDelay = visualAudioContext.createDelay(0.35);
        visualAudioFeedback = visualAudioContext.createGain();
        visualAudioOutputGain = visualAudioContext.createGain();
        let previous = visualAudioSource;
        previous.connect(visualAudioLowShelf);
        previous = visualAudioLowShelf;
        for (const filter of visualAudioFilters) {
          previous.connect(filter);
          previous = filter;
        }
        previous.connect(visualAudioHighShelf);
        visualAudioHighShelf.connect(visualAudioAnalyser);
        visualAudioAnalyser.connect(visualAudioDryGain);
        visualAudioDryGain.connect(visualAudioOutputGain);
        visualAudioAnalyser.connect(visualAudioDelay);
        visualAudioDelay.connect(visualAudioFeedback);
        visualAudioFeedback.connect(visualAudioDelay);
        visualAudioDelay.connect(visualAudioWetGain);
        visualAudioWetGain.connect(visualAudioOutputGain);
        visualAudioOutputGain.connect(visualAudioContext.destination);
        visualAudioData = new Uint8Array(visualAudioAnalyser.frequencyBinCount);
        visualAudioElement = audio;
        visualAudioPreviousSpectrum = void 0;
        visualAudioPreviousEnergy = 0;
        visualAudioPulse = 0;
        applyAudioSettingsToGraph();
        debugLog("visual-audio-analyser-ready", { fftSize: visualAudioAnalyser.fftSize });
        if (visualAudioContext.state === "suspended") visualAudioContext.resume().catch(() => {
        });
        return visualAudioAnalyser;
      } catch (error) {
        visualAudioUnavailable = true;
        debugLog("visual-audio-analyser-error", { message: String(error?.message || error) });
        return void 0;
      }
    }
    function readVisualAudioState(now) {
      const audio = findPlayingAudio();
      const playbackTime = audio && Number.isFinite(audio.currentTime) ? audio.currentTime : now / 1e3;
      const playing = Boolean(audio && !audio.paused && !audio.ended);
      const analyser = ensureVisualAudioAnalyser(audio);
      if (analyser && visualAudioData && playing) {
        analyser.getByteFrequencyData(visualAudioData);
        if (!visualAudioPreviousSpectrum || visualAudioPreviousSpectrum.length !== visualAudioData.length) {
          visualAudioPreviousSpectrum = new Float32Array(visualAudioData.length);
        }
        let maximum = 0;
        for (const sample of visualAudioData) maximum = Math.max(maximum, sample / 255);
        let total = 0;
        let bassTotal = 0;
        let midTotal = 0;
        let trebleTotal = 0;
        let spectralFlux = 0;
        let bassFlux = 0;
        const bassBins = Math.max(4, Math.floor(visualAudioData.length * 0.18));
        const midEnd = Math.max(bassBins + 1, Math.floor(visualAudioData.length * 0.58));
        for (let index = 0; index < visualAudioData.length; index += 1) {
          const rawValue = visualAudioData[index] / 255;
          const value = maximum > 1e-3 ? rawValue / maximum : 0;
          const delta = Math.max(0, value - visualAudioPreviousSpectrum[index]);
          total += value;
          spectralFlux += delta;
          if (index < bassBins) {
            bassTotal += value;
            bassFlux += delta;
          } else if (index < midEnd) {
            midTotal += value;
          } else {
            trebleTotal += value;
          }
          visualAudioPreviousSpectrum[index] = value;
        }
        const level = total / Math.max(1, visualAudioData.length);
        const bass = bassTotal / bassBins;
        const mid = midTotal / Math.max(1, midEnd - bassBins);
        const treble = trebleTotal / Math.max(1, visualAudioData.length - midEnd);
        const flux = spectralFlux / Math.max(1, visualAudioData.length);
        const lowFlux = bassFlux / bassBins;
        const energyDelta = level - visualAudioPreviousEnergy;
        visualAudioPreviousEnergy = visualAudioPreviousEnergy * 0.82 + level * 0.18;
        const onset = Math.max(0, Math.min(1, flux * 8 + lowFlux * 5.5));
        const beat = Math.max(0, Math.min(1, onset * 0.82 + Math.max(0, energyDelta) * 5.5));
        const pulseInput = Math.min(1, onset * 1.55 + Math.max(0, energyDelta) * 8.5 + bass * 0.16);
        visualAudioPulse = Math.max(visualAudioPulse * 0.86, pulseInput);
        const activity = Math.max(0, Math.min(
          1,
          0.28 + level * 0.48 + bass * 0.24 + beat * 0.5 + visualAudioPulse * 0.3
        ));
        return {
          playbackTime,
          playing,
          level: activity,
          bass,
          mid,
          treble,
          beat,
          onset,
          pulse: visualAudioPulse,
          analysed: true
        };
      }
      if (!playing) {
        visualAudioPreviousEnergy = 0;
        visualAudioPreviousSpectrum = void 0;
        visualAudioPulse = 0;
      }
      const fallbackBeat = playing ? (Math.sin(playbackTime * Math.PI * 4) + 1) * 0.5 : 0;
      const fallbackPulse = playing ? 0.58 + fallbackBeat * 0.42 : 0;
      return {
        playbackTime,
        playing,
        level: playing ? 0.48 + fallbackBeat * 0.32 : 0,
        bass: playing ? 0.42 + fallbackBeat * 0.28 : 0,
        mid: playing ? 0.48 + fallbackBeat * 0.2 : 0,
        treble: playing ? 0.36 + fallbackBeat * 0.16 : 0,
        beat: playing ? 0.35 + fallbackBeat * 0.65 : 0,
        onset: playing ? fallbackBeat : 0,
        pulse: fallbackPulse,
        analysed: false
      };
    }
    function createVisualRhythmFrame(audioState) {
      const strength = Math.max(0.55, Math.min(
        1.9,
        0.42 + audioState.level * 0.58 + audioState.beat * 1.2
      ));
      const waveHeight = Math.max(0.16, Math.min(
        0.42,
        0.12 + audioState.level * 0.08 + audioState.bass * 0.08 + audioState.pulse * 0.26
      ));
      return {
        time: audioState.playbackTime,
        strength,
        waveHeight,
        points: visualRhythmPoints.map((point) => {
          const pointTime = audioState.playbackTime * point.speed + point.seed;
          return {
            x: Math.sin(pointTime * 1.13 + point.seed) * 0.42,
            y: Math.cos(pointTime * 0.77 + point.seed * 1.7) * 0.42,
            radius: point.radius,
            seed: point.seed
          };
        })
      };
    }
    function visualRhythmMotion(particle, audioState, rhythmFrame) {
      if (!audioState.playing) return { x: 0, y: 0, scale: 0 };
      const x = particle.normalX - 0.5;
      const y = particle.normalY - 0.5;
      const distance = Math.sqrt(x * x + y * y);
      const safeDistance = Math.max(1e-3, distance);
      const strength = rhythmFrame.strength;
      const time = rhythmFrame.time;
      const phase = particle.phase * 0.04;
      const wavePhase = time * (3.4 + audioState.bass * 1.8) + particle.normalX * Math.PI * 5.5;
      const travelingWave = Math.sin(wavePhase) * 0.72 + Math.sin(wavePhase * 0.47 + time * 1.2) * 0.28;
      const lift = travelingWave * rhythmFrame.waveHeight;
      const liftScale = Math.max(0, travelingWave) * rhythmFrame.waveHeight * 1.5;
      const rhythmEffect = visualPresentationSettings().rhythmEffect;
      if (rhythmEffect === "wave") {
        return {
          x: Math.sin(time * 4.6 + particle.normalY * 16 + phase) * 0.18 * strength,
          y: lift * 1.15 + Math.sin(time * 3.8 + particle.normalX * 13 - phase) * 0.1 * strength,
          scale: 0.1 + liftScale + audioState.pulse * 0.18
        };
      }
      if (rhythmEffect === "pulse") {
        const pulse = (Math.sin(time * 3.2 + phase) + 1) * 0.5;
        const radial = (0.08 + pulse * 0.16 + audioState.beat * 0.2) * strength;
        return {
          x: x * radial,
          y: y * radial + lift * 0.88,
          scale: radial * 1.6 + liftScale
        };
      }
      if (rhythmEffect === "vortex") {
        const rotation = (0.16 + audioState.beat * 0.28) * strength * (1 - distance * 0.7);
        const radial = Math.sin(time * 2.8 + distance * 18 + phase) * 0.08 * strength;
        return {
          x: -y * rotation + x / safeDistance * radial,
          y: x * rotation + y / safeDistance * radial + lift * 0.82,
          scale: (0.08 + audioState.beat * 0.22) * (1 - distance * 0.45) + liftScale
        };
      }
      const ring = Math.sin(distance * 34 - time * 7.2 + phase);
      const ringStrength = (0.14 + audioState.onset * 0.28 + audioState.beat * 0.2) * Math.max(0.25, 1 - distance * 1.15) * strength;
      let rippleX = x / safeDistance * ring * ringStrength;
      let rippleY = y / safeDistance * ring * ringStrength;
      for (const point of rhythmFrame.points) {
        const pointDx = x - point.x;
        const pointDy = y - point.y;
        const pointDistance = Math.sqrt(pointDx * pointDx + pointDy * pointDy);
        const pointWave = Math.sin(pointDistance * 30 - time * 6 + point.seed);
        const pointFalloff = Math.max(0, 1 - pointDistance * 2.2) * point.radius * 2.8;
        rippleX += pointDx / Math.max(1e-3, pointDistance) * pointWave * pointFalloff * strength;
        rippleY += pointDy / Math.max(1e-3, pointDistance) * pointWave * pointFalloff * strength;
      }
      return {
        x: rippleX,
        y: rippleY + lift,
        scale: (0.1 + audioState.beat * 0.26) * (1 - distance * 0.42) + liftScale
      };
    }
    function findActiveVisualLyric(host) {
      if (!host) return void 0;
      const candidates = [...host.querySelectorAll(
        '[class*="lyric"], [class*="lyrics"], .active, [aria-current="true"], [data-active="true"]'
      )].filter((element) => {
        if (!element || element === host || !element.textContent?.trim()) return false;
        const className = typeof element.className === "string" ? element.className.toLowerCase() : "";
        const isActive = className.includes("active") || element.getAttribute("aria-current") === "true" || element.getAttribute("data-active") === "true";
        const rect = element.getBoundingClientRect();
        return isActive && rect.width > 80 && rect.height > 16;
      });
      return candidates.sort((left, right) => {
        const leftRect = left.getBoundingClientRect();
        const rightRect = right.getBoundingClientRect();
        return rightRect.width * rightRect.height - leftRect.width * leftRect.height;
      })[0];
    }
    function clearVisualSelection() {
      if (visualSelectedKind === "lyric" && visualSelectedElement) {
        if (visualSelectionLyricOriginalTransform) {
          visualSelectedElement.style.setProperty("transform", visualSelectionLyricOriginalTransform);
        } else {
          visualSelectedElement.style.removeProperty("transform");
        }
      }
      if (visualStage) visualStage.style.removeProperty("transform");
      visualSelectionDrag = void 0;
      visualSelectedElement = void 0;
      visualSelectedKind = void 0;
      visualSelectionLyricOriginalTransform = void 0;
      visualSelectionCoverOffset = { x: 0, y: 0 };
      visualSelectionReferenceCoverOffset = { x: 0, y: 0 };
      visualSelectionLyricOffset = { x: 0, y: 0 };
      visualFullscreenLyricOffset = { x: 0, y: 0 };
      if (visualSelectionBox) visualSelectionBox.remove();
      visualSelectionBox = void 0;
    }
    function selectionContainsPoint(rect, x, y) {
      return Boolean(rect && x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom);
    }
    function applyVisualSelectionOffset() {
      if (visualSelectedKind === "cover" && visualStage) {
        visualStage.style.transform = `translate(${visualSelectionCoverOffset.x}px, ${visualSelectionCoverOffset.y}px)`;
      }
      if (visualSelectedKind === "lyric" && visualSelectedElement) {
        const original = visualSelectionLyricOriginalTransform && visualSelectionLyricOriginalTransform !== "none" ? `${visualSelectionLyricOriginalTransform} ` : "";
        visualSelectedElement.style.setProperty(
          "transform",
          `${original}translate(${visualSelectionLyricOffset.x}px, ${visualSelectionLyricOffset.y}px)`,
          "important"
        );
      }
      if (visualSelectedKind === "fullscreen-lyric") {
        visualFullscreenLyricOffset = {
          x: visualSelectionLyricOffset.x,
          y: visualSelectionLyricOffset.y
        };
      }
    }
    function updateVisualSelectionBox() {
      if (!visualSelectionBox || !visualSelectedElement?.isConnected) return;
      const rect = visualSelectedKind === "fullscreen-lyric" ? visualFullscreenLyricRect : visualSelectedKind === "reference-cover" ? visualFullscreenReferenceCoverRect : visualSelectedElement.getBoundingClientRect();
      if (!rect) return;
      visualSelectionBox.style.left = `${Math.round(rect.left - 6)}px`;
      visualSelectionBox.style.top = `${Math.round(rect.top - 6)}px`;
      visualSelectionBox.style.width = `${Math.max(12, Math.round(rect.width + 12))}px`;
      visualSelectionBox.style.height = `${Math.max(12, Math.round(rect.height + 12))}px`;
    }
    function selectVisualElement(element, kind) {
      if (!element) return;
      if (visualSelectedElement === element && visualSelectedKind === kind) {
        updateVisualSelectionBox();
        return;
      }
      clearVisualSelection();
      visualSelectedElement = element;
      visualSelectedKind = kind;
      if (kind === "lyric") {
        visualSelectionLyricOriginalTransform = element.style.transform;
      }
      visualSelectionBox = document.createElement("div");
      visualSelectionBox.className = "soda-plugin-visual-selection-box";
      visualSelectionBox.setAttribute("aria-label", "\u62D6\u52A8\u8C03\u6574\u4F4D\u7F6E");
      document.body.appendChild(visualSelectionBox);
      updateVisualSelectionBox();
    }
    function beginVisualSelectionDrag(event) {
      if (!visualSelectedElement || !visualSelectedKind) return;
      event.preventDefault();
      visualSelectionDrag = {
        startX: event.clientX,
        startY: event.clientY,
        coverX: visualSelectionCoverOffset.x,
        coverY: visualSelectionCoverOffset.y,
        referenceCoverX: visualSelectionReferenceCoverOffset.x,
        referenceCoverY: visualSelectionReferenceCoverOffset.y,
        lyricX: visualSelectionLyricOffset.x,
        lyricY: visualSelectionLyricOffset.y
      };
    }
    function handleVisualSelectionPointerDown(event) {
      if (visualMode !== visualModeKey || !visualFullscreenTarget) return;
      if (visualSelectionBox?.contains(event.target)) {
        beginVisualSelectionDrag(event);
        return;
      }
      const x = event.clientX;
      const y = event.clientY;
      if (visualFullscreenReferenceCoverRect && selectionContainsPoint(visualFullscreenReferenceCoverRect, x, y)) {
        selectVisualElement(visualFullscreenCanvas, "reference-cover");
        beginVisualSelectionDrag(event);
        return;
      }
      if (visualFullscreenCanvas && selectionContainsPoint(visualFullscreenLyricRect, x, y)) {
        selectVisualElement(visualFullscreenCanvas, "fullscreen-lyric");
        beginVisualSelectionDrag(event);
        return;
      }
      if (visualStage && selectionContainsPoint(visualStage.getBoundingClientRect(), x, y)) {
        selectVisualElement(visualStage, "cover");
        beginVisualSelectionDrag(event);
        return;
      }
      const host = visualStageHostElement?.isConnected ? visualStageHostElement : visibleLyricsHost();
      const lyric = findActiveVisualLyric(host);
      if (lyric && selectionContainsPoint(lyric.getBoundingClientRect(), x, y)) {
        selectVisualElement(lyric, "lyric");
        beginVisualSelectionDrag(event);
      }
    }
    function handleVisualSelectionPointerMove(event) {
      if (!visualSelectionDrag) return;
      const deltaX = event.clientX - visualSelectionDrag.startX;
      const deltaY = event.clientY - visualSelectionDrag.startY;
      if (visualSelectedKind === "cover") {
        visualSelectionCoverOffset = {
          x: visualSelectionDrag.coverX + deltaX,
          y: visualSelectionDrag.coverY + deltaY
        };
      } else if (visualSelectedKind === "lyric") {
        visualSelectionLyricOffset = {
          x: visualSelectionDrag.lyricX + deltaX,
          y: visualSelectionDrag.lyricY + deltaY
        };
      } else if (visualSelectedKind === "reference-cover") {
        visualSelectionReferenceCoverOffset = {
          x: visualSelectionDrag.referenceCoverX + deltaX,
          y: visualSelectionDrag.referenceCoverY + deltaY
        };
      }
      applyVisualSelectionOffset();
      updateVisualSelectionBox();
    }
    function handleVisualSelectionPointerUp() {
      visualSelectionDrag = void 0;
    }
    function bindVisualSelection() {
      if (visualSelectionBound) return;
      visualSelectionBound = true;
      document.addEventListener("pointerdown", handleVisualSelectionPointerDown, true);
      window.addEventListener("pointermove", handleVisualSelectionPointerMove);
      window.addEventListener("pointerup", handleVisualSelectionPointerUp);
      window.addEventListener("pointercancel", handleVisualSelectionPointerUp);
    }
    function ensureVisualFullscreenParticles() {
      if (visualFullscreenParticles.length) return;
      visualFullscreenParticles = Array.from({ length: 220 }, (_, index) => ({
        seed: index * 17.17 + 0.3,
        lane: index * 7919 % 1e3 / 1e3,
        phase: index * 3571 % 1e3 / 1e3,
        depth: index * 1879 % 1e3 / 1e3,
        size: 0.7 + index * 2377 % 1e3 / 1e3 * 1.6
      }));
    }
    function ensureVisualFullscreenMineradioStage() {
      if (!visualFullscreenSurface) return;
      if (!visualFullscreenMineradioWrap) {
        visualFullscreenMineradioWrap = document.createElement("div");
        visualFullscreenMineradioWrap.className = "soda-plugin-mineradio-reference-wrap";
        visualFullscreenMineradioWrap.setAttribute("aria-hidden", "true");
        visualFullscreenSurface.appendChild(visualFullscreenMineradioWrap);
      }
      if (!visualFullscreenMineradioStage) {
        visualFullscreenMineradioStage = document.createElement("div");
        visualFullscreenMineradioStage.className = "soda-plugin-mineradio-reference-stage";
        visualFullscreenMineradioStage.setAttribute("aria-hidden", "true");
        const viewport = document.createElement("div");
        viewport.className = "soda-plugin-mineradio-reference-lyric-viewport";
        const line = document.createElement("div");
        line.className = "soda-plugin-mineradio-reference-line";
        line.textContent = "Mineradio";
        viewport.appendChild(line);
        visualFullscreenMineradioStage.appendChild(viewport);
        visualFullscreenMineradioLine = line;
        visualFullscreenMineradioWrap.appendChild(visualFullscreenMineradioStage);
      }
      return visualFullscreenMineradioStage;
    }
    function ensureVisualFullscreenCanvas() {
      if (!visualFullscreenSurface) {
        visualFullscreenSurface = document.createElement("div");
        visualFullscreenSurface.className = "soda-plugin-mineradio-fullscreen-surface";
        visualFullscreenSurface.setAttribute("aria-hidden", "true");
        document.body.appendChild(visualFullscreenSurface);
      }
      if (!visualFullscreenCanvas) {
        visualFullscreenCanvas = document.createElement("canvas");
        visualFullscreenCanvas.className = "soda-plugin-mineradio-fullscreen-canvas";
        visualFullscreenCanvas.setAttribute("aria-hidden", "true");
        visualFullscreenSurface.appendChild(visualFullscreenCanvas);
      }
      ensureVisualFullscreenMineradioStage();
      ensureVisualFullscreenParticles();
      const ratio = Math.min(window.devicePixelRatio || 1, 1.5);
      const width = Math.max(1, Math.round(window.innerWidth));
      const height = Math.max(1, Math.round(window.innerHeight));
      const pixelWidth = Math.max(1, Math.floor(width * ratio));
      const pixelHeight = Math.max(1, Math.floor(height * ratio));
      if (visualFullscreenCanvasWidth !== width || visualFullscreenCanvasHeight !== height || visualFullscreenCanvasRatio !== ratio || visualFullscreenCanvas.width !== pixelWidth || visualFullscreenCanvas.height !== pixelHeight) {
        visualFullscreenCanvas.width = pixelWidth;
        visualFullscreenCanvas.height = pixelHeight;
        visualFullscreenCanvas.style.width = `${width}px`;
        visualFullscreenCanvas.style.height = `${height}px`;
        visualFullscreenCanvasWidth = width;
        visualFullscreenCanvasHeight = height;
        visualFullscreenCanvasRatio = ratio;
        visualFullscreenCanvas.getContext("2d").setTransform(ratio, 0, 0, ratio, 0, 0);
      }
      visualFullscreenCanvas.style.opacity = String(Math.max(0, Math.min(1, visualFullscreenProgress)));
      return visualFullscreenCanvas;
    }
    function stopVisualFullscreenCanvas() {
      if (visualFullscreenSurface) visualFullscreenSurface.remove();
      else if (visualFullscreenCanvas) visualFullscreenCanvas.remove();
      visualFullscreenSurface = void 0;
      visualFullscreenCanvas = void 0;
      visualFullscreenMineradioStage = void 0;
      visualFullscreenMineradioWrap = void 0;
      visualFullscreenMineradioLine = void 0;
      visualFullscreenMineradioLineText = "";
      visualFullscreenMineradioLive.lift = 0;
      visualFullscreenMineradioLive.scale = 1;
      visualFullscreenMineradioLive.glow = 0;
      visualFullscreenMineradioLive.spark = 0;
      visualFullscreenCanvasWidth = 0;
      visualFullscreenCanvasHeight = 0;
      visualFullscreenCanvasRatio = 0;
      visualNativeCoverSyncAt = 0;
      visualFullscreenLyricText = "";
      visualFullscreenLyricStartedAt = 0;
      visualFullscreenLyricRect = void 0;
      visualFullscreenReferenceCoverRect = void 0;
    }
    function syncVisualFullscreenCanvas() {
      if (shouldUseFullscreenParticleDensity()) ensureVisualFullscreenCanvas();
      else stopVisualFullscreenCanvas();
      if (visualStage) visualStage.style.opacity = "1";
      if (visualStage) {
        visualStage.classList.toggle(
          "soda-plugin-mineradio-stage-source-surface",
          shouldUseFullscreenParticleDensity()
        );
      }
    }
    function visualFullscreenLayout(width, height) {
      const stageWidth = Math.min(1040, width - 48, width * 0.52);
      const stageHeight = Math.min(560, height - 178, height * 0.61);
      const stageLeft = (width - stageWidth) * 0.5;
      const stageTop = Math.max(24, height * 0.067);
      const lyricWidth = Math.min(420, width * 0.42);
      const lyricHeight = Math.min(106, height * 0.118);
      const lyricTop = Math.min(height - lyricHeight - 48, stageTop + stageHeight + 20);
      return {
        stageLeft,
        stageTop,
        stageWidth,
        stageHeight,
        stageCenterX: stageLeft + stageWidth * 0.5,
        stageCenterY: stageTop + stageHeight * 0.5,
        lyricLeft: (width - lyricWidth) * 0.5,
        lyricTop,
        lyricWidth,
        lyricHeight,
        lyricCenterX: width * 0.5,
        lyricCenterY: lyricTop + lyricHeight * 0.5
      };
    }
    function drawVisualFullscreenAura(context, layout, glow) {
      const radiusX = layout.stageWidth * (0.52 + glow * 0.04);
      const radiusY = layout.stageHeight * (0.7 + glow * 0.06);
      context.save();
      context.globalCompositeOperation = "lighter";
      context.globalAlpha = 0.82;
      context.translate(layout.stageCenterX, layout.stageCenterY);
      context.scale(radiusX, radiusY);
      const aura = context.createRadialGradient(0, 0, 0, 0, 0, 1);
      aura.addColorStop(0, "rgba(255, 240, 184, 0.16)");
      aura.addColorStop(0.28, "rgba(156, 255, 223, 0.10)");
      aura.addColorStop(0.66, "rgba(168, 246, 255, 0.025)");
      aura.addColorStop(1, "rgba(0, 0, 0, 0)");
      context.fillStyle = aura;
      context.beginPath();
      context.arc(0, 0, 1, 0, Math.PI * 2);
      context.fill();
      context.restore();
    }
    function drawVisualFullscreenLyricGlow(context, text, x, y, fontSize, glow) {
      const color = glow > 0.72 ? "#fff0b8" : "#9cffdf";
      const layers = [
        { blur: 10, alpha: 0.46, stroke: Math.max(5, fontSize * 0.08) },
        { blur: 24, alpha: 0.3, stroke: Math.max(8, fontSize * 0.14) },
        { blur: 48, alpha: 0.16, stroke: Math.max(12, fontSize * 0.2) },
        { blur: 78, alpha: 0.07, stroke: Math.max(16, fontSize * 0.28) }
      ];
      context.save();
      context.globalCompositeOperation = "lighter";
      context.textAlign = "center";
      context.textBaseline = "middle";
      context.font = `900 ${fontSize}px ${visualFullscreenDefaults.lyricFont}`;
      for (const layer of layers) {
        context.save();
        context.filter = `blur(${layer.blur}px)`;
        context.globalAlpha = layer.alpha * (0.72 + glow * 0.28);
        context.fillStyle = color;
        context.strokeStyle = color;
        context.lineWidth = layer.stroke;
        context.strokeText(text, x, y);
        context.fillText(text, x, y);
        context.restore();
      }
      context.restore();
    }
    function visualFullscreenReferenceCoverLayout(width, height, layout) {
      const nativeNode = visualStage?.isConnected ? visualStage : visualCoveredImage?.isConnected ? visualCoveredImage : visualCoverContainer?.isConnected ? visualCoverContainer : void 0;
      const nativeRect = nativeNode?.getBoundingClientRect();
      const nativeSize = nativeRect?.width > 120 && nativeRect?.height > 120 ? Math.min(nativeRect.width, nativeRect.height) : 0;
      const size = Math.max(220, Math.min(
        360,
        layout.stageHeight * 0.58,
        nativeSize || 360
      ));
      const gap = Math.max(28, Math.round(size * 0.12));
      let left = nativeRect?.width > 120 ? nativeRect.right + gap : layout.stageCenterX + gap;
      let top = nativeRect?.height > 120 ? nativeRect.top + (nativeRect.height - size) * 0.5 : layout.stageCenterY - size * 0.5;
      if (left + size > width - 24) {
        left = nativeRect?.width > 120 ? nativeRect.left - size - gap : layout.stageCenterX - size - gap;
      }
      left = Math.max(24, Math.min(width - size - 24, left + visualSelectionReferenceCoverOffset.x));
      top = Math.max(24, Math.min(height - size - 48, top + visualSelectionReferenceCoverOffset.y));
      return {
        left,
        top,
        width: size,
        height: size,
        centerX: left + size * 0.5,
        centerY: top + size * 0.5
      };
    }
    function updateVisualFullscreenMineradioStage(layout, text, now, audioState, glow, fontSize) {
      const stage = ensureVisualFullscreenMineradioStage();
      const line = visualFullscreenMineradioLine;
      if (!stage || !line) return;
      const width = visualFullscreenCanvasWidth;
      const height = visualFullscreenCanvasHeight;
      const stageWidth = Math.max(300, Math.min(layout.lyricWidth + 96, width - 48));
      const stageHeight = Math.max(92, Math.min(172, layout.lyricHeight + 62));
      const stageLeft = layout.lyricCenterX - stageWidth * 0.5 + visualFullscreenLyricOffset.x;
      const stageTop = layout.lyricCenterY - stageHeight * 0.5 + visualFullscreenLyricOffset.y;
      stage.style.left = `${Math.round(stageLeft)}px`;
      stage.style.top = `${Math.round(stageTop)}px`;
      stage.style.width = `${Math.round(stageWidth)}px`;
      stage.style.height = `${Math.round(stageHeight)}px`;
      line.style.fontFamily = visualFullscreenDefaults.lyricFont;
      line.style.fontSize = `${Math.round(fontSize)}px`;
      line.style.fontWeight = "900";
      line.style.lineHeight = "1";
      const safeText = text || "Mineradio";
      if (safeText !== visualFullscreenMineradioLineText) {
        visualFullscreenMineradioLineText = safeText;
        line.textContent = safeText;
        line.setAttribute("data-text", safeText);
        line.classList.remove("soda-plugin-mineradio-reference-line-enter");
        void line.offsetWidth;
        line.classList.add("soda-plugin-mineradio-reference-line-enter");
      }
      const sweep = Math.max(0, Math.min(1, (now - visualFullscreenLyricStartedAt) / 2200));
      line.style.setProperty("--soda-plugin-mineradio-line-progress", `${(sweep * 100).toFixed(2)}%`);
      const motionBeat = Math.max(0, Math.min(1.35, audioState?.beat || 0));
      const motionSolar = Math.max(0, Math.min(
        1.45,
        (audioState?.pulse || 0) * 0.8 + motionBeat * 0.25
      ));
      const motionBass = Math.max(0, Math.min(1.2, audioState?.bass || 0));
      const targetLift = Math.min(
        22,
        motionBeat * 18 + motionSolar * 5.2 + motionBass * 4.4
      );
      visualFullscreenMineradioLive.lift += (targetLift - visualFullscreenMineradioLive.lift) * (targetLift > visualFullscreenMineradioLive.lift ? 0.46 : 0.16);
      const time = now * 1e-3;
      const floatY = Math.sin(time * 1.08) * -9.8 + Math.sin(time * 2.1 + 0.7) * 3.1;
      const floatX = Math.sin(time * 0.7 + 0.4) * 6.2 + Math.sin(time * 1.18 + 1.1) * 2.6;
      const bobY = floatY - visualFullscreenMineradioLive.lift;
      const bobX = floatX + Math.sin(time * 1.55) * motionBeat * 3.4;
      const rotX = Math.sin(time * 0.86 + 0.2) * 3.25 - motionBeat * 0.92;
      const rotY = Math.sin(time * 0.74 + 1.3) * -2.75 + motionBeat * 0.34;
      const targetScale = 1 + motionBeat * 0.115 + motionSolar * 0.034 + motionBass * 0.026;
      visualFullscreenMineradioLive.scale += (targetScale - visualFullscreenMineradioLive.scale) * (targetScale > visualFullscreenMineradioLive.scale ? 0.46 : 0.16);
      stage.style.transform = `translate3d(${bobX.toFixed(2)}px, ${bobY.toFixed(2)}px, 0) rotateX(${rotX.toFixed(3)}deg) rotateY(${rotY.toFixed(3)}deg) scale(${visualFullscreenMineradioLive.scale.toFixed(4)})`;
      stage.style.filter = `brightness(${(1.04 + motionBeat * 0.12 + motionSolar * 0.05).toFixed(3)}) saturate(${(1.08 + motionBeat * 0.1).toFixed(3)})`;
      const rect = line.getBoundingClientRect();
      visualFullscreenLyricRect = {
        left: rect.left - 12,
        top: rect.top - 12,
        width: rect.width + 24,
        height: rect.height + 24,
        right: rect.right + 12,
        bottom: rect.bottom + 12
      };
      if (visualSelectedKind === "fullscreen-lyric") updateVisualSelectionBox();
    }
    function drawVisualFullscreenHighlightBloom(context, layout, progress, audioState) {
      const p = Math.max(0, Math.min(1, progress));
      const beat = audioState?.beat || 0;
      const pulse = audioState?.pulse || 0;
      const x = layout.lyricLeft + layout.lyricWidth * p + visualFullscreenLyricOffset.x;
      const y = layout.lyricCenterY + visualFullscreenLyricOffset.y - visualFullscreenMineradioLive.lift * 0.1;
      const radiusX = Math.max(42, Math.min(150, layout.lyricHeight * (1.05 + beat * 0.32)));
      const radiusY = Math.max(24, Math.min(82, layout.lyricHeight * (0.42 + beat * 0.18)));
      context.save();
      context.globalCompositeOperation = "lighter";
      context.globalAlpha = Math.max(0.12, Math.min(0.48, 0.18 + pulse * 0.12 + beat * 0.18));
      context.translate(x, y);
      context.scale(radiusX, radiusY);
      const bloom = context.createRadialGradient(0, 0, 0, 0, 0, 1);
      bloom.addColorStop(0, "rgba(255, 240, 184, 0.88)");
      bloom.addColorStop(0.36, "rgba(156, 255, 223, 0.34)");
      bloom.addColorStop(1, "rgba(0, 0, 0, 0)");
      context.fillStyle = bloom;
      context.beginPath();
      context.arc(0, 0, 1, 0, Math.PI * 2);
      context.fill();
      context.restore();
    }
    function drawVisualFullscreenReferenceCover(context, layout, now, audioState) {
      const width = visualFullscreenCanvasWidth;
      const height = visualFullscreenCanvasHeight;
      const rect = visualFullscreenReferenceCoverLayout(width, height, layout);
      visualFullscreenReferenceCoverRect = rect;
      if (visualSelectedKind === "reference-cover") updateVisualSelectionBox();
      const time = now * 1e-3;
      const beat = audioState?.beat || 0;
      const pulse = audioState?.pulse || 0;
      const radius = Math.min(34, rect.width * 0.1);
      const roundedPath = () => {
        context.beginPath();
        context.moveTo(rect.left + radius, rect.top);
        context.lineTo(rect.left + rect.width - radius, rect.top);
        context.quadraticCurveTo(rect.left + rect.width, rect.top, rect.left + rect.width, rect.top + radius);
        context.lineTo(rect.left + rect.width, rect.top + rect.height - radius);
        context.quadraticCurveTo(rect.left + rect.width, rect.top + rect.height, rect.left + rect.width - radius, rect.top + rect.height);
        context.lineTo(rect.left + radius, rect.top + rect.height);
        context.quadraticCurveTo(rect.left, rect.top + rect.height, rect.left, rect.top + rect.height - radius);
        context.lineTo(rect.left, rect.top + radius);
        context.quadraticCurveTo(rect.left, rect.top, rect.left + radius, rect.top);
        context.closePath();
      };
      context.save();
      context.globalCompositeOperation = "source-over";
      context.shadowColor = "rgba(0, 0, 0, 0.34)";
      context.shadowBlur = 28 + beat * 18;
      context.shadowOffsetY = 12;
      const coverGradient = context.createLinearGradient(rect.left, rect.top, rect.right || rect.left + rect.width, rect.top + rect.height);
      coverGradient.addColorStop(0, "rgba(22, 37, 45, 0.98)");
      coverGradient.addColorStop(0.54, "rgba(13, 24, 31, 0.98)");
      coverGradient.addColorStop(1, "rgba(4, 12, 17, 0.99)");
      roundedPath();
      context.fillStyle = coverGradient;
      context.fill();
      context.shadowColor = "transparent";
      roundedPath();
      context.clip();
      if (visualStageImage) {
        context.save();
        context.globalAlpha = 0.16;
        context.filter = "blur(8px) saturate(0.78) brightness(0.68)";
        context.drawImage(visualStageImage, rect.left, rect.top, rect.width, rect.height);
        context.restore();
      }
      context.globalCompositeOperation = "lighter";
      for (let index = 0; index < visualFullscreenParticles.length; index += 2) {
        const particle = visualFullscreenParticles[index];
        const lane = Math.floor(particle.lane * 5);
        const local = particle.lane * 5 % 1;
        const flow = (particle.phase + time * (0.018 + particle.depth * 0.026)) % 1;
        const edge = Math.sin(Math.PI * flow);
        const x = rect.left + (flow - 0.5) * rect.width * 1.18 + Math.sin(time * 0.8 + particle.seed) * 4;
        const curve = Math.sin(flow * Math.PI * 2.1 + particle.seed + time * 0.32);
        const y = rect.top + rect.height * 0.5 + (lane - 2) * rect.height * 0.12 + curve * rect.height * (0.12 + particle.depth * 0.11) + (local - 0.5) * rect.height * 0.12;
        const size = Math.max(1, particle.size * (0.8 + edge * 1.2 + beat * 0.52 + pulse * 0.22));
        const glow = context.createRadialGradient(x, y, 0, x, y, size * 4.2);
        glow.addColorStop(0, "rgba(255, 240, 184, 0.92)");
        glow.addColorStop(0.36, "rgba(156, 255, 223, 0.7)");
        glow.addColorStop(1, "rgba(0, 0, 0, 0)");
        context.globalAlpha = 0.2 + edge * 0.46 + particle.depth * 0.16;
        context.fillStyle = glow;
        context.beginPath();
        context.arc(x, y, size * 4.2, 0, Math.PI * 2);
        context.fill();
      }
      context.restore();
      context.save();
      context.globalCompositeOperation = "lighter";
      context.globalAlpha = 0.42 + beat * 0.12;
      context.strokeStyle = "rgba(190, 255, 238, 0.72)";
      context.lineWidth = 1;
      roundedPath();
      context.stroke();
      context.restore();
    }
    function drawVisualFullscreenMineradio(now, audioState) {
      if (!shouldUseFullscreenParticleDensity()) return;
      const canvas = ensureVisualFullscreenCanvas();
      const context = canvas?.getContext("2d");
      if (!context) return;
      const width = visualFullscreenCanvasWidth;
      const height = visualFullscreenCanvasHeight;
      context.clearRect(0, 0, width, height);
      const layout = visualFullscreenLayout(width, height);
      const beat = audioState?.beat || 0;
      const pulse = audioState?.pulse || 0;
      const time = now * 1e-3;
      const glow = Math.min(1.2, 0.18 + beat * 0.52 + pulse * 0.42);
      const centerX = layout.stageCenterX;
      const centerY = layout.stageCenterY;
      const ambient = context.createRadialGradient(centerX, centerY, 0, centerX, centerY, Math.max(layout.stageWidth, layout.stageHeight) * 0.76);
      ambient.addColorStop(0, `rgba(156, 255, 223, ${0.06 + glow * 0.04})`);
      ambient.addColorStop(0.48, "rgba(20, 40, 46, 0.035)");
      ambient.addColorStop(1, "rgba(0, 0, 0, 0)");
      context.fillStyle = ambient;
      context.fillRect(0, 0, width, height);
      drawVisualFullscreenAura(context, layout, glow);
      drawVisualFullscreenReferenceCover(context, layout, now, audioState);
      context.globalCompositeOperation = "lighter";
      const particleWidth = Math.min(width - 48, layout.stageWidth * 1.16 + 140);
      const particleHeight = layout.stageHeight * 1.34;
      for (const particle of visualFullscreenParticles) {
        const lane = Math.floor(particle.lane * 5);
        const local = particle.lane * 5 % 1;
        const speed = 0.018 + particle.depth * 0.03 + lane * 2e-3 + (audioState?.bass || 0) * 0.012;
        const flow = (particle.phase + time * speed) % 1;
        const edge = Math.sin(Math.PI * flow);
        const x = centerX + (flow - 0.5) * particleWidth * (1.02 + particle.depth * 0.18);
        const curve = Math.sin(flow * Math.PI * (1.8 + particle.depth * 0.6) + particle.seed + time * 0.32);
        const y = centerY + (lane - 2) * particleHeight * 0.13 + curve * particleHeight * (0.16 + particle.depth * 0.18) + (local - 0.5) * particleHeight * 0.13 + Math.sin(time * (0.42 + particle.depth * 0.32) + particle.seed) * (4 + beat * 10);
        const twinkle = Math.pow(0.5 + 0.5 * Math.sin(time * (0.7 + particle.depth * 0.4) + particle.seed), 4);
        const radius = Math.max(0.7, particle.size * (0.75 + edge * 1.45 + twinkle * 0.85 + beat * 0.55));
        const particleGlow = context.createRadialGradient(x, y, 0, x, y, radius * 4.5);
        particleGlow.addColorStop(0, `rgba(255, 240, 184, ${0.88})`);
        particleGlow.addColorStop(0.34, `rgba(156, 255, 223, ${0.68})`);
        particleGlow.addColorStop(1, "rgba(0, 0, 0, 0)");
        context.globalAlpha = 0.16 + edge * 0.44 + twinkle * 0.24;
        context.fillStyle = particleGlow;
        context.beginPath();
        context.arc(x, y, radius * 4.5, 0, Math.PI * 2);
        context.fill();
      }
      context.globalCompositeOperation = "source-over";
      const host = visualStageHostElement?.isConnected ? visualStageHostElement : visibleLyricsHost();
      const activeLyric = findActiveVisualLyric(host);
      const text = activeLyric?.textContent?.trim() || lastPlayable?.title || "Mineradio";
      if (text !== visualFullscreenLyricText) {
        visualFullscreenLyricText = text;
        visualFullscreenLyricStartedAt = now;
      }
      let fontSize = Math.min(58, Math.max(32, visualFullscreenDefaults.lyricSize));
      context.font = `900 ${fontSize}px ${visualFullscreenDefaults.lyricFont}`;
      const maxTextWidth = Math.min(layout.lyricWidth * 0.92, width * 0.78);
      const measuredWidth = context.measureText(text).width;
      if (measuredWidth > maxTextWidth) {
        fontSize = Math.max(28, fontSize * maxTextWidth / measuredWidth);
        context.font = `900 ${fontSize}px ${visualFullscreenDefaults.lyricFont}`;
      }
      updateVisualFullscreenMineradioStage(layout, text, now, audioState, glow, fontSize);
      const lyricRect = visualFullscreenLyricRect || {
        left: layout.lyricLeft,
        top: layout.lyricTop,
        width: layout.lyricWidth,
        height: layout.lyricHeight,
        right: layout.lyricLeft + layout.lyricWidth,
        bottom: layout.lyricTop + layout.lyricHeight
      };
      const textX = lyricRect.left + lyricRect.width * 0.5;
      const textY = lyricRect.top + lyricRect.height * 0.5;
      const sweep = (now - visualFullscreenLyricStartedAt) / 2200;
      drawVisualFullscreenHighlightBloom(context, layout, sweep, audioState);
      drawVisualFullscreenLyricGlow(context, text, textX, textY, fontSize, glow);
    }
    function drawVisualParticles(now) {
      if (!visualStageCanvas || !visualStage?.isConnected) return;
      followVisualStageTransition(now);
      const rect = visualStage.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      if (now - visualStageLastFrame < 33) {
        visualStageFrame = window.requestAnimationFrame(drawVisualParticles);
        return;
      }
      visualStageLastFrame = now;
      const context = visualStageCanvas.getContext("2d");
      context.imageSmoothingEnabled = false;
      context.clearRect(0, 0, rect.width, rect.height);
      const audioState = readVisualAudioState(now);
      const rhythmFrame = createVisualRhythmFrame(audioState);
      for (const particle of visualStageParticles) {
        const localPulse = audioState.playing ? (Math.sin(audioState.playbackTime * Math.PI * 4 + particle.phase) + 1) * 0.5 : 0;
        const motion = visualRhythmMotion(particle, audioState, rhythmFrame);
        const driftX = Math.sin(now * 11e-4 + particle.phase) * (0.6 + audioState.level * 1.8);
        const driftY = Math.cos(now * 13e-4 + particle.phase) * (0.4 + localPulse * 1.4);
        const lift = audioState.playing ? (0.025 + audioState.beat * 0.14) * (1 - particle.normalY) * (0.8 + particle.random * 0.4) : 0;
        const centerX = rect.width * 0.5;
        const centerY = rect.height * 0.5;
        const perspectiveX = centerX + (particle.baseX - centerX) * particle.perspective;
        const perspectiveY = centerY + (particle.baseY - centerY) * particle.perspective;
        const x = perspectiveX + motion.x * rect.width + driftX;
        const y = perspectiveY + motion.y * rect.height - lift * rect.height + driftY;
        const pulse = 0.84 + localPulse * 0.16 + motion.scale * 0.42;
        const size = particle.baseSize * (0.68 + particle.depth * 0.5 + localPulse * 0.08 + motion.scale);
        context.globalAlpha = Math.max(0.12, Math.min(1, particle.alpha * pulse * (0.72 + particle.depth * 0.28)));
        if (visualStageImage) {
          context.drawImage(
            visualStageImage,
            particle.sampleX,
            particle.sampleY,
            particle.sampleWidth,
            particle.sampleHeight,
            x,
            y,
            size,
            size
          );
        } else {
          context.fillStyle = "#d8d8d8";
          context.fillRect(x, y, size, size);
        }
      }
      context.globalAlpha = 1;
      updateVisualFullscreenTransition(now);
      if (shouldUseFullscreenParticleDensity()) syncNativeCoverVisibility();
      drawVisualFullscreenMineradio(now, audioState);
      visualStageFrame = window.requestAnimationFrame(drawVisualParticles);
    }
    function startVisualStage(coverElement) {
      if (!coverElement) return;
      const coverContainer = coverContainerForElement(coverElement);
      const coverChanged = visualCoveredImage !== coverElement;
      const coverContainerChanged = visualCoverContainer !== coverContainer;
      const keepCoverHidden = visualStageParticles.length > 0;
      restoreLegacyVisualCoverNodes(coverElement, coverContainer);
      if (coverChanged || coverContainerChanged) {
        setVisualCoverNodeHidden(coverElement, keepCoverHidden);
        setVisualCoverNodeHidden(coverContainer, keepCoverHidden);
      }
      const measuredSourceRect = coverElement.getBoundingClientRect();
      const sourceRect = measuredSourceRect.width && measuredSourceRect.height ? measuredSourceRect : visualCoverSourceRect;
      if (!sourceRect?.width || !sourceRect?.height) return;
      if (!visualStage) {
        visualStage = document.createElement("div");
        visualStage.className = "soda-plugin-mineradio-stage";
        visualStage.setAttribute(visualStageMarker, "");
        visualStage.style.position = "fixed";
        visualStageCanvas = document.createElement("canvas");
        visualStageCanvas.className = "soda-plugin-mineradio-canvas";
        visualStage.appendChild(visualStageCanvas);
        document.body.appendChild(visualStage);
      }
      if (visualStageCoverElement !== coverElement) {
        visualStageCoverElement = coverElement;
        visualCoveredImage = coverElement;
        visualCoverContainer = coverContainer;
        visualCoverSourceRect = {
          left: sourceRect.left,
          top: sourceRect.top,
          width: sourceRect.width,
          height: sourceRect.height,
          right: sourceRect.right,
          bottom: sourceRect.bottom
        };
        positionVisualStage(coverElement);
        resizeVisualStage();
      }
      syncNativeCoverFullscreenVisibility(
        visualStageHostElement?.isConnected ? visualStageHostElement : visibleLyricsHost(),
        false
      );
      syncVisualStageShape(coverElement, coverContainer);
      if (!visualResizeBound) {
        window.addEventListener("resize", resizeVisualStage);
        visualResizeBound = true;
      }
      visualCoveredImage = coverElement;
      visualCoverContainer = coverContainer;
      resizeVisualStage();
      const source = (lastPlayable ? coverUrl(lastPlayable, 640) : "") || coverElement.currentSrc || coverElement.src || "";
      if (source) {
        const sourceChanged = source !== visualStageImageSource;
        if (sourceChanged) {
          setVisualCoverNodeHidden(coverElement, keepCoverHidden);
          if (coverContainer !== coverElement) setVisualCoverNodeHidden(coverContainer, keepCoverHidden);
          visualStageImageSource = source;
          visualStage.style.setProperty("--soda-plugin-cover-image", `url(${source})`);
        }
        const domSource = coverElement.currentSrc || coverElement.src || "";
        const canReuseDomImage = source === domSource;
        const domImageReady = canReuseDomImage && coverElement.tagName === "IMG" && coverElement.complete && Boolean(coverElement.naturalWidth || coverElement.width);
        if (domImageReady) {
          if (visualStageImage !== coverElement || sourceChanged) {
            visualStageImage = coverElement;
            buildCoverParticles(coverElement);
            debugLog("visual-cover-dom-reused", { source });
          }
        } else if (sourceChanged || !visualStageImage) {
          const image = new Image();
          image.onload = () => {
            if (visualStageImageSource !== source) return;
            visualStageImage = image;
            buildCoverParticles(image);
          };
          image.onerror = () => {
            if (visualStageImageSource !== source) return;
            const fallbackReady = source === domSource && coverElement.tagName === "IMG" && coverElement.complete && Boolean(coverElement.naturalWidth || coverElement.width);
            if (fallbackReady) {
              visualStageImage = coverElement;
              buildCoverParticles(coverElement);
              debugLog("visual-cover-dom-fallback", { source });
              return;
            }
            visualStageImage = void 0;
            buildCoverParticles(void 0);
            debugLog("visual-cover-load-error", { source });
          };
          image.src = source;
        }
      } else if (!source) {
        visualStageImage = void 0;
        visualStageImageSource = void 0;
        visualStage.style.removeProperty("--soda-plugin-cover-image");
        buildCoverParticles(void 0);
      }
      if (visualStageParticles.length) setVisualCoverSourceHidden(true);
      applyVisualSettings(visibleLyricsHost());
      if (!visualStageFrame) visualStageFrame = window.requestAnimationFrame(drawVisualParticles);
    }
    function syncVisualStage() {
      const host = visibleLyricsHost();
      const coverElement = host ? visibleCoverElement(host) : void 0;
      if (visualMode !== visualModeKey) {
        stopVisualBackground();
        stopVisualStage();
        document.querySelectorAll(".soda-plugin-mineradio-host").forEach((node) => node.classList.remove("soda-plugin-mineradio-host"));
        return;
      }
      syncVisualBackground();
      if (!host || !coverElement) {
        const now = performance.now();
        if (visualStage?.isConnected && visualStageMissingSince === void 0) {
          visualStageMissingSince = now;
        }
        const canKeepExistingStage = visualStage?.isConnected && visualStageMissingSince !== void 0 && now - visualStageMissingSince < visualStageRerenderGraceMs;
        if (canKeepExistingStage) {
          if (host) {
            host.classList.add("soda-plugin-mineradio-host");
            applyVisualSettings(host);
          }
          return;
        }
        stopVisualStage();
        if (host) host.classList.remove("soda-plugin-mineradio-host");
        return;
      }
      visualStageMissingSince = void 0;
      host.classList.add("soda-plugin-mineradio-host");
      visualStageHostElement = host;
      startVisualStage(coverElement);
    }
    function syncVisualDrawer() {
      const host = visibleLyricsHost();
      const visible = Boolean(host);
      if (visualFullscreenButton) {
        visualFullscreenButton.hidden = !visible || visualMode !== visualModeKey;
        visualFullscreenButton.style.top = "48px";
        visualFullscreenButton.style.right = "20px";
      }
      document.querySelectorAll(`[${visualTriggerMarker}], [${visualDrawerMarker}]`).forEach((node) => node.remove());
      syncVisualStage();
    }
    function mark(element, attribute) {
      element.setAttribute(attribute, "");
      return element;
    }
    function scopedElement(tag, scope, className) {
      const element = mark(document.createElement(tag), scope);
      element.className = className;
      return element;
    }
    function createNativeChevron() {
      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      svg.setAttribute("width", "24");
      svg.setAttribute("height", "24");
      svg.setAttribute("fill", "none");
      svg.setAttribute("viewBox", "0 0 24 24");
      svg.setAttribute("aria-hidden", "true");
      const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
      path.setAttribute("fill", "currentColor");
      path.setAttribute("fill-rule", "evenodd");
      path.setAttribute("clip-rule", "evenodd");
      path.setAttribute("d", "M8.47 5.47a.75.75 0 0 0 0 1.06L13.94 12l-5.47 5.47a.75.75 0 1 0 1.06 1.06l6-6a.75.75 0 0 0 0-1.06l-6-6a.75.75 0 0 0-1.06 0");
      svg.appendChild(path);
      return svg;
    }
    function updateAudioDialogValues() {
      if (!audioDialog) return;
      audioDialog.querySelectorAll("[data-soda-plugin-audio-band]").forEach((control) => {
        const index = Number(control.dataset.sodaPluginAudioBand);
        control.value = String(audioSettings.bands[index] ?? 0);
        const output = audioDialog.querySelector(`[data-soda-plugin-audio-band-value="${index}"]`);
        if (output) output.textContent = `${Math.round(audioSettings.bands[index] || 0)} dB`;
      });
      const values = {
        low: audioSettings.low,
        high: audioSettings.high,
        ambienceDepth: audioSettings.ambienceDepth,
        ambienceStrength: audioSettings.ambienceStrength
      };
      Object.entries(values).forEach(([key, value]) => {
        const control = audioDialog.querySelector(`[data-soda-plugin-audio="${key}"]`);
        if (control) control.value = String(value);
        const output = audioDialog.querySelector(`[data-soda-plugin-audio-value="${key}"]`);
        if (output) output.textContent = key === "ambienceDepth" || key === "ambienceStrength" ? `${Math.round(value)}%` : `${Math.round(value)} dB`;
      });
      const preset = audioDialog.querySelector("[data-soda-plugin-audio-preset]");
      const ambience = audioDialog.querySelector("[data-soda-plugin-audio-ambience]");
      const nativeEffect = audioDialog.querySelector("[data-soda-plugin-audio-native-effect]");
      if (preset) preset.value = audioPresetOptions.some((option) => option.key === audioSettings.preset) ? audioSettings.preset : "custom";
      if (ambience) ambience.value = audioSettings.ambience;
      if (nativeEffect) nativeEffect.value = audioSettings.nativeEffect;
    }
    function updateAudioSetting(key, value) {
      if (key === "band") {
        const index = Number(value.index);
        if (Number.isInteger(index) && index >= 0 && index < audioSettings.bands.length) {
          audioSettings.bands[index] = clampAudioValue(value.value, -12, 12);
          audioSettings.preset = "custom";
        }
      } else if (key === "low" || key === "high") {
        audioSettings[key] = clampAudioValue(value, -12, 12);
        audioSettings.preset = "custom";
      } else if (key === "ambienceDepth" || key === "ambienceStrength") {
        audioSettings[key] = clampAudioValue(value, 0, 100);
      } else if (key === "ambience") {
        audioSettings.ambience = String(value || "none");
      } else if (key === "nativeEffect") {
        audioSettings.nativeEffect = String(value || "none");
        selectNativeAudioEffect(audioSettings.nativeEffect);
      }
      saveAudioSettings();
      updateAudioDialogValues();
    }
    function findNativeAudioEffectItem(label) {
      const expected = String(label || "").trim();
      if (!expected) return void 0;
      return [...document.querySelectorAll('button, [role="menuitem"], .menu-item, [class*="effect"]')].filter((node) => !node.closest("[data-soda-plugin-audio-dialog]")).find((node) => String(node.textContent || "").trim() === expected);
    }
    function selectNativeAudioEffect(key) {
      const option = nativeAudioEffectOptions.find(([value]) => value === key);
      if (!option) return;
      const [, label] = option;
      let item = findNativeAudioEffectItem(label);
      if (!item) {
        const trigger = [...document.querySelectorAll('button, [role="button"], .button, .button-icon')].filter((node) => !node.closest("[data-soda-plugin-audio-dialog]")).find((node) => String(node.textContent || "").trim() === "\u97F3\u6548" || String(node.getAttribute("aria-label") || "").includes("\u97F3\u6548"));
        if (trigger) {
          trigger.click();
          window.setTimeout(() => {
            const delayedItem = findNativeAudioEffectItem(label);
            if (delayedItem) delayedItem.click();
            else debugLog("native-audio-effect-unresolved", { key, label });
          }, 80);
          return;
        }
      }
      if (item) {
        item.click();
        debugLog("native-audio-effect-selected", { key, label });
        return;
      }
      debugLog("native-audio-effect-unresolved", { key, label });
      if (key !== "none") showPluginToast(`\u672A\u627E\u5230\u6C7D\u6C34\u539F\u751F\u97F3\u6548\uFF1A${label}`);
    }
    function createAudioDialog() {
      if (audioDialog) return audioDialog;
      const mask = document.createElement("div");
      mask.className = "dialog-mask soda-plugin-audio-dialog";
      mask.setAttribute("data-soda-plugin-audio-dialog", "");
      mask.hidden = true;
      const dialog = document.createElement("div");
      dialog.className = "dialog soda-plugin-native-dialog";
      dialog.setAttribute(nativeMenuScope, "");
      dialog.setAttribute("role", "dialog");
      dialog.setAttribute("aria-modal", "true");
      dialog.setAttribute("aria-labelledby", "soda-plugin-audio-dialog-title");
      const header = document.createElement("div");
      header.className = "soda-plugin-native-dialog-header";
      const title = document.createElement("div");
      title.className = "soda-plugin-native-dialog-title";
      title.id = "soda-plugin-audio-dialog-title";
      title.textContent = "\u81EA\u5B9A\u4E49\u97F3\u6548";
      const close = document.createElement("button");
      close.type = "button";
      close.className = "soda-plugin-native-dialog-close";
      close.setAttribute("aria-label", "\u5173\u95ED");
      close.textContent = "\xD7";
      header.append(title, close);
      const body = document.createElement("div");
      body.className = "soda-plugin-audio-dialog-body";
      const equalizerTitle = document.createElement("div");
      equalizerTitle.className = "soda-plugin-audio-section-title";
      equalizerTitle.textContent = "\u5747\u8861\u5668";
      const nativeEffectRow = document.createElement("label");
      nativeEffectRow.className = "soda-plugin-audio-select-row";
      const nativeEffectLabel = document.createElement("span");
      nativeEffectLabel.textContent = "\u6C7D\u6C34\u539F\u751F\u97F3\u6548";
      const nativeEffect = document.createElement("select");
      nativeEffect.setAttribute("data-soda-plugin-audio-native-effect", "");
      nativeAudioEffectOptions.forEach(([value, labelText]) => {
        const option = document.createElement("option");
        option.value = value;
        option.textContent = labelText;
        nativeEffect.appendChild(option);
      });
      nativeEffect.addEventListener("change", () => updateAudioSetting("nativeEffect", nativeEffect.value));
      nativeEffectRow.append(nativeEffectLabel, nativeEffect);
      const presetRow = document.createElement("div");
      presetRow.className = "soda-plugin-audio-preset-row";
      const presetLabel = document.createElement("span");
      presetLabel.textContent = "\u9884\u8BBE";
      const preset = document.createElement("select");
      preset.setAttribute("data-soda-plugin-audio-preset", "");
      audioPresetOptions.concat([{ key: "custom", label: "\u81EA\u5B9A\u4E49" }]).forEach((optionValue) => {
        const option = document.createElement("option");
        option.value = optionValue.key;
        option.textContent = optionValue.label;
        preset.appendChild(option);
      });
      const savePreset = document.createElement("button");
      savePreset.type = "button";
      savePreset.className = "soda-plugin-audio-save";
      savePreset.textContent = "\u4FDD\u5B58";
      presetRow.append(presetLabel, preset, savePreset);
      const bands = document.createElement("div");
      bands.className = "soda-plugin-audio-band-grid";
      audioBandFrequencies.forEach((frequency, index) => {
        const item = document.createElement("label");
        item.className = "soda-plugin-audio-band";
        const output = document.createElement("span");
        output.className = "soda-plugin-audio-band-value";
        output.dataset.sodaPluginAudioBandValue = String(index);
        const input = document.createElement("input");
        input.type = "range";
        input.min = "-12";
        input.max = "12";
        input.step = "1";
        input.dataset.sodaPluginAudioBand = String(index);
        const label = document.createElement("span");
        label.textContent = frequency >= 1e3 ? `${frequency / 1e3}k` : String(frequency);
        item.append(output, input, label);
        input.addEventListener("input", () => updateAudioSetting("band", {
          index,
          value: input.value
        }));
        bands.appendChild(item);
      });
      preset.addEventListener("change", () => {
        const selected = audioPresetOptions.find((option) => option.key === preset.value);
        if (!selected) return;
        audioSettings.preset = selected.key;
        audioSettings.bands = selected.values.slice();
        saveAudioSettings();
        updateAudioDialogValues();
      });
      savePreset.addEventListener("click", () => {
        saveAudioSettings();
        showPluginToast("\u81EA\u5B9A\u4E49\u97F3\u6548\u5DF2\u4FDD\u5B58", true);
      });
      const enhanceTitle = document.createElement("div");
      enhanceTitle.className = "soda-plugin-audio-section-title";
      enhanceTitle.textContent = "\u589E\u5F3A\u97F3\u6548";
      const enhanceGrid = document.createElement("div");
      enhanceGrid.className = "soda-plugin-audio-enhance-grid";
      const enhanceControls = [
        ["low", "\u4F4E\u97F3", -12, 12, "dB"],
        ["high", "\u9AD8\u97F3", -12, 12, "dB"],
        ["ambienceDepth", "\u73AF\u5883\u6DF1\u5EA6", 0, 100, "%"],
        ["ambienceStrength", "\u73AF\u5883\u5F3A\u5EA6", 0, 100, "%"]
      ];
      enhanceControls.forEach(([key, labelText, min, max, unit]) => {
        const row = document.createElement("label");
        row.className = "soda-plugin-audio-slider-row";
        const head = document.createElement("span");
        head.textContent = labelText;
        const output = document.createElement("output");
        output.dataset.sodaPluginAudioValue = key;
        const input = document.createElement("input");
        input.type = "range";
        input.min = String(min);
        input.max = String(max);
        input.step = "1";
        input.dataset.sodaPluginAudio = key;
        input.addEventListener("input", () => updateAudioSetting(key, input.value));
        row.append(head, input, output);
        enhanceGrid.appendChild(row);
      });
      const ambienceRow = document.createElement("label");
      ambienceRow.className = "soda-plugin-audio-select-row";
      const ambienceLabel = document.createElement("span");
      ambienceLabel.textContent = "\u73AF\u5883\u97F3\u6548";
      const ambience = document.createElement("select");
      ambience.setAttribute("data-soda-plugin-audio-ambience", "");
      [
        ["none", "\u65E0"],
        ["room", "\u5C0F\u623F\u95F4"],
        ["hall", "\u5927\u5385"],
        ["cafe", "\u5496\u5561\u5385"]
      ].forEach(([value, labelText]) => {
        const option = document.createElement("option");
        option.value = value;
        option.textContent = labelText;
        ambience.appendChild(option);
      });
      ambience.addEventListener("change", () => updateAudioSetting("ambience", ambience.value));
      ambienceRow.append(ambienceLabel, ambience);
      const footer = document.createElement("div");
      footer.className = "soda-plugin-native-dialog-footer";
      const done = document.createElement("button");
      done.type = "button";
      done.className = "soda-plugin-audio-save";
      done.textContent = "\u5B8C\u6210";
      footer.appendChild(done);
      body.append(equalizerTitle, nativeEffectRow, presetRow, bands, enhanceTitle, enhanceGrid, ambienceRow, footer);
      dialog.append(header, body);
      mask.appendChild(dialog);
      close.addEventListener("click", closeAudioDialog);
      done.addEventListener("click", closeAudioDialog);
      mask.addEventListener("click", (event) => {
        if (event.target === mask) closeAudioDialog();
      });
      document.body.appendChild(mask);
      audioDialog = mask;
      updateAudioDialogValues();
      return audioDialog;
    }
    function openAudioDialog() {
      const dialog = createAudioDialog();
      dialog.hidden = false;
      dialog.classList.add("is-open");
      updateAudioDialogValues();
      try {
        visualAudioContext?.resume();
      } catch (_) {
      }
    }
    function closeAudioDialog() {
      if (!audioDialog) return;
      audioDialog.classList.remove("is-open");
      window.setTimeout(() => {
        if (audioDialog && !audioDialog.classList.contains("is-open")) audioDialog.hidden = true;
      }, 160);
    }
    function isVisibleTopElement(element) {
      if (!element || !element.isConnected) return false;
      const rect = element.getBoundingClientRect();
      const style = window.getComputedStyle(element);
      return rect.width > 0 && rect.height > 0 && rect.top < 96 && style.display !== "none" && style.visibility !== "hidden";
    }
    function topElementMarker(element) {
      return [
        element?.className,
        element?.getAttribute?.("aria-label"),
        element?.getAttribute?.("title"),
        element?.getAttribute?.("data-testid"),
        element?.textContent
      ].map((value) => String(value || "")).join(" ").toLowerCase();
    }
    function findNativeSettingsTrigger() {
      return [...document.querySelectorAll(
        'button, [role="button"], .button, .icon, [class*="setting"], [class*="gear"], [aria-label*="\u8BBE\u7F6E"], [title*="\u8BBE\u7F6E"]'
      )].filter((element) => !element.hasAttribute(topSettingsMarker) && !element.closest(".setting")).filter((element) => /(setting|settings|gear|设置)/i.test(topElementMarker(element))).sort((left, right) => Number(isVisibleTopElement(right)) - Number(isVisibleTopElement(left)))[0];
    }
    function openNativeSettingsFromTop() {
      const nativeTrigger = findNativeSettingsTrigger();
      if (nativeTrigger) {
        nativeTrigger.click();
        debugLog("top-settings-open", { mode: "native-trigger", trigger: describeElement(nativeTrigger) });
        return;
      }
      const avatar = [...document.querySelectorAll(
        'img, button, [role="button"], [class*="avatar"], [class*="user"], [class*="account"]'
      )].find((element) => isVisibleTopElement(element) && /(avatar|user|account|用户|账号)/i.test(topElementMarker(element)));
      avatar?.click();
      window.setTimeout(() => {
        const menuItem = [...document.querySelectorAll('.menu-item, [role="menuitem"], .item')].find((item) => /^(设置|设置中心)$/.test(cleanSongText(item.textContent || "")));
        if (menuItem) {
          menuItem.click();
          debugLog("top-settings-open", { mode: "avatar-menu", item: describeElement(menuItem) });
        } else {
          debugLog("top-settings-open-missing", { avatar: describeElement(avatar) });
        }
      }, 120);
    }
    function ensureTopSettingsButton() {
      if (topSettingsButton?.isConnected) return topSettingsButton;
      topSettingsButton?.remove();
      const button = document.createElement("button");
      button.type = "button";
      button.className = "soda-plugin-top-settings-button";
      button.setAttribute(topSettingsMarker, "");
      button.setAttribute("aria-label", "\u8BBE\u7F6E");
      button.title = "\u8BBE\u7F6E";
      const icon = document.createElement("img");
      icon.src = visualSettingsIconUrl;
      icon.alt = "";
      icon.setAttribute("aria-hidden", "true");
      button.appendChild(icon);
      button.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        openNativeSettingsFromTop();
      });
      const anchor = [...document.querySelectorAll(
        'img, button, [role="button"], [class*="avatar"], [class*="user"], [class*="account"]'
      )].find((element) => isVisibleTopElement(element) && element.getBoundingClientRect().right > window.innerWidth * 0.5 && /(avatar|user|account|用户|账号)/i.test(topElementMarker(element)));
      const host = anchor?.parentElement;
      if (host && host !== document.body) {
        host.insertBefore(button, anchor);
        button.classList.add("soda-plugin-top-settings-button-inline");
      } else {
        document.body.appendChild(button);
      }
      topSettingsButton = button;
      return button;
    }
    function getSettingsUi() {
      const root = document.querySelector(".setting");
      const nav = root?.querySelector(".nav");
      const menu = root?.querySelector(".menu");
      return root && nav && menu ? { root, nav, menu } : null;
    }
    function getSectionScrollTop(menu, section) {
      const menuRect = menu.getBoundingClientRect();
      const sectionRect = section.getBoundingClientRect();
      return Math.max(0, menu.scrollTop + sectionRect.top - menuRect.top);
    }
    function setPluginActive(ui, navItem, active) {
      if (active) {
        ui.root.setAttribute(pluginActiveMarker, "");
        ui.nav.querySelectorAll(".nav-item").forEach((item) => {
          if (item !== navItem) item.classList.remove("active");
        });
        navItem.classList.add("active");
      } else {
        ui.root.removeAttribute(pluginActiveMarker);
        navItem.classList.remove("active");
      }
    }
    function activatePluginSection(ui, navItem, section) {
      setPluginActive(ui, navItem, true);
      ui.menu.scrollTo({
        top: getSectionScrollTop(ui.menu, section),
        behavior: "smooth"
      });
    }
    function bindNativeNavReset(ui) {
      if (ui.nav.__sodaPluginNavBound) return;
      ui.nav.__sodaPluginNavBound = true;
      ui.nav.addEventListener("click", (event) => {
        const target = event.target instanceof Element ? event.target : null;
        if (!target?.closest(`[${navMarker}]`)) {
          ui.root.removeAttribute(pluginActiveMarker);
          ui.nav.querySelector(`[${navMarker}]`)?.classList.remove("active");
        }
      }, true);
    }
    function coverUrl(playable, requestedSize = 96) {
      const info = playable?.cover_url;
      if (!info) return "";
      if (!info.uri) return info.urls?.[0] || "";
      const size = Math.max(96, Math.min(1024, Number(requestedSize) || 96));
      const template = info.template_prefix ? `${info.template_prefix}-crop-center:${size}:${size}.jpg` : `c5_${size}x${size}.jpg`;
      return `${info.urls?.[0] || ""}${info.uri}~${template}`;
    }
    function qualityOptions(playable) {
      const available = [...new Set((playable?.bit_rates || []).map((item) => item?.quality === "hi_res" ? "lossless" : item?.quality).filter((key) => qualityLabels[key]))];
      const keys = new Set(available.length ? available : qualityOrder);
      for (const key of keys) {
        if (!qualityLabels[key]) keys.delete(key);
      }
      return [...keys].sort((a, b) => qualityOrder.indexOf(a) - qualityOrder.indexOf(b)).map((key) => ({
        key,
        label: qualityLabels[key] || key
      }));
    }
    function normalizeDownloadProgress(value) {
      const numeric = Number(value);
      if (!Number.isFinite(numeric)) return 0;
      return Math.max(0, Math.min(100, Math.round(numeric)));
    }
    function downloadStatusText(record) {
      if (record.status === "completed") return "\u4E0B\u8F7D\u5B8C\u6210";
      if (record.status === "failed") return record.error || "\u4E0B\u8F7D\u5931\u8D25";
      return record.phase || "\u6B63\u5728\u4E0B\u8F7D";
    }
    function findDownloadRecord(jobId) {
      return downloads.find((item) => item.jobId === jobId);
    }
    function updateDownloadRecord(jobId, patch) {
      const record = findDownloadRecord(jobId);
      if (!record) return void 0;
      Object.assign(record, patch, { updatedAt: Date.now() });
      if (record.status === "completed") record.progress = 100;
      saveDownloads();
      renderDownloadPage();
      return record;
    }
    function handleDownloadEvent(eventName, payload) {
      if (!payload?.jobId) return;
      if (ignoredDownloadJobs.has(payload.jobId)) return;
      let record = findDownloadRecord(payload.jobId);
      if (!record) {
        record = {
          jobId: payload.jobId,
          title: payload.title || "\u672A\u77E5\u6B4C\u66F2",
          artist: payload.artist || "",
          album: payload.album || "",
          quality: payload.quality || "",
          status: "downloading",
          progress: 0,
          phase: "\u6B63\u5728\u4E0B\u8F7D",
          createdAt: Date.now()
        };
        downloads.unshift(record);
      }
      const status = eventName === "download-completed" ? "completed" : eventName === "download-failed" ? "failed" : "downloading";
      updateDownloadRecord(payload.jobId, {
        status,
        progress: normalizeDownloadProgress(payload.progress),
        phase: payload.phase || record.phase,
        chunkId: payload.chunkId || record.chunkId || "",
        output: payload.output || record.output || "",
        error: payload.error || record.error || "",
        validated: payload.validated === true || record.validated === true
      });
    }
    function connectDownloadEvents() {
      if (downloadEvents || typeof window.EventSource !== "function") return;
      try {
        const source = new EventSource(downloadEventsUrl);
        downloadEvents = source;
        source.addEventListener("open", () => debugLog("download-events-open"));
        for (const eventName of ["download-started", "download-progress", "download-completed", "download-failed"]) {
          source.addEventListener(eventName, (event) => {
            try {
              handleDownloadEvent(eventName, JSON.parse(event.data || "{}"));
            } catch (error) {
              debugLog("download-events-parse-error", { eventName, message: error?.message || String(error) });
            }
          });
        }
        source.onerror = () => {
          if (downloadEvents !== source) return;
          source.close();
          downloadEvents = void 0;
          debugLog("download-events-error");
          if (!downloadEventsRetryTimer) {
            downloadEventsRetryTimer = window.setTimeout(() => {
              downloadEventsRetryTimer = void 0;
              connectDownloadEvents();
            }, 2500);
          }
        };
      } catch (error) {
        debugLog("download-events-init-error", { message: error?.message || String(error) });
      }
    }
    function createSidebarIcon(url) {
      const image = document.createElement("img");
      image.className = "icon";
      image.setAttribute("data-v-3da62666", "");
      image.src = url;
      image.alt = "";
      image.setAttribute("aria-hidden", "true");
      return image;
    }
    function closeDownloadPage() {
      closeDownloadContextMenu();
      setDownloadSidebarActive(false);
      if (!downloadPage) return;
      downloadPage.hidden = true;
    }
    function createDownloadPage() {
      const host = document.querySelector(".page");
      if (!host) return void 0;
      const page = document.createElement("section");
      page.className = "soda-plugin-download-page";
      page.setAttribute(downloadPageMarker, "");
      page.hidden = true;
      const header = document.createElement("div");
      header.className = "soda-plugin-download-header";
      const title = document.createElement("h1");
      title.textContent = "\u4E0B\u8F7D\u5217\u8868";
      header.appendChild(title);
      const tabs = document.createElement("div");
      tabs.className = "soda-plugin-download-tabs";
      for (const [key, label] of [["downloading", "\u6B63\u5728\u4E0B\u8F7D"], ["completed", "\u4E0B\u8F7D\u5B8C\u6210"]]) {
        const tab = document.createElement("button");
        tab.type = "button";
        tab.className = "soda-plugin-download-tab";
        tab.dataset.tab = key;
        tab.textContent = label;
        tab.addEventListener("click", () => {
          downloadTab = key;
          renderDownloadPage();
        });
        tabs.appendChild(tab);
      }
      const list = document.createElement("div");
      list.className = "soda-plugin-download-list";
      list.setAttribute("data-soda-plugin-download-list", "");
      page.addEventListener("contextmenu", (event) => {
        const target = event.target instanceof Element ? event.target : null;
        const row = target?.closest(".soda-plugin-download-row");
        const record = row ? findDownloadRecord(row.dataset.jobId) : void 0;
        if (!record) return;
        event.preventDefault();
        event.stopPropagation();
        openDownloadContextMenu(event.clientX, event.clientY, record);
      });
      page.append(header, tabs, list);
      host.appendChild(page);
      return page;
    }
    function renderDownloadPage() {
      if (!downloadPage) return;
      const tabs = [...downloadPage.querySelectorAll(".soda-plugin-download-tab")];
      tabs.forEach((tab) => tab.classList.toggle("active", tab.dataset.tab === downloadTab));
      const list = downloadPage.querySelector("[data-soda-plugin-download-list]");
      if (!list) return;
      list.replaceChildren();
      const visible = downloads.filter((record) => downloadTab === "completed" ? record.status === "completed" : record.status !== "completed");
      if (!visible.length) {
        const empty = document.createElement("div");
        empty.className = "soda-plugin-download-empty";
        empty.textContent = downloadTab === "completed" ? "\u6682\u65E0\u4E0B\u8F7D\u5B8C\u6210\u7684\u97F3\u4E50" : "\u6682\u65E0\u6B63\u5728\u4E0B\u8F7D\u7684\u97F3\u4E50";
        list.appendChild(empty);
        return;
      }
      for (const record of visible) {
        const item = document.createElement("div");
        item.className = `soda-plugin-download-row is-${record.status}`;
        item.dataset.jobId = record.jobId;
        const image = document.createElement("img");
        image.className = "soda-plugin-download-cover";
        image.alt = "";
        const cover = coverUrl({ cover_url: record.cover });
        if (cover) image.src = cover;
        image.hidden = !cover;
        const info = document.createElement("div");
        info.className = "soda-plugin-download-info";
        const name = document.createElement("div");
        name.className = "soda-plugin-download-name";
        name.textContent = record.title || "\u672A\u77E5\u6B4C\u66F2";
        const artist = document.createElement("div");
        artist.className = "soda-plugin-download-secondary";
        artist.textContent = [record.artist, record.album].filter(Boolean).join("  /  ") || "\u672A\u77E5\u6B4C\u624B";
        const status = document.createElement("div");
        status.className = "soda-plugin-download-status";
        status.textContent = downloadStatusText(record);
        const progress = document.createElement("div");
        progress.className = "soda-plugin-download-progress";
        const progressBar = document.createElement("span");
        progressBar.style.width = `${normalizeDownloadProgress(record.progress)}%`;
        progress.appendChild(progressBar);
        const meta = document.createElement("div");
        meta.className = "soda-plugin-download-meta";
        meta.textContent = record.status === "completed" ? `${record.validated ? "\u5DF2\u6821\u9A8C" : "\u5DF2\u5B8C\u6210"}${record.output ? `  ${record.output}` : ""}` : `${normalizeDownloadProgress(record.progress)}%`;
        info.append(name, artist, status, progress, meta);
        item.append(image, info);
        list.appendChild(item);
      }
    }
    function openDownloadPage() {
      if (!downloadSidebar?.item?.isConnected) {
        downloadSidebar = void 0;
        mountDownloadSidebar();
      }
      if (!downloadPage || !downloadPage.isConnected) {
        downloadPage = void 0;
        downloadPage = createDownloadPage();
      }
      if (!downloadPage) return;
      downloadPage.hidden = false;
      setDownloadSidebarActive(true);
      renderDownloadPage();
    }
    function closeDownloadContextMenu() {
      if (!downloadContextMenu) return;
      const menu = downloadContextMenu;
      downloadContextMenu = void 0;
      document.removeEventListener("click", closeDownloadContextMenu, true);
      document.removeEventListener("contextmenu", closeDownloadContextMenu, true);
      document.removeEventListener("keydown", closeDownloadContextMenuOnEscape, true);
      menu.remove();
    }
    function closeDownloadContextMenuOnEscape(event) {
      if (event.key === "Escape") closeDownloadContextMenu();
    }
    function removeDownloadRecord(record) {
      ignoredDownloadJobs.add(record.jobId);
      downloads = downloads.filter((item) => item.jobId !== record.jobId);
      saveDownloads();
      renderDownloadPage();
      showPluginToast("\u5DF2\u5220\u9664\u4E0B\u8F7D\u8BB0\u5F55", true);
    }
    function openDownloadLocation(record) {
      if (!record.output) {
        showPluginToast("\u672A\u627E\u5230\u97F3\u9891\u8F93\u51FA\u8DEF\u5F84");
        return;
      }
      const normalized = String(record.output).replace(/[\\/][^\\/]*$/, "");
      const url = encodeURI(`file:///${normalized.replace(/\\/g, "/")}`);
      debugLog("download-location-open", { jobId: record.jobId, output: record.output, url });
      if (!openExternalUrl(url)) showPluginToast("\u65E0\u6CD5\u6253\u5F00\u6587\u4EF6\u6240\u5728\u4F4D\u7F6E");
    }
    function openDownloadContextMenu(x, y, record) {
      closeDownloadContextMenu();
      const menu = document.createElement("div");
      menu.className = "menu soda-plugin-download-context-menu";
      menu.setAttribute("data-v-a3c1393e", "");
      const options = [];
      if (record.status === "completed") {
        options.push({ label: "\u6253\u5F00\u6587\u4EF6\u6240\u5728\u4F4D\u7F6E", action: () => openDownloadLocation(record) });
      }
      options.push({ label: "\u5220\u9664", action: () => removeDownloadRecord(record) });
      for (const option of options) {
        const item = document.createElement("div");
        item.className = "menu-item";
        item.setAttribute("data-v-6f2a15b2", "");
        item.textContent = option.label;
        item.addEventListener("click", (event) => {
          event.stopPropagation();
          closeDownloadContextMenu();
          option.action();
        });
        menu.appendChild(item);
      }
      document.body.appendChild(menu);
      const width = 200;
      const left = Math.min(Math.max(8, x), window.innerWidth - width - 8);
      const top = Math.min(Math.max(8, y), window.innerHeight - menu.offsetHeight - 8);
      menu.style.left = `${left}px`;
      menu.style.top = `${top}px`;
      downloadContextMenu = menu;
      window.setTimeout(() => {
        document.addEventListener("click", closeDownloadContextMenu, true);
        document.addEventListener("contextmenu", closeDownloadContextMenu, true);
        document.addEventListener("keydown", closeDownloadContextMenuOnEscape, true);
      }, 0);
    }
    function setDownloadSidebarActive(active) {
      const item = downloadSidebar?.item;
      const sidebar = item?.closest(".sidebar") || document.querySelector(".sidebar");
      if (!sidebar) return;
      if (active) {
        sidebar.querySelectorAll(".item").forEach((node) => {
          if (node !== item) node.classList.remove("active", "router-link-active");
        });
        item?.classList.add("active", "router-link-active");
      } else {
        item?.classList.remove("active", "router-link-active");
      }
    }
    function mountDownloadSidebar() {
      const sidebar = document.querySelector(".sidebar");
      const scroll = sidebar?.querySelector(".scroll");
      if (!sidebar || !scroll) return;
      let section = scroll.querySelector(`[${sidebarSectionMarker}]`);
      if (!section) {
        section = document.createElement("div");
        section.className = "menu playlist soda-plugin-download-sidebar";
        section.setAttribute("data-v-3da62666", "");
        section.setAttribute(sidebarSectionMarker, "");
        const title = document.createElement("div");
        title.className = "title";
        title.setAttribute("data-v-3da62666", "");
        title.textContent = "\u4E0B\u8F7D\u533A";
        const item = document.createElement("div");
        item.className = "item simple";
        item.setAttribute("data-v-3da62666", "");
        item.setAttribute(sidebarItemMarker, "");
        item.append(createSidebarIcon(downloadListIconUrl));
        const label = document.createElement("div");
        label.className = "label";
        label.setAttribute("data-v-3da62666", "");
        label.textContent = "\u4E0B\u8F7D\u5217\u8868";
        item.appendChild(label);
        item.addEventListener("click", (event) => {
          event.preventDefault();
          event.stopPropagation();
          openDownloadPage();
        });
        section.append(title, item);
        scroll.appendChild(section);
        downloadSidebar = { section, item };
      } else if (!downloadSidebar) {
        downloadSidebar = { section, item: section.querySelector(`[${sidebarItemMarker}]`) };
      }
      if (!sidebar.__sodaPluginDownloadNavBound) {
        sidebar.__sodaPluginDownloadNavBound = true;
        sidebar.addEventListener("click", (event) => {
          const target = event.target instanceof Element ? event.target : null;
          if (target?.closest(`[${sidebarSectionMarker}]`)) return;
          if (target?.closest(".item")) closeDownloadPage();
        }, true);
      }
      if (!document.__sodaPluginDownloadHistoryBound) {
        document.__sodaPluginDownloadHistoryBound = true;
        window.addEventListener("popstate", closeDownloadPage);
        window.addEventListener("hashchange", closeDownloadPage);
      }
      connectDownloadEvents();
    }
    function createRow(id, title, subtitle) {
      const row = scopedElement("div", itemScope, "setting-menu-item soda-plugin-row");
      row.setAttribute(rowMarker, id);
      const left = scopedElement("div", itemScope, "left");
      const label = scopedElement("span", itemScope, "title");
      label.textContent = title;
      const right = scopedElement("div", itemScope, "right");
      const value = scopedElement("span", itemScope, "sub-title selectable");
      value.setAttribute(`data-soda-plugin-value-${id}`, "");
      value.textContent = subtitle;
      const chevron = scopedElement("span", itemScope, "chevron-right soda-plugin-chevron");
      chevron.setAttribute("aria-hidden", "true");
      chevron.appendChild(createNativeChevron());
      left.appendChild(label);
      right.append(value, chevron);
      row.append(left, right);
      return row;
    }
    function createPluginSection() {
      const section = scopedElement("div", settingScope, "menu-item");
      section.setAttribute(sectionMarker, "");
      section.setAttribute("data-soda-plugin-section", "player");
      section.setAttribute("data-soda-plugin-version", version);
      const title = scopedElement("span", settingScope, "title");
      title.textContent = "\u64AD\u653E\u5668";
      const card = mark(document.createElement("div"), cardScope);
      card.className = "card soda-plugin-settings-card";
      card.append(
        createRow("enabled", "\u4E0B\u8F7D\u97F3\u4E50", state.enabled ? "\u5F00\u542F" : "\u5173\u95ED"),
        createRow("bridge", "\u4E0B\u8F7D\u5FC5\u8981\u6865\u63A5", bridgeStatusLabel()),
        createRow("quality", "\u9009\u62E9\u4E0B\u8F7D\u97F3\u8D28", qualityLabels[state.quality] || state.quality),
        createRow("directory", "\u8BBE\u7F6E\u4E0B\u8F7D\u76EE\u5F55", state.directory),
        createRow("audio", "\u81EA\u5B9A\u4E49\u97F3\u6548", "\u6253\u5F00\u8BBE\u7F6E")
      );
      const visualSettingsSection = createVisualDrawer();
      section.append(title, card, visualSettingsSection.panel);
      return section;
    }
    function createPluginAuthorSection() {
      const section = scopedElement("div", settingScope, "menu-item");
      section.setAttribute(sectionMarker, "");
      section.setAttribute("data-soda-plugin-section", "author");
      section.setAttribute("data-soda-plugin-version", version);
      const title = scopedElement("span", settingScope, "title");
      title.textContent = "\u5173\u4E8E\u63D2\u4EF6\u4F5C\u8005";
      const card = mark(document.createElement("div"), cardScope);
      card.className = "card soda-plugin-settings-card";
      card.append(createRow("github", "GitHub\u5F00\u6E90\u4ED3\u5E93", "Acooldog/QiShuiMusicPlugins"));
      section.append(title, card);
      return section;
    }
    function updateSettingValues(section) {
      const enabled = section.querySelector("[data-soda-plugin-value-enabled]");
      const bridge2 = section.querySelector("[data-soda-plugin-value-bridge]");
      const quality = section.querySelector("[data-soda-plugin-value-quality]");
      const directory = section.querySelector("[data-soda-plugin-value-directory]");
      if (enabled) enabled.textContent = state.enabled ? "\u5F00\u542F" : "\u5173\u95ED";
      if (bridge2) bridge2.textContent = bridgeStatusLabel();
      if (quality) quality.textContent = qualityLabels[state.quality] || state.quality;
      if (directory) directory.textContent = state.directory;
    }
    function closeChoiceMenu() {
      const menu = choiceMenu;
      choiceMenu = void 0;
      choiceAnchor = void 0;
      document.removeEventListener("click", closeChoiceOnOutside, true);
      document.removeEventListener("keydown", closeChoiceOnEscape, true);
      if (menu) {
        menu.classList.add("is-leaving");
        window.setTimeout(() => menu.remove(), 100);
      }
    }
    function closeChoiceOnOutside(event) {
      if (choiceMenu && !choiceMenu.contains(event.target)) closeChoiceMenu();
    }
    function closeChoiceOnEscape(event) {
      if (event.key === "Escape") closeChoiceMenu();
    }
    function openChoiceMenu(anchor, options, selected, onSelect) {
      if (choiceMenu && choiceAnchor === anchor) {
        closeChoiceMenu();
        return;
      }
      closeChoiceMenu();
      const menu = document.createElement("div");
      menu.className = "menu soda-plugin-choice-menu";
      menu.setAttribute("data-soda-plugin-choice-menu", "");
      for (const option of options) {
        const item = document.createElement("div");
        item.className = "menu-item soda-plugin-choice-item";
        item.textContent = option.label;
        if (option.key === selected) {
          item.classList.add("selected");
          item.setAttribute("data-soda-plugin-selected", "");
          const check = document.createElement("span");
          check.className = "soda-plugin-menu-check";
          check.textContent = "\u2713";
          item.appendChild(check);
        }
        item.addEventListener("click", (event) => {
          event.stopPropagation();
          onSelect(option.key);
          closeChoiceMenu();
        });
        menu.appendChild(item);
      }
      document.body.appendChild(menu);
      const rect = anchor.getBoundingClientRect();
      const width = Math.min(350, Math.max(200, window.innerWidth - 24));
      menu.style.width = `${width}px`;
      menu.style.left = `${Math.max(8, rect.right - width)}px`;
      menu.style.top = `${Math.min(window.innerHeight - 12, rect.bottom + 8)}px`;
      if (rect.bottom + menu.offsetHeight > window.innerHeight - 12) {
        menu.style.top = `${Math.max(12, rect.top - menu.offsetHeight - 8)}px`;
      }
      choiceMenu = menu;
      choiceAnchor = anchor;
      window.setTimeout(() => {
        document.addEventListener("click", closeChoiceOnOutside, true);
        document.addEventListener("keydown", closeChoiceOnEscape, true);
      }, 0);
    }
    function getNodeRuntime() {
      try {
        const nodeRequire = typeof window.require === "function" ? window.require : typeof __require === "function" ? __require : null;
        if (!nodeRequire) return null;
        const runtime = {
          childProcess: nodeRequire("child_process"),
          fs: nodeRequire("fs"),
          os: nodeRequire("os"),
          path: nodeRequire("path"),
          process: nodeRequire("process")
        };
        try {
          runtime.electron = nodeRequire("electron");
        } catch (_) {
        }
        return runtime;
      } catch (_) {
        return null;
      }
    }
    function bridgeStatusLabel() {
      if (bridgeStatus === "running") return "\u5DF2\u5F00\u542F";
      if (bridgeStatus === "checking") return "\u68C0\u6D4B\u4E2D";
      return "\u672A\u5F00\u542F";
    }
    async function isLocalBridgeRunning() {
      const controller = typeof AbortController === "function" ? new AbortController() : void 0;
      const timer = controller ? window.setTimeout(() => controller.abort(), 1200) : void 0;
      try {
        const response = await fetch(`${localBridgeUrl}/health`, {
          cache: "no-store",
          signal: controller?.signal
        });
        if (!response.ok) return false;
        const result = await response.json();
        return result?.ok === true && result?.service === "qishui-local-bridge";
      } catch (_) {
        return false;
      } finally {
        if (timer) window.clearTimeout(timer);
      }
    }
    function openExternalUrl(url) {
      const transport = window.transportPort;
      if (transport && typeof transport.sendTransport === "function") {
        try {
          transport.sendTransport({
            type: "method.invoke",
            fromWorkerId: "rendererMain",
            toServiceId: "utils",
            methodName: "openUrl",
            requestId: `soda-plugin-open-${Date.now()}-${Math.random().toString(36).slice(2)}`,
            arguments: [url],
            callbacks: {}
          });
          return true;
        } catch (_) {
        }
      }
      try {
        return Boolean(window.open(url, "_blank", "noopener,noreferrer"));
      } catch (_) {
        return false;
      }
    }
    function requestNativeCacheResume(playable) {
      const transport = window.transportPort;
      if (!transport || typeof transport.sendTransport !== "function") {
        debugLog("native-cache-resume-unavailable", { reason: "transport-missing" });
        return false;
      }
      const requestId = `soda-plugin-cache-${Date.now()}-${Math.random().toString(36).slice(2)}`;
      try {
        transport.sendTransport({
          type: "method.invoke",
          fromWorkerId: "rendererMain",
          toServiceId: "playerProxy",
          methodName: "tryResumeTask",
          requestId,
          arguments: [{ timing: "debug" }],
          callbacks: {}
        });
        debugLog("native-cache-resume-request", {
          requestId,
          trackId: playable?.id || "",
          title: cleanSongText(playable?.name || "")
        });
        return true;
      } catch (error) {
        debugLog("native-cache-resume-error", { requestId, message: error?.message || String(error) });
        return false;
      }
    }
    async function refreshBridgeStatus(section) {
      bridgeStatus = await isLocalBridgeRunning() ? "running" : "stopped";
      updateSettingValues(section);
    }
    async function startLocalBridge(section) {
      if (await isLocalBridgeRunning()) {
        bridgeStatus = "running";
        updateSettingValues(section);
        showPluginToast("\u4E0B\u8F7D\u5FC5\u8981\u6865\u63A5\u5DF2\u5728\u8FD0\u884C", true);
        return;
      }
      debugLog("bridge-start-request", { launcher: localBridgeLauncherUrl });
      if (!openExternalUrl(localBridgeLauncherUrl)) {
        showPluginToast("\u65E0\u6CD5\u6253\u5F00\u4E0B\u8F7D\u5FC5\u8981\u6865\u63A5\u542F\u52A8\u811A\u672C");
        return;
      }
      bridgeStatus = "checking";
      updateSettingValues(section);
      for (let attempt = 0; attempt < 10; attempt += 1) {
        await delay(300);
        if (await isLocalBridgeRunning()) {
          bridgeStatus = "running";
          updateSettingValues(section);
          debugLog("bridge-started", { attempt: attempt + 1 });
          showPluginToast("\u4E0B\u8F7D\u5FC5\u8981\u6865\u63A5\u5DF2\u5F00\u542F", true);
          return;
        }
      }
      bridgeStatus = "stopped";
      updateSettingValues(section);
      debugLog("bridge-start-timeout");
      showPluginToast("\u4E0B\u8F7D\u5FC5\u8981\u6865\u63A5\u672A\u542F\u52A8");
    }
    function firstExisting(runtime, paths) {
      return paths.find((candidate) => candidate && runtime.fs.existsSync(candidate));
    }
    function resolveRestoreRuntime(runtime) {
      const executableDir = runtime.path.dirname(runtime.process.execPath);
      const installRoot = runtime.path.resolve(executableDir, "..");
      let packageVersion = "3.6.1";
      try {
        const configPath = runtime.path.join(installRoot, "Packages", "config.json");
        const config = JSON.parse(runtime.fs.readFileSync(configPath, "utf8"));
        if (typeof config.latestVersion === "string" && /^[0-9.]+$/.test(config.latestVersion)) {
          packageVersion = config.latestVersion;
        }
      } catch (_) {
      }
      const packageRoot = runtime.path.join(installRoot, "Packages", packageVersion);
      const home = runtime.process.env.USERPROFILE || runtime.os.homedir();
      const temp = runtime.os.tmpdir();
      return {
        script: firstExisting(runtime, [
          runtime.path.join(home, ".codex", "skills", "qishui-music", "scripts", "restore_cache.js")
        ]),
        lmdb: firstExisting(runtime, [
          runtime.path.join(temp, "qishui-lmdb-reader", "node_modules", "lmdb"),
          runtime.path.join(temp, "soda-lmdb-reader", "node_modules", "lmdb")
        ]),
        device: firstExisting(runtime, [
          runtime.path.join(packageRoot, "app.asar.unpacked", "device.node")
        ]),
        ffmpeg: firstExisting(runtime, [
          "M:\\ffmpeg-6.0-full_build\\ffmpeg-6.0-full_build\\bin\\ffmpeg.exe"
        ]) || "ffmpeg",
        node: firstExisting(runtime, [
          runtime.path.join(runtime.process.env.ProgramFiles || "C:\\Program Files", "nodejs", "node.exe")
        ]) || "node",
        cacheDir: runtime.path.join(
          runtime.process.env.APPDATA || runtime.path.join(home, "AppData", "Roaming"),
          "SodaMusic",
          "LunaCacheV2"
        )
      };
    }
    function restoreFromRenderer(input) {
      const runtime = getNodeRuntime();
      if (!runtime) return Promise.reject(new Error("\u5F53\u524D\u5BA2\u6237\u7AEF\u672A\u63D0\u4F9B\u672C\u5730\u63D2\u4EF6\u8FD0\u884C\u65F6"));
      const paths = resolveRestoreRuntime(runtime);
      if (!paths.script || !paths.lmdb || !paths.device) {
        return Promise.reject(new Error("\u672A\u627E\u5230\u672C\u5730\u6062\u590D\u4F9D\u8D56"));
      }
      const hasMetadata = Boolean(input?.title || input?.artist || input?.album);
      if (!input?.quality || !input?.outputDir || !input?.trackId && !hasMetadata) {
        return Promise.reject(new Error("\u4E0B\u8F7D\u53C2\u6570\u4E0D\u5B8C\u6574"));
      }
      try {
        runtime.fs.mkdirSync(input.outputDir, { recursive: true });
      } catch (error) {
        return Promise.reject(new Error(`\u65E0\u6CD5\u521B\u5EFA\u4E0B\u8F7D\u76EE\u5F55\uFF1A${error.message}`));
      }
      const args = [
        paths.script,
        "--cache-dir",
        paths.cacheDir,
        "--output-dir",
        input.outputDir,
        "--lmdb-module",
        paths.lmdb,
        "--device-node",
        paths.device,
        "--quality",
        input.quality,
        "--fuzzy",
        "--wait-ms",
        "120000",
        "--ffmpeg",
        paths.ffmpeg
      ];
      if (input.trackId) args.push("--track-id", String(input.trackId));
      for (const [name, value] of [["title", input.title], ["artist", input.artist], ["album", input.album]]) {
        if (value) args.push(`--${name}`, value);
      }
      debugLog("cache-query", {
        mode: input.trackId ? "track-id" : "metadata",
        trackId: input.trackId || "",
        title: input.title || "",
        artist: input.artist || "",
        album: input.album || "",
        quality: input.quality
      });
      return new Promise((resolve, reject) => {
        let stdout = "";
        let stderr = "";
        const child = runtime.childProcess.spawn(paths.node, args, { windowsHide: true });
        child.stdout.on("data", (data) => {
          stdout += data.toString();
        });
        child.stderr.on("data", (data) => {
          stderr += data.toString();
        });
        child.on("error", reject);
        child.on("close", (code) => {
          const lines = stdout.trim().split(/\r?\n/).filter(Boolean);
          let result;
          try {
            result = lines.length ? JSON.parse(lines[lines.length - 1]) : void 0;
          } catch (_) {
          }
          if (code === 0 && result?.ok !== false) resolve(result);
          else reject(new Error(result?.error || stderr.trim() || `\u6062\u590D\u8FDB\u7A0B\u9000\u51FA\u7801 ${code}`));
        });
      });
    }
    function chooseDirectoryFromRenderer() {
      return new Promise((resolve) => {
        const input = document.createElement("input");
        input.type = "file";
        input.setAttribute("webkitdirectory", "");
        input.setAttribute("directory", "");
        input.style.display = "none";
        let settled = false;
        const finish = (result) => {
          if (settled) return;
          settled = true;
          window.removeEventListener("focus", onFocus, true);
          input.remove();
          resolve(result);
        };
        const onFocus = () => window.setTimeout(() => {
          const selected = input.files?.[0]?.path;
          finish(selected ? { canceled: false, path: selected } : { canceled: true });
        }, 250);
        input.addEventListener("change", () => {
          const selected = input.files?.[0]?.path;
          finish(selected ? { canceled: false, path: selected } : { canceled: true });
        }, { once: true });
        window.addEventListener("focus", onFocus, true);
        document.body.appendChild(input);
        input.click();
      });
    }
    function showNativeToast(message, success) {
      const transport = window.transportPort;
      if (!transport || typeof transport.sendTransport !== "function") return false;
      try {
        transport.sendTransport({
          type: "method.invoke",
          fromWorkerId: "rendererMain",
          toServiceId: "renderer",
          methodName: "showToast",
          requestId: `soda-plugin-${Date.now()}-${Math.random().toString(36).slice(2)}`,
          arguments: [{ message, ...success ? { icon: "success" } : {} }],
          callbacks: {}
        });
        return true;
      } catch (_) {
        return false;
      }
    }
    async function chooseDirectory() {
      try {
        const result = await bridge(`choose-directory?defaultPath=${encodeURIComponent(state.directory)}`);
        if (!result.canceled && result.path) {
          state.directory = result.path;
          saveState();
          const section = document.querySelector(`[${sectionMarker}]`);
          if (section) updateSettingValues(section);
          showPluginToast(`\u4E0B\u8F7D\u76EE\u5F55\u5DF2\u8BBE\u4E3A${state.directory}`, true);
        }
      } catch (error) {
        showPluginToast(`\u6253\u5F00\u76EE\u5F55\u9009\u62E9\u5931\u8D25\uFF1A${error.message}`);
      }
    }
    function bridge(pathname, body) {
      const url = new URL(`soda-plugin://${pathname}`);
      if (url.hostname === "choose-directory") {
        debugLog("bridge-request", { pathname, mode: "renderer-directory-picker" });
        return chooseDirectoryFromRenderer();
      }
      const runtimeAvailable = Boolean(getNodeRuntime());
      if (url.hostname === "restore" && runtimeAvailable) {
        debugLog("bridge-request", { pathname, mode: "renderer-node" });
        return restoreFromRenderer(body);
      }
      if (url.hostname === "restore") {
        debugLog("bridge-request", { pathname, mode: "local-loopback", url: `${localBridgeUrl}/restore` });
        return fetch(`${localBridgeUrl}/restore`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body || {})
        }).then(async (response) => {
          const result = await response.json().catch(() => ({}));
          if (!response.ok || result.ok === false) {
            throw new Error(result.error || `local bridge error ${response.status}`);
          }
          return result.result || result;
        }).catch((error) => {
          const message = error?.name === "TypeError" ? "\u4E0B\u8F7D\u5FC5\u8981\u6865\u63A5\u672A\u8FD0\u884C\uFF0C\u8BF7\u901A\u8FC7\u684C\u9762\u5FEB\u6377\u65B9\u5F0F\u542F\u52A8\u6C7D\u6C34\u97F3\u4E50" : error?.message || String(error);
          debugLog("bridge-error", { pathname, mode: "local-loopback", message });
          throw new Error(message);
        });
      }
      debugLog("bridge-request", { pathname, mode: "scheme-fetch", runtimeAvailable });
      const options = body === void 0 ? {} : {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body)
      };
      return fetch(`soda-plugin://${pathname}`, options).then(async (response) => {
        const result = await response.json();
        if (!response.ok || result.ok === false) throw new Error(result.error || `bridge error ${response.status}`);
        return result.result || result;
      }).catch((error) => {
        debugLog("bridge-error", { pathname, message: error?.message || String(error) });
        throw error;
      });
    }
    function showPluginToast(message, success = false) {
      if (showNativeToast(message, success)) return;
      const old = document.querySelector("[data-soda-plugin-toast]");
      if (old) old.remove();
      const container = document.createElement("div");
      container.className = "toast-container";
      container.setAttribute("data-soda-plugin-toast", "");
      const toast = document.createElement("div");
      toast.className = "toast";
      if (success) {
        const icon = document.createElement("div");
        icon.className = "toast-icon soda-plugin-toast-icon";
        icon.textContent = "\u2713";
        toast.appendChild(icon);
      }
      const text = document.createElement("div");
      text.className = "toast-text";
      text.textContent = message;
      toast.appendChild(text);
      container.appendChild(toast);
      document.body.appendChild(container);
      window.setTimeout(() => container.remove(), 4e3);
    }
    function findInstance(element) {
      let cursor = element;
      const seen = /* @__PURE__ */ new Set();
      while (cursor) {
        let instance = cursor.__vueParentComponent;
        while (instance && !seen.has(instance)) {
          seen.add(instance);
          yieldInstance.instances.push(instance);
          instance = instance.parent;
        }
        cursor = cursor.parentElement;
      }
      return yieldInstance.instances;
    }
    const yieldInstance = { instances: [] };
    function componentProp(element, key) {
      yieldInstance.instances = [];
      for (const instance of findInstance(element)) {
        if (instance.props && instance.props[key] !== void 0) return instance.props[key];
        if (instance.setupState && instance.setupState[key] !== void 0) return instance.setupState[key];
      }
      return void 0;
    }
    function componentPlayable(element) {
      yieldInstance.instances = [];
      for (const instance of findInstance(element)) {
        const candidates = [instance.props, instance.setupState, instance.ctx];
        for (const candidate of candidates) {
          const possible = [
            candidate,
            candidate?.playable,
            candidate?.currentPlayable,
            candidate?.track,
            candidate?.song,
            candidate?.item,
            candidate?.data,
            candidate?.music,
            candidate?.media,
            candidate?.entity,
            candidate?.resource,
            candidate?.currentTrack
          ];
          for (const value of possible) {
            const resolved = unwrapPlayable(value);
            if (resolved) return resolved;
          }
        }
      }
      return void 0;
    }
    function unwrapPlayable(value, seen = /* @__PURE__ */ new Set(), depth = 0) {
      const resolved = value?.value && typeof value.value === "object" ? value.value : value;
      if (!resolved || typeof resolved !== "object" || seen.has(resolved) || depth > 2) return void 0;
      if (typeof Element !== "undefined" && resolved instanceof Element) return void 0;
      seen.add(resolved);
      const hasPlayableMetadata = resolved.name || resolved.media_type || resolved.artists || resolved.album || resolved.cover_url || resolved.bit_rates || resolved.duration !== void 0;
      if (resolved.id !== void 0 && resolved.id !== null && resolved.id !== "" && hasPlayableMetadata) return resolved;
      for (const key of ["playable", "currentPlayable", "track", "song", "item", "data", "music", "media", "entity", "resource", "currentTrack"]) {
        const candidate = unwrapPlayable(resolved[key], seen, depth + 1);
        if (candidate) return candidate;
      }
      return void 0;
    }
    function summarizePlayable(playable) {
      if (!playable || typeof playable !== "object") return void 0;
      return {
        id: playable.id ?? playable.track?.id ?? "",
        name: playable.name || playable.track?.name || "",
        mediaType: playable.media_type || playable.type || playable.track?.media_type || "",
        artists: Array.isArray(playable.artists) ? playable.artists.map((item) => item?.name).filter(Boolean).slice(0, 3) : [],
        album: playable.album?.name || playable.track?.album?.name || "",
        bitRates: Array.isArray(playable.bit_rates) ? playable.bit_rates.map((item) => item?.quality).filter(Boolean) : []
      };
    }
    function describeElement(element) {
      if (!element) return void 0;
      const data = {};
      for (const attribute of element.attributes || []) {
        if (/^data-(track|media|playable|song|resource)-id$/i.test(attribute.name)) data[attribute.name] = attribute.value;
      }
      return {
        tag: element.tagName?.toLowerCase() || "",
        className: String(element.className || ""),
        text: String(element.textContent || "").trim().replace(/\s+/g, " ").slice(0, 120),
        data
      };
    }
    function vueSnapshot(element) {
      return findInstance(element).slice(0, 12).map((instance) => ({
        name: instance.type?.name || instance.type?.__name || "",
        props: Object.keys(instance.props || {}).slice(0, 32),
        setup: Object.keys(instance.setupState || {}).slice(0, 32)
      }));
    }
    function playableFromAttributes(element) {
      if (!element || typeof element.getAttribute !== "function") return void 0;
      let cursor = element;
      for (let depth = 0; cursor && depth < 8; depth += 1, cursor = cursor.parentElement) {
        const id = ["data-track-id", "data-playable-id", "data-media-id", "data-song-id", "data-resource-id", "data-id"].map((attribute) => cursor.getAttribute(attribute)).find((value) => value);
        if (!id) continue;
        const row = cursor.closest(".row");
        return {
          id,
          media_type: "track",
          name: cleanSongText(row?.querySelector(".col.track")?.textContent || ""),
          artists: [],
          album: { name: cleanSongText(row?.querySelector(".col.album")?.textContent || "") }
        };
      }
      return void 0;
    }
    function rowColumnText(row, column) {
      const cell = row?.querySelector(`.col.${column}`);
      const value = cell?.querySelector(".ellipsis-text") || cell;
      return cleanSongText(value?.textContent || "");
    }
    function cleanSongText(value) {
      return String(value || "").trim().replace(/\s+/g, " ").replace(/\s*(?:SVIP|VIP)\s*$/i, "").trim();
    }
    function playableFromRow(row) {
      if (!row) return void 0;
      const name = rowColumnText(row, "track");
      if (!name) return void 0;
      const artist = rowColumnText(row, "artist");
      const album = rowColumnText(row, "album");
      return {
        id: "",
        media_type: "track",
        name,
        artists: artist ? [{ name: artist }] : [],
        album: album ? { name: album } : void 0
      };
    }
    function playableFromElement(element) {
      if (!element) return void 0;
      return unwrapPlayable(element) || componentPlayable(element) || playableFromAttributes(element) || playableFromRow(element) || playableFromPlayer(element);
    }
    function playerText(element, selectors) {
      for (const selector of selectors) {
        const node = element?.querySelector(selector);
        const text = String(node?.textContent || "").trim().replace(/\s+/g, " ");
        if (text) return text;
      }
      return "";
    }
    function playableFromPlayer(element) {
      if (!element) return void 0;
      const name = playerText(element, [
        ".track .info .title",
        ".track .title",
        ".info .title",
        '.track [class*="title"]'
      ]);
      const artist = playerText(element, [
        ".track .info .desc",
        ".track .info .artist",
        '.track [class*="artist"]',
        '.track [class*="desc"]'
      ]);
      if (!name || /^(\u64ad\u653e|\u6682\u505c|\u4e0a\u4e00\u9996|\u4e0b\u4e00\u9996|\u97f3\u6548|\u6b4c\u8bcd|\u65e0\u635f|\u6781\u9ad8|Hi-Res)$/i.test(name)) {
        return void 0;
      }
      return {
        id: "",
        media_type: "track",
        name,
        artists: artist ? [{ name: artist }] : [],
        album: void 0
      };
    }
    function findOverflowButton(target) {
      let cursor = target;
      for (let depth = 0; cursor && depth < 8; depth += 1, cursor = cursor.parentElement) {
        const icon = String(componentProp(cursor, "icon") || "").toLowerCase();
        const marker = `${icon} ${cursor.className} ${cursor.getAttribute("aria-label") || ""} ${cursor.getAttribute("title") || ""}`.toLowerCase();
        if (/(three[-_ ]?points|more|ellipsis|overflow|dot)/.test(marker)) return cursor;
      }
      return target?.closest('.button.icon, .button-icon, .more, [class*="more"], [aria-label*="\u66F4\u591A"], [title*="\u66F4\u591A"]');
    }
    function resolvePlayableContext() {
      const currentPlayer = lastMoreButton?.closest('.bottom-player, [class*="bottom-player"]') || document.querySelector('.bottom-player, [class*="bottom-player"]');
      const candidates = [
        [lastRow, "song-row"],
        [currentPlayer, "player"],
        [lastMoreButton, "overflow-button"],
        [document.querySelector(".row.active"), "active-row"],
        [lastPlayable, "captured"]
      ];
      const playerElements = [...document.querySelectorAll('.bottom-player, [class*="bottom-player"]')].slice(0, 12);
      playerElements.forEach((element) => candidates.push([element, "player"]));
      for (const [element, source] of candidates) {
        const captured = source === "captured" && element?.name ? element : void 0;
        const playable = captured || playableFromElement(element);
        if (playable) return { playable, source, element };
      }
      return void 0;
    }
    function capturePlayable(event) {
      const target = event.target instanceof Element ? event.target : null;
      const button = findOverflowButton(target);
      const row = target?.closest(".row");
      const rowPlayable = playableFromElement(row);
      if (!button && !rowPlayable) return;
      if (!button) {
        lastRow = row;
        lastPlayable = rowPlayable;
        debugLog("row-click-context", { row: describeElement(row), playable: summarizePlayable(rowPlayable) });
        return;
      }
      const icon = String(componentProp(button, "icon") || "").toLowerCase();
      const marker = `${icon} ${button.className} ${button.getAttribute("aria-label") || ""}`.toLowerCase();
      if (icon && !/(three|more|ellipsis|overflow|dot)/.test(marker)) return;
      const player = button.closest('.bottom-player, [class*="bottom-player"]');
      const playerPlayable = playableFromPlayer(player);
      const playable = rowPlayable || playableFromElement(button) || playerPlayable;
      lastPlayable = playable;
      lastMoreButton = button;
      lastRow = row;
      debugLog("overflow-click", {
        icon,
        button: describeElement(button),
        row: describeElement(row),
        player: describeElement(player),
        playable: summarizePlayable(playable),
        playerPlayable: summarizePlayable(playerPlayable),
        vue: vueSnapshot(button)
      });
      window.setTimeout(syncDownloadMenu, 0);
    }
    function syncDownloadMenu() {
      const existingItems = [...document.querySelectorAll(`[${menuMarker}]`)];
      if (!state.enabled) {
        existingItems.forEach((item2) => item2.remove());
        return;
      }
      const nativeMenu = [...document.querySelectorAll(".popper-container .menu, .menu")].find((menu) => {
        if (menu.hasAttribute(menuMarker)) return false;
        const text = menu.textContent || "";
        return text.includes("\u590D\u5236\u66F2\u540D") || text.includes("\u6B4C\u66F2\u4FE1\u606F\u53CD\u9988") || text.includes("\u4E3E\u62A5\u6B4C\u66F2");
      });
      const currentPlayer = lastMoreButton?.closest('.bottom-player, [class*="bottom-player"]');
      const playable = playableFromElement(lastRow) || playableFromElement(lastMoreButton) || playableFromPlayer(currentPlayer) || lastPlayable;
      const debugKey = `${state.enabled}:${Boolean(nativeMenu)}:${Boolean(playable)}`;
      if (debugKey !== lastMenuDebugKey) {
        lastMenuDebugKey = debugKey;
        debugLog("menu-sync", { enabled: state.enabled, hasMenu: Boolean(nativeMenu), hasPlayable: Boolean(playable) });
      }
      if (!nativeMenu) return;
      if (playable) lastPlayable = playable;
      if (nativeMenu.querySelector(`[${menuMarker}]`)) return;
      const item = document.createElement("div");
      item.className = "menu-item soda-plugin-download-item";
      item.setAttribute(nativeMenuScope, "");
      item.setAttribute(menuMarker, "");
      const icon = document.createElement("div");
      icon.className = "icon";
      icon.setAttribute(nativeMenuScope, "");
      const image = document.createElement("img");
      image.src = downloadIconUrl;
      image.alt = "";
      image.setAttribute("aria-hidden", "true");
      icon.appendChild(image);
      item.append(icon, document.createTextNode("\u4E0B\u8F7D\u97F3\u4E50"));
      item.addEventListener("click", () => {
        window.setTimeout(() => {
          const context = resolvePlayableContext();
          const selected = context?.playable;
          debugLog("download-click", {
            enabled: state.enabled,
            selected: summarizePlayable(selected),
            source: context?.source || "",
            button: describeElement(lastMoreButton),
            row: describeElement(lastRow)
          });
          if (!selected) {
            debugLog("playable-missing", {
              button: describeElement(lastMoreButton),
              row: describeElement(lastRow),
              buttonVue: vueSnapshot(lastMoreButton),
              rowVue: vueSnapshot(lastRow),
              activeRow: describeElement(document.querySelector(".row.active"))
            });
            showPluginToast("\u672A\u8BC6\u522B\u5F53\u524D\u6B4C\u66F2");
            return;
          }
          lastPlayable = selected;
          const selectedRow = context?.source === "song-row" ? context.element : context?.element?.closest?.(".row") || null;
          startDownload(selected, selectedRow);
        }, 0);
      });
      const menuItems = [...nativeMenu.querySelectorAll(".menu-item")];
      const copyItem = menuItems.find((node) => node.textContent.trim() === "\u590D\u5236\u66F2\u540D");
      const feedbackItem = menuItems.find((node) => {
        const text = node.textContent.trim();
        return text === "\u6B4C\u66F2\u4FE1\u606F\u53CD\u9988" || text === "\u4E3E\u62A5\u6B4C\u66F2";
      });
      if (copyItem) copyItem.insertAdjacentElement("afterend", item);
      else if (feedbackItem) nativeMenu.insertBefore(item, feedbackItem);
      else nativeMenu.appendChild(item);
    }
    async function prepareNativeCache(playable, row) {
      debugLog("native-cache-start", { playable: summarizePlayable(playable), row: describeElement(row), quality: state.quality });
      const playButton = row?.querySelector(".index .play-button, .play-button");
      const expectedTitle = cleanSongText(playable.name);
      const currentBefore = playableFromPlayer(document.querySelector('.bottom-player, [class*="bottom-player"]'));
      const currentTitle = String(currentBefore?.name || "").trim().replace(/\s+/g, " ");
      if (playButton && currentTitle !== expectedTitle) {
        debugLog("native-play-click", { button: describeElement(playButton) });
        playButton.click();
      } else if (!playButton && row) {
        debugLog("native-play-button-missing", { row: describeElement(row) });
        row.click();
      }
      let playerConfirmed = currentTitle === expectedTitle && Boolean(expectedTitle);
      for (let attempt = 0; attempt < 12; attempt += 1) {
        await delay(500);
        const current = playableFromPlayer(document.querySelector('.bottom-player, [class*="bottom-player"]'));
        const currentTitle2 = String(current?.name || "").trim().replace(/\s+/g, " ");
        if (expectedTitle && currentTitle2 === expectedTitle) {
          playerConfirmed = true;
          debugLog("native-player-confirmed", { attempt: attempt + 1, current: summarizePlayable(current) });
          break;
        }
      }
      if (!playerConfirmed) {
        debugLog("native-player-timeout", {
          expected: summarizePlayable(playable),
          current: summarizePlayable(playableFromPlayer(document.querySelector('.bottom-player, [class*="bottom-player"]')))
        });
      }
      requestNativeCacheResume(playable);
      await delay(2500);
      requestNativeCacheResume(playable);
      debugLog("native-cache-quality-result", {
        trackId: playable.id,
        quality: state.quality,
        selected: false,
        mode: "metadata-cache-query"
      });
      await delay(1500);
    }
    function getDownloadApplication() {
      if (!downloadApplication) {
        downloadApplication = createDownloadApplicationService({
          state,
          records: () => downloads,
          setRecords: (next) => {
            downloads = next;
            saveDownloads();
          },
          update: updateDownloadRecord,
          render: renderDownloadPage,
          notify: showPluginToast,
          log: debugLog,
          makeJobId,
          cleanText: cleanSongText,
          summarize: summarizePlayable,
          qualityOptions,
          qualityLabels,
          bridge: createBridgeClient(bridge),
          cache: createNativeCacheGateway(prepareNativeCache)
        });
      }
      return downloadApplication;
    }
    async function startDownload(playable, row) {
      return getDownloadApplication().start(playable, row);
    }
    function bindSettingsRows(section) {
      if (section.__sodaPluginRowsBound) return;
      section.__sodaPluginRowsBound = true;
      section.querySelector(`[${rowMarker}="enabled"]`).addEventListener("click", (event) => {
        event.stopPropagation();
        openChoiceMenu(event.currentTarget, [
          { key: "enabled", label: "\u5F00\u542F" },
          { key: "disabled", label: "\u5173\u95ED" }
        ], state.enabled ? "enabled" : "disabled", (key) => {
          state.enabled = key === "enabled";
          saveState();
          updateSettingValues(section);
          showPluginToast(`\u4E0B\u8F7D\u97F3\u4E50\u5DF2${state.enabled ? "\u5F00\u542F" : "\u5173\u95ED"}`, true);
        });
      });
      section.querySelector(`[${rowMarker}="bridge"]`).addEventListener("click", (event) => {
        event.stopPropagation();
        startLocalBridge(section);
      });
      section.querySelector(`[${rowMarker}="quality"]`).addEventListener("click", (event) => {
        event.stopPropagation();
        openChoiceMenu(event.currentTarget, qualityOptions(lastPlayable), state.quality, (key) => {
          state.quality = key;
          saveState();
          updateSettingValues(section);
          showPluginToast(`\u4E0B\u8F7D\u97F3\u8D28\u5DF2\u8BBE\u4E3A${qualityLabels[key] || key}`, true);
        });
      });
      section.querySelector(`[${rowMarker}="directory"]`).addEventListener("click", (event) => {
        event.stopPropagation();
        chooseDirectory();
      });
      section.querySelector(`[${rowMarker}="audio"]`).addEventListener("click", (event) => {
        event.stopPropagation();
        openAudioDialog();
      });
    }
    function bindAuthorSettingsRows(section) {
      if (section.__sodaPluginAuthorRowsBound) return;
      section.__sodaPluginAuthorRowsBound = true;
      section.querySelector(`[${rowMarker}="github"]`)?.addEventListener("click", (event) => {
        event.stopPropagation();
        debugLog("repository-click", { url: repositoryUrl });
        window.open(repositoryUrl, "_blank", "noopener,noreferrer");
      });
    }
    function mountPlugin() {
      requestWindowDevTools();
      ensureTopSettingsButton();
      mountDownloadSidebar();
      const ui = getSettingsUi();
      if (!ui) return;
      let playerSection = ui.menu.querySelector(`[${sectionMarker}][data-soda-plugin-section="player"]`);
      let authorSection = ui.menu.querySelector(`[${sectionMarker}][data-soda-plugin-section="author"]`);
      const staleSections = [...ui.menu.querySelectorAll(`[${sectionMarker}]`)].filter((section) => section.getAttribute("data-soda-plugin-version") !== version || !section.hasAttribute("data-soda-plugin-section") || section.dataset.sodaPluginSection === "player" && section.querySelector("[data-soda-plugin-media]"));
      staleSections.forEach((section) => section.remove());
      if (staleSections.length) visualDrawer = void 0;
      playerSection = ui.menu.querySelector(`[${sectionMarker}][data-soda-plugin-section="player"]`) || createPluginSection();
      authorSection = ui.menu.querySelector(`[${sectionMarker}][data-soda-plugin-section="author"]`) || createPluginAuthorSection();
      if (!playerSection.isConnected) ui.menu.appendChild(playerSection);
      if (!authorSection.isConnected) ui.menu.appendChild(authorSection);
      const navEntries = [
        ["player", "\u63D2\u4EF6-\u64AD\u653E\u5668", playerSection],
        ["author", "\u63D2\u4EF6-\u5173\u4E8E\u63D2\u4EF6\u4F5C\u8005", authorSection]
      ];
      navEntries.forEach(([key, label, section]) => {
        let navItem = ui.nav.querySelector(`[${navMarker}][data-soda-plugin-nav-key="${key}"]`);
        if (!navItem) {
          navItem = scopedElement("div", settingScope, "nav-item soda-plugin-sub-nav-item");
          navItem.setAttribute(navMarker, "");
          navItem.dataset.sodaPluginNavKey = key;
          navItem.textContent = label;
          navItem.addEventListener("click", () => activatePluginSection(ui, navItem, section));
          ui.nav.appendChild(navItem);
        }
      });
      ui.nav.querySelectorAll(`[${navMarker}]`).forEach((item) => {
        if (!item.dataset.sodaPluginNavKey) item.remove();
      });
      bindSettingsRows(playerSection);
      bindAuthorSettingsRows(authorSection);
      updateSettingValues(playerSection);
      if (!bridgeStatusTimer) {
        refreshBridgeStatus(playerSection);
        bridgeStatusTimer = window.setInterval(() => refreshBridgeStatus(playerSection), 5e3);
      }
      bindNativeNavReset(ui);
    }
    function bindPageHooks() {
      if (boundPageHooks) return;
      boundPageHooks = true;
      document.addEventListener("click", capturePlayable, true);
      bindVisualSelection();
      window.setInterval(syncDownloadMenu, 350);
      taskbarController = createTaskbarController({
        document,
        window,
        getNodeRuntime,
        playableFromPlayer,
        getLastPlayable: () => lastPlayable,
        cleanSongText,
        coverUrl,
        describeElement,
        debugLog
      });
      window.setInterval(() => taskbarController.sync(), 900);
    }
    const styleId = "soda-plugin-poc-theme";
    async function reloadStyles() {
      try {
        const response = await fetch(`app://resources/soda-plugin-poc.css?reload=${Date.now()}`, { cache: "no-store" });
        if (!response.ok) return;
        const css = await response.text();
        let style = document.getElementById(styleId);
        if (!style) {
          style = document.createElement("style");
          style.id = styleId;
          document.head.appendChild(style);
        }
        if (style.textContent !== css) style.textContent = css;
      } catch (_) {
      }
    }
    window.addEventListener("DOMContentLoaded", mountPlugin, { once: true });
    window.addEventListener("load", mountPlugin, { once: true });
    window.setInterval(() => {
      mountPlugin();
      bindPageHooks();
      syncVisualDrawer();
    }, 1e3);
    reloadStyles();
    window.setInterval(reloadStyles, 1e3);
  })();
})();
