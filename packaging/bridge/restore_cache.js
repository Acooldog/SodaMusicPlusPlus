#!/usr/bin/env node
'use strict'

const crypto = require('crypto')
const fs = require('fs')
const path = require('path')
const { spawnSync } = require('child_process')

function fail(message) {
  throw new Error(message)
}

function parseArgs(argv) {
  const options = { chunkIds: [] }
  const flags = new Set(['list', 'all', 'keep-intermediate', 'fuzzy', 'help'])
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (!arg.startsWith('--')) fail(`Unknown argument: ${arg}`)
    const name = arg.slice(2)
    if (flags.has(name)) {
      options[name] = true
      continue
    }
    const value = argv[++i]
    if (!value || value.startsWith('--')) fail(`Missing value for --${name}`)
    if (name === 'chunk-id') options.chunkIds.push(value)
    else options[name] = value
  }
  return options
}

function printUsage() {
  console.log(`Usage:
  node restore_cache.js --list --cache-dir <LunaCacheV2> [--lmdb-module <path>]
  node restore_cache.js --chunk-id <chunkId> --cache-dir <LunaCacheV2> --output-dir <dir>
  node restore_cache.js --track-id <trackId> --quality <quality> --wait-ms 120000 ...
  node restore_cache.js --all --cache-dir <LunaCacheV2> --output-dir <dir>

Options:
  --soda-root <dir>       Search the installed client for device.node.
  --device-node <path>    Explicit device.node path.
  --track-id <id>         Select a cached track entry by metadata.
  --quality <quality>     Select the requested quality with --track-id.
  --wait-ms <milliseconds> Wait for a newly-created cache entry.
  --title/--artist/--album Match cache metadata and override output tags.
  --fuzzy                 Allow conservative punctuation, badge, and multi-artist matching.
  --lmdb-module <path>    lmdb package path or package name.
  --ffmpeg <path>         FFmpeg executable, default: ffmpeg.
  --keep-intermediate     Keep decrypted pre-remux files.`)
}

function resolveLmdb(spec) {
  try {
    return require(spec || 'lmdb')
  } catch (error) {
    fail(`Cannot load LMDB package. Install lmdb in a temporary directory and pass --lmdb-module. ${error.message}`)
  }
}

function findDeviceNode(root) {
  if (!root || !fs.existsSync(root)) return undefined
  const preferred = [
    path.join(root, '3.1.0', 'resources', 'app.asar.unpacked', 'device.node'),
  ]
  for (const candidate of preferred) {
    if (fs.existsSync(candidate)) return candidate
  }
  const queue = [root]
  while (queue.length) {
    const current = queue.shift()
    let entries
    try {
      entries = fs.readdirSync(current, { withFileTypes: true })
    } catch {
      continue
    }
    for (const entry of entries) {
      const full = path.join(current, entry.name)
      if (entry.isFile() && entry.name.toLowerCase() === 'device.node') return full
      if (entry.isDirectory() && entry.name !== 'app.asar') queue.push(full)
    }
  }
  return undefined
}

function readBox(buffer, offset, end) {
  if (offset + 8 > end) return undefined
  let size = buffer.readUInt32BE(offset)
  let header = 8
  if (size === 1) {
    if (offset + 16 > end) fail('Invalid extended MP4 box')
    size = Number(buffer.readBigUInt64BE(offset + 8))
    header = 16
  } else if (size === 0) {
    size = end - offset
  }
  if (size < header || offset + size > end) fail(`Invalid MP4 box at ${offset}`)
  return { type: buffer.toString('ascii', offset + 4, offset + 8), offset, size, header, payload: offset + header, end: offset + size }
}

function childBoxes(buffer, parent) {
  const result = []
  for (let offset = parent.payload; offset + 8 <= parent.end;) {
    const box = readBox(buffer, offset, parent.end)
    if (!box) break
    result.push(box)
    offset += box.size
  }
  return result
}

function descendants(buffer, parent, type) {
  const result = []
  for (const child of childBoxes(buffer, parent)) {
    if (child.type === type) result.push(child)
    if (!['mdat', 'free', 'skip', 'wide'].includes(child.type)) {
      try { result.push(...descendants(buffer, child, type)) } catch {}
    }
  }
  return result
}

