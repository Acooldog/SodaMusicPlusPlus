# QiShuiMusicPlugins

Local plugin PoC for the authorized development and testing of the Soda Music
Windows client.

## Source

- `src/entry.js`: named runtime-chunk manifest used by the build entry.
- `src/presentation/plugin-runtime.js`: presentation composition manifest.
- `src/presentation/runtime/`: cohesive renderer chunks split by feature.
- `src/style/`: cohesive CSS parts; `soda-plugin-poc.css` is the style entry part.
- `src/bridge/entry.js`: loopback-only bridge composition root.
- `qishui-start-bridge.vbs`: starts only the local bridge from the plugin item.
- `qishui-shortcut-launcher.vbs`: starts the helper and then the Soda Music launcher.

The `debug/` directory is reserved for local test pages, cache samples, and
recovered media. It is ignored by Git. Do not force-add files from that
directory.

## Authorized use only

This project is intended only for users who have the necessary authorization
to inspect and process the local client data involved. It is a local client
plugin and does not authorize access to Soda Music servers, accounts, APIs,
or copyrighted media.

Do not use this project to bypass access controls, obtain content without
permission, or distribute cached or recovered media. You are responsible for
the legality of your use, the content you process, and any required consent
from the relevant rights holders.

The project does not intentionally upload audio, cache files, account data, or
credentials. Do not commit such data to this repository. The repository
ignore rules cover the debug directory, cache blobs, and common media formats,
but the ignore rules are not a substitute for checking a change before
committing it.

## Local bridge

The client package used for this PoC has a compiled native main process and does
not expose a custom `soda-plugin://` protocol handler. The plugin therefore uses
`src/bridge/entry.js` as a local-only bridge on `127.0.0.1:18765`. It starts
only from the desktop shortcut through `qishui-shortcut-launcher.vbs`, invokes
the authorized local cache-recovery script, and does not provide a public or
server-facing endpoint. Keep the bridge and the client on the same machine.

The desktop shortcut must target `qishui-shortcut-launcher.vbs` through
`wscript.exe`; launching the client executable directly will not start the
bridge. Node.js is required at `C:\Program Files\nodejs\node.exe`.

## Renderer debugging

`qishui-shortcut-launcher.vbs` starts the client with Soda Music's
`--dangerously-enable-top-secret-devtool` switch and the plugin requests the
detached DevTools window once during startup. If it does not appear, open
`View` and choose `DevTools` to inspect the renderer and plugin logs. Do not
launch the client executable directly, because that skips the bridge setup and
the debugging switch.

The plugin settings page also exposes a bridge status row. Clicking it starts
`qishui-start-bridge.vbs` through the client external-URL service when the
bridge is not running, then checks the loopback health endpoint.

The bridge exposes `/events` as a Server-Sent Events stream for download jobs.
It reports `download-started`, `download-progress`, `download-completed`, and
`download-failed` events. The plugin renders these events in the sidebar item
`下载列表`, with separate `正在下载` and `下载完成` tabs.

## Build

Install the development dependency once, then rebuild the browser entry after
source changes:

```text
npm install
npm run build:plugin
```

The generated `build/soda-plugin-poc.js` and `build/soda-plugin-poc.css` are the
only browser resources loaded by the client. The build concatenates the CSS
parts into the client resource name `soda-plugin-poc.css`. The `build/` and
`.vscode/` directories are intentionally ignored and must not be committed.

## Legal and license notice

The project uses GPL v3.0 as a baseline and adds a restriction against
commercial use. Without prior written permission from the copyright holder,
do not sell, rent, sublicense, provide a paid service based on, or otherwise
use this project commercially.

Important: the standard GNU GPL permits commercial use. Therefore this
repository is not an unmodified standard GPL release. The additional
non-commercial restriction is part of the project license notice in `LICENSE`.
If standard GPL compatibility is required, use a release explicitly marked as
standard GPL or obtain separate written permission from the copyright holder.

This project is not affiliated with, sponsored by, or endorsed by Soda Music,
ByteDance, or any related rights holder. Product names and trademarks remain
the property of their respective owners. This notice is not legal advice; seek
qualified legal advice for a distribution or commercial-use decision.

## Disclaimer

The project is provided on an "AS IS" basis without warranties to the maximum
extent permitted by law. The authors are not responsible for data loss,
client damage, account actions, copyright claims, or other consequences
arising from its use. Back up local data and verify the result before relying
on it.

## Architecture

The project uses a three-layer architecture, with presentation files kept
below roughly 300 lines and split at feature boundaries:

- Presentation: Soda settings, the lyrics-mode drawer, the download list, and native-looking notifications.
- Application: download use cases, cache-restore orchestration, progress state transitions, and error feedback.
- Infrastructure: loopback HTTP/SSE, Soda transport calls, persistence, child processes, and FFmpeg adapters.

`src/bridge/entry.js` is the bridge composition root. Its implementations
are under `src/bridge/`. The plugin source is organized into domain records,
application services, infrastructure gateways, and presentation controllers.
The build bundles those modules before runtime, so the client still loads one
browser entry and does not need a module loader.

The lightweight Mineradio visual mode is an independent implementation that
only takes interaction and presentation direction from the public Mineradio
project. This repository does not copy its code and does not add Mineradio as a
runtime dependency. The particle layer caps its draw count and frame rate, and
automatically falls back to Soda's native lyrics view when the host is absent.
