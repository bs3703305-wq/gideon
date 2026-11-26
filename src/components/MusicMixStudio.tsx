import React, { useEffect, useRef, useState } from 'react';
import {
  Disc3,
  Download,
  FileAudio,
  Headphones,
  Link2,
  Loader2,
  Music,
  Play,
  Plus,
  Radio,
  Search,
  SkipBack,
  SkipForward,
  Sliders,
  Sparkles,
  Trash2,
  Upload,
  Waves,
  Youtube,
} from 'lucide-react';
import { GeneratedTrack } from '../types';

interface MusicMixStudioProps {
  onBroadcastMusicAction?: (action: string, payload?: string) => void;
  externalSignal?: { action: 'toggle' | 'next'; seq: number } | null;
}

type VisualizerMode = 'bars' | 'reactor' | 'wave' | 'mirror' | 'vortex';
type VisualizerTheme = 'crimson-blue' | 'amber-cyan' | 'emerald';

const CONSOLE_IMAGE = '/src/assets/images/star_labs_music_console_1795672196764.jpg';

const MIX_PRESETS = [
  {
    title: 'Time Vault Ambient',
    prompt:
      'Atmospheric futuristic laboratory ambient electronic score, warm analog synthesizer pads, subtle pulsing sub-bass, crystalline arpeggios, 96 BPM',
  },
  {
    title: 'Shadow Hacker Bass Mix',
    prompt:
      'Dark cybernetic downtempo mix, crisp rhythmic bassline, modular synthesizer textures, driving nocturnal groove, 118 BPM',
  },
  {
    title: 'S.T.A.R. Labs Synthwave',
    prompt:
      'Melodic sci-fi synthwave instrumental, shimmering chords, punchy retro-modern drums, soaring warm lead synth, 112 BPM',
  },
  {
    title: 'Sinhala Acoustic Chill',
    prompt:
      'Peaceful Sri Lankan acoustic ambient chillout, warm plucked harmonies, atmospheric pads, gentle pulse, 84 BPM',
  },
];

const EQ_PRESETS: Array<{
  id: string;
  label: string;
  bassDb: number;
  trebleDb: number;
  virtualizerPct: number;
}> = [
  { id: 'flat', label: 'Flat', bassDb: 0, trebleDb: 0, virtualizerPct: 0 },
  { id: 'deep-bass', label: 'Deep Bass Boost', bassDb: 14, trebleDb: 2, virtualizerPct: 25 },
  { id: 'cyber-club', label: 'Cyber Sub +18dB', bassDb: 18, trebleDb: 5, virtualizerPct: 55 },
  { id: 'spatial-3d', label: '3D Virtualizer', bassDb: 8, trebleDb: 4, virtualizerPct: 85 },
  { id: 'study-clarity', label: 'Study Clarity', bassDb: 3, trebleDb: 6, virtualizerPct: 15 },
];

const VISUALIZER_MODES: Array<{ id: VisualizerMode; label: string }> = [
  { id: 'bars', label: 'Spectrum Bars' },
  { id: 'reactor', label: 'Arc Reactor' },
  { id: 'wave', label: 'Oscilloscope' },
  { id: 'mirror', label: 'Mirror Pulse' },
  { id: 'vortex', label: 'Particle Vortex' },
];

function extractYoutubeTarget(input: string): {
  videoId: string | null;
  playlistId: string | null;
} {
  const trimmed = input.trim();
  if (!trimmed) return { videoId: null, playlistId: null };
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) {
    return { videoId: trimmed, playlistId: null };
  }
  try {
    const url = new URL(trimmed.startsWith('http') ? trimmed : `https://${trimmed}`);
    const playlistId = url.searchParams.get('list');
    if (url.hostname.includes('youtu.be')) {
      const id = url.pathname.replace('/', '').split('/')[0];
      return {
        videoId: id.length === 11 ? id : null,
        playlistId: playlistId || null,
      };
    }
    const v = url.searchParams.get('v');
    if (v && v.length === 11) {
      return { videoId: v, playlistId: playlistId || null };
    }
    const parts = url.pathname.split('/').filter(Boolean);
    const markerIdx = parts.findIndex(
      (p) => p === 'shorts' || p === 'embed' || p === 'live'
    );
    if (markerIdx !== -1 && parts[markerIdx + 1]?.length === 11) {
      return {
        videoId: parts[markerIdx + 1],
        playlistId: playlistId || null,
      };
    }
    if (playlistId && playlistId.length >= 8) {
      return { videoId: null, playlistId };
    }
  } catch {
    return { videoId: null, playlistId: null };
  }
  return { videoId: null, playlistId: null };
}

function encodeAudioBufferToWav(buffer: AudioBuffer): Blob {
  const numChannels = buffer.numberOfChannels;
  const sampleRate = buffer.sampleRate;
  const length = buffer.length * numChannels * 2;
  const arrayBuffer = new ArrayBuffer(44 + length);
  const view = new DataView(arrayBuffer);

  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + length, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * numChannels * 2, true);
  view.setUint16(32, numChannels * 2, true);
  view.setUint16(34, 16, true);
  writeString(36, 'data');
  view.setUint32(40, length, true);

  const channels: Float32Array[] = [];
  for (let c = 0; c < numChannels; c++) {
    channels.push(buffer.getChannelData(c));
  }

  let offset = 44;
  for (let i = 0; i < buffer.length; i++) {
    for (let c = 0; c < numChannels; c++) {
      const sample = Math.max(-1, Math.min(1, channels[c][i]));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += 2;
    }
  }
  return new Blob([arrayBuffer], { type: 'audio/wav' });
}