function findRawBox(buffer, type, start, end) {
  for (let cursor = start + 4; cursor + 4 <= end; cursor += 1) {
    if (buffer.toString('ascii', cursor, cursor + 4) !== type) continue
    const box = readBox(buffer, cursor - 4, end)
    if (box && box.type === type) return box
  }
  return undefined
}

function findTrackTables(buffer) {
  const moov = readBox(buffer, 0, buffer.length).type === 'ftyp'
    ? readBox(buffer, readBox(buffer, 0, buffer.length).size, buffer.length)
    : readBox(buffer, 0, buffer.length)
  if (!moov || moov.type !== 'moov') fail('MP4 moov box not found')
  const tables = descendants(buffer, moov, 'stbl')
  for (const stbl of tables) {
    const direct = childBoxes(buffer, stbl)
    const byType = type => direct.find(box => box.type === type)
    const stco = byType('stco') || byType('co64')
    const stsc = byType('stsc')
    const stsz = byType('stsz')
    const senc = byType('senc')
    if (stco && stsc && stsz && senc) {
      const stsd = byType('stsd')
      const tenc = stsd && findRawBox(buffer, 'tenc', stsd.payload, stsd.end)
      return { stco, stsc, stsz, senc, tenc }
    }
  }
  fail('CENC audio sample tables not found')
}

function parseSampleTables(buffer, tables) {
  const { stco, stsc, stsz, senc, tenc } = tables
  const read = offset => buffer.readUInt32BE(offset)
  const stscCount = read(tables.stsc.payload + 4)
  const stscEntries = []
  for (let i = 0; i < stscCount; i += 1) {
    const offset = tables.stsc.payload + 8 + i * 12
    stscEntries.push({ firstChunk: read(offset), samplesPerChunk: read(offset + 4) })
  }
  const fixedSampleSize = read(stsz.payload + 4)
  const sampleCount = read(stsz.payload + 8)
  const sampleSizes = fixedSampleSize
    ? Array(sampleCount).fill(fixedSampleSize)
    : Array.from({ length: sampleCount }, (_, i) => read(stsz.payload + 12 + i * 4))
  const chunkCount = read(stco.payload + 4)
  const chunkOffsets = Array.from({ length: chunkCount }, (_, i) => {
    const offset = stco.payload + 8 + i * (stco.type === 'co64' ? 8 : 4)
    return stco.type === 'co64' ? Number(buffer.readBigUInt64BE(offset)) : read(offset)
  })

  let ivSize = 8
  let constantIv
  if (tenc) {
    const version = buffer[tenc.payload]
    const candidates = version === 0
      ? [tenc.payload + 6, tenc.payload + 7]
      : [tenc.payload + 7, tenc.payload + 8]
    const field = candidates.find(offset => [8, 16].includes(buffer[offset])) || candidates[0]
    ivSize = buffer[field]
    if (!ivSize) {
      const constantSize = buffer[field + 16]
      constantIv = buffer.subarray(field + 17, field + 17 + constantSize)
      ivSize = constantIv.length
    }
  }
  if (![8, 16].includes(ivSize)) fail(`Unsupported CENC IV size: ${ivSize}`)

  const sencFlags = read(senc.payload) & 0x00ffffff
  const sencCount = read(senc.payload + 4)
  if (sencCount !== sampleCount) fail(`senc/stsz count mismatch: ${sencCount}/${sampleCount}`)
  const samples = []
  let cursor = senc.payload + 8
  for (let i = 0; i < sencCount; i += 1) {
    const iv = constantIv || buffer.subarray(cursor, cursor + ivSize)
    if (!constantIv) cursor += ivSize
    const subsamples = []
    if (sencFlags & 2) {
      const count = buffer.readUInt16BE(cursor)
      cursor += 2
      for (let j = 0; j < count; j += 1) {
        subsamples.push({ clear: buffer.readUInt16BE(cursor), encrypted: read(cursor + 2) })
        cursor += 6
      }
    }
    samples.push({ iv: Buffer.from(iv), subsamples })
  }

  const offsets = []
  let sampleIndex = 0
  for (let chunk = 1; chunk <= chunkCount; chunk += 1) {
    let entry = stscEntries[0]
    for (const candidate of stscEntries) {
      if (candidate.firstChunk <= chunk) entry = candidate
      else break
    }
    let offset = chunkOffsets[chunk - 1]
    for (let i = 0; i < entry.samplesPerChunk && sampleIndex < sampleCount; i += 1) {
      offsets.push({ offset, size: sampleSizes[sampleIndex], ...samples[sampleIndex] })
      offset += sampleSizes[sampleIndex]
      sampleIndex += 1
    }
  }
  if (sampleIndex !== sampleCount) fail(`Sample table ended early: ${sampleIndex}/${sampleCount}`)
  return offsets
}

