import React, { useEffect, useRef, useState } from 'react';
import {
  Globe,
  Mic,
  Send,
  Square,
  Volume2,
  Loader2,
  ExternalLink,
  Terminal,
  Paperclip,
  X,
  FileText,
  Lock,
} from 'lucide-react';
import {
  AiPersona,
  ChatAttachment,
  ChatMessage,
  GideonModel,
  LanguageMode,
  MemoryFact,
  PairedDevice,
  PowerMode,
} from '../types';
import { FreeApiSuiteCard } from './FreeApiSuiteCard';
import { GideonHoloCore } from './GideonHoloCore';

interface TimeVaultConsoleProps {
  lang: LanguageMode;
  onLangChange: (lang: LanguageMode) => void;
  model: GideonModel;
  onModelChange: (model: GideonModel) => void;
  messages: ChatMessage[];
  onMessagesChange: React.Dispatch<React.SetStateAction<ChatMessage[]>>;
  workspaceContext: string;
  devices: PairedDevice[];
  onExecuteDeviceCommand: (target: string, action: string, payload?: string) => void;
  queuedPrompt?: string | null;
  onConsumeQueuedPrompt?: () => void;
  onAddStudyTodo?: (title: string, subject?: string, timeSlot?: string) => void;
  onStartStudyTimer?: (minutes: number, label?: string) => void;
  onRememberFact?: (fact: string, category?: MemoryFact['category']) => void;
  memoryScope?: string;
  operatorName?: string;
  powerMode?: PowerMode;
  onOpenCommandPalette?: () => void;
  canLockVault?: boolean;
  onLockVaultNow?: () => void;
}

const AI_PERSONAS: Array<{ id: AiPersona; label: string; hint: string }> = [
  { id: 'jarvis', label: 'J.A.R.V.I.S. All-In-One', hint: 'Devices, briefings, tasks & general AI' },
  { id: 'research', label: 'Deep Research', hint: 'Structured analysis with cited search' },
  { id: 'coder', label: 'Code & Debug', hint: 'Architecture, code generation & fixes' },
  { id: 'tutor', label: 'Study Tutor & Quiz', hint: 'Step-by-step teaching, flashcards & quizzes' },
  { id: 'translator', label: 'EN ↔ සිංහල Translator', hint: 'Fluent bilingual translation & grammar' },
  { id: 'writer', label: 'Writer & Summarizer', hint: 'Essays, emails, reports & executive briefs' },
  { id: 'security', label: 'Cyber Defense & Security', hint: 'Code audits, OWASP hardening & CTF tutor' },
];

const QUICK_PROMPTS: Array<{ label: string; prompt: string; persona?: AiPersona }> = [
  {
    label: 'සිංහලෙන් පිළිගැනීම',
    prompt: 'ආයුබෝවන් ගිඩියන්! මගේ Time Vault පද්ධතිය සහ උපාංග තත්ත්වය සිංහලෙන් පැහැදිලි කරන්න.',
  },
  {
    label: 'Daily Briefing',
    prompt: 'Deliver my J.A.R.V.I.S. Daily Briefing: summarize my study schedule, connected Workspace highlights, paired devices, and key global news.',
  },
  {
    label: 'Study Quiz',
    persona: 'tutor',
    prompt: 'Create 5 active-recall exam practice questions with step-by-step answers based on my current study goals.',
  },
  {
    label: 'Keep Devices Awake',
    prompt: 'Enable wake lock across all my connected devices and announce it.',
  },
  {
    label: 'සිංහල Voice Alert',
    prompt: 'Speak a Sinhala alert on my mobile or active device: "සියලුම පද්ධති සූදානම්".',
  },
  {
    label: 'Security Audit',
    persona: 'security',
    prompt: 'Review the top 5 security hardening steps (OWASP, headers, secrets, auth) I should verify before deploying a Node.js + React web app.',
  },
];

