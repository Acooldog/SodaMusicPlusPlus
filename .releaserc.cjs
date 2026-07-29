module.exports = {
  branches: [
    { name: 'beta', prerelease: 'beta' },
    { name: 'release' },
  ],
  tagFormat: 'v${version}',
  plugins: [
    ['@semantic-release/commit-analyzer', {
      preset: 'conventionalcommits',
      releaseRules: [
        { type: 'docs', release: false },
        { type: 'test', release: false },
        { type: 'chore', release: false },
        { type: 'ci', release: false },
        { message: '*新增*', release: 'minor' },
        { message: '新增*', release: 'minor' },
        { message: '增加*', release: 'minor' },
        { message: 'feat*', release: 'minor' },
        { message: '重构*', release: 'major' },
        { message: 'breaking*', release: 'major' },
        { message: '修复*', release: 'patch' },
        { message: 'fix*', release: 'patch' },
        { message: 'perf*', release: 'patch' },
        { message: '*', release: 'patch' },
      ],
    }],
    ['@semantic-release/release-notes-generator', { preset: 'conventionalcommits' }],
    ['@semantic-release/npm', { npmPublish: false }],
    ['@semantic-release/exec', { prepareCmd: 'npm run package:offline' }],
    ['@semantic-release/github', {
      assets: [
        {
          path: 'build/QiShuiMusicPlugins-Offline-v${nextRelease.version}.zip',
          label: '汽水音乐插件离线安装包',
          name: 'QiShuiMusicPlugins-Offline-v${nextRelease.version}.zip',
        },
        {
          path: 'packaging/INSTALL.txt',
          label: '安装教程',
          name: 'QiShuiMusicPlugins-安装教程.txt',
        },
        {
          path: 'packaging/UNINSTALL.txt',
          label: '卸载教程',
          name: 'QiShuiMusicPlugins-卸载教程.txt',
        },
      ],
    }],
  ],
};
