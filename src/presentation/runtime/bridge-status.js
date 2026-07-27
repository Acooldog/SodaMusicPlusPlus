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
    const pluginRoot = runtime?.process?.env?.QISHUI_PLUGIN_ROOT;
    if (pluginRoot) candidates.push(runtime.path.join(pluginRoot, 'qishui-start-bridge.vbs'));
    if (runtime?.process?.execPath) {
      const executableDir = runtime.path.dirname(runtime.process.execPath);
      candidates.push(runtime.path.join(executableDir, 'qishui-start-bridge.vbs'));
      candidates.push(runtime.path.join(executableDir, '..', 'QiShuiMusicPlugins', 'qishui-start-bridge.vbs'));
    }
    const resolved = candidates.find(candidate => runtime?.fs?.existsSync(candidate));
    if (resolved) return `file:///${resolved.replace(/\\/g, '/')}`;
    return localBridgeLauncherFallbackUrl;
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
        return true;
      } catch (_) {}
    }
    try {
      return Boolean(window.open(url, '_blank', 'noopener,noreferrer'));
    } catch (_) {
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
    if (await isLocalBridgeRunning()) {
      bridgeStatus = 'running';
      updateSettingValues(section);
      showPluginToast('\u4e0b\u8f7d\u5fc5\u8981\u6865\u63a5\u5df2\u5728\u8fd0\u884c', true);
      return;
    }
    const launcher = resolveLocalBridgeLauncherUrl();
    debugLog('bridge-start-request', { launcher });
    if (!openExternalUrl(launcher)) {
      showPluginToast('\u65e0\u6cd5\u6253\u5f00\u4e0b\u8f7d\u5fc5\u8981\u6865\u63a5\u542f\u52a8\u811a\u672c');
      return;
    }
    bridgeStatus = 'checking';
    updateSettingValues(section);
    for (let attempt = 0; attempt < 10; attempt += 1) {
      await delay(300);
      if (await isLocalBridgeRunning()) {
        bridgeStatus = 'running';
        updateSettingValues(section);
        debugLog('bridge-started', { attempt: attempt + 1 });
        showPluginToast('\u4e0b\u8f7d\u5fc5\u8981\u6865\u63a5\u5df2\u5f00\u542f', true);
        return;
      }
    }
    bridgeStatus = 'stopped';
    updateSettingValues(section);
    debugLog('bridge-start-timeout');
    showPluginToast('\u4e0b\u8f7d\u5fc5\u8981\u6865\u63a5\u672a\u542f\u52a8');
  }

  function firstExisting(runtime, paths) {
    return paths.find(candidate => candidate && runtime.fs.existsSync(candidate));
  }

  function resolveRestoreRuntime(runtime) {
    const executableDir = runtime.path.dirname(runtime.process.execPath);
    const installRoot = runtime.path.resolve(executableDir, '..');
    let packageVersion = '3.6.1';
    try {
      const configPath = runtime.path.join(installRoot, 'Packages', 'config.json');
      const config = JSON.parse(runtime.fs.readFileSync(configPath, 'utf8'));
      if (typeof config.latestVersion === 'string' && /^[0-9.]+$/.test(config.latestVersion)) {
        packageVersion = config.latestVersion;
      }
    } catch (_) {}
    const packageRoot = runtime.path.join(installRoot, 'Packages', packageVersion);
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
      device: firstExisting(runtime, [
        runtime.path.join(packageRoot, 'app.asar.unpacked', 'device.node'),
      ]),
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
