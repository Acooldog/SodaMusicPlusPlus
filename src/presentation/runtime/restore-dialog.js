  function finalizeRendererOutput(runtime, input, result) {
    const output = result?.output;
    if (!output || !runtime.fs.existsSync(output)) return result;
    const extension = runtime.path.extname(output).toLowerCase() || '.m4a';
    const base = String(input.title || 'unknown').replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').slice(0, 120);
    let target = runtime.path.join(input.outputDir, `${base}${extension}`);
    let suffix = 2;
    while (target !== output && runtime.fs.existsSync(target)) {
      target = runtime.path.join(input.outputDir, `${base} (${suffix})${extension}`);
      suffix += 1;
    }
    if (target !== output) runtime.fs.renameSync(output, target);
    return { ...result, output: target };
  }

  function restoreFromRenderer(input) {
    const runtime = getNodeRuntime();
    if (!runtime) return Promise.reject(new Error('\u5f53\u524d\u5ba2\u6237\u7aef\u672a\u63d0\u4f9b\u672c\u5730\u63d2\u4ef6\u8fd0\u884c\u65f6'));
    const paths = resolveRestoreRuntime(runtime);
    if (!paths.script || !paths.lmdb || !paths.device) {
      return Promise.reject(new Error('\u672a\u627e\u5230\u672c\u5730\u6062\u590d\u4f9d\u8d56'));
    }
    const hasMetadata = Boolean(input?.title || input?.artist || input?.album);
    if (!input?.quality || !input?.outputDir || (!input?.trackId && !hasMetadata)) {
      return Promise.reject(new Error('\u4e0b\u8f7d\u53c2\u6570\u4e0d\u5b8c\u6574'));
    }
    try {
      runtime.fs.mkdirSync(input.outputDir, { recursive: true });
    } catch (error) {
      return Promise.reject(new Error(`\u65e0\u6cd5\u521b\u5efa\u4e0b\u8f7d\u76ee\u5f55：${error.message}`));
    }
    const args = [
      paths.script,
      '--cache-dir', paths.cacheDir,
      '--output-dir', input.outputDir,
      '--lmdb-module', paths.lmdb,
      '--device-node', paths.device,
      '--quality', input.quality,
      '--fuzzy',
      '--wait-ms', '120000',
      '--ffmpeg', paths.ffmpeg,
    ];
    if (input.trackId) args.push('--track-id', String(input.trackId));
    for (const [name, value] of [['title', input.title], ['artist', input.artist], ['album', input.album]]) {
      if (value) args.push(`--${name}`, value);
    }
    debugLog('cache-query', {
      mode: input.trackId ? 'track-id' : 'metadata',
      trackId: input.trackId || '',
      title: input.title || '',
      artist: input.artist || '',
      album: input.album || '',
      quality: input.quality,
    });
    return new Promise((resolve, reject) => {
      let stdout = '';
      let stderr = '';
      const child = runtime.childProcess.spawn(paths.node, args, { windowsHide: true });
      child.stdout.on('data', data => { stdout += data.toString(); });
      child.stderr.on('data', data => { stderr += data.toString(); });
      child.on('error', reject);
      child.on('close', code => {
        const lines = stdout.trim().split(/\r?\n/).filter(Boolean);
        let result;
        try { result = lines.length ? JSON.parse(lines[lines.length - 1]) : undefined; } catch (_) {}
        if (code === 0 && result?.ok !== false) resolve(finalizeRendererOutput(runtime, input, result));
        else reject(new Error(result?.error || stderr.trim() || `\u6062\u590d\u8fdb\u7a0b\u9000\u51fa\u7801 ${code}`));
      });
    });
  }

  function selectedFilePath(file) {
    if (!file) return '';
    try {
      if (window.webUtils && typeof window.webUtils.getPathForFile === 'function') {
        const viaWebUtils = window.webUtils.getPathForFile(file);
        if (viaWebUtils) return viaWebUtils;
      }
    } catch (_) {}
    try {
      const runtime = getNodeRuntime();
      const webUtils = runtime?.electron?.webUtils;
      if (webUtils && typeof webUtils.getPathForFile === 'function') {
        const viaWebUtils = webUtils.getPathForFile(file);
        if (viaWebUtils) return viaWebUtils;
      }
    } catch (_) {}
    return file.path || '';
  }

  function chooseDirectoryFromRenderer() {
    return new Promise(resolve => {
      const runtime = typeof getNodeRuntime === 'function' ? getNodeRuntime() : null;
      const spawnSync = runtime?.childProcess?.spawnSync;
      if (typeof spawnSync === 'function') {
        try {
          const initial = String(state.directory || '').replace(/\//g, '\\');
          const script =
            'Add-Type -AssemblyName System.Windows.Forms;' +
            '$d = New-Object System.Windows.Forms.FolderBrowserDialog;' +
            "$d.Description = '\u8bf7\u9009\u62e9\u4e0b\u8f7d\u76ee\u5f55';" +
            '$d.ShowNewFolderButton = $true;' +
            (initial ? "$d.SelectedPath = '" + initial.replace(/'/g, "''") + "';" : '') +
            "if ($d.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) { Write-Output 'OK|' + $d.SelectedPath } else { Write-Output 'CANCELED' }";
          const result = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', script], {
            windowsHide: true,
            encoding: 'utf8',
            timeout: 60000,
          });
          const out = String(result?.stdout || '').trim();
          if (out.startsWith('OK|')) {
            const dir = out.slice(3).trim();
            if (dir) { resolve({ canceled: false, path: dir }); return; }
          }
          if (out === 'CANCELED') { resolve({ canceled: true }); return; }
        } catch (_) {}
      }
      const input = document.createElement('input');
      input.type = 'file';
      input.setAttribute('webkitdirectory', '');
      input.setAttribute('directory', '');
      input.style.display = 'none';
      let settled = false;
      const finish = result => {
        if (settled) return;
        settled = true;
        window.removeEventListener('focus', onFocus, true);
        input.remove();
        resolve(result);
      };
      const onFocus = () => window.setTimeout(() => {
        const selected = selectedFilePath(input.files?.[0]);
        finish(selected ? { canceled: false, path: selected } : { canceled: true });
      }, 250);
      input.addEventListener('change', () => {
        const selected = selectedFilePath(input.files?.[0]);
        finish(selected ? { canceled: false, path: selected } : { canceled: true });
      }, { once: true });
      window.addEventListener('focus', onFocus, true);
      document.body.appendChild(input);
      input.click();
    });
  }

  function showNativeToast(message, success) {
    const transport = window.transportPort;
    if (!transport || typeof transport.sendTransport !== 'function') return false;
    try {
      transport.sendTransport({
        type: 'method.invoke',
        fromWorkerId: 'rendererMain',
        toServiceId: 'renderer',
        methodName: 'showToast',
        requestId: `soda-plugin-${Date.now()}-${Math.random().toString(36).slice(2)}`,
        arguments: [{ message, ...(success ? { icon: 'success' } : {}) }],
        callbacks: {},
      });
      return true;
    } catch (_) {
      return false;
    }
  }

  async function chooseDirectory() {
    try {
      const result = await bridge('choose-directory', { defaultPath: state.directory });
      if (!result.canceled && result.path) {
        state.directory = result.path;
        saveState();
        const section = document.querySelector(`[${sectionMarker}]`);
        if (section) updateSettingValues(section);
        showPluginToast(`\u4e0b\u8f7d\u76ee\u5f55\u5df2\u8bbe\u4e3a${state.directory}`, true);
      }
    } catch (error) {
      showPluginToast(`\u6253\u5f00\u76ee\u5f55\u9009\u62e9\u5931\u8d25\uff1a${error.message}`);
    }
  }

  function bridge(pathname, body) {
    const url = new URL(`soda-plugin://${pathname}`);
    if (url.hostname === 'choose-directory') {
      debugLog('bridge-request', { pathname, mode: 'native-directory-picker', url: `${localBridgeUrl}/choose-directory` });
      return fetch(`${localBridgeUrl}/choose-directory`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body || {}),
      }).then(async response => {
        const result = await response.json().catch(() => ({}));
        if (!response.ok || result.ok === false) {
          throw new Error(result.error || `local bridge error ${response.status}`);
        }
        return result.result || result;
      }).catch(error => {
        if (error?.name === 'TypeError') {
          debugLog('bridge-request', { pathname, mode: 'renderer-directory-picker' });
          return chooseDirectoryFromRenderer();
        }
        throw error;
      });
    }
    if (url.hostname === 'restore') {
      debugLog('bridge-request', { pathname, mode: 'local-loopback', url: `${localBridgeUrl}/restore` });
      return fetch(`${localBridgeUrl}/restore`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body || {}),
      }).then(async response => {
        const result = await response.json().catch(() => ({}));
        if (!response.ok || result.ok === false) {
          throw new Error(result.error || `local bridge error ${response.status}`);
        }
        return result.result || result;
      }).catch(error => {
        const message = error?.name === 'TypeError'
          ? '\u4e0b\u8f7d\u5fc5\u8981\u6865\u63a5\u672a\u8fd0\u884c\uff0c\u8bf7\u901a\u8fc7\u684c\u9762\u5feb\u6377\u65b9\u5f0f\u542f\u52a8\u6c7d\u6c34\u97f3\u4e50'
          : error?.message || String(error);
        debugLog('bridge-error', { pathname, mode: 'local-loopback', message });
        throw new Error(message);
      });
    }
    debugLog('bridge-request', { pathname, mode: 'scheme-fetch' });
    const options = body === undefined ? {} : {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    };
    return fetch(`soda-plugin://${pathname}`, options).then(async response => {
      const result = await response.json();
      if (!response.ok || result.ok === false) throw new Error(result.error || `bridge error ${response.status}`);
      return result.result || result;
    }).catch(error => {
      debugLog('bridge-error', { pathname, message: error?.message || String(error) });
      throw error;
    });
  }