async function synthesizeFreeProceduralMix(
  prompt: string,
  durationSeconds = 24
): Promise<{ audioDataUrl: string; summary: string }> {
  const sampleRate = 44100;
  const ctx = new OfflineAudioContext(2, sampleRate * durationSeconds, sampleRate);

  const bpmMatch = prompt.match(/(\d{2,3})\s*bpm/i);
  const bpm = bpmMatch
    ? Math.max(70, Math.min(140, Number(bpmMatch[1])))
    : /dark|bass|hacker|synthwave/i.test(prompt)
    ? 114
    : 92;
  const beatSec = 60 / bpm;

  const isDark = /dark|hacker|cyber|bass/i.test(prompt);
  const isChill = /chill|acoustic|sinhala|peaceful|ambient/i.test(prompt);

  const chordProgression = isDark
    ? [
        [110.0, 130.81, 164.81, 220.0],
        [98.0, 123.47, 146.83, 196.0],
        [87.31, 110.0, 130.81, 174.61],
        [82.41, 103.83, 123.47, 164.81],
      ]
    : [
        [130.81, 164.81, 196.0, 246.94],
        [110.0, 130.81, 164.81, 196.0],
        [87.31, 110.0, 130.81, 164.81],
        [98.0, 123.47, 146.83, 196.0],
      ];

  const master = ctx.createGain();
  master.gain.setValueAtTime(0.01, 0);
  master.gain.linearRampToValueAtTime(0.7, 1.2);
  master.gain.setValueAtTime(0.7, durationSeconds - 2.0);
  master.gain.linearRampToValueAtTime(0.001, durationSeconds);
  master.connect(ctx.destination);

  const chordDur = beatSec * 4;
  const totalChords = Math.ceil(durationSeconds / chordDur);

  for (let c = 0; c < totalChords; c++) {
    const start = c * chordDur;
    const end = Math.min(durationSeconds, start + chordDur);
    const notes = chordProgression[c % chordProgression.length];

    const subOsc = ctx.createOscillator();
    const subGain = ctx.createGain();
    subOsc.type = isDark ? 'sawtooth' : 'sine';
    subOsc.frequency.setValueAtTime(notes[0] / 2, start);
    const subFilter = ctx.createBiquadFilter();
    subFilter.type = 'lowpass';
    subFilter.frequency.setValueAtTime(180, start);
    subGain.gain.setValueAtTime(0.001, start);
    subGain.gain.linearRampToValueAtTime(0.28, start + 0.15);
    subGain.gain.exponentialRampToValueAtTime(0.05, end);
    subOsc.connect(subFilter);
    subFilter.connect(subGain);
    subGain.connect(master);
    subOsc.start(start);
    subOsc.stop(end);

    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const g = ctx.createGain();
      osc.type = isChill ? 'triangle' : idx % 2 === 0 ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(freq, start);
      osc.detune.setValueAtTime((idx - 1.5) * 6, start);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(isDark ? 950 : 1400, start);
      g.gain.setValueAtTime(0.001, start);
      g.gain.linearRampToValueAtTime(0.075, start + 0.6);
      g.gain.linearRampToValueAtTime(0.04, end - 0.1);
      g.gain.linearRampToValueAtTime(0.001, end);
      osc.connect(filter);
      filter.connect(g);
      g.connect(master);
      osc.start(start);
      osc.stop(end);
    });
  }

  const stepSec = beatSec / 2;
  const steps = Math.floor(durationSeconds / stepSec);
  for (let s = 0; s < steps; s++) {
    const t = s * stepSec;
    const chordIdx = Math.floor(t / chordDur) % chordProgression.length;
    const chord = chordProgression[chordIdx];
    const arpFreq = chord[s % chord.length] * 2;

    const arp = ctx.createOscillator();
    const arpGain = ctx.createGain();
    arp.type = isChill ? 'sine' : 'triangle';
    arp.frequency.setValueAtTime(arpFreq, t);
    arpGain.gain.setValueAtTime(0.001, t);
    arpGain.gain.linearRampToValueAtTime(0.08, t + 0.02);
    arpGain.gain.exponentialRampToValueAtTime(0.001, t + stepSec * 0.9);
    arp.connect(arpGain);
    arpGain.connect(master);
    arp.start(t);
    arp.stop(t + stepSec);

    if (s % 2 === 0 && !isChill) {
      const kick = ctx.createOscillator();
      const kickGain = ctx.createGain();
      kick.type = 'sine';
      kick.frequency.setValueAtTime(115, t);
      kick.frequency.exponentialRampToValueAtTime(42, t + 0.16);
      kickGain.gain.setValueAtTime(0.32, t);
      kickGain.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      kick.connect(kickGain);
      kickGain.connect(master);
      kick.start(t);
      kick.stop(t + 0.24);
    }
  }

  const rendered = await ctx.startRendering();
  const wavBlob = encodeAudioBufferToWav(rendered);
  const url = URL.createObjectURL(wavBlob);
  return {
    audioDataUrl: url,
    summary: `Free Local Web Audio Synthesis · ${bpm} BPM · ${durationSeconds}s Stereo WAV`,
  };
}

interface AudioDspNodes {
  ctx: AudioContext;
  el: HTMLAudioElement;
  subBassFilter: BiquadFilterNode;
  bassPunchFilter: BiquadFilterNode;
  trebleFilter: BiquadFilterNode;
  wetGain: GainNode;
  dryGain: GainNode;
  analyser: AnalyserNode;
}