export const TimeVaultConsole: React.FC<TimeVaultConsoleProps> = ({
  lang,
  onLangChange,
  model,
  onModelChange,
  messages,
  onMessagesChange,
  workspaceContext,
  devices,
  onExecuteDeviceCommand,
  queuedPrompt,
  onConsumeQueuedPrompt,
  onAddStudyTodo,
  onStartStudyTimer,
  onRememberFact,
  memoryScope,
  operatorName,
  powerMode = 'auto',
  onOpenCommandPalette,
  canLockVault = false,
  onLockVaultNow,
}) => {
  const [input, setInput] = useState('');
  const [persona, setPersona] = useState<AiPersona>('jarvis');
  const [attachment, setAttachment] = useState<ChatAttachment | null>(null);
  const [useSearch, setUseSearch] = useState(true);
  const [isStreaming, setIsStreaming] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const activeAudioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isStreaming]);

  useEffect(() => {
    if (queuedPrompt && !isStreaming) {
      const p = queuedPrompt;
      onConsumeQueuedPrompt?.();
      void sendPrompt(p);
    }
  }, [queuedPrompt, isStreaming]);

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

  const sendPrompt = async (promptText?: string, overridePersona?: AiPersona) => {
    const activePersona = overridePersona || persona;
    const text = (promptText ?? input).trim();
    if ((!text && !attachment) || isStreaming) return;

    const finalPrompt =
      text || `Analyze attached file "${attachment?.name}" in full detail.`;

    setErrorMsg(null);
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
      persona: activePersona,
      attachmentName: currentAttachment?.name,
    };

    const assistantId = `a-${Date.now() + 1}`;
    const placeholderMsg: ChatMessage = {
      id: assistantId,
      role: 'model',
      text: '',
      timestamp: Date.now(),
      model,
      persona: activePersona,
    };

    const nextHistory = [...messages, userMsg];
    onMessagesChange([...nextHistory, placeholderMsg]);
    setIsStreaming(true);

    try {
      const devicesSummary = devices
        .map((d) => `${d.deviceName} (${d.deviceType}, screen ${d.screen})`)
        .join('; ');

      const res = await fetch('/api/gemini/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: nextHistory.map((m) => ({ role: m.role, text: m.text })),
          model,
          lang,
          persona: activePersona,
          useSearch,
          workspaceContext,
          connectedDevicesSummary: devicesSummary,
          memoryScope,
          operatorName,
          powerMode,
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
          } else if (evt.type === 'functionCall' && evt.name === 'addStudyTodo') {
            const title = evt.args?.title || 'Study Task';
            onAddStudyTodo?.(title, evt.args?.subject, evt.args?.timeSlot);
            executedActions.push({
              target: 'Study Planner',
              action: 'addStudyTodo',
              payload: title,
            });
            if (!accumulatedText.trim()) {
              accumulatedText =
                lang === 'si'
                  ? `අධ්‍යයන සැලැස්මට එක් කරන ලදී: ${title}`
                  : `Added "${title}" to your Day Plan & Study To-Do List.`;
            }
          } else if (evt.type === 'functionCall' && evt.name === 'startStudyTimer') {
            const mins = Number(evt.args?.minutes) || 25;
            const lbl = evt.args?.label || `${mins}m Focus`;
            onStartStudyTimer?.(mins, lbl);
            executedActions.push({
              target: 'Exam Timer',
              action: 'startStudyTimer',
              payload: `${mins}m`,
            });
            if (!accumulatedText.trim()) {
              accumulatedText =
                lang === 'si'
                  ? `මිනිත්තු ${mins} ක අධ්‍යයන කාල ගණකය ආරම්භ කරන ලදී.`
                  : `Started the ${mins}-minute Exam & Study Timer (${lbl}).`;
            }
          } else if (evt.type === 'functionCall' && evt.name === 'rememberUserFact') {
            const fact = evt.args?.fact || '';
            if (fact.trim()) {
              onRememberFact?.(fact.trim(), evt.args?.category || 'personal');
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
          } else if (evt.type === 'grounding' && evt.links) {
            collectedLinks = evt.links;
          } else if (evt.type === 'error' && evt.error) {
            throw new Error(evt.error);
          }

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
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to reach Gideon core.';
      setErrorMsg(msg);
      onMessagesChange((prev) =>
        prev.map((m) =>
          m.id === assistantId && !m.text
            ? { ...m, text: `Unable to complete request: ${msg}` }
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
          if (!res.ok) throw new Error(data.error || 'Transcription failed');
          if (data.text) {
            setInput((prev) => (prev ? `${prev} ${data.text}` : data.text!));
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
      setErrorMsg('Microphone permission is required for voice dictation.');
    }
  };

  const speakMessage = async (msg: ChatMessage) => {
    if (!msg.text.trim()) return;
    if (speakingId === msg.id) {
      activeAudioRef.current?.pause();
      if ('speechSynthesis' in window) window.speechSynthesis.cancel();
      setSpeakingId(null);
      return;
    }

    setSpeakingId(msg.id);
    setErrorMsg(null);
    try {
      let url = msg.audioUrl;
      if (!url) {
        const res = await fetch('/api/gemini/tts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            text: msg.text.slice(0, 1800),
            voiceName: 'Kore',
            model: 'gemini-3.8-flash-tts',
            style:
              lang === 'si'
                ? 'Clear, fluent Sinhala AI assistant voice'
                : 'Calm, articulate Time Vault AI assistant',
          }),
        });
        const data = (await res.json()) as { audioDataUrl?: string; error?: string };
        if (!res.ok || !data.audioDataUrl) {
          throw new Error(data.error || 'Speech synthesis failed');
        }
        url = data.audioDataUrl;
        onMessagesChange((prev) =>
          prev.map((m) => (m.id === msg.id ? { ...m, audioUrl: url } : m))
        );
      }

      activeAudioRef.current?.pause();
      const audio = new Audio(url);
      activeAudioRef.current = audio;
      audio.onended = () => setSpeakingId(null);
      audio.onerror = () => setSpeakingId(null);
      await audio.play();
    } catch {
      // Free browser Web Speech fallback if Gemini TTS unavailable
      if ('speechSynthesis' in window) {
        const utter = new SpeechSynthesisUtterance(msg.text.slice(0, 1200));
        utter.lang = /[\u0D80-\u0DFF]/.test(msg.text) ? 'si-LK' : 'en-US';
        utter.onend = () => setSpeakingId(null);
        utter.onerror = () => setSpeakingId(null);
        window.speechSynthesis.speak(utter);
      } else {
        setSpeakingId(null);
        setErrorMsg('Unable to play speech output on this browser.');
      }
    }
  };

  const selectedPersonaInfo = AI_PERSONAS.find((p) => p.id === persona) || AI_PERSONAS[0];

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-stretch">
      {/* Left Column: Live Animated Gideon Core & Calibration */}
      <aside className="lg:col-span-4 flex flex-col gap-5">
        <div className="relative overflow-hidden rounded-xl border border-blue-500/35 bg-[#070B16]">
          <GideonHoloCore
            state={isStreaming ? 'thinking' : speakingId ? 'speaking' : 'idle'}
          />
          <div className="border-t border-blue-500/25 p-5">
            <div className="flex items-center justify-between gap-3">
              <h1 className="text-xl font-semibold tracking-tight text-slate-100">
                Gideon Super Vault
              </h1>
              <span className="font-mono text-xs text-sky-400">
                {devices.length} {devices.length === 1 ? 'device' : 'devices'}
              </span>
            </div>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-400">
              All-in-one interactive English & සිංහල AI assistant for research, coding, study coaching, documents, music, and cross-device control.
            </p>
          </div>
        </div>

        {/* Calibration Controls */}
        <div className="rounded-xl border border-blue-500/35 bg-[#070B16] p-5 space-y-4">
          <div>
            <label
              htmlFor="gideon-persona-select"
              className="block text-xs font-medium text-slate-400 mb-1.5"
            >
              AI Specialist Mode
            </label>
            <select
              id="gideon-persona-select"
              value={persona}
              onChange={(e) => setPersona(e.target.value as AiPersona)}
              className="w-full rounded-lg border border-blue-500/35 bg-[#04060D] px-3 py-2 text-sm text-red-300 focus:border-red-500 focus:outline-none"
            >
              {AI_PERSONAS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
            <p className="mt-1 text-[11px] text-slate-500">{selectedPersonaInfo.hint}</p>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-400 mb-2">
              Language Mode
            </label>
            <div className="grid grid-cols-3 gap-1 rounded-lg bg-[#04060D] p-1 border border-blue-500/30">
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
                  onClick={() => onLangChange(opt.id)}
                  className={`rounded-md px-2 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    lang === opt.id
                      ? 'bg-red-600 text-white'
                      : 'text-slate-400 hover:text-sky-200'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label
              htmlFor="gideon-model-select"
              className="block text-xs font-medium text-slate-400 mb-2"
            >
              Reasoning Engine
            </label>
            <select
              id="gideon-model-select"
              value={model}
              onChange={(e) => onModelChange(e.target.value as GideonModel)}
              className="w-full rounded-lg border border-blue-500/35 bg-[#04060D] px-3 py-2 text-sm text-slate-100 focus:border-red-500 focus:outline-none"
            >
              <option value="gemini-4-hydrogen">Gemini 4 Hydrogen — Balanced (Free)</option>
              <option value="gemini-3.1-flash-lite">Gemini 3.1 Flash Lite — Ultra Fast (Free)</option>
            </select>
          </div>

          <div className="flex items-center justify-between pt-1">
            <div className="flex items-center gap-2 text-xs text-slate-300">
              <Globe className="h-4 w-4 text-sky-400" />
              <span>Google Search Grounding</span>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={useSearch}
              onClick={() => setUseSearch((v) => !v)}
              className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                useSearch ? 'bg-red-600' : 'bg-slate-700'
              }`}
            >
              <span
                className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                  useSearch ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>
        </div>

        <FreeApiSuiteCard
          lang={lang}
          onAskGideon={(p) => void sendPrompt(p)}
        />
      </aside>

      {/* Right Column: Interactive Command Stream */}
      <section className="lg:col-span-8 flex flex-col rounded-xl border border-blue-500/35 bg-[#070B16] min-h-[620px] max-h-[820px]">
        {/* Quick Prompts Strip */}
        <div className="border-b border-blue-500/25 px-5 py-3 flex items-center justify-between gap-2 overflow-x-auto">
          <div className="flex items-center gap-2">
            {QUICK_PROMPTS.map((qp) => (
              <button
                key={qp.label}
                type="button"
                onClick={() => {
                  if (qp.persona) setPersona(qp.persona);
                  void sendPrompt(qp.prompt, qp.persona);
                }}
                disabled={isStreaming}
                className="rounded-lg border border-blue-500/30 bg-[#04060D] px-3 py-1.5 text-xs font-medium text-slate-300 hover:border-red-500/60 hover:text-red-300 transition-colors whitespace-nowrap shrink-0"
              >
                {qp.label}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {canLockVault && onLockVaultNow && (
              <button
                type="button"
                onClick={onLockVaultNow}
                className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/45 bg-[#04060D] px-3 py-1.5 font-mono text-[11px] text-red-300 hover:bg-red-500/15 whitespace-nowrap"
                title="Lock local session with biometrics"
              >
                <Lock className="h-3 w-3" />
                Lock
              </button>
            )}
            {onOpenCommandPalette && (
              <button
                type="button"
                onClick={onOpenCommandPalette}
                className="rounded-lg border border-blue-500/40 bg-[#04060D] px-3 py-1.5 font-mono text-[11px] text-sky-300 hover:border-sky-400 whitespace-nowrap"
              >
                Commands ⌘K
              </button>
            )}
          </div>
        </div>

        {/* Message List */}
        <div className="flex-1 overflow-y-auto p-5 space-y-6">
          {messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex flex-col ${
                msg.role === 'user' ? 'items-end' : 'items-start'
              }`}
            >
              <div className="mb-1.5 flex items-center gap-2 text-xs text-slate-400">
                <span className="font-medium text-slate-300">
                  {msg.role === 'user' ? 'Operator' : 'Gideon'}
                </span>
                {msg.model && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono">{msg.model}</span>
                  </>
                )}
                {msg.persona && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono text-cyan-400">{msg.persona}</span>
                  </>
                )}
                <span aria-hidden="true">·</span>
                <span className="font-mono">
                  {new Date(msg.timestamp).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              </div>

              <div
                className={`max-w-[90%] rounded-xl px-4 py-3 text-[15px] leading-relaxed whitespace-pre-wrap ${
                  msg.role === 'user'
                    ? 'bg-red-500/15 border border-red-500/40 text-slate-100'
                    : 'bg-[#04060D] border border-blue-500/30 text-slate-200'
                }`}
              >
                {msg.attachmentName && (
                  <div className="mb-2 flex items-center gap-1.5 font-mono text-xs text-sky-300">
                    <FileText className="h-3.5 w-3.5" />
                    <span>Attached: {msg.attachmentName}</span>
                  </div>
                )}

                {msg.text || (
                  <span className="inline-flex items-center gap-2 text-slate-400">
                    <Loader2 className="h-4 w-4 animate-spin text-red-400" />
                    Processing temporal query...
                  </span>
                )}

                {msg.executedActions && msg.executedActions.length > 0 && (
                  <div className="mt-3 border-t border-blue-500/20 pt-2.5 space-y-1">
                    {msg.executedActions.map((act, idx) => (
                      <div
                        key={idx}
                        className="flex items-center gap-2 font-mono text-xs text-sky-400"
                      >
                        <Terminal className="h-3.5 w-3.5 shrink-0" />
                        <span>
                          Action: {act.action} → {act.target}
                          {act.payload ? ` (${act.payload})` : ''}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {msg.groundingLinks && msg.groundingLinks.length > 0 && (
                  <div className="mt-3 border-t border-blue-500/20 pt-2.5 flex flex-wrap gap-3">
                    {msg.groundingLinks.slice(0, 4).map((link, idx) => (
                      <a
                        key={idx}
                        href={link.uri}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs text-red-400 hover:underline"
                      >
                        <span>{link.title}</span>
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    ))}
                  </div>
                )}
              </div>

              {msg.role === 'model' && msg.text && (
                <button
                  type="button"
                  onClick={() => speakMessage(msg)}
                  className="mt-2 inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-sky-300 transition-colors"
                >
                  {speakingId === msg.id ? (
                    <>
                      <Square className="h-3.5 w-3.5 text-red-400" />
                      <span>Stop Audio</span>
                    </>
                  ) : (
                    <>
                      <Volume2 className="h-3.5 w-3.5" />
                      <span>Speak Reply (TTS)</span>
                    </>
                  )}
                </button>
              )}
            </div>
          ))}
          <div ref={chatEndRef} />
        </div>

        {errorMsg && (
          <div className="mx-5 mb-2 rounded-lg border border-rose-500/40 bg-rose-950/30 px-3.5 py-2 text-xs text-rose-200">
            {errorMsg}
          </div>
        )}

        {/* Composer */}
        <div className="border-t border-blue-500/25 p-4 space-y-2.5">
          {attachment && (
            <div className="flex items-center justify-between rounded-lg border border-sky-500/40 bg-[#04060D] px-3 py-1.5 text-xs text-sky-300">
              <div className="flex items-center gap-2 min-w-0">
                <FileText className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate font-mono">{attachment.name}</span>
              </div>
              <button
                type="button"
                onClick={() => setAttachment(null)}
                className="text-slate-400 hover:text-rose-400"
                aria-label="Remove attachment"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendPrompt();
            }}
            className="flex items-center gap-2.5"
          >
            <label
              title="Attach image, PDF, code, CSV, or text file"
              className="inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-blue-500/35 bg-[#04060D] text-sky-300 hover:border-sky-400 transition-colors"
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
              title="Dictate in Sinhala or English"
              className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border transition-colors ${
                isRecording
                  ? 'border-red-500 bg-red-500/20 text-red-300'
                  : 'border-blue-500/35 bg-[#04060D] text-slate-300 hover:border-red-500/60 hover:text-red-300'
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
                  ? 'ගිඩියන්ට සිංහලෙන් හෝ ඉංග්‍රීසියෙන් විමසන්න...'
                  : 'Ask Gideon anything, attach a file/photo, or command a device...'
              }
              className="h-11 flex-1 rounded-lg border border-blue-500/35 bg-[#04060D] px-4 text-sm text-slate-100 placeholder:text-slate-500 focus:border-red-500 focus:outline-none"
            />

            <button
              type="submit"
              disabled={(!input.trim() && !attachment) || isStreaming}
              className="inline-flex h-11 items-center gap-2 rounded-lg bg-red-600 px-5 text-sm font-semibold text-white hover:bg-red-500 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              {isStreaming ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Send className="h-4 w-4" />
              )}
              <span>Send</span>
            </button>
          </form>
        </div>
      </section>
    </div>
  );
};
