import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  Activity,
  Battery,
  BatteryCharging,
  Brain,
  Cpu,
  Database,
  ExternalLink,
  FileText,
  Leaf,
  Loader2,
  Lock,
  LogIn,
  LogOut,
  MapPin,
  Maximize2,
  Mic,
  Minimize2,
  Moon,
  Paperclip,
  Plus,
  Send,
  Settings,
  Shield,
  ShieldCheck,
  Square,
  Target,
  Terminal,
  Trash2,
  Users,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import { getGideonCopy } from '../lib/i18n';
import {
  ChatAttachment,
  ChatMessage,
  GideonModel,
  LanguageMode,
  MemoryFact,
  PairedDevice,
  PowerMode,
} from '../types';
import { GLOBE_CITIES, GlobeCityPin, HoloGlobeCanvas } from './HoloGlobeCanvas';

export type CommandCenterTargetTab =
  | 'command'
  | 'vault'
  | 'voice'
  | 'music'
  | 'planner'
  | 'security'
  | 'devices'
  | 'workspace';

interface GideonSuperCommandCenterProps {
  operatorName: string;
  userEmail?: string | null;
  userPhotoUrl?: string | null;
  isSignedIn: boolean;
  isSigningIn: boolean;
  onSignIn: () => void;
  onSignOut: () => void;
  lang: LanguageMode;
  onLangChange: (lang: LanguageMode) => void;
  model: GideonModel;
  powerMode: PowerMode;
  onPowerModeChange: (mode: PowerMode) => void;
  isEcoActive: boolean;
  localBatteryPct: number | null;
  localCharging: boolean | null;
  dimmerActive: boolean;
  wakeLockActive: boolean;
  onToggleLocalDimmer: () => void;
  onToggleLocalWakeLock: () => void;
  memoryScope: string;
  memoryFacts: MemoryFact[];
  memorySyncedAt: number | null;
  onAddMemoryFact: (fact: string, category?: MemoryFact['category']) => void;
  onDeleteMemoryFact: (id: string) => void;
  onClearAllMemory: () => void;
  messages: ChatMessage[];
  onMessagesChange: React.Dispatch<React.SetStateAction<ChatMessage[]>>;
  workspaceContext: string;
  devices: PairedDevice[];
  meshConnected: boolean;
  timerRunning: boolean;
  timerSecondsLeft: number;
  timerLabel: string;
  onExecuteDeviceCommand: (target: string, action: string, payload?: string) => void;
  onAddStudyTodo: (title: string, subject?: string, timeSlot?: string) => void;
  onStartStudyTimer: (minutes: number, label?: string) => void;
  onRunBriefing: () => void;
  onNavigateTab: (tab: CommandCenterTargetTab) => void;
  onOpenCommandPalette: () => void;
  canLockVault?: boolean;
  onLockVaultNow?: () => void;
  hudFullscreen: boolean;
  onToggleHudFullscreen: () => void;
}

interface CityWeatherSnapshot {
  location: string;
  tempC: number | null;
  condition: string;
  humidity: number | null;
  windKmh: number | null;
}

const WAVEFORM_HEIGHTS = [
  18, 32, 24, 48, 72, 42, 86, 64, 96, 54, 78, 38, 92, 66, 44, 80, 52, 34, 62, 28,
  46, 22, 36, 18,
];

const TELEMETRY_BARS = [24, 34, 45, 58, 72, 84, 94];

