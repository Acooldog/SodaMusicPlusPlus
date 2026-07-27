  function readVisualAudioState(now) {
    const audio = findPlayingAudio();
    const shared = readSharedVisualPlayback(now);
    const audioPlaying = Boolean(audio && !audio.paused && !audio.ended);
    const nativePlaying = nativePlayerIndicatesPlaying();
    const playing = audio ? audioPlaying : Boolean(nativePlaying || shared?.playing);
    const playbackTime = audio && Number.isFinite(audio.currentTime)
      ? audio.currentTime
      : shared?.currentTime || now / 1000;
    syncSharedVisualPlayback(now, audio, playing, playbackTime);
    logVisualAudioDiagnostics(now, audio, playing, playbackTime, shared);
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
        const value = maximum > 0.001 ? rawValue / maximum : 0;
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
      const activity = Math.max(0, Math.min(1,
        0.28 + level * 0.48 + bass * 0.24 + beat * 0.5 + visualAudioPulse * 0.3,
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
        analysed: true,
      };
    }
    if (!playing) {
      visualAudioPreviousEnergy = 0;
      visualAudioPreviousSpectrum = undefined;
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
      analysed: false,
    };
  }

  function createVisualRhythmFrame(audioState) {
    const strength = Math.max(0.55, Math.min(1.9,
      0.42 + audioState.level * 0.58 + audioState.beat * 1.2,
    ));
    const waveHeight = Math.max(0.16, Math.min(0.42,
      0.12 + audioState.level * 0.08 + audioState.bass * 0.08 + audioState.pulse * 0.26,
    ));
    return {
      time: audioState.playbackTime,
      strength,
      waveHeight,
      points: visualRhythmPoints.map(point => {
        const pointTime = audioState.playbackTime * point.speed + point.seed;
        return {
          x: Math.sin(pointTime * 1.13 + point.seed) * 0.42,
          y: Math.cos(pointTime * 0.77 + point.seed * 1.7) * 0.42,
          radius: point.radius,
          seed: point.seed,
        };
      }),
    };
  }

  const visualRhythmMotionResult = { x: 0, y: 0, scale: 0 };

  function visualRhythmMotion(particle, audioState, rhythmFrame, rhythmEffect) {
    const result = visualRhythmMotionResult;
    if (!audioState.playing) {
      result.x = 0;
      result.y = 0;
      result.scale = 0;
      return result;
    }
    const x = particle.normalX - 0.5;
    const y = particle.normalY - 0.5;
    const distance = Math.sqrt(x * x + y * y);
    const safeDistance = Math.max(0.001, distance);
    const strength = rhythmFrame.strength;
    const time = rhythmFrame.time;
    const phase = particle.phase * 0.04;
    const wavePhase = time * (3.4 + audioState.bass * 1.8)
      + particle.normalX * Math.PI * 5.5;
    const travelingWave = Math.sin(wavePhase) * 0.72
      + Math.sin(wavePhase * 0.47 + time * 1.2) * 0.28;
    const lift = travelingWave * rhythmFrame.waveHeight;
    const liftScale = Math.max(0, travelingWave) * rhythmFrame.waveHeight * 1.5;
    if (rhythmEffect === 'wave') {
      result.x = Math.sin(time * 4.6 + particle.normalY * 16 + phase) * 0.18 * strength;
      result.y = lift * 1.15 + Math.sin(time * 3.8 + particle.normalX * 13 - phase) * 0.1 * strength;
      result.scale = 0.1 + liftScale + audioState.pulse * 0.18;
      return result;
    }
    if (rhythmEffect === 'pulse') {
      const pulse = (Math.sin(time * 3.2 + phase) + 1) * 0.5;
      const radial = (0.08 + pulse * 0.16 + audioState.beat * 0.2) * strength;
      result.x = x * radial;
      result.y = y * radial + lift * 0.88;
      result.scale = radial * 1.6 + liftScale;
      return result;
    }
    if (rhythmEffect === 'vortex') {
      const rotation = (0.16 + audioState.beat * 0.28) * strength * (1 - distance * 0.7);
      const radial = Math.sin(time * 2.8 + distance * 18 + phase) * 0.08 * strength;
      result.x = -y * rotation + (x / safeDistance) * radial;
      result.y = x * rotation + (y / safeDistance) * radial + lift * 0.82;
      result.scale = (0.08 + audioState.beat * 0.22) * (1 - distance * 0.45) + liftScale;
      return result;
    }
    const ring = Math.sin(distance * 34 - time * 7.2 + phase);
    const ringStrength = (0.14 + audioState.onset * 0.28 + audioState.beat * 0.2)
      * Math.max(0.25, 1 - distance * 1.15) * strength;
    let rippleX = (x / safeDistance) * ring * ringStrength;
    let rippleY = (y / safeDistance) * ring * ringStrength;
    for (const point of rhythmFrame.points) {
      const pointDx = x - point.x;
      const pointDy = y - point.y;
      const pointDistance = Math.sqrt(pointDx * pointDx + pointDy * pointDy);
      const pointWave = Math.sin(pointDistance * 30 - time * 6 + point.seed);
      const pointFalloff = Math.max(0, 1 - pointDistance * 2.2) * point.radius * 2.8;
      rippleX += (pointDx / Math.max(0.001, pointDistance)) * pointWave * pointFalloff * strength;
      rippleY += (pointDy / Math.max(0.001, pointDistance)) * pointWave * pointFalloff * strength;
    }
    result.x = rippleX;
    result.y = rippleY + lift;
    result.scale = (0.1 + audioState.beat * 0.26) * (1 - distance * 0.42) + liftScale;
    return result;
  }