function decryptSample(input, key, sample) {
  const iv = sample.iv.length === 16 ? sample.iv : Buffer.concat([sample.iv, Buffer.alloc(16 - sample.iv.length)])
  const decipher = crypto.createDecipheriv('aes-128-ctr', key, iv)
  if (!sample.subsamples.length) return Buffer.concat([decipher.update(input), decipher.final()])
  const output = Buffer.alloc(input.length)
  let sourceOffset = 0
  let outputOffset = 0
  for (const part of sample.subsamples) {
    input.copy(output, outputOffset, sourceOffset, sourceOffset + part.clear)
    sourceOffset += part.clear
    outputOffset += part.clear
    const encrypted = input.subarray(sourceOffset, sourceOffset + part.encrypted)
    const plaintext = decipher.update(encrypted)
    plaintext.copy(output, outputOffset)
    sourceOffset += part.encrypted
    outputOffset += plaintext.length
  }
  input.copy(output, outputOffset, sourceOffset)
  const tail = decipher.final()
  if (tail.length) tail.copy(output, outputOffset)
  return output
}

function decryptMp4(source, destination, key) {
  const input = fs.readFileSync(source)
  const tables = findTrackTables(input)
  const samples = parseSampleTables(input, tables)
  const output = Buffer.from(input)
  for (const sample of samples) {
    if (sample.offset < 0 || sample.offset + sample.size > input.length) fail(`Sample outside file at ${sample.offset}`)
    const encrypted = input.subarray(sample.offset, sample.offset + sample.size)
    const plaintext = decryptSample(encrypted, key, sample)
    if (plaintext.length !== sample.size) fail('Decrypted sample size changed')
    plaintext.copy(output, sample.offset)
  }
  fs.writeFileSync(destination, output)
  return samples.length
}

function run(command, args) {
  const result = spawnSync(command, args, { encoding: 'utf8', windowsHide: true })
  if (result.error) fail(`${command}: ${result.error.message}`)
  return result
}

function remuxAndVerify(ffmpeg, source, destination, tags = {}) {
  const tagArgs = []
  for (const [name, value] of Object.entries(tags)) {
    if (value) tagArgs.push('-metadata', `${name}=${value}`)
  }
  const remux = run(ffmpeg, ['-y', '-v', 'error', '-i', source, '-map', '0:a:0', ...tagArgs, '-c', 'copy', '-movflags', '+faststart', destination])
  if (remux.status !== 0) fail(`FFmpeg remux failed: ${remux.stderr.trim()}`)
  const nullDevice = process.platform === 'win32' ? 'NUL' : '/dev/null'
  const verify = run(ffmpeg, ['-v', 'error', '-i', destination, '-f', 'null', nullDevice])
  if (verify.status !== 0) fail(`FFmpeg decode validation failed: ${verify.stderr.trim()}`)
}

function mediaInfo(value) {
  const info = value.info || {}
  const list = info.mediaDetail?.video_model?.video_list || []
  const selected = list.find(item => item.video_meta?.quality === info.quality) || list[0] || {}
  const track = info.mediaDetail?.playable?.track || {}
  return {
    trackId: info.trackId || '',
    title: track.name || '',
    artist: track.artists?.[0]?.name || '',
    album: track.album?.name || '',
    quality: info.quality || selected.video_meta?.quality || '',
    bitrate: info.bitrate || selected.video_meta?.bitrate || 0,
    codec: selected.video_meta?.codec_type || '',
    extension: selected.video_meta?.vtype || 'm4a',
    encrypted: Boolean(selected.encrypt_info?.encrypt),
    method: selected.encrypt_info?.encryption_method || '',
    spade: info.spade || '',
  }
}

