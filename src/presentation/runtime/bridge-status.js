  function getNodeRuntime() {
    try {
      const nodeRequire = typeof window.require === 'function'
        ? window.require
        : typeof require === 'function' ? require : null;
      if (!nodeRequire) return null;
      const runtime = {
        childProcess: nodeRequire('child_process'),
        fs: nodeRequire('fs'),
        os: nodeRequire('os'),
        path: nodeRequire('path'),
        process: nodeRequire('process'),
      };
      try { runtime.electron = nodeRequire('electron'); } catch (_) {}
      return runtime;
    } catch (_) {
      return null;
    }
  }

  function resolveLocalBridgeLauncherUrl() {
    const runtime = getNodeRuntime();
    const candidates = [];
    const pluginRoot = resolveBridgePluginRoot(runtime);
    if (pluginRoot) candidates.push(runtime.path.join(pluginRoot, 'qishui-start-bridge.vbs'));
    if (runtime?.process?.execPath) {
      const executableDir = runtime.path.dirname(runtime.process.execPath);
      candidates.push(runtime.path.join(executableDir, 'qishui-start-bridge.vbs'));
      candidates.push(runtime.path.join(executableDir, '..', 'QiShuiMusicPlugins', 'qishui-start-bridge.vbs'));
    }
    const resolved = candidates.find(candidate => runtime?.fs?.existsSync(candidate));
    if (resolved) {
      const url = `file:///${resolved.replace(/\\/g, '/')}`;
      debugLog('bridge-launcher-resolved', { url, source: 'runtime' });
      return url;
    }
    debugLog('bridge-launcher-fallback', {
      url: localBridgeLauncherFallbackUrl,
      runtimeAvailable: Boolean(runtime),
    });
    return localBridgeLauncherFallbackUrl;
  }

  function resolveBridgePluginRoot(runtime) {
    if (!runtime) return '';
    const configured = runtime.process?.env?.QISHUI_PLUGIN_ROOT;
    const executableDir = runtime.process?.execPath
      ? runtime.path.dirname(runtime.process.execPath)
      : '';
    const candidates = [
      configured,
      executableDir ? runtime.path.join(executableDir, 'QiShuiMusicPlugins') : '',
      executableDir ? runtime.path.join(executableDir, '..', 'QiShuiMusicPlugins') : '',
    ];
    return candidates.find(candidate => candidate && runtime.fs.existsSync(
      runtime.path.join(candidate, 'bridge', 'entry.js'),
    )) || '';
  }

  function resolvePackagedBridge(runtime) {
    const pluginRoot = resolveBridgePluginRoot(runtime);
    if (!runtime || !pluginRoot) return null;
    const programFiles = runtime.process.env.ProgramFiles || 'C:\\Program Files';
    const node = [
      runtime.path.join(pluginRoot, 'tools', 'node.exe'),
      runtime.path.join(programFiles, 'nodejs', 'node.exe'),
    ].find(candidate => runtime.fs.existsSync(candidate));
    const entry = runtime.path.join(pluginRoot, 'bridge', 'entry.js');
    if (!node || !runtime.fs.existsSync(entry)) return null;
    return {
      entry,
      node,
      pluginRoot,
      sodaRoot: runtime.process.env.QISHUI_SODA_ROOT || runtime.path.dirname(pluginRoot),
    };
  }

  function stopPackagedBridge(runtime, pluginRoot) {
    if (!runtime?.childProcess?.spawnSync || !pluginRoot) return false;
    const marker = pluginRoot.toLowerCase().replace(/'/g, "''");
    const script = [
      `$marker = '${marker}'`,
      "Get-CimInstance Win32_Process | Where-Object {",
      "  $_.Name -match '^node(.exe)?$' -and $_.CommandLine -and",
      "  $_.CommandLine.ToLowerInvariant().Contains($marker) -and",
      "  $_.CommandLine.ToLowerInvariant().Contains('bridge\\entry.js')",
      "} | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }",
    ].join('; ');
    try {
      const result = runtime.childProcess.spawnSync(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', script],
        { windowsHide: true, stdio: 'ignore' },
      );
      debugLog('bridge-stop-old', {
        pluginRoot,
        status: result?.status ?? null,
        error: result?.error?.message || '',
      });
      return !result?.error;
    } catch (error) {
      debugLog('bridge-stop-old-error', { message: error?.message || String(error) });
      return false;
    }
  }

  function startPackagedBridge(runtime, bridge) {
    if (!runtime?.childProcess?.spawn || !bridge) return false;
    try {
      const child = runtime.childProcess.spawn(bridge.node, [bridge.entry], {
        cwd: bridge.pluginRoot,
        detached: true,
        env: {
          ...runtime.process.env,
          QISHUI_PLUGIN_ROOT: bridge.pluginRoot,
          QISHUI_SODA_ROOT: bridge.sodaRoot,
        },
        stdio: 'ignore',
        windowsHide: true,
      });
      child.unref();
      debugLog('bridge-start-process', {
        pid: child.pid || null,
        node: bridge.node,
        entry: bridge.entry,
      });
      return true;
    } catch (error) {
      debugLog('bridge-start-process-error', { message: error?.message || String(error) });
      return false;
    }
  }

  function bridgeStatusLabel() {
    if (bridgeStatus === 'running') return '\u5df2\u5f00\u542f';
    if (bridgeStatus === 'checking') return '\u68c0\u6d4b\u4e2d';
    return '\u672a\u5f00\u542f';
  }

  async function isLocalBridgeRunning() {
    const controller = typeof AbortController === 'function' ? new AbortController() : undefined;
    const timer = controller ? window.setTimeout(() => controller.abort(), 1200) : undefined;
    try {
      const response = await fetch(`${localBridgeUrl}/health`, {
        cache: 'no-store',
        signal: controller?.signal,
      });
      if (!response.ok) return false;
      const result = await response.json();
      return result?.ok === true && result?.service === 'qishui-local-bridge';
    } catch (_) {
      return false;
    } finally {
      if (timer) window.clearTimeout(timer);
    }
  }

  function openExternalUrl(url) {
    const transport = window.transportPort;
    if (transport && typeof transport.sendTransport === 'function') {
      try {
        transport.sendTransport({
          type: 'method.invoke',
          fromWorkerId: 'rendererMain',
          toServiceId: 'utils',
          methodName: 'openUrl',
          requestId: `soda-plugin-open-${Date.now()}-${Math.random().toString(36).slice(2)}`,
          arguments: [url],
          callbacks: {},
        });
        debugLog('external-url-request', { url, transport: 'utils.openUrl' });
        return true;
      } catch (error) {
        debugLog('external-url-transport-error', { url, message: error?.message || String(error) });
      }
    }
    try {
      const opened = Boolean(window.open(url, '_blank', 'noopener,noreferrer'));
      debugLog('external-url-window-request', { url, opened });
      return opened;
    } catch (error) {
      debugLog('external-url-window-error', { url, message: error?.message || String(error) });
      return false;
    }
  }

  function requestNativeCacheResume(playable) {
    const transport = window.transportPort;
    if (!transport || typeof transport.sendTransport !== 'function') {
      debugLog('native-cache-resume-unavailable', { reason: 'transport-missing' });
      return false;
    }
    const requestId = `soda-plugin-cache-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    try {
      transport.sendTransport({
        type: 'method.invoke',
        fromWorkerId: 'rendererMain',
        toServiceId: 'playerProxy',
        methodName: 'tryResumeTask',
        requestId,
        arguments: [{ timing: 'debug' }],
        callbacks: {},
      });
      debugLog('native-cache-resume-request', {
        requestId,
        trackId: playable?.id || '',
        title: cleanSongText(playable?.name || ''),
      });
      return true;
    } catch (error) {
      debugLog('native-cache-resume-error', { requestId, message: error?.message || String(error) });
      return false;
    }
  }

  async function refreshBridgeStatus(section) {
    bridgeStatus = await isLocalBridgeRunning() ? 'running' : 'stopped';
    updateSettingValues(section);
  }

  async function startLocalBridge(section) {
    bridgeStatus = 'checking';
    updateSettingValues(section);
    const runtime = getNodeRuntime();
    const bridge = resolvePackagedBridge(runtime);
    debugLog('bridge-start-request', {
      runtimeAvailable: Boolean(runtime),
      packagedBridge: bridge ? { node: bridge.node, entry: bridge.entry } : null,
    });
    let started = false;
    if (bridge) {
      stopPackagedBridge(runtime, bridge.pluginRoot);
      await delay(200);
      started = startPackagedBridge(runtime, bridge);
    }
    if (!started) {
      const launcher = resolveLocalBridgeLauncherUrl();
      debugLog('bridge-start-fallback', { launcher });
      started = openExternalUrl(launcher);
    }
    if (!started) {
      bridgeStatus = 'stopped';
      updateSettingValues(section);
      showPluginToast('\u65e0\u6cd5\u91cd\u65b0\u542f\u52a8\u4e0b\u8f7d\u5fc5\u8981\u6865\u63a5');
      return;
    }
    for (let attempt = 0; attempt < 15; attempt += 1) {
      await delay(300);
      if (await isLocalBridgeRunning()) {
        bridgeStatus = 'running';
        updateSettingValues(section);
        debugLog('bridge-restarted', { attempt: attempt + 1 });
        showPluginToast('\u4e0b\u8f7d\u5fc5\u8981\u6865\u63a5\u5df2\u91cd\u542f', true);
        return;
      }
    }
    bridgeStatus = 'stopped';
    updateSettingValues(section);
    debugLog('bridge-restart-timeout');
    showPluginToast('\u4e0b\u8f7d\u5fc5\u8981\u6865\u63a5\u91cd\u542f\u5931\u8d25');
  }

  function requestNativeQuality(quality) {
    const transport = window.transportPort;
    const normalizedQuality = String(quality || '').trim();
    if (!transport || typeof transport.sendTransport !== 'function' || !normalizedQuality) {
      debugLog('native-quality-unavailable', { quality: normalizedQuality, reason: 'transport-or-quality-missing' });
      return false;
    }
    const requestId = `soda-plugin-quality-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    try {
      transport.sendTransport({
        type: 'method.invoke',
        fromWorkerId: 'rendererMain',
        toServiceId: 'playerProxy',
        methodName: 'setQuality',
        requestId,
        arguments: [normalizedQuality],
        callbacks: {},
      });
      debugLog('native-quality-request', { requestId, quality: normalizedQuality });
      return true;
    } catch (error) {
      debugLog('native-quality-error', { requestId, quality: normalizedQuality, message: error?.message || String(error) });
      return false;
    }
  }

  function firstExisting(runtime, paths) {
    return paths.find(candidate => candidate && runtime.fs.existsSync(candidate));
  }

  function versionName(value) {
    const candidate = String(value || '').trim();
    return /^\d+(?:\.\d+)+$/.test(candidate) ? candidate : '';
  }

  function readVersionFromConfig(runtime, configPath) {
    try {
      const config = JSON.parse(runtime.fs.readFileSync(configPath, 'utf8'));
      return versionName(config.cur_path || config.latestVersion);
    } catch (_) {
      return '';
    }
  }

  function resolveDeviceNode(runtime, installRoot, activeExecutableDir) {
    const launcherVersion = readVersionFromConfig(runtime, runtime.path.join(installRoot, 'launcher_config.json'));
    const packageVersion = readVersionFromConfig(runtime, runtime.path.join(installRoot, 'Packages', 'config.json'));
    const roots = [
      activeExecutableDir,
      launcherVersion ? runtime.path.join(installRoot, launcherVersion) : '',
      packageVersion ? runtime.path.join(installRoot, 'Packages', packageVersion) : '',
    ].filter(Boolean);
    const candidates = roots.flatMap(root => [
      runtime.path.join(root, 'resources', 'app.asar.unpacked', 'device.node'),
      runtime.path.join(root, 'app.asar.unpacked', 'device.node'),
    ]);
    return firstExisting(runtime, candidates);
  }

  function resolveRestoreRuntime(runtime) {
    const executableDir = runtime.path.dirname(runtime.process.execPath);
    const installRoot = runtime.path.resolve(executableDir, '..');
    const home = runtime.process.env.USERPROFILE || runtime.os.homedir();
    const temp = runtime.os.tmpdir();
    return {
      script: firstExisting(runtime, [
        runtime.path.join(home, '.codex', 'skills', 'qishui-music', 'scripts', 'restore_cache.js'),
      ]),
      lmdb: firstExisting(runtime, [
        runtime.path.join(temp, 'qishui-lmdb-reader', 'node_modules', 'lmdb'),
        runtime.path.join(temp, 'soda-lmdb-reader', 'node_modules', 'lmdb'),
      ]),
      device: resolveDeviceNode(runtime, installRoot, executableDir),
      ffmpeg: firstExisting(runtime, [
        'M:\\ffmpeg-6.0-full_build\\ffmpeg-6.0-full_build\\bin\\ffmpeg.exe',
      ]) || 'ffmpeg',
      node: firstExisting(runtime, [
        runtime.path.join(runtime.process.env.ProgramFiles || 'C:\\Program Files', 'nodejs', 'node.exe'),
      ]) || 'node',
      cacheDir: runtime.path.join(
        runtime.process.env.APPDATA || runtime.path.join(home, 'AppData', 'Roaming'),
        'SodaMusic',
        'LunaCacheV2',
      ),
    };
  }