export const MusicMixStudio: React.FC<MusicMixStudioProps> = ({
  onBroadcastMusicAction,
  externalSignal,
}) => {
  const [prompt, setPrompt] = useState(MIX_PRESETS[0].prompt);
  const [durationSec, setDurationSec] = useState<24 | 40>(24);
  const [isGenerating, setIsGenerating] = useState(false);

  const [ytInput, setYtInput] = useState('');
  const [ytLabel, setYtLabel] = useState('');
  const [freeQuery, setFreeQuery] = useState('ambient electronic');
  const [searchingFree, setSearchingFree] = useState(false);
  const [dragActive, setDragActive] = useState(false);

  // Bass Booster, Treble EQ, Spatial Virtualizer & Switchable Visualizers
  const [bassBoostDb, setBassBoostDb] = useState<number>(8);
  const [trebleDb, setTrebleDb] = useState<number>(2);
  const [virtualizerPct, setVirtualizerPct] = useState<number>(35);
  const [activeEqPreset, setActiveEqPreset] = useState<string>('custom');
  const [visualizerMode, setVisualizerMode] = useState<VisualizerMode>('reactor');
  const [visualizerTheme, setVisualizerTheme] =
    useState<VisualizerTheme>('crimson-blue');
  const [isAudioPlaying, setIsAudioPlaying] = useState(false);

  const [tracks, setTracks] = useState<GeneratedTrack[]>([]);
  const [activeTrackId, setActiveTrackId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [imgErr, setImgErr] = useState(false);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const dspRef = useRef<AudioDspNodes | null>(null);
  const animRef = useRef<number | null>(null);
  const peaksRef = useRef<number[]>(new Array(64).fill(0));
  const visualizerModeRef = useRef<VisualizerMode>(visualizerMode);
  const visualizerThemeRef = useRef<VisualizerTheme>(visualizerTheme);

  useEffect(() => {
    visualizerModeRef.current = visualizerMode;
  }, [visualizerMode]);

  useEffect(() => {
    visualizerThemeRef.current = visualizerTheme;
  }, [visualizerTheme]);

  const activeIndex = tracks.findIndex((t) => t.id === activeTrackId);
  const activeTrack =
    (activeIndex >= 0 ? tracks[activeIndex] : tracks[0]) || null;

  const isDspCompatibleTrack = Boolean(
    activeTrack?.audioDataUrl?.startsWith('blob:') ||
      activeTrack?.audioDataUrl?.startsWith('data:')
  );

  // Clean up DSP AudioContext & blob object URLs on unmount
  useEffect(() => {
    return () => {
      if (dspRef.current) {
        void dspRef.current.ctx.close().catch(() => {});
        dspRef.current = null;
      }
      tracks.forEach((t) => {
        if (t.audioDataUrl?.startsWith('blob:')) {
          URL.revokeObjectURL(t.audioDataUrl);
        }
      });
    };
  }, []);

  useEffect(() => {
    if (!externalSignal) return;
    if (externalSignal.action === 'toggle' && audioRef.current) {
      if (audioRef.current.paused) {
        void audioRef.current.play().catch(() => {});
      } else {
        audioRef.current.pause();
      }
    } else if (externalSignal.action === 'next' && tracks.length > 1) {
      const nextIdx = activeIndex >= 0 ? (activeIndex + 1) % tracks.length : 0;
      setActiveTrackId(tracks[nextIdx].id);
    }
  }, [externalSignal?.seq]);

  // Apply real-time Bass Boost, Treble, and 3D Spatial Virtualizer DSP changes
  useEffect(() => {
    const dsp = dspRef.current;
    if (!dsp) return;
    const now = dsp.ctx.currentTime;
    dsp.subBassFilter.gain.setTargetAtTime(bassBoostDb, now, 0.04);
    dsp.bassPunchFilter.gain.setTargetAtTime(bassBoostDb * 0.55, now, 0.04);
    dsp.trebleFilter.gain.setTargetAtTime(trebleDb, now, 0.04);

    const wet = Math.max(0, Math.min(0.65, (virtualizerPct / 100) * 0.55));
    const dry = 1 - wet * 0.25;
    dsp.wetGain.gain.setTargetAtTime(wet, now, 0.05);
    dsp.dryGain.gain.setTargetAtTime(dry, now, 0.05);
  }, [bassBoostDb, trebleDb, virtualizerPct]);

  // Real-time 60fps Audio DSP + Multi-Mode Visualizer Engine
  useEffect(() => {
    const audioEl = audioRef.current;

    const getPalette = (): [string, string, string] => {
      if (visualizerThemeRef.current === 'amber-cyan') {
        return ['#F59E0B', '#06B6D4', '#FDE68A'];
      }
      if (visualizerThemeRef.current === 'emerald') {
        return ['#10B981', '#38BDF8', '#A7F3D0'];
      }
      return ['#EF4444', '#3B82F6', '#FCA5A5'];
    };

    const ensureDspGraph = (el: HTMLAudioElement) => {
      if (dspRef.current && dspRef.current.el === el) {
        if (dspRef.current.ctx.state === 'suspended') {
          void dspRef.current.ctx.resume();
        }
        return dspRef.current;
      }
      if (dspRef.current && dspRef.current.el !== el) {
        void dspRef.current.ctx.close().catch(() => {});
        dspRef.current = null;
      }

      const ctx = new AudioContext();
      const source = ctx.createMediaElementSource(el);

      // Sub-Bass Booster (75 Hz lowshelf) + Bass Punch (120 Hz peaking)
      const subBassFilter = ctx.createBiquadFilter();
      subBassFilter.type = 'lowshelf';
      subBassFilter.frequency.value = 75;
      subBassFilter.gain.value = bassBoostDb;

      const bassPunchFilter = ctx.createBiquadFilter();
      bassPunchFilter.type = 'peaking';
      bassPunchFilter.frequency.value = 120;
      bassPunchFilter.Q.value = 1.1;
      bassPunchFilter.gain.value = bassBoostDb * 0.55;

      // Treble & Presence Clarity (7.5 kHz highshelf)
      const trebleFilter = ctx.createBiquadFilter();
      trebleFilter.type = 'highshelf';
      trebleFilter.frequency.value = 7500;
      trebleFilter.gain.value = trebleDb;

      // 3D Spatial Virtualizer Network (Split Stereo + Cross-Delayed Haas Widening)
      const dryGain = ctx.createGain();
      const wetGain = ctx.createGain();
      const wet = (virtualizerPct / 100) * 0.55;
      dryGain.gain.value = 1 - wet * 0.25;
      wetGain.gain.value = wet;

      const splitter = ctx.createChannelSplitter(2);
      const merger = ctx.createChannelMerger(2);
      const delayL = ctx.createDelay(0.05);
      const delayR = ctx.createDelay(0.05);
      delayL.delayTime.value = 0.014;
      delayR.delayTime.value = 0.022;

      const invertGain = ctx.createGain();
      invertGain.gain.value = -0.65;

      // Anti-clipping Dynamics Compressor
      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -8;
      compressor.knee.value = 12;
      compressor.ratio.value = 4;

      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.82;

      // Signal Routing
      source.connect(subBassFilter);
      subBassFilter.connect(bassPunchFilter);
      bassPunchFilter.connect(trebleFilter);

      // Dry stereo path
      trebleFilter.connect(dryGain);
      dryGain.connect(compressor);

      // Wet 3D Virtualizer spatial width path
      trebleFilter.connect(splitter);
      splitter.connect(delayL, 0);
      splitter.connect(delayR, 1);
      delayR.connect(invertGain);
      delayL.connect(merger, 0, 1); // cross L -> R slightly delayed
      invertGain.connect(merger, 0, 0); // phase-shifted spatial width R -> L
      merger.connect(wetGain);
      wetGain.connect(compressor);

      compressor.connect(analyser);
      analyser.connect(ctx.destination);

      const nodes: AudioDspNodes = {
        ctx,
        el,
        subBassFilter,
        bassPunchFilter,
        trebleFilter,
        wetGain,
        dryGain,
        analyser,
      };
      dspRef.current = nodes;
      return nodes;
    };

    const drawFrame = (now: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const w = canvas.width;
      const h = canvas.height;
      const mode = visualizerModeRef.current;
      const [cPrimary, cSecondary, cGlow] = getPalette();

      const analyser = dspRef.current?.analyser;
      const binCount = analyser ? analyser.frequencyBinCount : 64;
      const freqData = new Uint8Array(binCount);
      const timeData = new Uint8Array(binCount);

      if (analyser && isAudioPlaying) {
        analyser.getByteFrequencyData(freqData);
        analyser.getByteTimeDomainData(timeData);
      } else {
        // Gentle reactive motion when YouTube stream is playing or idle standby
        const amp = activeTrack?.source === 'youtube' ? 145 : 38;
        for (let i = 0; i < binCount; i++) {
          const val = Math.max(
            12,
            Math.round(
              amp *
                (0.45 +
                  0.55 * Math.abs(Math.sin(now * 0.004 + i * 0.35))) *
                (1 - i / (binCount * 1.3))
            )
          );
          freqData[i] = val;
          timeData[i] = Math.round(
            128 + (activeTrack?.source === 'youtube' ? 48 : 14) * Math.sin(now * 0.008 + i * 0.45)
          );
        }
      }

      // Fade trail for crisp smooth animations
      ctx.fillStyle = 'rgba(4, 6, 13, 0.34)';
      ctx.fillRect(0, 0, w, h);

      // Compute bass energy (low bins 0..6)
      let bassSum = 0;
      for (let i = 0; i < 6; i++) bassSum += freqData[i] || 0;
      const bassNorm = bassSum / (6 * 255);

      if (mode === 'bars') {
        const bars = 48;
        const barW = w / bars;
        for (let i = 0; i < bars; i++) {
          const val = freqData[Math.floor((i / bars) * (binCount * 0.7))] || 0;
          const barH = (val / 255) * (h - 14);
          if (barH > peaksRef.current[i]) peaksRef.current[i] = barH;
          else peaksRef.current[i] = Math.max(0, peaksRef.current[i] - 1.4);

          const grad = ctx.createLinearGradient(0, h, 0, h - barH);
          grad.addColorStop(0, cSecondary);
          grad.addColorStop(0.65, cPrimary);
          grad.addColorStop(1, cGlow);
          ctx.fillStyle = grad;
          ctx.fillRect(i * barW + 2, h - barH, Math.max(3, barW - 4), barH);

          ctx.fillStyle = cGlow;
          ctx.fillRect(
            i * barW + 2,
            Math.max(2, h - peaksRef.current[i] - 3),
            Math.max(3, barW - 4),
            2
          );
        }
      } else if (mode === 'reactor') {
        const cx = w / 2;
        const cy = h / 2;
        const baseR = Math.min(w, h) * 0.25 + bassNorm * 10;

        // Inner pulsing reactor ring
        ctx.beginPath();
        ctx.arc(cx, cy, baseR, 0, Math.PI * 2);
        ctx.strokeStyle = cPrimary;
        ctx.lineWidth = 2.5 + bassNorm * 3;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(cx, cy, baseR * 0.65, 0, Math.PI * 2);
        ctx.fillStyle = `${cSecondary}28`;
        ctx.fill();
        ctx.strokeStyle = cSecondary;
        ctx.lineWidth = 1.5;
        ctx.stroke();

        // Radial frequency spokes
        const spokes = 48;
        for (let i = 0; i < spokes; i++) {
          const angle = (i / spokes) * Math.PI * 2 + now * 0.0005;
          const val = freqData[i % Math.min(48, binCount)] || 0;
          const len = (val / 255) * (Math.min(w, h) * 0.24);
          const x1 = cx + Math.cos(angle) * (baseR + 4);
          const y1 = cy + Math.sin(angle) * (baseR + 4);
          const x2 = cx + Math.cos(angle) * (baseR + 6 + len);
          const y2 = cy + Math.sin(angle) * (baseR + 6 + len);
          ctx.strokeStyle = i % 2 === 0 ? cPrimary : cSecondary;
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.stroke();
        }
      } else if (mode === 'wave') {
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = cPrimary;
        ctx.beginPath();
        const sliceW = w / timeData.length;
        for (let i = 0; i < timeData.length; i++) {
          const v = timeData[i] / 128.0;
          const y = (v * h) / 2;
          if (i === 0) ctx.moveTo(0, y);
          else ctx.lineTo(i * sliceW, y);
        }
        ctx.stroke();

        ctx.lineWidth = 1.4;
        ctx.strokeStyle = cSecondary;
        ctx.beginPath();
        for (let i = 0; i < timeData.length; i++) {
          const v = 2 - timeData[i] / 128.0;
          const y = (v * h) / 2;
          if (i === 0) ctx.moveTo(0, y);
          else ctx.lineTo(i * sliceW, y);
        }
        ctx.stroke();
      } else if (mode === 'mirror') {
        const bars = 44;
        const halfW = w / 2;
        const step = halfW / bars;
        const midY = h / 2;
        for (let i = 0; i < bars; i++) {
          const val = freqData[Math.floor((i / bars) * (binCount * 0.65))] || 0;
          const ampH = Math.max(3, (val / 255) * (h * 0.45));
          ctx.fillStyle = i % 2 === 0 ? cPrimary : cSecondary;
          ctx.fillRect(halfW + i * step, midY - ampH, Math.max(2, step - 2), ampH * 2);
          ctx.fillRect(halfW - (i + 1) * step, midY - ampH, Math.max(2, step - 2), ampH * 2);
        }
      } else if (mode === 'vortex') {
        const cx = w / 2;
        const cy = h / 2;
        const count = 42;
        for (let i = 0; i < count; i++) {
          const val = freqData[i % Math.min(42, binCount)] || 20;
          const ratio = val / 255;
          const angle = i * 0.55 + now * (0.001 + bassNorm * 0.002);
          const dist = 14 + ((i * 5.2 + now * 0.04) % (Math.min(w, h) * 0.46));
          const px = cx + Math.cos(angle) * dist * 1.45;
          const py = cy + Math.sin(angle) * dist * 0.72;
          const r = 1.6 + ratio * 4.5;
          ctx.beginPath();
          ctx.arc(px, py, r, 0, Math.PI * 2);
          ctx.fillStyle = i % 3 === 0 ? cGlow : i % 2 === 0 ? cPrimary : cSecondary;
          ctx.fill();
        }
      }

      animRef.current = requestAnimationFrame(drawFrame);
    };

    animRef.current = requestAnimationFrame(drawFrame);

    const handlePlay = () => {
      setIsAudioPlaying(true);
      if (!audioEl) return;
      const isSameOriginOrBlob =
        activeTrack?.audioDataUrl?.startsWith('data:') ||
        activeTrack?.audioDataUrl?.startsWith('blob:');
      if (isSameOriginOrBlob) {
        try {
          ensureDspGraph(audioEl);
        } catch {
          // Graceful fallback if element already routed
        }
      }
    };

    const handlePause = () => {
      setIsAudioPlaying(false);
    };

    if (audioEl) {
      audioEl.addEventListener('play', handlePlay);
      audioEl.addEventListener('pause', handlePause);
      audioEl.addEventListener('ended', handlePause);
    }

    return () => {
      if (audioEl) {
        audioEl.removeEventListener('play', handlePlay);
        audioEl.removeEventListener('pause', handlePause);
        audioEl.removeEventListener('ended', handlePause);
      }
      if (animRef.current) cancelAnimationFrame(animRef.current);
    };
  }, [activeTrack?.id, activeTrack?.source, activeTrack?.audioDataUrl, isAudioPlaying]);

  const applyEqPreset = (presetId: string) => {
    const found = EQ_PRESETS.find((p) => p.id === presetId);
    if (!found) return;
    setActiveEqPreset(found.id);
    setBassBoostDb(found.bassDb);
    setTrebleDb(found.trebleDb);
    setVirtualizerPct(found.virtualizerPct);
  };

  const addAudioFileList = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const audioFiles = Array.from(files).filter(
      (f) => f.type.startsWith('audio/') || /\.(mp3|wav|ogg|m4a|flac|aac|webm)$/i.test(f.name)
    );
    if (audioFiles.length === 0) {
      setErrorMsg('Please select valid audio files (MP3, WAV, M4A, FLAC, OGG).');
      return;
    }
    setErrorMsg(null);
    const added: GeneratedTrack[] = audioFiles.map((file, idx) => ({
      id: `local-${Date.now()}-${idx}`,
      title: file.name.replace(/\.[^/.]+$/, ''),
      source: 'file',
      prompt: file.name,
      model: 'user-audio-file',
      audioDataUrl: URL.createObjectURL(file),
      lyrics: '',
      mimeType: file.type || 'audio/mpeg',
      createdAt: Date.now(),
    }));
    setTracks((prev) => [...added, ...prev]);
    setActiveTrackId(added[0].id);
  };

  const handleLocalAudioFiles = (e: React.ChangeEvent<HTMLInputElement>) => {
    addAudioFileList(e.target.files);
    e.target.value = '';
  };

  const handleDropFiles = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragActive(false);
    addAudioFileList(e.dataTransfer.files);
  };

  const handleAddYoutubeLink = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const { videoId, playlistId } = extractYoutubeTarget(ytInput);
    if (!videoId && !playlistId) {
      setErrorMsg(
        'Enter a valid YouTube video URL, playlist URL, Shorts URL, or 11-character ID.'
      );
      return;
    }
    const newTrack: GeneratedTrack = {
      id: `yt-${Date.now()}`,
      title:
        ytLabel.trim() ||
        (playlistId && !videoId
          ? `YouTube Playlist (${playlistId.slice(0, 10)})`
          : `YouTube Stream (${videoId})`),
      source: 'youtube',
      youtubeId: videoId || undefined,
      youtubePlaylistId: playlistId || undefined,
      prompt: ytInput.trim(),
      model: playlistId && !videoId ? 'youtube-playlist' : 'youtube-player',
      audioDataUrl: '',
      lyrics: '',
      mimeType: 'video/youtube',
      createdAt: Date.now(),
    };
    setTracks((prev) => [newTrack, ...prev]);
    setActiveTrackId(newTrack.id);
    setYtInput('');
    setYtLabel('');
  };

  const handleSearchFreeAudio = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!freeQuery.trim() || searchingFree) return;
    setSearchingFree(true);
    setErrorMsg(null);
    try {
      const res = await fetch(
        `/api/free/music?q=${encodeURIComponent(freeQuery.trim())}`
      );
      const data = (await res.json()) as {
        tracks?: Array<{
          id: string;
          title: string;
          creator: string;
          audioUrl: string;
        }>;
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || 'Free audio search failed');
      const found = data.tracks || [];
      if (found.length === 0) {
        setErrorMsg(
          'No free MP3 tracks matched that query. Try "lofi", "piano", or "synthwave".'
        );
        return;
      }
      const mapped: GeneratedTrack[] = found.map((t) => ({
        id: `${t.id}-${Date.now()}`,
        title: `${t.title} — ${t.creator}`,
        source: 'file',
        prompt: freeQuery.trim(),
        model: 'free-open-archive',
        audioDataUrl: t.audioUrl,
        lyrics: '',
        mimeType: 'audio/mpeg',
        createdAt: Date.now(),
      }));
      setTracks((prev) => [...mapped, ...prev]);
      setActiveTrackId(mapped[0].id);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to fetch free audio.');
    } finally {
      setSearchingFree(false);
    }
  };

  const generateTrack = async () => {
    if (!prompt.trim() || isGenerating) return;
    setIsGenerating(true);
    setErrorMsg(null);
    try {
      const result = await synthesizeFreeProceduralMix(prompt, durationSec);
      const track: GeneratedTrack = {
        id: `synth-${Date.now()}`,
        title: prompt.slice(0, 48),
        source: 'ai',
        prompt,
        model: 'web-audio-synth-free',
        audioDataUrl: result.audioDataUrl,
        lyrics: result.summary,
        mimeType: 'audio/wav',
        createdAt: Date.now(),
      };
      setTracks((prev) => [track, ...prev]);
      setActiveTrackId(track.id);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to synthesize mix.');
    } finally {
      setIsGenerating(false);
    }
  };

  const stepTrack = (delta: number) => {
    if (tracks.length === 0) return;
    const base = activeIndex >= 0 ? activeIndex : 0;
    const next = (base + delta + tracks.length) % tracks.length;
    setActiveTrackId(tracks[next].id);
  };

  const youtubeEmbedSrc =
    activeTrack?.source === 'youtube'
      ? activeTrack.youtubeId
        ? `https://www.youtube-nocookie.com/embed/${activeTrack.youtubeId}?autoplay=1${
            activeTrack.youtubePlaylistId
              ? `&list=${encodeURIComponent(activeTrack.youtubePlaylistId)}`
              : ''
          }`
        : activeTrack.youtubePlaylistId
        ? `https://www.youtube-nocookie.com/embed/videoseries?list=${encodeURIComponent(
            activeTrack.youtubePlaylistId
          )}&autoplay=1`
        : ''
      : '';

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-stretch">
      {/* Left: Add User Files, YouTube Links, Open Music Search & Free Synth */}
      <section className="lg:col-span-5 rounded-xl border border-slate-800 bg-[#0B0E17] overflow-hidden flex flex-col">
        <div className="relative h-36 w-full bg-[#07090E]">
          {!imgErr ? (
            <img
              src={CONSOLE_IMAGE}
              alt="S.T.A.R. Labs Acoustic Synthesizer Console"
              referrerPolicy="no-referrer"
              onError={() => setImgErr(true)}
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-slate-900 to-[#07090E]">
              <Music className="h-12 w-12 text-amber-400" />
            </div>
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-[#0B0E17] via-[#0B0E17]/45 to-transparent p-5 flex flex-col justify-end">
            <h2 className="text-xl font-semibold text-slate-100">
              S.T.A.R. Labs Music & Bass Studio
            </h2>
            <p className="text-xs text-slate-300">
              User audio files · YouTube links · Bass Booster · 3D Virtualizer & Visualizers
            </p>
          </div>
        </div>

        <div className="p-5 space-y-4 flex-1">
          {/* Drag-and-Drop / Multi-File Audio Import */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={handleDropFiles}
            className={`rounded-xl border p-3.5 space-y-2.5 transition-colors ${
              dragActive
                ? 'border-amber-400 bg-amber-500/10'
                : 'border-slate-800 bg-[#07090E]'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-200 flex items-center gap-1.5">
                <FileAudio className="h-4 w-4 text-amber-400" />
                Add User Audio Files
              </span>
              <span className="font-mono text-[10px] text-slate-400">
                MP3 / WAV / M4A / FLAC
              </span>
            </div>
            <label className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-slate-700 bg-[#0B0E17] px-3 py-3 text-xs font-medium text-slate-200 hover:border-amber-500/60 hover:text-amber-300 transition-colors">
              <Upload className="h-4 w-4 text-cyan-400" />
              <span>Choose or Drop Audio Files Here</span>
              <input
                type="file"
                accept="audio/*"
                multiple
                onChange={handleLocalAudioFiles}
                className="hidden"
              />
            </label>
          </div>

          {/* Add YouTube Video or Playlist Link */}
          <form
            onSubmit={handleAddYoutubeLink}
            className="rounded-xl border border-slate-800 bg-[#07090E] p-3.5 space-y-2.5"
          >
            <span className="text-xs font-medium text-slate-200 flex items-center gap-1.5">
              <Youtube className="h-4 w-4 text-rose-400" />
              Add YouTube Link (Video or Playlist)
            </span>
            <input
              type="text"
              value={ytInput}
              onChange={(e) => setYtInput(e.target.value)}
              placeholder="Paste YouTube URL (watch?v=..., youtu.be/..., or playlist?list=...)"
              className="w-full rounded-lg border border-slate-800 bg-[#0B0E17] px-3 py-2 text-xs text-slate-100 focus:border-amber-500 focus:outline-none"
            />
            <div className="flex gap-2">
              <input
                type="text"
                value={ytLabel}
                onChange={(e) => setYtLabel(e.target.value)}
                placeholder="Track title (optional)"
                className="flex-1 rounded-lg border border-slate-800 bg-[#0B0E17] px-3 py-2 text-xs text-slate-100 focus:border-amber-500 focus:outline-none"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-rose-500 whitespace-nowrap"
              >
                <Link2 className="h-3.5 w-3.5" />
                Add YT
              </button>
            </div>
          </form>

          {/* Free Open Music Search */}
          <form
            onSubmit={handleSearchFreeAudio}
            className="rounded-xl border border-slate-800 bg-[#07090E] p-3.5 space-y-2.5"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-200 flex items-center gap-1.5">
                <Search className="h-4 w-4 text-emerald-400" />
                Free Open Archive MP3 Search
              </span>
              <span className="font-mono text-[10px] text-emerald-400">FREE</span>
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={freeQuery}
                onChange={(e) => setFreeQuery(e.target.value)}
                placeholder="Search free MP3 (lofi, piano, ambient)..."
                className="flex-1 rounded-lg border border-slate-800 bg-[#0B0E17] px-3 py-2 text-xs text-slate-100 focus:border-amber-500 focus:outline-none"
              />
              <button
                type="submit"
                disabled={searchingFree}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50 whitespace-nowrap"
              >
                {searchingFree ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Plus className="h-3.5 w-3.5" />
                )}
                Find
              </button>
            </div>
          </form>

          {/* Free Built-In Procedural Synth Generator */}
          <div className="space-y-3 border-t border-slate-800 pt-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-300">
                Free Built-In Synth Mix Generator
              </span>
              <div className="grid grid-cols-2 gap-1 rounded-md border border-slate-800 bg-[#07090E] p-0.5">
                <button
                  type="button"
                  onClick={() => setDurationSec(24)}
                  className={`rounded px-2 py-1 text-[11px] font-medium ${
                    durationSec === 24 ? 'bg-amber-500 text-slate-950' : 'text-slate-400'
                  }`}
                >
                  24s
                </button>
                <button
                  type="button"
                  onClick={() => setDurationSec(40)}
                  className={`rounded px-2 py-1 text-[11px] font-medium ${
                    durationSec === 40 ? 'bg-amber-500 text-slate-950' : 'text-slate-400'
                  }`}
                >
                  40s
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {MIX_PRESETS.map((preset) => (
                <button
                  key={preset.title}
                  type="button"
                  onClick={() => setPrompt(preset.prompt)}
                  className="rounded-lg border border-slate-800 bg-[#07090E] p-2 text-left text-xs font-medium text-slate-200 hover:border-amber-500/50 hover:text-amber-300 transition-colors"
                >
                  {preset.title}
                </button>
              ))}
            </div>

            <textarea
              rows={2}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Describe mood, tempo (BPM), or focus vibe..."
              className="w-full rounded-lg border border-slate-800 bg-[#07090E] p-2.5 text-xs text-slate-100 focus:border-amber-500 focus:outline-none"
            />

            <button
              type="button"
              onClick={generateTrack}
              disabled={isGenerating || !prompt.trim()}
              className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-amber-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-400 disabled:opacity-50"
            >
              {isGenerating ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" />
              )}
              <span>{isGenerating ? 'Rendering WAV...' : 'Generate Free Synth Mix'}</span>
            </button>
          </div>
        </div>
      </section>

      {/* Right: Master Output Deck with Bass Booster, Virtualizer & Switchable Visualizers */}
      <section className="lg:col-span-7 rounded-xl border border-slate-800 bg-[#0B0E17] p-5 sm:p-6 flex flex-col justify-between gap-5">
        <div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-lg font-semibold text-slate-100">
              Master Output, Bass Booster & Visualizers
            </h3>
            <div className="flex items-center gap-2">
              {tracks.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={() => stepTrack(-1)}
                    className="rounded-lg border border-slate-800 bg-[#07090E] p-1.5 text-slate-300 hover:text-amber-300"
                    title="Previous track"
                  >
                    <SkipBack className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => stepTrack(1)}
                    className="rounded-lg border border-slate-800 bg-[#07090E] p-1.5 text-slate-300 hover:text-amber-300"
                    title="Next track"
                  >
                    <SkipForward className="h-4 w-4" />
                  </button>
                </>
              )}
              {onBroadcastMusicAction && activeTrack && (
                <button
                  type="button"
                  onClick={() =>
                    onBroadcastMusicAction(
                      activeTrack.source === 'youtube' ? 'open_url' : 'notify',
                      activeTrack.source === 'youtube'
                        ? activeTrack.youtubeId
                          ? `https://www.youtube.com/watch?v=${activeTrack.youtubeId}`
                          : activeTrack.prompt
                        : `Playing: ${activeTrack.title || activeTrack.prompt.slice(0, 60)}`
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#07090E] px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-amber-500/50 hover:text-amber-300"
                >
                  <Radio className="h-3.5 w-3.5 text-cyan-400" />
                  Sync Devices
                </button>
              )}
            </div>
          </div>

          {errorMsg && (
            <div className="mt-4 rounded-lg border border-rose-500/40 bg-rose-950/30 px-4 py-2.5 text-xs text-rose-200">
              {errorMsg}
            </div>
          )}

          {/* Switchable Visualizer Controls + Live Canvas */}
          <div className="mt-4 rounded-xl border border-slate-800 bg-[#07090E] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1">
                {VISUALIZER_MODES.map((vm) => (
                  <button
                    key={vm.id}
                    type="button"
                    onClick={() => setVisualizerMode(vm.id)}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                      visualizerMode === vm.id
                        ? 'bg-red-500/20 border border-red-500/60 text-red-200'
                        : 'border border-slate-800 bg-[#0B0E17] text-slate-400 hover:text-slate-100'
                    }`}
                  >
                    {vm.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1 rounded-md border border-slate-800 bg-[#0B0E17] p-0.5">
                {(
                  [
                    { id: 'crimson-blue', label: 'Red/Blue' },
                    { id: 'amber-cyan', label: 'Amber/Cyan' },
                    { id: 'emerald', label: 'Emerald' },
                  ] as const
                ).map((th) => (
                  <button
                    key={th.id}
                    type="button"
                    onClick={() => setVisualizerTheme(th.id)}
                    className={`rounded px-2 py-0.5 text-[10px] font-mono ${
                      visualizerTheme === th.id
                        ? 'bg-slate-800 text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {th.label}
                  </button>
                ))}
              </div>
            </div>

            <canvas
              ref={canvasRef}
              width={640}
              height={136}
              className="w-full h-32 rounded-lg border border-slate-800/80 bg-[#04060D]"
            />

            {/* Bass Booster + Treble EQ + 3D Spatial Virtualizer */}
            <div className="rounded-lg border border-slate-800/90 bg-[#0B0E17] p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-200">
                  <Sliders className="h-3.5 w-3.5 text-red-400" />
                  Acoustic Bass Booster & 3D Virtualizer
                </span>
                <div className="flex flex-wrap gap-1">
                  {EQ_PRESETS.map((eq) => (
                    <button
                      key={eq.id}
                      type="button"
                      onClick={() => applyEqPreset(eq.id)}
                      className={`rounded px-2 py-0.5 text-[10px] font-medium transition-colors whitespace-nowrap ${
                        activeEqPreset === eq.id
                          ? 'bg-amber-500 text-slate-950'
                          : 'bg-[#07090E] text-slate-400 hover:text-slate-100 border border-slate-800'
                      }`}
                    >
                      {eq.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <div className="flex items-center justify-between text-[11px] mb-1">
                    <span className="text-slate-300 flex items-center gap-1">
                      <Waves className="h-3 w-3 text-red-400" />
                      Bass Booster
                    </span>
                    <span className="font-mono text-red-300 tabular-nums">
                      +{bassBoostDb} dB
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={18}
                    step={1}
                    value={bassBoostDb}
                    onChange={(e) => {
                      setActiveEqPreset('custom');
                      setBassBoostDb(Number(e.target.value));
                    }}
                    className="w-full accent-red-500"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between text-[11px] mb-1">
                    <span className="text-slate-300">Treble Clarity</span>
                    <span className="font-mono text-cyan-300 tabular-nums">
                      {trebleDb >= 0 ? `+${trebleDb}` : trebleDb} dB
                    </span>
                  </div>
                  <input
                    type="range"
                    min={-6}
                    max={10}
                    step={1}
                    value={trebleDb}
                    onChange={(e) => {
                      setActiveEqPreset('custom');
                      setTrebleDb(Number(e.target.value));
                    }}
                    className="w-full accent-cyan-400"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between text-[11px] mb-1">
                    <span className="text-slate-300 flex items-center gap-1">
                      <Headphones className="h-3 w-3 text-amber-400" />
                      3D Virtualizer
                    </span>
                    <span className="font-mono text-amber-300 tabular-nums">
                      {virtualizerPct}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    value={virtualizerPct}
                    onChange={(e) => {
                      setActiveEqPreset('custom');
                      setVirtualizerPct(Number(e.target.value));
                    }}
                    className="w-full accent-amber-400"
                  />
                </div>
              </div>
              {activeTrack?.source === 'youtube' && (
                <p className="text-[11px] text-slate-500">
                  Note: Bass Booster & 3D Virtualizer DSP process uploaded audio files and synthesized WAV tracks directly; YouTube embeds use YouTube’s native audio stream while visualizers remain active.
                </p>
              )}
            </div>

            {/* Active Track Player */}
            {activeTrack?.source === 'youtube' && youtubeEmbedSrc ? (
              <div className="space-y-2.5 pt-1">
                <div className="aspect-video w-full overflow-hidden rounded-lg border border-slate-800 bg-black">
                  <iframe
                    src={youtubeEmbedSrc}
                    title={activeTrack.title || 'YouTube Player'}
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                    className="h-full w-full"
                  />
                </div>
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span className="font-medium text-slate-200 truncate">
                    {activeTrack.title}
                  </span>
                  <span className="font-mono text-rose-400 shrink-0">
                    {activeTrack.youtubePlaylistId ? 'YouTube Playlist' : 'YouTube Stream'}
                  </span>
                </div>
              </div>
            ) : activeTrack ? (
              <div className="space-y-2.5 pt-1">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
                  <span className="font-mono text-amber-400">{activeTrack.model}</span>
                  <span>
                    {new Date(activeTrack.createdAt).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
                <p className="text-sm font-medium text-slate-100">
                  {activeTrack.title || activeTrack.prompt}
                </p>
                <audio
                  key={isDspCompatibleTrack ? 'dsp-audio' : 'remote-audio'}
                  ref={audioRef}
                  controls
                  autoPlay
                  onEnded={() => stepTrack(1)}
                  src={activeTrack.audioDataUrl}
                  className="w-full"
                />
                {activeTrack.source === 'ai' && (
                  <a
                    href={activeTrack.audioDataUrl}
                    download={`star-labs-mix-${activeTrack.id}.wav`}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-400 hover:underline"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download Free WAV
                  </a>
                )}
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center py-6 text-center">
                <Disc3 className="h-9 w-9 text-slate-600 mb-2" />
                <p className="text-sm font-medium text-slate-300">
                  Queue Empty — Drop Audio Files, Paste YouTube Links, or Generate Synth Mix
                </p>
                <p className="mt-1 text-xs text-slate-500 max-w-md">
                  Upload local MP3/WAV files to unlock real-time Bass Booster, 3D Virtualizer, and switchable spectrum visualizers.
                </p>
              </div>
            )}
          </div>
        </div>

        {/* Playlist Queue */}
        <div>
          <h4 className="text-xs font-medium text-slate-400 mb-2">
            Playlist Queue ({tracks.length})
          </h4>
          {tracks.length === 0 ? (
            <p className="text-xs text-slate-500">
              Added user files, YouTube tracks/playlists, open archive MP3s, and synth mixes appear here.
            </p>
          ) : (
            <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
              {tracks.map((trk) => (
                <div
                  key={trk.id}
                  className={`flex items-center justify-between gap-3 rounded-lg border px-3.5 py-2 transition-colors ${
                    trk.id === activeTrack?.id
                      ? 'border-amber-500/50 bg-amber-500/10'
                      : 'border-slate-800 bg-[#07090E] hover:border-slate-700'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setActiveTrackId(trk.id)}
                    className="flex-1 min-w-0 text-left flex items-center gap-2.5"
                  >
                    <Play className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                    <div className="min-w-0">
                      <p className="truncate text-xs font-medium text-slate-100">
                        {trk.title || trk.prompt}
                      </p>
                      <p className="font-mono text-[11px] text-slate-400 mt-0.5">
                        {trk.model}
                      </p>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (trk.audioDataUrl?.startsWith('blob:')) {
                        URL.revokeObjectURL(trk.audioDataUrl);
                      }
                      setTracks((prev) => {
                        const filtered = prev.filter((item) => item.id !== trk.id);
                        if (activeTrackId === trk.id) {
                          setActiveTrackId(filtered[0]?.id ?? null);
                        }
                        return filtered;
                      });
                    }}
                    className="text-slate-500 hover:text-rose-400 shrink-0"
                    aria-label="Remove track"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