function safeSummary(row, cacheDir) {
  const value = row.value || {}
  const media = mediaInfo(value)
  return {
    resourceId: row.key,
    chunkId: value.chunkId || '',
    filePresent: Boolean(value.chunkId && fs.existsSync(path.join(cacheDir, `${value.chunkId}.bin`))),
    size: value.size || 0,
    trackId: media.trackId,
    title: media.title,
    artist: media.artist,
    album: media.album,
    quality: media.quality,
    bitrate: media.bitrate,
    codec: media.codec,
    extension: media.extension,
    encrypted: media.encrypted,
    encryptionMethod: media.method,
  }
}

function normalizeMatchText(value) {
  return String(value || '').normalize('NFKC').replace(/\s+/g, '').toLowerCase()
}

function normalizeFuzzyText(value) {
  return normalizeMatchText(value)
    .replace(/(?:svip|vip)$/i, '')
    .replace(/[，。！？、,.!?;；:：'"“”‘’`()（）[\]【】{}<>《》「」|/\\_-]+/g, '')
}

function fuzzyTextMatch(actual, requested) {
  const exactActual = normalizeMatchText(actual)
  const exactRequested = normalizeMatchText(requested)
  if (!exactActual || !exactRequested) return false
  if (exactActual === exactRequested) return true
  const normalizedActual = normalizeFuzzyText(actual)
  const normalizedRequested = normalizeFuzzyText(requested)
  if (!normalizedActual || !normalizedRequested) return false
  if (normalizedActual === normalizedRequested) return true
  const shorter = normalizedActual.length <= normalizedRequested.length ? normalizedActual : normalizedRequested
  const longer = shorter === normalizedActual ? normalizedRequested : normalizedActual
  return shorter.length >= 4
    && shorter.length / longer.length >= 0.75
    && longer.includes(shorter)
}

function artistParts(value) {
  return String(value || '').split(/\s*[,，、/|&]\s*/).map(item => item.trim()).filter(Boolean)
}

function fuzzyArtistMatch(actual, requested) {
  const actualParts = artistParts(actual)
  const requestedParts = artistParts(requested)
  return requestedParts.some(requestedPart => actualParts.some(actualPart => fuzzyTextMatch(actualPart, requestedPart)))
}

function matchesMetadata(summary, options) {
  if (!summary.filePresent) return false
  if (options['track-id'] && String(summary.trackId) !== String(options['track-id'])) return false
  if (options.title && (options.fuzzy
    ? !fuzzyTextMatch(summary.title, options.title)
    : normalizeMatchText(summary.title) !== normalizeMatchText(options.title))) return false
  if (options.artist && (options.fuzzy
    ? !fuzzyArtistMatch(summary.artist, options.artist)
    : normalizeMatchText(summary.artist) !== normalizeMatchText(options.artist))) return false
  if (options.album && (options.fuzzy
    ? !fuzzyTextMatch(summary.album, options.album)
    : normalizeMatchText(summary.album) !== normalizeMatchText(options.album))) return false
  return Boolean(options['track-id'] || options.title || options.artist || options.album)
}

function outputName(summary) {
  const clean = text => String(text || 'unknown').replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').slice(0, 100)
  const extension = clean(summary.extension || 'm4a').toLowerCase()
  return `${clean(summary.title || summary.trackId)}_${clean(summary.quality)}_${summary.chunkId}.${extension}`
}

function sleepSync(milliseconds) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, milliseconds)
}

function chooseRows(rows, options, cacheDir) {
  const chunkIds = options.chunkIds || []
  if (options.all) return rows
  if (chunkIds.length) {
    return rows.filter(row => chunkIds.includes(row.key) || chunkIds.includes(row.value?.chunkId))
  }
  if (options['track-id'] || options.title || options.artist || options.album) {
    const matches = rows.filter(row => {
      const summary = safeSummary(row, cacheDir)
      return matchesMetadata(summary, options) && (!options.quality || summary.quality === options.quality)
    })
    matches.sort((a, b) => (b.value?.previousAccessTime || 0) - (a.value?.previousAccessTime || 0))
    return matches.slice(0, 1)
  }
  return []
}

