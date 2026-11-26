import React, { useEffect, useRef, useState } from 'react';
import {
  Download,
  Loader2,
  Mic,
  MicOff,
  PhoneOff,
  Play,
  Send,
  Volume2,
} from 'lucide-react';
import { LanguageMode } from '../types';
import { GideonHoloCore } from './GideonHoloCore';

interface LiveVoiceConsoleProps {
  lang: LanguageMode;
  onLangChange: (lang: LanguageMode) => void;
}

interface TranscriptEntry {
  id: string;
  speaker: 'You' | 'Gideon';
  text: string;
  timestamp: number;
}

function pcmToBase64(float32: Float32Array): string {
  const int16 = new Int16Array(float32.length);
  for (let i = 0; i < float32.length; i++) {
    const s = Math.max(-1, Math.min(1, float32[i]));
    int16[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  const bytes = new Uint8Array(int16.buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToFloat32(base64: string): Float32Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const int16 = new Int16Array(bytes.buffer);
  const float32 = new Float32Array(int16.length);
  for (let i = 0; i < int16.length; i++) {
    float32[i] = int16[i] / 0x8000;
  }
  return float32;
}

export const LiveVoiceConsole: React.FC<LiveVoiceConsoleProps> = ({
  lang,
  onLangChange,
}) => {
  const [voiceName, setVoiceName] = useState<'Zephyr' | 'Kore' | 'Puck' | 'Charon' | 'Fenrir'>('Zephyr');
  const [connectionState, setConnectionState] = useState<'idle' | 'connecting' | 'live'>('idle');
  const [muted, setMuted] = useState(false);
  const [transcripts, setTranscripts] = useState<TranscriptEntry[]>([]);
  const [liveTextInput, setLiveTextInput] = useState('');
  const [level, setLevel] = useState(0);
  const [wavePhase, setWavePhase] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // TTS Studio State
  const [ttsText, setTtsText] = useState(
    'ආයුබෝවන්. මම ගිඩියන්, S.T.A.R. Labs Time Vault කෘත්‍රිම බුද්ධිය. සියලුම පද්ධති සූදානම්.'
  );
  const [ttsStyle, setTtsStyle] = useState(
    'Calm, intelligent, articulate Time Vault AI assistant'
  );
  const [ttsVoice, setTtsVoice] = useState<'Kore' | 'Zephyr' | 'Puck' | 'Charon' | 'Fenrir'>('Kore');
  const [ttsDualSpeaker, setTtsDualSpeaker] = useState(false);
  const [ttsSecondText, setTtsSecondText] = useState(
    'Copy that Gideon, bring up the Time Vault diagnostics.'
  );
  const [ttsLoading, setTtsLoading] = useState(false);
  const [ttsAudioUrl, setTtsAudioUrl] = useState<string | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const nextStartTimeRef = useRef<number>(0);
  const activeSourcesRef = useRef<AudioBufferSourceNode[]>([]);
  const mutedRef = useRef(false);

  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  useEffect(() => {
    if (connectionState !== 'live') return;
    const id = window.setInterval(() => {
      setWavePhase((p) => (p + 1) % 360);
    }, 100);
    return () => window.clearInterval(id);
  }, [connectionState]);

  const stopSession = () => {
    try {
      wsRef.current?.close();
    } catch {
      // ignore
    }
    wsRef.current = null;

    activeSourcesRef.current.forEach((src) => {
      try {
        src.stop();
      } catch {
        // ignore
      }
    });
    activeSourcesRef.current = [];
    nextStartTimeRef.current = 0;

    processorRef.current?.disconnect();
    processorRef.current = null;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    inputCtxRef.current?.close().catch(() => {});
    inputCtxRef.current = null;
    outputCtxRef.current?.close().catch(() => {});
    outputCtxRef.current = null;

    setConnectionState('idle');
    setLevel(0);
  };

  useEffect(() => {
    return () => stopSession();
  }, []);

  const appendTranscript = (speaker: 'You' | 'Gideon', chunk: string) => {
    if (!chunk.trim()) return;
    setTranscripts((prev) => {
      const last = prev[prev.length - 1];
      if (last && last.speaker === speaker && Date.now() - last.timestamp < 4000) {
        return [
          ...prev.slice(0, -1),
          { ...last, text: `${last.text}${chunk}`, timestamp: Date.now() },
        ];
      }
      return [
        ...prev,
        {
          id: `${speaker}-${Date.now()}-${Math.random()}`,
          speaker,
          text: chunk,
          timestamp: Date.now(),
        },
      ];
    });
  };

  const startSession = async () => {
    if (connectionState !== 'idle') return;
    setErrorMsg(null);
    setConnectionState('connecting');

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const inputCtx = new AudioContext({ sampleRate: 16000 });
      const outputCtx = new AudioContext({ sampleRate: 24000 });
      inputCtxRef.current = inputCtx;
      outputCtxRef.current = outputCtx;
      nextStartTimeRef.current = outputCtx.currentTime;

      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(
        `${proto}//${window.location.host}/ws/live?lang=${encodeURIComponent(
          lang
        )}&voice=${encodeURIComponent(voiceName)}`
      );
      wsRef.current = ws;

      ws.onopen = () => {
        const source = inputCtx.createMediaStreamSource(stream);
        const processor = inputCtx.createScriptProcessor(4096, 1, 1);
        processorRef.current = processor;

        processor.onaudioprocess = (e) => {
          if (mutedRef.current || ws.readyState !== WebSocket.OPEN) return;
          const samples = e.inputBuffer.getChannelData(0);
          let sum = 0;
          for (let i = 0; i < samples.length; i++) sum += Math.abs(samples[i]);
          setLevel(Math.min(1, (sum / samples.length) * 8));
          ws.send(JSON.stringify({ audio: pcmToBase64(samples) }));
        };

        source.connect(processor);
        processor.connect(inputCtx.destination);
      };

      ws.onmessage = (event) => {
        const msg = JSON.parse(event.data) as {
          ready?: boolean;
          audio?: string;
          inputTranscript?: string;
          outputTranscript?: string;
          interrupted?: boolean;
          error?: string;
        };

        if (msg.ready) {
          setConnectionState('live');
        }
        if (msg.error) {
          setErrorMsg(msg.error);
          stopSession();
          return;
        }
        if (msg.inputTranscript) {
          appendTranscript('You', msg.inputTranscript);
        }
        if (msg.outputTranscript) {
          appendTranscript('Gideon', msg.outputTranscript);
        }
        if (msg.interrupted) {
          activeSourcesRef.current.forEach((s) => {
            try {
              s.stop();
            } catch {
              // ignore
            }
          });
          activeSourcesRef.current = [];
          nextStartTimeRef.current = outputCtx.currentTime;
        }
        if (msg.audio && outputCtxRef.current) {
          const float32 = base64ToFloat32(msg.audio);
          const buffer = outputCtxRef.current.createBuffer(1, float32.length, 24000);
          buffer.getChannelData(0).set(float32);
          const src = outputCtxRef.current.createBufferSource();
          src.buffer = buffer;
          src.connect(outputCtxRef.current.destination);
          const startAt = Math.max(
            outputCtxRef.current.currentTime,
            nextStartTimeRef.current
          );
          src.start(startAt);
          nextStartTimeRef.current = startAt + buffer.duration;
          activeSourcesRef.current.push(src);
          src.onended = () => {
            activeSourcesRef.current = activeSourcesRef.current.filter((s) => s !== src);
          };
        }
      };

      ws.onclose = () => {
        stopSession();
      };

      ws.onerror = () => {
        setErrorMsg('Live voice WebSocket connection failed.');
        stopSession();
      };
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Microphone permission denied.'
      );
      stopSession();
    }
  };

  const sendLiveText = (e: React.FormEvent) => {
    e.preventDefault();
    if (!liveTextInput.trim() || wsRef.current?.readyState !== WebSocket.OPEN) return;
    wsRef.current.send(JSON.stringify({ text: liveTextInput.trim() }));
    appendTranscript('You', liveTextInput.trim());
    setLiveTextInput('');
  };

  const synthesizeTTS = async () => {
    if (!ttsText.trim() || ttsLoading) return;
    setTtsLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/gemini/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: ttsText,
          style: ttsStyle,
          voiceName: ttsVoice,
          model: ttsDualSpeaker
            ? 'gemini-3.8-flash-tts'
            : 'gemini-3.8-flash-lite-tts',
          dualSpeaker: ttsDualSpeaker,
          secondSpeakerText: ttsSecondText,
          secondVoiceName: 'Puck',
        }),
      });
      const data = (await res.json()) as {
        audioDataUrl?: string;
        fallback?: string;
        error?: string;
      };
      if (data.audioDataUrl) {
        setTtsAudioUrl(data.audioDataUrl);
      } else if (data.fallback === 'browser-tts' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(ttsText);
        utter.lang = /[\u0D80-\u0DFF]/.test(ttsText) ? 'si-LK' : 'en-US';
        window.speechSynthesis.speak(utter);
      } else {
        throw new Error(data.error || 'TTS generation failed');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to generate speech.');
    } finally {
      setTtsLoading(false);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-stretch">
      {/* Live Voice Conversation Console */}
      <section className="lg:col-span-7 rounded-xl border border-slate-800 bg-[#0B0E17] p-6 flex flex-col justify-between gap-6">
        <div>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-xl font-semibold text-slate-100">
                Live Voice Conversation
              </h2>
              <p className="mt-1 text-sm text-slate-400">
                Real-time bidirectional English & සිංහල voice link via Gemini Live.
              </p>
            </div>
            <div className="flex items-center gap-2 text-xs font-mono">
              {connectionState === 'live' ? (
                <span className="inline-flex items-center gap-2 text-emerald-400">
                  <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
                  Live Audio Active
                </span>
              ) : connectionState === 'connecting' ? (
                <span className="text-amber-400">Connecting...</span>
              ) : (
                <span className="text-slate-400">Standby</span>
              )}
            </div>
          </div>

          <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1.5">
                Spoken Language
              </label>
              <div className="grid grid-cols-3 gap-1 rounded-lg border border-slate-800 bg-[#07090E] p-1">
                {(
                  [
                    { id: 'bilingual', label: 'EN / සිංහල' },
                    { id: 'si', label: 'සිංහල' },
                    { id: 'en', label: 'English' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={connectionState !== 'idle'}
                    onClick={() => onLangChange(opt.id)}
                    className={`rounded-md px-2 py-1.5 text-xs font-medium transition-colors disabled:opacity-60 ${
                      lang === opt.id
                        ? 'bg-amber-500 text-slate-950'
                        : 'text-slate-400 hover:text-slate-100'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label
                htmlFor="live-voice-persona"
                className="block text-xs font-medium text-slate-400 mb-1.5"
              >
                Voice Persona
              </label>
              <select
                id="live-voice-persona"
                disabled={connectionState !== 'idle'}
                value={voiceName}
                onChange={(e) =>
                  setVoiceName(
                    e.target.value as 'Zephyr' | 'Kore' | 'Puck' | 'Charon' | 'Fenrir'
                  )
                }
                className="w-full rounded-lg border border-slate-800 bg-[#07090E] px-3 py-2 text-sm text-slate-100 disabled:opacity-60 focus:border-amber-500 focus:outline-none"
              >
                <option value="Zephyr">Zephyr — Calm Precision</option>
                <option value="Kore">Kore — Clear Executive</option>
                <option value="Charon">Charon — Deep Analytical</option>
                <option value="Puck">Puck — Bright Responsive</option>
                <option value="Fenrir">Fenrir — Resonant Studio</option>
              </select>
            </div>
          </div>

          {/* Live Animated Gideon Core & Acoustic Waveform */}
          <div className="mt-6 rounded-xl border border-slate-800 bg-[#07090E] p-5">
            <div className="mb-3 rounded-lg overflow-hidden border border-slate-800/70">
              <GideonHoloCore
                state={
                  connectionState === 'live'
                    ? 'live'
                    : connectionState === 'connecting'
                    ? 'thinking'
                    : 'idle'
                }
                audioLevel={level}
              />
            </div>

            <div className="flex h-16 items-center justify-center gap-1.5">
              {Array.from({ length: 28 }).map((_, i) => {
                const wave =
                  connectionState === 'live'
                    ? Math.max(
                        12,
                        Math.round(
                          14 +
                            level *
                              64 *
                              Math.abs(Math.sin((i + 1) * 0.55 + wavePhase * 0.35))
                        )
                      )
                    : 10;
                return (
                  <div
                    key={i}
                    style={{ height: `${wave}%` }}
                    className={`w-1.5 rounded-full transition-all duration-100 ${
                      connectionState === 'live' ? 'bg-red-500' : 'bg-slate-800'
                    }`}
                  />
                );
              })}
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
              {connectionState === 'idle' ? (
                <button
                  type="button"
                  onClick={startSession}
                  className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-red-500 transition-colors"
                >
                  <Mic className="h-4 w-4" />
                  Start Voice Session
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => setMuted((m) => !m)}
                    className={`inline-flex items-center gap-2 rounded-lg border px-4 py-2.5 text-sm font-medium transition-colors ${
                      muted
                        ? 'border-amber-500/50 bg-amber-500/15 text-amber-300'
                        : 'border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800'
                    }`}
                  >
                    {muted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                    {muted ? 'Unmute Mic' : 'Mute Mic'}
                  </button>
                  <button
                    type="button"
                    onClick={stopSession}
                    className="inline-flex items-center gap-2 rounded-lg bg-rose-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-rose-500 transition-colors"
                  >
                    <PhoneOff className="h-4 w-4" />
                    End Session
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Live Transcripts */}
          <div className="mt-5 h-56 overflow-y-auto rounded-xl border border-slate-800 bg-[#07090E] p-4 space-y-3">
            {transcripts.length === 0 ? (
              <p className="text-sm text-slate-500">
                Start a voice session and speak in English or සිංහල. Live transcriptions appear here automatically.
              </p>
            ) : (
              transcripts.map((t) => (
                <div key={t.id} className="text-sm leading-relaxed">
                  <span
                    className={`font-medium mr-2 ${
                      t.speaker === 'Gideon' ? 'text-amber-400' : 'text-cyan-400'
                    }`}
                  >
                    {t.speaker}:
                  </span>
                  <span className="text-slate-200">{t.text}</span>
                </div>
              ))
            )}
          </div>
        </div>

        {connectionState === 'live' && (
          <form onSubmit={sendLiveText} className="flex items-center gap-2">
            <input
              type="text"
              value={liveTextInput}
              onChange={(e) => setLiveTextInput(e.target.value)}
              placeholder="Inject text context into active voice call..."
              className="h-10 flex-1 rounded-lg border border-slate-800 bg-[#07090E] px-3.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-amber-500 focus:outline-none"
            />
            <button
              type="submit"
              className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-slate-800 px-4 text-xs font-medium text-slate-100 hover:bg-slate-700"
            >
              <Send className="h-3.5 w-3.5" />
              Send
            </button>
          </form>
        )}

        {errorMsg && (
          <div className="rounded-lg border border-rose-500/40 bg-rose-950/30 px-3.5 py-2 text-xs text-rose-200">
            {errorMsg}
          </div>
        )}
      </section>

      {/* Right Column: Sinhala & English Text-to-Speech Studio */}
      <section className="lg:col-span-5 rounded-xl border border-slate-800 bg-[#0B0E17] p-6 flex flex-col justify-between gap-5">
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-xl font-semibold text-slate-100">
                Speech Synthesis Studio
              </h2>
              <p className="mt-1 text-sm text-slate-400">
                Generate studio WAV voiceovers in සිංහල or English.
              </p>
            </div>
            <Volume2 className="h-5 w-5 text-amber-400" />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1.5">
                Voice Model
              </label>
              <select
                value={ttsVoice}
                onChange={(e) =>
                  setTtsVoice(
                    e.target.value as 'Kore' | 'Zephyr' | 'Puck' | 'Charon' | 'Fenrir'
                  )
                }
                className="w-full rounded-lg border border-slate-800 bg-[#07090E] px-3 py-2 text-sm text-slate-100 focus:border-amber-500 focus:outline-none"
              >
                <option value="Kore">Kore</option>
                <option value="Zephyr">Zephyr</option>
                <option value="Puck">Puck</option>
                <option value="Charon">Charon</option>
                <option value="Fenrir">Fenrir</option>
              </select>
            </div>

            <div className="flex flex-col justify-end">
              <button
                type="button"
                onClick={() => setTtsDualSpeaker((v) => !v)}
                className={`h-[38px] rounded-lg border px-3 text-xs font-medium transition-colors ${
                  ttsDualSpeaker
                    ? 'border-amber-500 bg-amber-500/15 text-amber-300'
                    : 'border-slate-800 bg-[#07090E] text-slate-300 hover:border-slate-700'
                }`}
              >
                {ttsDualSpeaker ? 'Dual-Speaker Dialogue' : 'Single Speaker'}
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1.5">
              Voice Direction
            </label>
            <input
              type="text"
              value={ttsStyle}
              onChange={(e) => setTtsStyle(e.target.value)}
              className="w-full rounded-lg border border-slate-800 bg-[#07090E] px-3 py-2 text-sm text-slate-100 focus:border-amber-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1.5">
              Script (English or සිංහල)
            </label>
            <textarea
              rows={4}
              value={ttsText}
              onChange={(e) => setTtsText(e.target.value)}
              className="w-full rounded-lg border border-slate-800 bg-[#07090E] p-3 text-sm leading-relaxed text-slate-100 focus:border-amber-500 focus:outline-none"
            />
          </div>

          {ttsDualSpeaker && (
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1.5">
                Co-Speaker Reply (Puck)
              </label>
              <textarea
                rows={2}
                value={ttsSecondText}
                onChange={(e) => setTtsSecondText(e.target.value)}
                className="w-full rounded-lg border border-slate-800 bg-[#07090E] p-3 text-sm leading-relaxed text-slate-100 focus:border-amber-500 focus:outline-none"
              />
            </div>
          )}

          <button
            type="button"
            onClick={synthesizeTTS}
            disabled={ttsLoading || !ttsText.trim()}
            className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-red-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-red-500 disabled:opacity-50 transition-colors"
          >
            {ttsLoading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Play className="h-4 w-4" />
            )}
            <span>Generate Speech Audio</span>
          </button>
        </div>

        {ttsAudioUrl && (
          <div className="rounded-xl border border-blue-500/30 bg-[#04060D] p-4 space-y-3">
            <audio controls src={ttsAudioUrl} className="w-full" />
            <a
              href={ttsAudioUrl}
              download="gideon-speech.wav"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-sky-400 hover:underline"
            >
              <Download className="h-3.5 w-3.5" />
              Download WAV Audio
            </a>
          </div>
        )}
      </section>
    </div>
  );
};