function formatTimerClock(secs: number): string {
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const GideonSuperCommandCenter: React.FC<GideonSuperCommandCenterProps> = ({
  operatorName,
  userEmail,
  userPhotoUrl,
  isSignedIn,
  isSigningIn,
  onSignIn,
  onSignOut,
  lang,
  onLangChange,
  model,
  powerMode,
  onPowerModeChange,
  isEcoActive,
  localBatteryPct,
  localCharging,
  dimmerActive,
  wakeLockActive,
  onToggleLocalDimmer,
  onToggleLocalWakeLock,
  memoryScope,
  memoryFacts,
  memorySyncedAt,
  onAddMemoryFact,
  onDeleteMemoryFact,
  onClearAllMemory,
  messages,
  onMessagesChange,
  workspaceContext,
  devices,
  meshConnected,
  timerRunning,
  timerSecondsLeft,
  timerLabel,
  onExecuteDeviceCommand,
  onAddStudyTodo,
  onStartStudyTimer,
  onRunBriefing,
  onNavigateTab,
  onOpenCommandPalette,
  canLockVault = false,
  onLockVaultNow,
  hudFullscreen,
  onToggleHudFullscreen,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const copy = getGideonCopy(lang);

  const [input, setInput] = useState('');
  const [attachment, setAttachment] = useState<ChatAttachment | null>(null);
  const [isStreaming, setIsStreaming] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [autoSpeak, setAutoSpeak] = useState(false);
  const [showTranscript, setShowTranscript] = useState(false);
  const [showMemoryBank, setShowMemoryBank] = useState(false);
  const [newFactText, setNewFactText] = useState('');
  const [newFactCategory, setNewFactCategory] =
    useState<MemoryFact['category']>('personal');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [activeModuleId, setActiveModuleId] = useState<string>('tactical');
  const [activeCity, setActiveCity] = useState<GlobeCityPin>(GLOBE_CITIES[0]);
  const [cityWeather, setCityWeather] = useState<CityWeatherSnapshot | null>(null);
  const [weatherLoading, setWeatherLoading] = useState(false);
  const [radarPingLabel, setRadarPingLabel] = useState<string | null>(null);
  const [pulsePhase, setPulsePhase] = useState(0);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const activeAudioRef = useRef<HTMLAudioElement | null>(null);
  const transcriptEndRef = useRef<HTMLDivElement | null>(null);

  const latestAssistantMsg = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].role === 'model' && messages[i].text.trim()) {
        return messages[i];
      }
    }
    return null;
  }, [messages]);

  // Fetch initial Colombo weather for the Holo-Globe telemetry card
  const loadCityWeather = async (city: GlobeCityPin) => {
    setActiveCity(city);
    setWeatherLoading(true);
    try {
      const res = await fetch(
        `/api/free/weather?city=${encodeURIComponent(city.name)}`
      );
      if (res.ok) {
        const data = (await res.json()) as CityWeatherSnapshot;
        setCityWeather(data);
      }
    } catch {
      // silent fallback
    } finally {
      setWeatherLoading(false);
    }
  };

  useEffect(() => {
    void loadCityWeather(GLOBE_CITIES[0]);
  }, []);

  useEffect(() => {
    if (showTranscript) {
      transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, showTranscript]);

  // Live animation pulse clock (throttled when Power-Friendly Eco AI is active)
  useEffect(() => {
    if (prefersReducedMotion) return;
    if (isEcoActive && !isStreaming && !isSpeaking && !isRecording) return;
    const intervalMs = isStreaming || isSpeaking || isRecording ? 115 : 340;
    const id = window.setInterval(() => {
      setPulsePhase((p) => (p + 1) % 360);
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [isStreaming, isSpeaking, isRecording, isEcoActive, prefersReducedMotion]);

  const speakText = async (text: string) => {
    const clean = text.trim();
    if (!clean) return;
    activeAudioRef.current?.pause();
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();

    setIsSpeaking(true);
    try {
      const res = await fetch('/api/gemini/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: clean.slice(0, 1500),
          voiceName: 'Kore',
          model: 'gemini-3.8-flash-lite-tts',
          style:
            lang === 'si'
              ? 'Calm, intelligent Sinhala J.A.R.V.I.S. AI assistant'
              : 'Calm, authoritative tactical AI assistant',
        }),
      });
      const data = (await res.json()) as { audioDataUrl?: string };
      if (!res.ok || !data.audioDataUrl) throw new Error('TTS fallback');
      const audio = new Audio(data.audioDataUrl);
      activeAudioRef.current = audio;
      audio.onended = () => setIsSpeaking(false);
      audio.onerror = () => setIsSpeaking(false);
      await audio.play();
    } catch {
      if ('speechSynthesis' in window) {
        const utter = new SpeechSynthesisUtterance(clean.slice(0, 1000));
        utter.lang = /[\u0D80-\u0DFF]/.test(clean) ? 'si-LK' : 'en-US';
        utter.onend = () => setIsSpeaking(false);
        utter.onerror = () => setIsSpeaking(false);
        window.speechSynthesis.speak(utter);
      } else {
        setIsSpeaking(false);
      }
    }
  };

  const stopSpeech = () => {
    activeAudioRef.current?.pause();
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    setIsSpeaking(false);
  };

  const handleFileAttach = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    const isTextLike =
      file.type.startsWith('text/') ||
      /\.(ts|tsx|js|jsx|py|java|cpp|c|cs|json|md|csv|html|css|xml|yaml|yml|txt|log)$/i.test(
        file.name
      );

    const reader = new FileReader();
    if (isTextLike) {
      reader.onload = () => {
        setAttachment({
          name: file.name,
          mimeType: file.type || 'text/plain',
          textContent: String(reader.result || ''),
        });
      };
      reader.readAsText(file);
    } else {
      reader.onload = () => {
        const res = String(reader.result || '');
        const comma = res.indexOf(',');
        if (comma !== -1) {
          setAttachment({
            name: file.name,
            mimeType: file.type || 'application/octet-stream',
            base64Data: res.slice(comma + 1),
          });
        }
      };
      reader.readAsDataURL(file);
    }
    e.target.value = '';
  };

  const sendCommand = async (promptText?: string) => {
    const text = (promptText ?? input).trim();
    if ((!text && !attachment) || isStreaming) return;

    const finalPrompt =
      text || `Analyze attached file "${attachment?.name}" in full detail.`;
    setErrorMsg(null);
    setShowTranscript(true);

    const currentAttachment = attachment;
    if (!promptText) {
      setInput('');
      setAttachment(null);
    }

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: finalPrompt,
      timestamp: Date.now(),
      persona: 'jarvis',
      attachmentName: currentAttachment?.name,
    };

    const assistantId = `a-${Date.now() + 1}`;
    const placeholderMsg: ChatMessage = {
      id: assistantId,
      role: 'model',
      text: '',
      timestamp: Date.now(),
      model,
      persona: 'jarvis',
    };

    const nextHistory = [...messages, userMsg];
    onMessagesChange([...nextHistory, placeholderMsg]);
    setIsStreaming(true);

    let finalReplyText = '';

    try {
      const devicesSummary = devices
        .map((d) => `${d.deviceName} (${d.deviceType}, screen ${d.screen})`)
        .join('; ');

      const res = await fetch('/api/gemini/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: nextHistory.map((m) => ({ role: m.role, text: m.text })),
          model: isEcoActive ? 'gemini-3.1-flash-lite' : model,
          lang,
          persona: 'jarvis',
          useSearch: !isEcoActive,
          workspaceContext,
          connectedDevicesSummary: devicesSummary,
          memoryScope,
          operatorName,
          powerMode: isEcoActive ? 'eco' : powerMode,
          attachment: currentAttachment || undefined,
        }),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || `Request failed (${res.status})`);
      }

      const reader = res.body?.getReader();
      if (!reader) throw new Error('Streaming response unavailable.');

      const decoder = new TextDecoder();
      let buffer = '';
      let accumulatedText = '';
      let collectedLinks: Array<{ title: string; uri: string }> = [];
      const executedActions: Array<{ target: string; action: string; payload?: string }> = [];

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n\n');
        buffer = lines.pop() || '';

        for (const block of lines) {
          const line = block.trim();
          if (!line.startsWith('data:')) continue;
          const jsonStr = line.slice(5).trim();
          if (!jsonStr) continue;
          const evt = JSON.parse(jsonStr) as {
            type: string;
            text?: string;
            name?: string;
            args?: {
              target?: string;
              action?: string;
              payload?: string;
              title?: string;
              subject?: string;
              timeSlot?: string;
              minutes?: number;
              label?: string;
              fact?: string;
              category?: MemoryFact['category'];
            };
            links?: Array<{ title: string; uri: string }>;
            error?: string;
          };

          if (evt.type === 'text' && evt.text) {
            accumulatedText += evt.text;
          } else if (evt.type === 'functionCall' && evt.name === 'dispatchDeviceCommand') {
            const target = evt.args?.target || 'all';
            const action = evt.args?.action || 'ping';
            const payload = evt.args?.payload || '';
            onExecuteDeviceCommand(target, action, payload);
            executedActions.push({ target, action, payload });
            if (!accumulatedText.trim()) {
              accumulatedText =
                lang === 'si'
                  ? `විධානය ක්‍රියාත්මක කරන ලදී: ${action} (${target}).`
                  : `Executed device command: ${action} on ${target}.`;
            }
          } else if (evt.type === 'functionCall' && evt.name === 'rememberUserFact') {
            const fact = evt.args?.fact || '';
            if (fact.trim()) {
              onAddMemoryFact(fact.trim(), evt.args?.category || 'personal');
              executedActions.push({
                target: 'Memory Bank',
                action: 'rememberUserFact',
                payload: fact.trim(),
              });
            }
            if (!accumulatedText.trim() && fact.trim()) {
              accumulatedText =
                lang === 'si'
                  ? `මතකයට සුරකින ලදී: "${fact.trim()}"`
                  : `Saved to persistent memory: "${fact.trim()}".`;
            }
          } else if (evt.type === 'functionCall' && evt.name === 'addStudyTodo') {
            const title = evt.args?.title || 'Study Task';
            onAddStudyTodo(title, evt.args?.subject, evt.args?.timeSlot);
            executedActions.push({
              target: 'Study Planner',
              action: 'addStudyTodo',
              payload: title,
            });
            if (!accumulatedText.trim()) {
              accumulatedText =
                lang === 'si'
                  ? `අධ්‍යයන සැලැස්මට එක් කරන ලදී: ${title}`
                  : `Added "${title}" to your Day Plan.`;
            }
          } else if (evt.type === 'functionCall' && evt.name === 'startStudyTimer') {
            const mins = Number(evt.args?.minutes) || 25;
            const lbl = evt.args?.label || `${mins}m Focus`;
            onStartStudyTimer(mins, lbl);
            executedActions.push({
              target: 'Exam Timer',
              action: 'startStudyTimer',
              payload: `${mins}m`,
            });
            if (!accumulatedText.trim()) {
              accumulatedText =
                lang === 'si'
                  ? `මිනිත්තු ${mins} ක කාල ගණකය ආරම්භ කරන ලදී.`
                  : `Started the ${mins}-minute Focus Timer (${lbl}).`;
            }
          } else if (evt.type === 'grounding' && evt.links) {
            collectedLinks = evt.links;
          } else if (evt.type === 'error' && evt.error) {
            throw new Error(evt.error);
          }

          finalReplyText = accumulatedText;
          onMessagesChange((prev) =>
            prev.map((m) =>
              m.id === assistantId
                ? {
                    ...m,
                    text: accumulatedText,
                    groundingLinks: collectedLinks.length ? collectedLinks : m.groundingLinks,
                    executedActions: executedActions.length
                      ? executedActions
                      : m.executedActions,
                  }
                : m
            )
          );
        }
      }

      if (autoSpeak && finalReplyText.trim()) {
        void speakText(finalReplyText);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to reach Gideon core.';
      setErrorMsg(msg);
      onMessagesChange((prev) =>
        prev.map((m) =>
          m.id === assistantId && !m.text
            ? { ...m, text: `Command could not be completed: ${msg}` }
            : m
        )
      );
    } finally {
      setIsStreaming(false);
    }
  };

  const toggleVoiceDictation = async () => {
    if (isRecording) {
      mediaRecorderRef.current?.stop();
      setIsRecording(false);
      return;
    }

    try {
      setErrorMsg(null);
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/webm'
        : 'audio/mp4';
      const recorder = new MediaRecorder(stream, { mimeType });
      audioChunksRef.current = [];

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) audioChunksRef.current.push(e.data);
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(audioChunksRef.current, { type: mimeType });
        if (blob.size < 256) return;

        setIsTranscribing(true);
        try {
          const arrayBuf = await blob.arrayBuffer();
          const bytes = new Uint8Array(arrayBuf);
          let binary = '';
          for (let i = 0; i < bytes.length; i++) {
            binary += String.fromCharCode(bytes[i]);
          }
          const audioBase64 = btoa(binary);

          const res = await fetch('/api/gemini/transcribe', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ audioBase64, mimeType, lang }),
          });
          const data = (await res.json()) as { text?: string; error?: string };
          if (!res.ok) throw new Error(data.error || 'Voice transcription failed');
          if (data.text) {
            setInput(data.text);
            void sendCommand(data.text);
          }
        } catch (err) {
          setErrorMsg(
            err instanceof Error ? err.message : 'Voice transcription failed.'
          );
        } finally {
          setIsTranscribing(false);
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
    } catch {
      setErrorMsg('Microphone permission is required for voice commands.');
    }
  };

  const handleRadarPing = () => {
    onExecuteDeviceCommand('all', 'ping', 'Gideon Tactical Radar Sweep');
    setRadarPingLabel(
      devices.length > 0
        ? `Sweep sent · ${devices.length} node${devices.length === 1 ? '' : 's'}`
        : 'Local sector scanned'
    );
    window.setTimeout(() => setRadarPingLabel(null), 3200);
  };

  const leftModules = [
    {
      id: 'system',
      label: copy.hud.modules.system,
      icon: Settings,
      accent: 'text-sky-400',
      onClick: () => {
        setActiveModuleId('system');
        onNavigateTab('devices');
      },
    },
    {
      id: 'tactical',
      label: copy.hud.modules.tactical,
      icon: Target,
      accent: 'text-red-400',
      onClick: () => {
        setActiveModuleId('tactical');
        setShowTranscript(true);
      },
    },
    {
      id: 'database',
      label: copy.hud.modules.database,
      icon: Database,
      accent: 'text-sky-400',
      onClick: () => {
        setActiveModuleId('database');
        onNavigateTab('workspace');
      },
    },
    {
      id: 'map',
      label: copy.hud.modules.map,
      icon: MapPin,
      accent: 'text-red-400',
      onClick: () => {
        setActiveModuleId('map');
        const nextIdx =
          (GLOBE_CITIES.findIndex((c) => c.id === activeCity.id) + 1) %
          GLOBE_CITIES.length;
        void loadCityWeather(GLOBE_CITIES[nextIdx]);
      },
    },
    {
      id: 'combat',
      label: copy.hud.modules.combat,
      icon: Shield,
      accent: 'text-red-400',
      onClick: () => {
        setActiveModuleId('combat');
        onNavigateTab('planner');
      },
    },
    {
      id: 'security',
      label: copy.hud.modules.security,
      icon: ShieldCheck,
      accent: 'text-sky-400',
      onClick: () => {
        setActiveModuleId('security');
        onNavigateTab('security');
      },
    },
    {
      id: 'team',
      label: copy.hud.modules.team,
      icon: Users,
      accent: 'text-red-400',
      onClick: () => {
        setActiveModuleId('team');
        onExecuteDeviceCommand('all', 'ping', 'Team Coordination Check-In');
        onNavigateTab('devices');
      },
    },
    {
      id: 'power',
      label: copy.hud.modules.power,
      icon: Zap,
      accent: 'text-red-400',
      onClick: () => {
        setActiveModuleId('power');
        onNavigateTab('music');
      },
    },
  ];

  const isCoreFast = isStreaming || isSpeaking || isRecording;

  return (
    <div
      className={`relative overflow-hidden border border-blue-500/30 bg-[#04060D] text-slate-100 shadow-[0_0_50px_rgba(37,99,235,0.12)] ${
        hudFullscreen
          ? 'fixed inset-0 z-40 flex flex-col justify-between overflow-y-auto p-3 sm:p-5'
          : 'rounded-xl p-3 sm:p-5'
      }`}
    >
      {/* Atmospheric Neural Storm & Reference Backdrop */}
      <img
        src="/assets/aistudio/Gideon_Super_AI_Command_Center_a5439795.png"
        alt=""
        aria-hidden="true"
        referrerPolicy="no-referrer"
        className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-20 mix-blend-screen"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          backgroundImage:
            'radial-gradient(circle at 50% 44%, rgba(239,68,68,0.16) 0%, rgba(37,99,235,0.16) 36%, rgba(4,6,13,0.92) 76%)',
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-15"
        style={{
          backgroundImage:
            'linear-gradient(to right, rgba(59,130,246,0.14) 1px, transparent 1px), linear-gradient(to bottom, rgba(239,68,68,0.1) 1px, transparent 1px)',
          backgroundSize: '42px 42px',
        }}
      />
      {/* Red & Electric Blue Lightning Arcs */}
      <svg
        aria-hidden="true"
        viewBox="0 0 1200 720"
        className="pointer-events-none absolute inset-0 h-full w-full opacity-35"
        preserveAspectRatio="none"
      >
        <motion.path
          d="M 560 0 L 588 85 L 566 112 L 602 215 L 580 245 L 615 335"
          fill="none"
          stroke="#EF4444"
          strokeWidth="2.2"
          strokeLinecap="round"
          animate={
            prefersReducedMotion
              ? undefined
              : { opacity: isCoreFast ? [0.35, 0.95, 0.4] : [0.18, 0.45, 0.18] }
          }
          transition={{ repeat: Infinity, duration: isCoreFast ? 0.9 : 3.2 }}
        />
        <motion.path
          d="M 740 0 L 708 92 L 728 118 L 692 225"
          fill="none"
          stroke="#3B82F6"
          strokeWidth="1.8"
          strokeLinecap="round"
          animate={
            prefersReducedMotion
              ? undefined
              : { opacity: isCoreFast ? [0.25, 0.85, 0.25] : [0.14, 0.36, 0.14] }
          }
          transition={{ repeat: Infinity, duration: isCoreFast ? 1.1 : 3.8, delay: 0.4 }}
        />
        <motion.path
          d="M 380 440 L 425 468 L 408 492 L 458 532"
          fill="none"
          stroke="#38BDF8"
          strokeWidth="1.5"
          strokeLinecap="round"
          animate={
            prefersReducedMotion
              ? undefined
              : { opacity: [0.12, 0.42, 0.12] }
          }
          transition={{ repeat: Infinity, duration: 4.1, delay: 0.8 }}
        />
      </svg>

      {/* TOP HUD BAR */}
      <div className="relative z-10 flex flex-wrap items-center justify-between gap-3 border-b border-blue-500/30 pb-3">
        {/* Top-Left Brand Emblem */}
        <div className="flex items-center gap-3">
          <div className="relative flex h-11 w-11 items-center justify-center">
            <svg viewBox="0 0 64 64" className="h-11 w-11 drop-shadow-[0_0_12px_rgba(239,68,68,0.85)]">
              <defs>
                <linearGradient id="gideonEmblemRed" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="#FCA5A5" />
                  <stop offset="50%" stopColor="#EF4444" />
                  <stop offset="100%" stopColor="#991B1B" />
                </linearGradient>
              </defs>
              <polygon
                points="8,14 26,22 20,28 6,18"
                fill="url(#gideonEmblemRed)"
                opacity="0.9"
              />
              <polygon
                points="56,14 38,22 44,28 58,18"
                fill="#38BDF8"
                opacity="0.75"
              />
              <path
                d="M46 18 L24 18 L14 32 L24 48 L44 48 L50 34 L34 34 L34 40 L41 40 L39 42 L27 42 L21 32 L27 24 L43 24 Z"
                fill="url(#gideonEmblemRed)"
              />
            </svg>
          </div>
          <div>
            <div className="font-display text-xl sm:text-2xl font-bold tracking-[0.14em] text-transparent bg-clip-text bg-gradient-to-r from-white via-slate-200 to-sky-300">
              GIDEON SUPER
            </div>
            <div className="font-mono text-[10px] tracking-[0.18em] text-slate-400">
              {copy.hud.subtitle}
            </div>
          </div>
        </div>

        {/* Top-Right Signed-In Operator, Eco AI, Memory, Language & Status */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Signed-in Operator Account Control */}
          {isSignedIn ? (
            <div className="inline-flex h-10 items-center gap-2 border border-blue-500/40 bg-[#070B18]/95 px-2.5">
              {userPhotoUrl ? (
                <img
                  src={userPhotoUrl}
                  alt={operatorName}
                  referrerPolicy="no-referrer"
                  className="h-6 w-6 rounded-full border border-red-400/70 object-cover"
                />
              ) : (
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-red-600 font-mono text-[10px] font-bold text-white">
                  {operatorName.slice(0, 1).toUpperCase()}
                </span>
              )}
              <div className="hidden sm:block text-left leading-tight">
                <div className="text-[11px] font-semibold text-slate-100 max-w-[110px] truncate">
                  {operatorName}
                </div>
                {userEmail && (
                  <div className="font-mono text-[9px] text-sky-300/80 max-w-[110px] truncate">
                    {userEmail}
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={onSignOut}
                title="Sign Out"
                className="text-slate-400 hover:text-red-400 transition-colors"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={onSignIn}
              disabled={isSigningIn}
              className="inline-flex h-10 items-center gap-1.5 border border-red-500/60 bg-red-600/20 px-3 font-mono text-xs font-semibold text-red-200 hover:bg-red-600/35 disabled:opacity-60 transition-colors whitespace-nowrap"
            >
              {isSigningIn ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <LogIn className="h-3.5 w-3.5" />
              )}
              <span>{lang === 'si' ? 'පිවිසෙන්න' : 'Sign In'}</span>
            </button>
          )}

          {/* Power-Friendly Eco AI Mode Cycle */}
          <button
            type="button"
            onClick={() =>
              onPowerModeChange(
                powerMode === 'auto'
                  ? 'eco'
                  : powerMode === 'eco'
                  ? 'performance'
                  : 'auto'
              )
            }
            title="Power-Friendly AI Mode (Auto / Eco Battery / Full Power)"
            className={`inline-flex h-10 items-center gap-1.5 border px-2.5 font-mono text-[11px] transition-colors whitespace-nowrap ${
              isEcoActive
                ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-300'
                : 'border-blue-500/40 bg-[#070B18] text-sky-300 hover:border-sky-400'
            }`}
          >
            <Leaf className="h-3.5 w-3.5" />
            <span>
              {powerMode === 'eco'
                ? 'Eco AI'
                : powerMode === 'performance'
                ? 'Boost'
                : isEcoActive
                ? 'Auto (Eco)'
                : 'Auto Power'}
            </span>
            {localBatteryPct !== null && (
              <span className="text-[10px] opacity-85 tabular-nums">
                {localCharging ? '⚡' : ''}
                {localBatteryPct}%
              </span>
            )}
          </button>

          {/* Frontend + Backend Memory Bank Trigger */}
          <button
            type="button"
            onClick={() => setShowMemoryBank((v) => !v)}
            title="Open Frontend & Backend Memory Bank"
            className={`inline-flex h-10 items-center gap-1.5 border px-2.5 font-mono text-[11px] transition-colors whitespace-nowrap ${
              showMemoryBank
                ? 'border-red-400 bg-red-500/20 text-red-200'
                : 'border-blue-500/40 bg-[#070B18] text-slate-200 hover:border-sky-400'
            }`}
          >
            <Brain className="h-3.5 w-3.5 text-red-400" />
            <span>Memory ({memoryFacts.length})</span>
          </button>

          {/* Quick English / Sinhala / Bilingual Segmented Switch */}
          <div
            role="group"
            aria-label="Language switch"
            className="grid grid-cols-3 border border-blue-500/40 bg-[#070B18]/95 p-0.5"
          >
            {(
              [
                { id: 'en', label: 'EN' },
                { id: 'si', label: 'සිංහල' },
                { id: 'bilingual', label: 'EN/සිං' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onLangChange(opt.id)}
                className={`px-2 py-1 font-mono text-[11px] font-semibold transition-colors whitespace-nowrap ${
                  lang === opt.id
                    ? 'bg-red-600 text-white'
                    : 'text-slate-400 hover:text-sky-300'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="border border-blue-500/35 bg-[#070B18]/90 px-3 py-1.5 text-right">
            <div className="flex items-center justify-end gap-2 font-mono text-xs font-semibold tracking-wider text-red-400">
              <span
                className={`h-2 w-2 rounded-full ${
                  meshConnected
                    ? 'bg-red-500 shadow-[0_0_8px_#EF4444]'
                    : 'bg-sky-400 shadow-[0_0_8px_#38BDF8]'
                }`}
              />
              <span>{meshConnected ? copy.hud.online : copy.hud.standby}</span>
            </div>
            <div className="font-mono text-[10px] tracking-wider text-slate-400">
              {copy.hud.systemsOk}
            </div>
          </div>

          {canLockVault && onLockVaultNow && (
            <button
              type="button"
              onClick={onLockVaultNow}
              title="Engage Biometric Vault Lock"
              className="inline-flex h-10 items-center gap-1.5 border border-red-500/45 bg-[#0A0E1C] px-2.5 font-mono text-xs text-red-300 hover:border-red-400 hover:bg-red-500/15 transition-colors whitespace-nowrap"
            >
              <Lock className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Lock</span>
            </button>
          )}

          <button
            type="button"
            onClick={onOpenCommandPalette}
            className="inline-flex h-10 items-center border border-blue-500/40 bg-[#0A0E1C] px-2.5 font-mono text-xs text-sky-300 hover:border-sky-400 transition-colors whitespace-nowrap"
          >
            ⌘K
          </button>

          <button
            type="button"
            onClick={onToggleHudFullscreen}
            title={hudFullscreen ? 'Exit HUD Fullscreen' : 'Expand HUD Fullscreen'}
            className="inline-flex h-10 w-10 items-center justify-center border border-blue-500/40 bg-[#0A0E1C] text-sky-300 hover:border-sky-400 transition-colors"
          >
            {hudFullscreen ? (
              <Minimize2 className="h-4 w-4" />
            ) : (
              <Maximize2 className="h-4 w-4" />
            )}
          </button>
        </div>
      </div>

      {/* Collapsible Frontend + Backend Memory Bank Panel */}
      {showMemoryBank && (
        <div className="relative z-20 mt-3 border border-red-500/45 bg-[#060914]/95 p-4 shadow-[0_0_30px_rgba(0,0,0,0.75)] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-blue-500/25 pb-2">
            <div className="flex items-center gap-2">
              <Brain className="h-4 w-4 text-red-400" />
              <span className="font-display text-xs font-bold tracking-wider uppercase text-slate-100">
                Hybrid Frontend &amp; Backend Memory ({memoryScope})
              </span>
              {memorySyncedAt && (
                <span className="font-mono text-[10px] text-emerald-400">
                  ● Synced {new Date(memorySyncedAt).toLocaleTimeString()}
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClearAllMemory}
                className="font-mono text-[10px] text-rose-300 hover:underline"
              >
                Clear Scope
              </button>
              <button
                type="button"
                onClick={() => setShowMemoryBank(false)}
                className="text-slate-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!newFactText.trim()) return;
              onAddMemoryFact(newFactText.trim(), newFactCategory);
              setNewFactText('');
            }}
            className="flex flex-wrap gap-2"
          >
            <input
              type="text"
              value={newFactText}
              onChange={(e) => setNewFactText(e.target.value)}
              placeholder={
                lang === 'si'
                  ? 'ගිඩියන්ට මතක තබා ගැනීමට කරුණක් එක් කරන්න...'
                  : 'Add a persistent fact for Gideon to remember across sessions...'
              }
              className="min-w-[200px] flex-1 border border-blue-500/35 bg-[#04060D] px-3 py-1.5 text-xs text-slate-100 focus:border-red-400 focus:outline-none"
            />
            <select
              value={newFactCategory}
              onChange={(e) =>
                setNewFactCategory(e.target.value as MemoryFact['category'])
              }
              className="border border-blue-500/35 bg-[#04060D] px-2.5 py-1.5 font-mono text-xs text-slate-200 focus:outline-none"
            >
              <option value="personal">Personal</option>
              <option value="study">Study</option>
              <option value="goal">Goal</option>
              <option value="preference">Preference</option>
              <option value="device">Device</option>
            </select>
            <button
              type="submit"
              className="inline-flex items-center gap-1 bg-red-600 px-3 py-1.5 font-mono text-xs font-semibold text-white hover:bg-red-500"
            >
              <Plus className="h-3.5 w-3.5" />
              Save
            </button>
          </form>

          {memoryFacts.length === 0 ? (
            <p className="text-xs text-slate-400">
              No pinned facts yet. Tell Gideon &ldquo;Remember I am preparing for finals&rdquo; or add one above—memories persist in both browser cache and server storage.
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 max-h-40 overflow-y-auto pr-1">
              {memoryFacts.map((fact) => (
                <div
                  key={fact.id}
                  className="flex items-start justify-between gap-2 border border-blue-500/30 bg-[#04060D] px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <span className="font-mono text-[9px] uppercase text-sky-400">
                      {fact.category}
                    </span>
                    <p className="text-slate-200 leading-snug">{fact.text}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onDeleteMemoryFact(fact.id)}
                    aria-label="Forget memory fact"
                    className="text-slate-500 hover:text-red-400 shrink-0"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* MAIN 3-COLUMN STRATEGIC HUD STAGE */}
      <div className="relative z-10 mt-4 grid grid-cols-1 gap-4 lg:grid-cols-12 items-stretch">
        {/* LEFT WING: Identity Card + 7 Modules + Radar */}
        <div className="lg:col-span-3 flex flex-col justify-between gap-3">
          {/* Identity & Voice Greeting Panel */}
          <div className="border border-red-500/45 bg-[#070A14]/90 p-3.5 shadow-[inset_0_0_24px_rgba(239,68,68,0.08)]">
            <div className="flex items-start gap-3">
              {/* Wireframe AI Visor Portrait */}
              <div className="relative flex h-20 w-16 shrink-0 items-center justify-center border border-red-500/35 bg-[#04060C]">
                <svg viewBox="0 0 80 100" className="h-18 w-14">
                  <path
                    d="M40 8 L64 22 L66 56 L54 84 L40 92 L26 84 L14 56 L16 22 Z"
                    fill="rgba(239,68,68,0.08)"
                    stroke="#EF4444"
                    strokeWidth="1.5"
                  />
                  <path
                    d="M28 18 L40 12 L52 18 L56 42 L40 50 L24 42 Z"
                    fill="none"
                    stroke="#FCA5A5"
                    strokeOpacity="0.45"
                    strokeWidth="1"
                  />
                  {/* Glowing Eyes */}
                  <polygon
                    points="22,42 35,46 33,50 23,47"
                    fill={isCoreFast ? '#38BDF8' : '#FCA5A5'}
                  />
                  <polygon
                    points="58,42 45,46 47,50 57,47"
                    fill={isCoreFast ? '#38BDF8' : '#FCA5A5'}
                  />
                  <path
                    d="M28 66 L40 72 L52 66 M30 76 L40 82 L50 76"
                    fill="none"
                    stroke="#EF4444"
                    strokeOpacity="0.65"
                    strokeWidth="1.2"
                  />
                </svg>
              </div>

              <div className="min-w-0 flex-1 text-xs leading-relaxed">
                <p className="text-slate-200">
                  {copy.hud.greetingHello}{' '}
                  <span className="font-semibold text-red-400">{operatorName}</span>.
                </p>
                <p className="text-slate-200">
                  <span className="font-bold text-red-400">{copy.hud.greetingIam}</span>
                </p>
                <p className="mt-0.5 text-slate-300 line-clamp-3">
                  {isStreaming
                    ? lang === 'si'
                      ? 'පිළිතුර සකසමින් පවතී...'
                      : 'Synthesizing live response...'
                    : latestAssistantMsg && messages.length > 1
                    ? latestAssistantMsg.text
                    : copy.hud.greetingReady}
                </p>
              </div>
            </div>

            {/* Live Crimson Equalizer Strip */}
            <div className="mt-3 flex h-6 items-center justify-between gap-0.5 border-t border-red-500/25 pt-2">
              {WAVEFORM_HEIGHTS.map((baseH, idx) => {
                const waveOffset = prefersReducedMotion
                  ? 1
                  : 0.45 +
                    0.55 *
                      Math.abs(
                        Math.sin((pulsePhase * 0.25 + idx * 0.65) * (isCoreFast ? 1.8 : 1))
                      );
                const pct = Math.round(baseH * (isCoreFast ? waveOffset : waveOffset * 0.45));
                return (
                  <span
                    key={idx}
                    className="w-1 rounded-sm bg-gradient-to-t from-red-700 via-red-500 to-rose-300 transition-[height] duration-150"
                    style={{ height: `${Math.max(15, pct)}%` }}
                  />
                );
              })}
            </div>
          </div>

          {/* 7 Tactical Module Buttons */}
          <nav
            aria-label="Command Modules"
            className="flex flex-col gap-1.5 border border-blue-500/30 bg-[#070A14]/90 p-2"
          >
            {leftModules.map((mod) => {
              const Icon = mod.icon;
              const isSelected = activeModuleId === mod.id;
              return (
                <button
                  key={mod.id}
                  type="button"
                  onClick={mod.onClick}
                  className={`group flex items-center gap-3 border px-3 py-2 text-left transition-all ${
                    isSelected
                      ? 'border-red-500/75 bg-gradient-to-r from-red-500/20 via-[#0E1528] to-blue-500/15 text-white'
                      : 'border-blue-500/25 bg-[#060913]/90 text-slate-300 hover:border-blue-400/70 hover:bg-blue-500/10 hover:text-white'
                  }`}
                >
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center border border-slate-700/80 bg-[#04060C]">
                    <Icon className={`h-3.5 w-3.5 ${mod.accent}`} />
                  </span>
                  <span className="font-display text-xs font-semibold tracking-[0.09em] uppercase truncate">
                    {mod.label}
                  </span>
                </button>
              );
            })}
          </nav>

          {/* Bottom-Left Live Radar Scope */}
          <div className="flex items-center gap-3 border border-red-500/35 bg-[#070A14]/90 p-2.5">
            <button
              type="button"
              onClick={handleRadarPing}
              title="Sweep & Ping All Connected Devices"
              className="relative flex h-20 w-20 shrink-0 items-center justify-center rounded-full border border-red-500/50 bg-[#04060C] hover:border-red-400 transition-colors"
            >
              <svg viewBox="0 0 100 100" className="h-full w-full">
                <circle cx="50" cy="50" r="44" fill="none" stroke="#EF4444" strokeOpacity="0.35" />
                <circle cx="50" cy="50" r="30" fill="none" stroke="#EF4444" strokeOpacity="0.3" />
                <circle cx="50" cy="50" r="16" fill="none" stroke="#38BDF8" strokeOpacity="0.35" />
                <line x1="50" y1="6" x2="50" y2="94" stroke="#EF4444" strokeOpacity="0.25" />
                <line x1="6" y1="50" x2="94" y2="50" stroke="#EF4444" strokeOpacity="0.25" />
                {devices.slice(0, 6).map((d, idx) => {
                  const angle = (idx * 68 + 25) * (Math.PI / 180);
                  const dist = 16 + ((idx * 9) % 24);
                  return (
                    <circle
                      key={d.deviceId}
                      cx={50 + dist * Math.cos(angle)}
                      cy={50 + dist * Math.sin(angle)}
                      r="2.8"
                      fill="#38BDF8"
                    />
                  );
                })}
                <circle cx="50" cy="50" r="3" fill="#EF4444" />
              </svg>
              <motion.div
                className="pointer-events-none absolute inset-0 rounded-full"
                style={{
                  background:
                    'conic-gradient(from 0deg, rgba(239,68,68,0.45) 0deg, rgba(239,68,68,0) 58deg)',
                }}
                animate={prefersReducedMotion ? undefined : { rotate: 360 }}
                transition={{ repeat: Infinity, duration: 3.4, ease: 'linear' }}
              />
            </button>
            <div className="min-w-0 flex-1">
              <div className="font-mono text-[10px] tracking-wider uppercase text-red-400">
                {copy.hud.radarTitle}
              </div>
              <div className="mt-0.5 font-mono text-xs text-slate-200 tabular-nums">
                {devices.length} {devices.length === 1 ? 'Node Online' : 'Nodes Online'}
              </div>
              <div className="mt-1 text-[11px] text-slate-400 truncate">
                {radarPingLabel || copy.hud.radarHint}
              </div>
            </div>
          </div>
        </div>

        {/* CENTER STAGE: GIDEON SUPER Rotating Strategic Core + Live Stream Drawer */}
        <div className="lg:col-span-6 flex flex-col items-center justify-between gap-3 py-1">
          <div className="relative flex flex-1 w-full flex-col items-center justify-center min-h-[340px]">
            {/* Outer Blue & Crimson Rotating Reactor Rings */}
            <div className="relative flex h-72 w-72 sm:h-88 sm:w-88 items-center justify-center">
              <motion.svg
                viewBox="0 0 360 360"
                className="absolute inset-0 h-full w-full"
                animate={prefersReducedMotion ? undefined : { rotate: 360 }}
                transition={{
                  repeat: Infinity,
                  ease: 'linear',
                  duration: isCoreFast ? 10 : 28,
                }}
              >
                <defs>
                  <linearGradient id="coreRingGrad" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0%" stopColor="#3B82F6" />
                    <stop offset="50%" stopColor="#EF4444" />
                    <stop offset="100%" stopColor="#38BDF8" />
                  </linearGradient>
                </defs>
                <circle
                  cx="180"
                  cy="180"
                  r="170"
                  fill="none"
                  stroke="url(#coreRingGrad)"
                  strokeWidth="2.5"
                  strokeDasharray="48 14 16 14"
                  strokeOpacity="0.8"
                />
                <circle
                  cx="180"
                  cy="180"
                  r="158"
                  fill="none"
                  stroke="#3B82F6"
                  strokeWidth="1"
                  strokeDasharray="6 6"
                  strokeOpacity="0.5"
                />
                {Array.from({ length: 36 }, (_, i) => {
                  const deg = i * 10;
                  const rad = (deg * Math.PI) / 180;
                  const r1 = deg % 30 === 0 ? 148 : 153;
                  return (
                    <line
                      key={deg}
                      x1={180 + r1 * Math.cos(rad)}
                      y1={180 + r1 * Math.sin(rad)}
                      x2={180 + 162 * Math.cos(rad)}
                      y2={180 + 162 * Math.sin(rad)}
                      stroke={deg % 30 === 0 ? '#EF4444' : '#60A5FA'}
                      strokeWidth={deg % 30 === 0 ? 2 : 1}
                      strokeOpacity="0.75"
                    />
                  );
                })}
              </motion.svg>

              <motion.svg
                viewBox="0 0 360 360"
                className="absolute inset-0 h-full w-full"
                animate={prefersReducedMotion ? undefined : { rotate: -360 }}
                transition={{
                  repeat: Infinity,
                  ease: 'linear',
                  duration: isCoreFast ? 6 : 18,
                }}
              >
                <circle
                  cx="180"
                  cy="180"
                  r="134"
                  fill="none"
                  stroke="#EF4444"
                  strokeWidth="3.5"
                  strokeDasharray="65 24 22 24"
                  strokeOpacity={isCoreFast ? 0.95 : 0.65}
                />
                <circle
                  cx="180"
                  cy="180"
                  r="120"
                  fill="none"
                  stroke="#38BDF8"
                  strokeWidth="1.5"
                  strokeDasharray="24 12"
                  strokeOpacity="0.65"
                />
                <path
                  d="M 180 46 A 134 134 0 0 1 314 180"
                  fill="none"
                  stroke="#FCA5A5"
                  strokeWidth="2"
                  strokeOpacity="0.85"
                />
              </motion.svg>

              {/* Central Interactive Core Lockup */}
              <button
                type="button"
                onClick={() => setShowTranscript((v) => !v)}
                className="group relative z-10 flex flex-col items-center justify-center rounded-full px-6 py-4 text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400"
                title="Toggle Live Intelligence Transcript"
              >
                <motion.div
                  animate={
                    prefersReducedMotion
                      ? undefined
                      : { scale: isCoreFast ? [1, 1.06, 1] : [1, 1.02, 1] }
                  }
                  transition={{ repeat: Infinity, duration: isCoreFast ? 0.9 : 2.8 }}
                  className="mb-1"
                >
                  <svg
                    viewBox="0 0 72 64"
                    className="h-14 w-16 drop-shadow-[0_0_16px_rgba(239,68,68,0.9)]"
                  >
                    <path
                      d="M52 12 L26 12 L12 30 L26 52 L50 52 L58 34 L38 34 L38 40 L47 40 L44 45 L30 45 L21 30 L30 19 L49 19 Z"
                      fill="#EF4444"
                      stroke="#FCA5A5"
                      strokeWidth="1.2"
                    />
                    <polyline
                      points="44,6 54,18 46,20 58,32"
                      fill="none"
                      stroke="#38BDF8"
                      strokeWidth="1.8"
                    />
                  </svg>
                </motion.div>

                <div className="font-display text-2xl sm:text-3xl font-extrabold tracking-[0.16em] text-transparent bg-clip-text bg-gradient-to-b from-white via-slate-100 to-sky-300 drop-shadow-[0_2px_10px_rgba(59,130,246,0.55)]">
                  GIDEON
                </div>
                <div className="font-display text-lg sm:text-xl font-bold tracking-[0.28em] text-red-400 drop-shadow-[0_0_12px_rgba(239,68,68,0.75)]">
                  SUPER
                </div>
                <div className="mt-1 font-mono text-[10px] tracking-[0.24em] text-slate-300">
                  — AI ASSISTANT —
                </div>
                <span className="mt-2 font-mono text-[10px] text-sky-300/90 group-hover:text-white transition-colors">
                  {isStreaming
                    ? 'Processing Query...'
                    : isRecording
                    ? 'Listening (EN / සිංහල)...'
                    : isSpeaking
                    ? 'Transmitting Audio'
                    : showTranscript
                    ? 'Hide Live Feed'
                    : `Open Live Feed (${messages.length})`}
                </span>
              </button>
            </div>

            {/* Live Collapsible AI Stream Drawer */}
            {showTranscript && (
              <div className="mt-2 w-full border border-blue-500/40 bg-[#050812]/95 p-3 shadow-[0_0_30px_rgba(0,0,0,0.7)]">
                <div className="mb-2 flex items-center justify-between border-b border-blue-500/25 pb-1.5">
                  <span className="font-mono text-[11px] uppercase tracking-wider text-sky-300">
                    Live Neural Feed · {model}
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onNavigateTab('vault')}
                      className="font-mono text-[10px] text-red-300 hover:underline"
                    >
                      Full Console
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowTranscript(false)}
                      aria-label="Close live feed"
                      className="text-slate-400 hover:text-white"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <div className="max-h-48 overflow-y-auto space-y-2.5 pr-1 text-xs">
                  {messages.slice(-6).map((msg) => (
                    <div
                      key={msg.id}
                      className={`border p-2.5 ${
                        msg.role === 'user'
                          ? 'border-red-500/40 bg-red-950/20 text-slate-100'
                          : 'border-blue-500/30 bg-[#070B16] text-slate-200'
                      }`}
                    >
                      <div className="mb-1 flex items-center justify-between font-mono text-[10px] text-slate-400">
                        <span className={msg.role === 'user' ? 'text-red-300' : 'text-sky-300'}>
                          {msg.role === 'user' ? operatorName : 'GIDEON SUPER'}
                        </span>
                        {msg.role === 'model' && msg.text && (
                          <button
                            type="button"
                            onClick={() =>
                              isSpeaking ? stopSpeech() : void speakText(msg.text)
                            }
                            className="inline-flex items-center gap-1 text-sky-300 hover:text-white"
                          >
                            {isSpeaking ? (
                              <Square className="h-3 w-3" />
                            ) : (
                              <Volume2 className="h-3 w-3" />
                            )}
                            <span>{isSpeaking ? 'Stop' : 'Speak'}</span>
                          </button>
                        )}
                      </div>
                      <p className="whitespace-pre-wrap leading-relaxed">
                        {msg.text || 'Thinking...'}
                      </p>
                      {msg.executedActions && msg.executedActions.length > 0 && (
                        <div className="mt-1.5 flex flex-wrap gap-2 border-t border-slate-800 pt-1.5 font-mono text-[10px] text-sky-300">
                          {msg.executedActions.map((act, idx) => (
                            <span key={idx} className="inline-flex items-center gap-1">
                              <Terminal className="h-3 w-3" />
                              {act.action} → {act.target}
                            </span>
                          ))}
                        </div>
                      )}
                      {msg.groundingLinks && msg.groundingLinks.length > 0 && (
                        <div className="mt-1.5 flex flex-wrap gap-2 border-t border-slate-800 pt-1.5">
                          {msg.groundingLinks.slice(0, 3).map((link, idx) => (
                            <a
                              key={idx}
                              href={link.uri}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 font-mono text-[10px] text-sky-300 hover:underline"
                            >
                              <span>{link.title}</span>
                              <ExternalLink className="h-2.5 w-2.5" />
                            </a>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                  <div ref={transcriptEndRef} />
                </div>
              </div>
            )}
          </div>
        </div>

        {/* RIGHT WING: 3D Holo-Globe + Current Status + 4 Emblem Triggers */}
        <div className="lg:col-span-3 flex flex-col justify-between gap-3">
          {/* Interactive 3D Holo-Globe */}
          <div className="border border-blue-500/35 bg-[#070A14]/90 p-3">
            <HoloGlobeCanvas
              activeCityId={activeCity.id}
              onSelectCity={(city) => void loadCityWeather(city)}
              activityBoost={isCoreFast ? 1 : 0}
              ecoMode={isEcoActive}
            />
            <div className="mt-2 flex items-center justify-between border-t border-blue-500/25 pt-2 font-mono text-[10px]">
              <span className="text-sky-300 truncate">
                {weatherLoading
                  ? `Scanning ${activeCity.name}...`
                  : cityWeather
                  ? `${cityWeather.location}: ${cityWeather.tempC ?? '—'}°C · ${cityWeather.condition}`
                  : activeCity.name}
              </span>
              <span className="text-slate-400 tabular-nums shrink-0">
                {activeCity.lat.toFixed(1)}°, {activeCity.lon.toFixed(1)}°
              </span>
            </div>
          </div>

          {/* Current Status & Device Power-Friendly Controls */}
          <div className="border border-red-500/45 bg-[#070A14]/90 p-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="font-display text-xs font-bold tracking-[0.14em] text-red-300 uppercase">
                {copy.hud.statusTitle}
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={onToggleLocalDimmer}
                  title="Toggle Device Night Dimmer (Save OLED Power)"
                  className={`border px-1.5 py-0.5 font-mono text-[9px] uppercase transition-colors ${
                    dimmerActive
                      ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                      : 'border-slate-700 text-slate-400 hover:text-white'
                  }`}
                >
                  <Moon className="inline h-2.5 w-2.5 mr-0.5" />
                  Dim
                </button>
                <button
                  type="button"
                  onClick={onToggleLocalWakeLock}
                  title="Toggle Screen Wake Lock"
                  className={`border px-1.5 py-0.5 font-mono text-[9px] uppercase transition-colors ${
                    wakeLockActive
                      ? 'border-red-400 bg-red-500/20 text-red-200'
                      : 'border-slate-700 text-slate-400 hover:text-white'
                  }`}
                >
                  Awake
                </button>
              </div>
            </div>
            <div className="mt-2.5 flex items-end justify-between gap-3">
              <ul className="space-y-1.5 text-xs font-medium">
                <li className="flex items-center gap-2 text-emerald-400">
                  <span aria-hidden="true">▸</span>
                  <span>
                    {isEcoActive
                      ? 'Power-Friendly Eco AI Active'
                      : copy.hud.statusNominal}
                  </span>
                </li>
                <li className="flex items-center gap-2 text-sky-300">
                  <span aria-hidden="true">▸</span>
                  <span className="inline-flex items-center gap-1 tabular-nums">
                    {localCharging ? (
                      <BatteryCharging className="h-3.5 w-3.5 text-sky-400" />
                    ) : (
                      <Battery className="h-3.5 w-3.5 text-emerald-400" />
                    )}
                    {localBatteryPct !== null
                      ? `Power ${localBatteryPct}% · ${devices.length} Nodes`
                      : `${copy.hud.statusTeam} (${devices.length})`}
                  </span>
                </li>
                <li className="flex items-center gap-2 text-red-400">
                  <span aria-hidden="true">▸</span>
                  <span className="tabular-nums">
                    {timerRunning
                      ? `${formatTimerClock(timerSecondsLeft)}`
                      : copy.hud.statusMission}
                  </span>
                </li>
              </ul>

              {/* Animated Red-to-Blue Telemetry Bar Chart */}
              <div className="flex h-16 items-end gap-1" aria-hidden="true">
                {TELEMETRY_BARS.map((base, idx) => {
                  const mod = prefersReducedMotion
                    ? 1
                    : 0.72 + 0.28 * Math.sin(pulsePhase * 0.2 + idx * 0.8);
                  const h = Math.min(100, Math.round(base * (isCoreFast ? mod : 0.88)));
                  return (
                    <span
                      key={idx}
                      className="w-2 transition-[height] duration-200"
                      style={{
                        height: `${h}%`,
                        background:
                          idx < 3
                            ? 'linear-gradient(to top, #991B1B, #EF4444)'
                            : idx < 5
                            ? 'linear-gradient(to top, #B91C1C, #3B82F6)'
                            : 'linear-gradient(to top, #1D4ED8, #38BDF8)',
                      }}
                    />
                  );
                })}
              </div>
            </div>
            {timerRunning && (
              <div className="mt-2 border-t border-red-500/20 pt-1.5 font-mono text-[10px] text-sky-300 truncate">
                Focus: {timerLabel}
              </div>
            )}
          </div>

          {/* Bottom-Right 4 Tactical Quick-Action Emblems */}
          <div className="grid grid-cols-4 gap-2 border border-red-500/35 bg-[#070A14]/90 p-2">
            <button
              type="button"
              onClick={() => onNavigateTab('voice')}
              title="Open Live Real-Time Voice (gemini-3.8-live)"
              className="flex h-14 flex-col items-center justify-center gap-1 border border-blue-500/35 bg-[#050811] text-sky-300 hover:border-sky-400 hover:bg-blue-500/15 transition-colors"
            >
              <Mic className="h-4 w-4" />
              <span className="font-mono text-[9px] uppercase">{copy.hud.voiceBtn}</span>
            </button>

            <button
              type="button"
              onClick={() => onNavigateTab('music')}
              title="Open Music, Bass Booster & Visualizers"
              className="flex h-14 flex-col items-center justify-center gap-1 border border-red-500/40 bg-[#050811] text-red-400 hover:border-red-400 hover:bg-red-500/15 transition-colors"
            >
              <Activity className="h-4 w-4" />
              <span className="font-mono text-[9px] uppercase">{copy.hud.audioBtn}</span>
            </button>

            <button
              type="button"
              onClick={() => onNavigateTab('devices')}
              title="Open Camera Gesture & Device Control"
              className="flex h-14 flex-col items-center justify-center gap-1 border border-red-500/40 bg-[#050811] text-red-300 hover:border-red-400 hover:bg-red-500/15 transition-colors"
            >
              <Cpu className="h-4 w-4" />
              <span className="font-mono text-[9px] uppercase">{copy.hud.visionBtn}</span>
            </button>

            <button
              type="button"
              onClick={onRunBriefing}
              title="Run J.A.R.V.I.S. Daily Executive Briefing"
              className="flex h-14 flex-col items-center justify-center gap-1 border border-blue-500/45 bg-[#050811] text-slate-100 hover:border-sky-400 hover:bg-blue-500/15 transition-colors"
            >
              <Zap className="h-4 w-4 text-sky-300" />
              <span className="font-mono text-[9px] uppercase">{copy.hud.briefBtn}</span>
            </button>
          </div>
        </div>
      </div>

      {/* BOTTOM LIVE PROMPT & CRIMSON WAVEFORM BAR */}
      <div className="relative z-10 mt-4 border border-red-500/45 bg-[#060913]/95 p-3 shadow-[0_0_25px_rgba(239,68,68,0.12)]">
        {errorMsg && (
          <div className="mb-2 flex items-center justify-between border border-rose-500/50 bg-rose-950/40 px-3 py-1.5 text-xs text-rose-200">
            <span>{errorMsg}</span>
            <button
              type="button"
              onClick={() => setErrorMsg(null)}
              className="text-rose-300 hover:text-white"
            >
              Dismiss
            </button>
          </div>
        )}

        {attachment && (
          <div className="mb-2 flex items-center justify-between border border-sky-500/40 bg-[#04060D] px-3 py-1.5 font-mono text-xs text-sky-300">
            <span className="inline-flex items-center gap-2 truncate">
              <FileText className="h-3.5 w-3.5 shrink-0" />
              {attachment.name}
            </span>
            <button
              type="button"
              onClick={() => setAttachment(null)}
              aria-label="Remove attachment"
              className="text-slate-400 hover:text-red-400"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendCommand();
          }}
          className="flex flex-wrap items-center gap-2 sm:flex-nowrap"
        >
          <label
            title="Attach image, PDF, code, or text file"
            className="inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center border border-blue-500/40 bg-[#04060C] text-sky-300 hover:border-sky-400 transition-colors"
          >
            <Paperclip className="h-4 w-4" />
            <input
              type="file"
              accept="image/*,.pdf,.txt,.md,.csv,.json,.js,.ts,.tsx,.py,.html,.css"
              onChange={handleFileAttach}
              className="hidden"
            />
          </label>

          <button
            type="button"
            onClick={toggleVoiceDictation}
            disabled={isTranscribing}
            title="Speak command in Sinhala or English"
            className={`inline-flex h-11 w-11 shrink-0 items-center justify-center border transition-colors ${
              isRecording
                ? 'border-red-400 bg-red-500/25 text-red-200'
                : 'border-red-500/45 bg-[#04060C] text-red-400 hover:border-red-400'
            }`}
          >
            {isTranscribing ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : isRecording ? (
              <Square className="h-4 w-4" />
            ) : (
              <Mic className="h-4 w-4" />
            )}
          </button>

          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={
              lang === 'si'
                ? `ඔබට උදව් කළ හැක්කේ කෙසේද, ${operatorName}? (සිංහල / English)`
                : `How can I help you, ${operatorName}?`
            }
            className="h-11 min-w-0 flex-1 border border-blue-500/35 bg-[#04060C] px-4 text-center sm:text-left text-sm sm:text-base text-slate-100 placeholder:text-slate-400 focus:border-red-400 focus:outline-none"
          />

          <button
            type="button"
            onClick={() =>
              onLangChange(
                lang === 'bilingual' ? 'si' : lang === 'si' ? 'en' : 'bilingual'
              )
            }
            title="Cycle language mode (Bilingual / සිංහල / English)"
            className="inline-flex h-11 items-center border border-blue-500/35 bg-[#04060C] px-3 font-mono text-xs text-sky-300 hover:border-sky-400 whitespace-nowrap shrink-0"
          >
            {lang === 'bilingual' ? 'EN/සිං' : lang === 'si' ? 'සිංහල' : 'EN'}
          </button>

          <button
            type="button"
            onClick={() => {
              if (isSpeaking) stopSpeech();
              setAutoSpeak((v) => !v);
            }}
            title={autoSpeak ? 'Auto-voice reply ON' : 'Auto-voice reply OFF'}
            className={`inline-flex h-11 w-11 shrink-0 items-center justify-center border transition-colors ${
              autoSpeak
                ? 'border-red-400 bg-red-500/20 text-red-200'
                : 'border-slate-700 bg-[#04060C] text-slate-400 hover:text-white'
            }`}
          >
            {autoSpeak ? (
              <Volume2 className="h-4 w-4" />
            ) : (
              <VolumeX className="h-4 w-4" />
            )}
          </button>

          <button
            type="submit"
            disabled={(!input.trim() && !attachment) || isStreaming}
            className="inline-flex h-11 items-center gap-2 border border-red-400/70 bg-gradient-to-r from-red-600 to-rose-600 px-4 font-display text-xs font-bold tracking-wider uppercase text-white hover:from-red-500 hover:to-rose-500 disabled:opacity-50 transition-all whitespace-nowrap shrink-0"
          >
            {isStreaming ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Send className="h-4 w-4" />
            )}
            <span>{copy.hud.execute}</span>
          </button>
        </form>

        {/* Bottom Crimson Voice Spectrum Bar */}
        <div
          aria-hidden="true"
          className="mt-2.5 flex h-5 items-end justify-center gap-1 overflow-hidden border-t border-red-500/20 pt-1.5"
        >
          {Array.from({ length: 44 }, (_, idx) => {
            const centerWeight = 1 - Math.abs(idx - 21.5) / 22;
            const osc = prefersReducedMotion
              ? 0.5
              : 0.35 +
                0.65 *
                  Math.abs(
                    Math.sin((pulsePhase * 0.3 + idx * 0.45) * (isCoreFast ? 1.9 : 1))
                  );
            const pct = Math.max(
              14,
              Math.round(centerWeight * 100 * (isCoreFast ? osc : osc * 0.45))
            );
            return (
              <span
                key={idx}
                className="w-1 bg-gradient-to-t from-red-800 via-red-500 to-rose-300 transition-[height] duration-150"
                style={{ height: `${pct}%` }}
              />
            );
          })}
        </div>
      </div>
    </div>
  );
};
