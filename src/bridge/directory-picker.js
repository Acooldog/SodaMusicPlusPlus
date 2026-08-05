'use strict';

const { spawn } = require('child_process');

function pickDirectory({ defaultPath }) {
  return new Promise((resolve, reject) => {
    const script = [
      'Add-Type -AssemblyName System.Windows.Forms',
      "$dialog = New-Object System.Windows.Forms.FolderBrowserDialog",
      "$dialog.Description = '\u8bf7\u9009\u62e9\u4e0b\u8f7d\u76ee\u5f55'",
      "$dialog.ShowNewFolderButton = $true",
      `if ('${String(defaultPath || '').replace(/'/g, "''")}') { $dialog.SelectedPath = '${String(defaultPath || '').replace(/'/g, "''")}' }`,
      'if ($dialog.ShowDialog() -ne [System.Windows.Forms.DialogResult]::OK) { exit 200 }',
      'Write-Output $dialog.SelectedPath',
      'exit 0',
    ].join('; ');
    const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script], {
      windowsHide: true,
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', data => { stdout += data.toString(); });
    child.stderr.on('data', data => { stderr += data.toString(); });
    child.on('error', reject);
    child.on('close', code => {
      if (code === 200) {
        resolve({ canceled: true });
        return;
      }
      const path = stdout.trim().split(/\r?\n/).filter(Boolean).pop();
      if (code === 0 && path) {
        resolve({ canceled: false, path });
      } else {
        reject(new Error(stderr.trim() || `\u76ee\u5f55\u9009\u62e9\u5931\u8d25\uff08\u9000\u51fa\u7801 ${code}\uff09`));
      }
    });
  });
}

module.exports = { pickDirectory };