function main() {
  const options = parseArgs(process.argv.slice(2))
  if (options.help) return printUsage()
  const cacheDir = path.resolve(options['cache-dir'] || path.join(process.env.APPDATA || '', 'SodaMusic', 'LunaCacheV2'))
  if (!fs.existsSync(path.join(cacheDir, 'entries.db'))) fail(`entries.db not found: ${cacheDir}`)
  const lmdb = resolveLmdb(options['lmdb-module'])
  const db = lmdb.open({ path: path.join(cacheDir, 'entries.db'), readOnly: true })
  try {
    let range = db.getRange({})
    let rows = range.asArray || Array.from(range)
    const summaries = rows.map(row => safeSummary(row, cacheDir))
    if (options.list) {
      for (const summary of summaries) console.log(JSON.stringify(summary))
      return
    }
    if (!options.all && !options.chunkIds.length && !options['track-id'] && !options.title && !options.artist && !options.album) {
      printUsage()
      console.error('Choose --list, --chunk-id, --track-id, or --all.')
      process.exitCode = 2
      return
    }
    let selected = chooseRows(rows, options, cacheDir)
    const waitMs = Number(options['wait-ms'] || 0)
    const deadline = Date.now() + Math.max(0, waitMs)
    while (!selected.length && (options['track-id'] || options.title || options.artist || options.album) && Date.now() < deadline) {
      sleepSync(500)
      range = db.getRange({})
      rows = range.asArray || Array.from(range)
      selected = chooseRows(rows, options, cacheDir)
    }
    if (!selected.length) fail('No matching resourceId or chunkId')
    const outputDir = path.resolve(options['output-dir'] || path.join(process.cwd(), 'qishui-restored'))
    fs.mkdirSync(outputDir, { recursive: true })
    const devicePath = options['device-node'] || findDeviceNode(options['soda-root'])
    const device = devicePath ? require(devicePath) : undefined
    const ffmpeg = options.ffmpeg || 'ffmpeg'
    let errors = 0
    for (const row of selected) {
      const summary = safeSummary(row, cacheDir)
      const source = path.join(cacheDir, `${summary.chunkId}.bin`)
      const destination = path.join(outputDir, outputName(summary))
      const intermediate = path.join(outputDir, `.${path.basename(destination)}.decrypted.m4a`)
      try {
        if (!summary.filePresent) fail(`Source .bin not found: ${summary.chunkId}`)
        const media = mediaInfo(row.value)
        if (media.encrypted && media.method === 'cenc-aes-ctr') {
          if (!device?.decodeSpade) fail('device.node with decodeSpade is required for encrypted audio')
          const decoded = device.decodeSpade(media.spade)
          if (typeof decoded !== 'string' || !/^[0-9a-f]{32}$/i.test(decoded)) fail('Local client did not return an AES-128 key')
          const sampleCount = decryptMp4(source, intermediate, Buffer.from(decoded, 'hex'))
          remuxAndVerify(ffmpeg, intermediate, destination, {
            title: options.title || media.title,
            artist: options.artist || media.artist,
            album: options.album || media.album,
          })
          if (!options['keep-intermediate']) fs.rmSync(intermediate, { force: true })
          console.log(JSON.stringify({ ...summary, output: destination, samples: sampleCount, validated: true }))
        } else if (!media.encrypted) {
          fs.copyFileSync(source, destination)
          remuxAndVerify(ffmpeg, destination, destination + '.check.m4a', {
            title: options.title || media.title,
            artist: options.artist || media.artist,
            album: options.album || media.album,
          })
          fs.rmSync(destination + '.check.m4a', { force: true })
          console.log(JSON.stringify({ ...summary, output: destination, validated: true }))
        } else {
          fail(`Unsupported encryption method: ${summary.encryptionMethod || 'unknown'}`)
        }
      } catch (error) {
        errors += 1
        console.error(JSON.stringify({ ...summary, error: error.message }))
      }
    }
    if (errors) process.exitCode = 1
  } finally {
    if (typeof db.close === 'function') db.close()
  }
}

try {
  main()
} catch (error) {
  console.error(`QiShuiMusic: ${error.message}`)
  process.exitCode = 1
}
