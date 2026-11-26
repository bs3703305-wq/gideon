import React, { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  CalendarClock,
  Camera,
  Check,
  Clock,
  Flame,
  Headphones,
  Layers,
  Loader2,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Sparkles,
  Target,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { getGideonCopy } from '../lib/i18n';
import { createTask } from '../lib/workspaceApi';
import {
  ExamCountdown,
  LanguageMode,
  PendingConfirmation,
  StudyFlashcard,
  StudyGoal,
  StudyTodoItem,
} from '../types';

interface StudyJarvisHubProps {
  lang: LanguageMode;
  onLangChange: (lang: LanguageMode) => void;
  exams: ExamCountdown[];
  onExamsChange: React.Dispatch<React.SetStateAction<ExamCountdown[]>>;
  todos: StudyTodoItem[];
  onTodosChange: React.Dispatch<React.SetStateAction<StudyTodoItem[]>>;
  goals: StudyGoal[];
  onGoalsChange: React.Dispatch<React.SetStateAction<StudyGoal[]>>;
  timerSecondsLeft: number;
  timerTotalSeconds: number;
  timerRunning: boolean;
  timerLabel: string;
  onStartTimer: (minutes: number, label?: string) => void;
  onToggleTimer: () => void;
  onResetTimer: () => void;
  accessToken: string | null;
  onRequestConfirmation: (conf: PendingConfirmation) => void;
  onRunBriefing: () => void;
  onAskGideon: (prompt: string) => void;
}

type FocusSoundMode = 'off' | 'gamma40' | 'brown' | 'rain';

function formatCountdown(targetIso: string, nowMs: number) {
  const diff = new Date(targetIso).getTime() - nowMs;
  if (Number.isNaN(diff) || diff <= 0) {
    return { days: 0, hours: 0, minutes: 0, seconds: 0, expired: true };
  }
  const days = Math.floor(diff / (1000 * 60 * 60 * 24));
  const hours = Math.floor((diff / (1000 * 60 * 60)) % 24);
  const minutes = Math.floor((diff / (1000 * 60)) % 60);
  const seconds = Math.floor((diff / 1000) % 60);
  return { days, hours, minutes, seconds, expired: false };
}

function formatTimerClock(totalSec: number): string {
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const StudyJarvisHub: React.FC<StudyJarvisHubProps> = ({
  lang,
  onLangChange,
  exams,
  onExamsChange,
  todos,
  onTodosChange,
  goals,
  onGoalsChange,
  timerSecondsLeft,
  timerTotalSeconds,
  timerRunning,
  timerLabel,
  onStartTimer,
  onToggleTimer,
  onResetTimer,
  accessToken,
  onRequestConfirmation,
  onRunBriefing,
  onAskGideon,
}) => {
  const copy = getGideonCopy(lang);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [customMinutes, setCustomMinutes] = useState(45);

  // Personal Goals State
  const [goalTitle, setGoalTitle] = useState('');
  const [goalCategory, setGoalCategory] =
    useState<StudyGoal['category']>('Academic');
  const [goalDate, setGoalDate] = useState('');
  const [goalFilter, setGoalFilter] = useState<'All' | StudyGoal['category']>('All');

  // Study Corner: Focus Ambient Sound
  const [focusSound, setFocusSound] = useState<FocusSoundMode>('off');
  const [focusVolume, setFocusVolume] = useState(0.25);
  const soundCtxRef = useRef<AudioContext | null>(null);
  const soundGainRef = useRef<GainNode | null>(null);

  // Study Corner: Flashcards
  const [flashTopic, setFlashTopic] = useState('');
  const [flashcards, setFlashcards] = useState<StudyFlashcard[]>([
    {
      question:
        lang === 'si'
          ? 'සක්‍රිය මතක තබා ගැනීම (Active Recall) යනු කුමක්ද?'
          : 'What is Active Recall in effective studying?',
      answer:
        lang === 'si'
          ? 'පොත දෙස බලා සිටිනවා වෙනුවට, මතකයෙන් කරුණු නැවත පරීක්ෂා කරමින් ඉගෙන ගැනීමේ ක්‍රමයයි.'
          : 'Actively testing yourself from memory rather than passively re-reading notes, strengthening neural retrieval pathways.',
    },
  ]);
  const [flippedMap, setFlippedMap] = useState<Record<number, boolean>>({});
  const [generatingCards, setGeneratingCards] = useState(false);

  // Add Exam Form
  const [examTitle, setExamTitle] = useState('');
  const [examDate, setExamDate] = useState('');
  const [examHours, setExamHours] = useState(4);

  // Add Todo Form
  const [todoTitle, setTodoTitle] = useState('');
  const [todoSubject, setTodoSubject] = useState('Physics');
  const [todoTimeSlot, setTodoTimeSlot] = useState('06:00 PM');

  // AI Study Planner + Motivator
  const [planWeakAreas, setPlanWeakAreas] = useState('');
  const [isPlanning, setIsPlanning] = useState(false);
  const [motivation, setMotivation] = useState(
    lang === 'si'
      ? 'සෑම විනාඩියකම අවධානය ඔබගේ ඉලක්කය වෙත යොමු කරන්න. ඔබට මෙය ජයගත හැක!'
      : 'Precision beats panic. Lock in one focused study block right now—Gideon is tracking your pace.'
  );
  const [ttsPlaying, setTtsPlaying] = useState(false);
  const [motivating, setMotivating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Vision Scanner
  const [visionPrompt, setVisionPrompt] = useState(
    lang === 'si'
      ? 'මෙම රූපයේ ඇති කරුණු හෝ ගැටලුව සිංහලෙන් පැහැදිලිව විසඳා දෙන්න.'
      : 'Analyze this note, diagram, or problem step-by-step.'
  );
  const [visionPreview, setVisionPreview] = useState<string | null>(null);
  const [visionBase64, setVisionBase64] = useState<string | null>(null);
  const [visionMime, setVisionMime] = useState('image/jpeg');
  const [visionResult, setVisionResult] = useState('');
  const [visionLoading, setVisionLoading] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const camStreamRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    return () => {
      camStreamRef.current?.getTracks().forEach((t) => t.stop());
      if (soundCtxRef.current) {
        void soundCtxRef.current.close().catch(() => {});
      }
    };
  }, []);

  // Study Corner Web Audio Ambient Focus Noise / 40Hz Binaural Generator
  useEffect(() => {
    if (soundCtxRef.current) {
      void soundCtxRef.current.close().catch(() => {});
      soundCtxRef.current = null;
      soundGainRef.current = null;
    }
    if (focusSound === 'off') return;

    const ctx = new AudioContext();
    const masterGain = ctx.createGain();
    masterGain.gain.value = focusVolume * 0.45;
    masterGain.connect(ctx.destination);
    soundCtxRef.current = ctx;
    soundGainRef.current = masterGain;

    if (focusSound === 'gamma40') {
      // 200Hz left, 240Hz right -> 40Hz Gamma Focus beat + gentle harmonic pad
      const merger = ctx.createChannelMerger(2);
      const oscL = ctx.createOscillator();
      const oscR = ctx.createOscillator();
      const gL = ctx.createGain();
      const gR = ctx.createGain();
      oscL.type = 'sine';
      oscR.type = 'sine';
      oscL.frequency.value = 180;
      oscR.frequency.value = 220;
      gL.gain.value = 0.35;
      gR.gain.value = 0.35;
      oscL.connect(gL);
      oscR.connect(gR);
      gL.connect(merger, 0, 0);
      gR.connect(merger, 0, 1);
      merger.connect(masterGain);
      oscL.start();
      oscR.start();
    } else {
      // Synthesize smooth Brown Study Noise or Soft Rain noise buffer
      const bufferSize = ctx.sampleRate * 3;
      const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const output = noiseBuffer.getChannelData(0);
      let lastOut = 0;
      for (let i = 0; i < bufferSize; i++) {
        const white = Math.random() * 2 - 1;
        lastOut = (lastOut + 0.02 * white) / 1.02;
        output[i] = focusSound === 'brown' ? lastOut * 3.2 : (white * 0.35 + lastOut * 1.4);
      }
      const whiteNoise = ctx.createBufferSource();
      whiteNoise.buffer = noiseBuffer;
      whiteNoise.loop = true;

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = focusSound === 'brown' ? 380 : 1200;

      whiteNoise.connect(filter);
      filter.connect(masterGain);
      whiteNoise.start();
    }

    return () => {
      if (soundCtxRef.current) {
        void soundCtxRef.current.close().catch(() => {});
        soundCtxRef.current = null;
      }
    };
  }, [focusSound]);

  useEffect(() => {
    if (soundGainRef.current && soundCtxRef.current) {
      soundGainRef.current.gain.setTargetAtTime(
        focusVolume * 0.45,
        soundCtxRef.current.currentTime,
        0.04
      );
    }
  }, [focusVolume]);

  const addGoal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!goalTitle.trim()) return;
    const item: StudyGoal = {
      id: `goal-${Date.now()}`,
      title: goalTitle.trim(),
      category: goalCategory,
      progress: 0,
      targetDate: goalDate || undefined,
      completed: false,
    };
    onGoalsChange((prev) => [item, ...prev]);
    setGoalTitle('');
    setGoalDate('');
  };

  const generateFlashcards = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!flashTopic.trim() || generatingCards) return;
    setGeneratingCards(true);
    setErrorMsg(null);
    try {
      const promptText =
        lang === 'si'
          ? `"${flashTopic.trim()}" යන මාතෘකාව සඳහා කෙටි ප්‍රශ්න සහ පිළිතුරු Flashcards 3ක් සිංහලෙන් සාදන්න. JSON array ලෙස පමණක් ලබා දෙන්න: [{"question":"...","answer":"..."}]`
          : `Create 3 concise active-recall study flashcards for "${flashTopic.trim()}". Respond ONLY with a valid JSON array: [{"question":"...","answer":"..."}]`;

      const res = await fetch('/api/gemini/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: [{ role: 'user', text: promptText }],
          model: 'gemini-3.1-flash-lite',
          lang,
          persona: 'tutor',
          useSearch: false,
        }),
      });
      if (!res.ok) {
        const errData = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(errData.error || `Request failed (${res.status})`);
      }
      const reader = res.body?.getReader();
      if (!reader) throw new Error('Flashcard stream unavailable');
      const decoder = new TextDecoder();
      let buf = '';
      let raw = '';
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const blocks = buf.split('\n\n');
        buf = blocks.pop() || '';
        for (const b of blocks) {
          if (!b.startsWith('data:')) continue;
          const evt = JSON.parse(b.slice(5).trim()) as {
            type: string;
            text?: string;
            error?: string;
          };
          if (evt.type === 'error' && evt.error) throw new Error(evt.error);
          if (evt.type === 'text' && evt.text) raw += evt.text;
        }
      }
      const match = raw.match(/\[[\s\S]*\]/);
      if (!match) throw new Error('Could not parse generated flashcards.');
      const parsed = JSON.parse(match[0]) as StudyFlashcard[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        setFlashcards(parsed.slice(0, 5));
        setFlippedMap({});
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to generate flashcards.'
      );
    } finally {
      setGeneratingCards(false);
    }
  };

  const addExam = (e: React.FormEvent) => {
    e.preventDefault();
    if (!examTitle.trim() || !examDate) return;
    onExamsChange((prev) => [
      ...prev,
      {
        id: `ex-${Date.now()}`,
        title: examTitle.trim(),
        examDate,
        targetHoursPerDay: examHours,
      },
    ]);
    setExamTitle('');
    setExamDate('');
  };

  const addTodo = (e: React.FormEvent) => {
    e.preventDefault();
    if (!todoTitle.trim()) return;
    onTodosChange((prev) => [
      ...prev,
      {
        id: `td-${Date.now()}`,
        title: todoTitle.trim(),
        subject: todoSubject.trim() || 'Study',
        timeSlot: todoTimeSlot.trim() || 'Anytime',
        durationMinutes: 45,
        completed: false,
      },
    ]);
    setTodoTitle('');
  };

  const generateAIPlan = async () => {
    const activeExam = exams[0];
    const targetName = activeExam?.title || 'Upcoming Exam & Daily Mastery';
    const daysLeft = activeExam
      ? formatCountdown(activeExam.examDate, nowMs).days
      : 14;

    setIsPlanning(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/gemini/study-plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          examName: targetName,
          daysLeft,
          hoursPerDay: activeExam?.targetHoursPerDay || 4,
          weakAreas: planWeakAreas,
          lang,
        }),
      });
      const data = (await res.json()) as {
        motivation?: string;
        tasks?: Array<{
          title: string;
          subject: string;
          timeSlot: string;
          durationMinutes: number;
        }>;
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || 'Failed to generate study plan');

      if (data.motivation) setMotivation(data.motivation);
      if (data.tasks && data.tasks.length > 0) {
        const mapped: StudyTodoItem[] = data.tasks.map((t, idx) => ({
          id: `ai-${Date.now()}-${idx}`,
          title: t.title,
          subject: t.subject,
          timeSlot: t.timeSlot,
          durationMinutes: t.durationMinutes,
          completed: false,
        }));
        onTodosChange((prev) => [...mapped, ...prev]);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to build study plan.');
    } finally {
      setIsPlanning(false);
    }
  };

  const refreshAiMotivation = async () => {
    if (motivating) return;
    setMotivating(true);
    setErrorMsg(null);
    try {
      const activeExam = exams[0];
      const daysLeft = activeExam
        ? formatCountdown(activeExam.examDate, nowMs).days
        : 14;
      const doneCount = todos.filter((t) => t.completed).length;
      const prompt =
        lang === 'si'
          ? `මට විභාගයට තව දින ${daysLeft} ක් තිබෙනවා (${activeExam?.title || 'Study Goal'}). අද දැනට කාර්යයන් ${doneCount}/${todos.length} ක් අවසන්. සිංහලෙන් කෙටි, බලවත් දිරිගැන්වීමක් ලබා දෙන්න.`
          : `Give me a crisp, high-impact 2-sentence study motivation message for "${
              activeExam?.title || 'my study goal'
            }" (${daysLeft} days left, ${doneCount}/${todos.length} tasks completed today).`;

      const res = await fetch('/api/gemini/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: [{ role: 'user', text: prompt }],
          model: 'gemini-4-hydrogen',
          lang,
          useSearch: false,
        }),
      });
      if (!res.ok) {
        const errData = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(errData.error || `Request failed (${res.status})`);
      }
      const reader = res.body?.getReader();
      if (!reader) throw new Error('Unable to reach AI motivator.');
      const decoder = new TextDecoder();
      let buf = '';
      let text = '';
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const blocks = buf.split('\n\n');
        buf = blocks.pop() || '';
        for (const b of blocks) {
          if (!b.startsWith('data:')) continue;
          const evt = JSON.parse(b.slice(5).trim()) as {
            type: string;
            text?: string;
            error?: string;
          };
          if (evt.type === 'error' && evt.error) throw new Error(evt.error);
          if (evt.type === 'text' && evt.text) text += evt.text;
        }
      }
      if (text.trim()) setMotivation(text.trim());
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to generate motivation.');
    } finally {
      setMotivating(false);
    }
  };

  const speakMotivation = async () => {
    if (!motivation.trim() || ttsPlaying) return;
    setTtsPlaying(true);
    try {
      const res = await fetch('/api/gemini/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: motivation,
          voiceName: 'Kore',
          model: 'gemini-3.8-flash-lite-tts',
          style: 'Encouraging, confident, warm mentor voice',
        }),
      });
      const data = (await res.json()) as { audioDataUrl?: string };
      if (res.ok && data.audioDataUrl) {
        const audio = new Audio(data.audioDataUrl);
        audio.onended = () => setTtsPlaying(false);
        audio.onerror = () => setTtsPlaying(false);
        await audio.play();
      } else {
        throw new Error('TTS unavailable');
      }
    } catch {
      if ('speechSynthesis' in window) {
        const utter = new SpeechSynthesisUtterance(motivation);
        utter.lang = /[\u0D80-\u0DFF]/.test(motivation) ? 'si-LK' : 'en-US';
        utter.onend = () => setTtsPlaying(false);
        utter.onerror = () => setTtsPlaying(false);
        window.speechSynthesis.speak(utter);
      } else {
        setTtsPlaying(false);
      }
    }
  };

  const handleVisionUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const res = reader.result as string;
      setVisionPreview(res);
      const comma = res.indexOf(',');
      if (comma !== -1) {
        setVisionBase64(res.slice(comma + 1));
        setVisionMime(file.type || 'image/jpeg');
      }
    };
    reader.readAsDataURL(file);
  };

  const toggleCamera = async () => {
    if (cameraOpen) {
      camStreamRef.current?.getTracks().forEach((t) => t.stop());
      camStreamRef.current = null;
      setCameraOpen(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true });
      camStreamRef.current = stream;
      setCameraOpen(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
      }, 60);
    } catch {
      setErrorMsg('Camera access unavailable or denied.');
    }
  };

  const captureCameraFrame = () => {
    if (!videoRef.current) return;
    const canvas = document.createElement('canvas');
    canvas.width = videoRef.current.videoWidth || 640;
    canvas.height = videoRef.current.videoHeight || 480;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(videoRef.current, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
    setVisionPreview(dataUrl);
    setVisionBase64(dataUrl.split(',')[1] || null);
    setVisionMime('image/jpeg');
    camStreamRef.current?.getTracks().forEach((t) => t.stop());
    camStreamRef.current = null;
    setCameraOpen(false);
  };

  const analyzeVision = async () => {
    if (!visionBase64 || visionLoading) return;
    setVisionLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/gemini/vision', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: visionBase64,
          mimeType: visionMime,
          prompt: visionPrompt,
          lang,
        }),
      });
      const data = (await res.json()) as { text?: string; error?: string };
      if (!res.ok) throw new Error(data.error || 'Vision analysis failed');
      setVisionResult(data.text || '');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Vision request failed.');
    } finally {
      setVisionLoading(false);
    }
  };

  const completedCount = todos.filter((t) => t.completed).length;
  const completedGoalsCount = goals.filter((g) => g.completed || g.progress >= 100).length;
  const visibleGoals =
    goalFilter === 'All' ? goals : goals.filter((g) => g.category === goalFilter);

  const progressPct =
    timerTotalSeconds > 0
      ? Math.round(((timerTotalSeconds - timerSecondsLeft) / timerTotalSeconds) * 100)
      : 0;
  const ringCircumference = 2 * Math.PI * 56;
  const ringOffset =
    ringCircumference -
    (Math.min(100, Math.max(0, progressPct)) / 100) * ringCircumference;

  return (
    <div className="space-y-6">
      {/* Header Strip with Instant EN / සිංහල Language Switch */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-blue-500/35 bg-[#070B16] px-5 py-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-100">
            {copy.studyCorner.title}
          </h1>
          <p className="mt-0.5 text-xs text-slate-400">{copy.studyCorner.subtitle}</p>
        </div>
        <div className="flex items-center gap-3">
          <div className="grid grid-cols-3 rounded-lg border border-blue-500/35 bg-[#04060D] p-1">
            {(
              [
                { id: 'en', label: 'English' },
                { id: 'si', label: 'සිංහල' },
                { id: 'bilingual', label: 'EN / සිං' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onLangChange(opt.id)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                  lang === opt.id
                    ? 'bg-red-600 text-white'
                    : 'text-slate-400 hover:text-sky-300'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-lg border border-rose-500/40 bg-rose-950/30 px-4 py-2.5 text-xs text-rose-200">
          {errorMsg}
        </div>
      )}

      {/* GOALS & STUDY CORNER ROW */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-stretch">
        {/* Personal Goals Tracker */}
        <section className="lg:col-span-7 rounded-xl border border-blue-500/35 bg-[#070B16] p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Target className="h-5 w-5 text-red-400" />
              <h2 className="text-lg font-semibold text-slate-100">
                {copy.studyCorner.goalsTitle}
              </h2>
            </div>
            <div className="flex flex-wrap items-center gap-1">
              {(['All', 'Academic', 'Skill', 'Career', 'Health'] as const).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setGoalFilter(cat)}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors ${
                    goalFilter === cat
                      ? 'bg-red-600 text-white'
                      : 'border border-blue-500/25 bg-[#04060D] text-slate-400 hover:text-sky-200'
                  }`}
                >
                  {cat}
                </button>
              ))}
              <span className="ml-2 font-mono text-xs text-sky-400 tabular-nums">
                {completedGoalsCount}/{goals.length}
              </span>
            </div>
          </div>

          <form onSubmit={addGoal} className="grid grid-cols-1 gap-2 sm:grid-cols-12">
            <input
              type="text"
              required
              value={goalTitle}
              onChange={(e) => setGoalTitle(e.target.value)}
              placeholder={copy.studyCorner.goalPlaceholder}
              className="sm:col-span-5 rounded-lg border border-blue-500/35 bg-[#04060D] px-3 py-2 text-xs text-slate-100 focus:border-red-500 focus:outline-none"
            />
            <select
              value={goalCategory}
              onChange={(e) =>
                setGoalCategory(e.target.value as StudyGoal['category'])
              }
              className="sm:col-span-3 rounded-lg border border-blue-500/35 bg-[#04060D] px-2.5 py-2 text-xs text-slate-100 focus:border-red-500 focus:outline-none"
            >
              <option value="Academic">Academic</option>
              <option value="Skill">Skill</option>
              <option value="Career">Career</option>
              <option value="Health">Health</option>
            </select>
            <input
              type="date"
              value={goalDate}
              onChange={(e) => setGoalDate(e.target.value)}
              className="sm:col-span-2 rounded-lg border border-blue-500/35 bg-[#04060D] px-2 py-2 text-xs text-slate-100 focus:border-red-500 focus:outline-none"
            />
            <button
              type="submit"
              className="sm:col-span-2 inline-flex items-center justify-center gap-1 rounded-lg bg-red-600 px-3 py-2 text-xs font-semibold text-white hover:bg-red-500 whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add</span>
            </button>
          </form>

          <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
            {visibleGoals.length === 0 ? (
              <p className="text-xs text-slate-500 py-3">
                No goals in this category yet. Set your first milestone above.
              </p>
            ) : (
              visibleGoals.map((g) => (
                <div
                  key={g.id}
                  className="rounded-lg border border-blue-500/25 bg-[#04060D] p-3.5 space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p
                        className={`text-sm font-medium ${
                          g.completed ? 'line-through text-slate-500' : 'text-slate-100'
                        }`}
                      >
                        {g.title}
                      </p>
                      <p className="font-mono text-[11px] text-slate-400 mt-0.5">
                        {g.category}
                        {g.targetDate ? ` · Target ${g.targetDate}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          onAskGideon(
                            lang === 'si'
                              ? `මගේ "${g.title}" (${g.category}) ඉලක්කය ජය ගැනීමට පියවරෙන් පියවර සැලැස්මක් සිංහලෙන් සාදා දෙන්න.`
                              : `Create a concrete step-by-step action plan to achieve my goal: "${g.title}" (${g.category}).`
                          )
                        }
                        className="rounded border border-blue-500/40 bg-[#070B16] px-2 py-1 text-[10px] font-medium text-sky-300 hover:border-sky-400"
                      >
                        AI Steps
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onGoalsChange((prev) => prev.filter((item) => item.id !== g.id))
                        }
                        className="text-slate-500 hover:text-rose-400"
                        aria-label="Delete goal"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center gap-3">
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={5}
                      value={g.progress}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        onGoalsChange((prev) =>
                          prev.map((item) =>
                            item.id === g.id
                              ? { ...item, progress: val, completed: val >= 100 }
                              : item
                          )
                        );
                      }}
                      className="flex-1 accent-red-500"
                    />
                    <span className="font-mono text-xs text-sky-300 tabular-nums w-10 text-right">
                      {g.progress}%
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>

        {/* Study Corner: Ambient Focus Sound + Active Recall Flashcards */}
        <section className="lg:col-span-5 rounded-xl border border-red-500/35 bg-[#070B16] p-6 space-y-4 flex flex-col justify-between">
          {/* Focus Ambient Sound */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-2 text-sm font-semibold text-slate-100">
                <Headphones className="h-4 w-4 text-sky-400" />
                {copy.studyCorner.focusSoundTitle}
              </span>
              <span className="font-mono text-[10px] text-emerald-400">FREE DSP</span>
            </div>

            <div className="grid grid-cols-4 gap-1.5">
              {(
                [
                  { id: 'off', label: 'Mute' },
                  { id: 'gamma40', label: '40Hz Focus' },
                  { id: 'brown', label: 'Brown Study' },
                  { id: 'rain', label: 'Soft Rain' },
                ] as const
              ).map((snd) => (
                <button
                  key={snd.id}
                  type="button"
                  onClick={() => setFocusSound(snd.id)}
                  className={`rounded-lg py-1.5 text-[11px] font-medium border transition-colors ${
                    focusSound === snd.id
                      ? 'border-red-500 bg-red-600 text-white'
                      : 'border-blue-500/30 bg-[#04060D] text-slate-300 hover:border-sky-400'
                  }`}
                >
                  {snd.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2.5 pt-1">
              {focusSound === 'off' ? (
                <VolumeX className="h-3.5 w-3.5 text-slate-500" />
              ) : (
                <Volume2 className="h-3.5 w-3.5 text-sky-400" />
              )}
              <input
                type="range"
                min={0.05}
                max={0.8}
                step={0.05}
                value={focusVolume}
                onChange={(e) => setFocusVolume(Number(e.target.value))}
                className="flex-1 accent-sky-400"
              />
              <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                {Math.round(focusVolume * 100)}%
              </span>
            </div>
          </div>

          {/* Active Recall Flashcards */}
          <div className="border-t border-blue-500/25 pt-4 space-y-3">
            <div className="flex items-center gap-2">
              <Layers className="h-4 w-4 text-red-400" />
              <h3 className="text-sm font-semibold text-slate-100">
                {copy.studyCorner.flashcardsTitle}
              </h3>
            </div>

            <form onSubmit={generateFlashcards} className="flex gap-2">
              <input
                type="text"
                value={flashTopic}
                onChange={(e) => setFlashTopic(e.target.value)}
                placeholder={
                  lang === 'si'
                    ? 'මාතෘකාව (උදා: ප්‍රභාසංශ්ලේෂණය, Newton Laws)...'
                    : 'Topic (e.g., Thermodynamics, Python OOP)...'
                }
                className="flex-1 rounded-lg border border-blue-500/35 bg-[#04060D] px-3 py-1.5 text-xs text-slate-100 focus:border-red-500 focus:outline-none"
              />
              <button
                type="submit"
                disabled={generatingCards || !flashTopic.trim()}
                className="inline-flex items-center gap-1 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-500 disabled:opacity-50 whitespace-nowrap"
              >
                {generatingCards ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5" />
                )}
                Cards
              </button>
            </form>

            <div className="space-y-2 max-h-40 overflow-y-auto pr-1">
              {flashcards.map((fc, idx) => {
                const flipped = Boolean(flippedMap[idx]);
                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() =>
                      setFlippedMap((prev) => ({ ...prev, [idx]: !prev[idx] }))
                    }
                    className={`w-full rounded-lg border p-3 text-left text-xs transition-colors ${
                      flipped
                        ? 'border-sky-500/50 bg-sky-950/25 text-sky-100'
                        : 'border-red-500/35 bg-[#04060D] text-slate-200 hover:border-red-400'
                    }`}
                  >
                    <div className="font-mono text-[10px] uppercase tracking-wider text-slate-400 mb-1">
                      {flipped ? 'Answer (Tap to flip)' : 'Question (Tap to reveal)'}
                    </div>
                    <p className="leading-relaxed">
                      {flipped ? fc.answer : fc.question}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>
        </section>
      </div>

      {/* Middle Row: Exam Day Counters + Exam Focus Timer + Motivator */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-stretch">
        {/* Exam Day Counter */}
        <section className="lg:col-span-5 rounded-xl border border-blue-500/35 bg-[#070B16] p-6 flex flex-col justify-between gap-4">
          <div>
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <CalendarClock className="h-5 w-5 text-red-400" />
                <h2 className="text-lg font-semibold text-slate-100">
                  {copy.studyCorner.examTitle}
                </h2>
              </div>
              <span className="font-mono text-xs text-slate-400">
                {exams.length} tracked
              </span>
            </div>

            <div className="mt-4 space-y-3 max-h-60 overflow-y-auto pr-1">
              {exams.length === 0 ? (
                <p className="text-sm text-slate-500">
                  Add your target exam date below to activate the live countdown.
                </p>
              ) : (
                exams.map((ex) => {
                  const cd = formatCountdown(ex.examDate, nowMs);
                  const urgency =
                    cd.expired || cd.days <= 7
                      ? 'text-rose-400'
                      : cd.days <= 30
                      ? 'text-sky-400'
                      : 'text-emerald-400';
                  return (
                    <div
                      key={ex.id}
                      className="rounded-lg border border-blue-500/25 bg-[#04060D] p-3.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-sm font-semibold text-slate-100">
                            {ex.title}
                          </p>
                          <p className="text-xs text-slate-400 mt-0.5">
                            {new Date(ex.examDate).toLocaleDateString()} · Goal{' '}
                            {ex.targetHoursPerDay}h/day
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            onExamsChange((prev) => prev.filter((i) => i.id !== ex.id))
                          }
                          className="text-slate-500 hover:text-rose-400"
                          aria-label="Remove exam"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <div className="mt-2.5 flex items-baseline justify-between">
                        <span className="font-mono text-xl font-bold text-slate-100">
                          {cd.days}d {String(cd.hours).padStart(2, '0')}h{' '}
                          {String(cd.minutes).padStart(2, '0')}m{' '}
                          {String(cd.seconds).padStart(2, '0')}s
                        </span>
                        <span className={`font-mono text-xs ${urgency}`}>
                          {cd.expired
                            ? 'Exam Day'
                            : cd.days <= 7
                            ? 'Critical'
                            : cd.days <= 30
                            ? 'Approaching'
                            : 'On Track'}
                        </span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          <form onSubmit={addExam} className="border-t border-blue-500/25 pt-4 space-y-2.5">
            <input
              type="text"
              required
              value={examTitle}
              onChange={(e) => setExamTitle(e.target.value)}
              placeholder="Exam name (e.g., A/L Physics Paper II)"
              className="w-full rounded-lg border border-blue-500/35 bg-[#04060D] px-3 py-2 text-xs text-slate-100 focus:border-red-500 focus:outline-none"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="datetime-local"
                required
                value={examDate}
                onChange={(e) => setExamDate(e.target.value)}
                className="rounded-lg border border-blue-500/35 bg-[#04060D] px-3 py-2 text-xs text-slate-100 focus:border-red-500 focus:outline-none"
              />
              <div className="flex gap-2">
                <input
                  type="number"
                  min={1}
                  max={16}
                  value={examHours}
                  onChange={(e) => setExamHours(Number(e.target.value) || 4)}
                  title="Target study hours per day"
                  className="w-16 rounded-lg border border-blue-500/35 bg-[#04060D] px-2.5 py-2 font-mono text-xs text-slate-100 focus:border-red-500 focus:outline-none"
                />
                <button
                  type="submit"
                  className="flex-1 rounded-lg bg-red-600 px-3 py-2 text-xs font-semibold text-white hover:bg-red-500 whitespace-nowrap"
                >
                  Add Exam
                </button>
              </div>
            </div>
          </form>
        </section>

        {/* Exam & Focus Timer */}
        <section className="lg:col-span-4 rounded-xl border border-blue-500/35 bg-[#070B16] p-6 flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Clock className="h-5 w-5 text-sky-400" />
              <h2 className="text-lg font-semibold text-slate-100">
                {copy.studyCorner.timerTitle}
              </h2>
            </div>
            <span className="font-mono text-xs text-red-400">{timerLabel}</span>
          </div>

          <div className="flex flex-col items-center justify-center py-2">
            <div className="relative flex items-center justify-center">
              <svg className="h-36 w-36 -rotate-90" viewBox="0 0 128 128">
                <circle
                  cx="64"
                  cy="64"
                  r="56"
                  fill="none"
                  stroke="#1E293B"
                  strokeWidth="8"
                />
                <circle
                  cx="64"
                  cy="64"
                  r="56"
                  fill="none"
                  stroke="#EF4444"
                  strokeWidth="8"
                  strokeLinecap="round"
                  strokeDasharray={ringCircumference}
                  strokeDashoffset={ringOffset}
                  className="transition-all duration-300"
                />
              </svg>
              <div className="absolute text-center">
                <p className="font-mono text-3xl font-bold text-slate-100">
                  {formatTimerClock(timerSecondsLeft)}
                </p>
                <p className="text-[11px] text-slate-400">
                  {timerRunning ? 'Active' : 'Paused'}
                </p>
              </div>
            </div>

            <div className="mt-4 flex items-center gap-2.5">
              <button
                type="button"
                onClick={onToggleTimer}
                className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-500"
              >
                {timerRunning ? (
                  <>
                    <Pause className="h-3.5 w-3.5" />
                    Pause
                  </>
                ) : (
                  <>
                    <Play className="h-3.5 w-3.5" />
                    Start
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={onResetTimer}
                className="inline-flex items-center gap-1.5 rounded-lg border border-blue-500/35 bg-[#04060D] px-3.5 py-2 text-xs font-medium text-slate-200 hover:border-sky-400"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset
              </button>
            </div>
          </div>

          <div className="space-y-2 border-t border-blue-500/25 pt-3">
            <div className="grid grid-cols-4 gap-1.5">
              {[
                { mins: 25, label: '25m Focus' },
                { mins: 50, label: '50m Deep' },
                { mins: 90, label: '90m Exam' },
                { mins: 5, label: '5m Break' },
              ].map((p) => (
                <button
                  key={p.mins}
                  type="button"
                  onClick={() => onStartTimer(p.mins, p.label)}
                  className="rounded-lg border border-blue-500/30 bg-[#04060D] py-1.5 text-[11px] font-medium text-slate-300 hover:border-red-500/60 hover:text-red-300"
                >
                  {p.label}
                </button>
              ))}
            </div>
            <div className="flex gap-2">
              <input
                type="number"
                min={1}
                max={240}
                value={customMinutes}
                onChange={(e) => setCustomMinutes(Number(e.target.value) || 25)}
                className="w-20 rounded-lg border border-blue-500/35 bg-[#04060D] px-2.5 py-1.5 font-mono text-xs text-slate-100"
              />
              <button
                type="button"
                onClick={() =>
                  onStartTimer(customMinutes, `${customMinutes}m Custom`)
                }
                className="flex-1 rounded-lg border border-blue-500/35 bg-[#04060D] px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-sky-400"
              >
                Set Custom Timer
              </button>
            </div>
          </div>
        </section>

        {/* Motivator & Briefing */}
        <section className="lg:col-span-3 rounded-xl border border-red-500/35 bg-[#070B16] p-6 flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <Flame className="h-5 w-5 text-red-400" />
              <h2 className="text-lg font-semibold text-slate-100">
                {copy.studyCorner.motivatorTitle}
              </h2>
            </div>

            <div className="rounded-xl border border-blue-500/25 bg-[#04060D] p-4">
              <p className="text-sm leading-relaxed text-slate-200">{motivation}</p>
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={refreshAiMotivation}
                disabled={motivating}
                className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg border border-blue-500/35 bg-[#04060D] px-2.5 py-2 text-xs font-medium text-sky-300 hover:border-sky-400"
              >
                {motivating ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5" />
                )}
                <span>AI Boost</span>
              </button>
              <button
                type="button"
                onClick={speakMotivation}
                disabled={ttsPlaying}
                className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg border border-red-500/35 bg-[#04060D] px-2.5 py-2 text-xs font-medium text-slate-100 hover:border-red-400"
              >
                <Volume2 className="h-3.5 w-3.5 text-red-400" />
                <span>{ttsPlaying ? 'Speaking...' : 'Speak'}</span>
              </button>
            </div>
          </div>

          <div className="border-t border-blue-500/25 pt-4 space-y-2.5">
            <p className="text-xs font-medium text-slate-400">
              Daily Executive Briefing
            </p>
            <button
              type="button"
              onClick={onRunBriefing}
              className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-500"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>Run Daily Briefing</span>
            </button>
          </div>
        </section>
      </div>

      {/* Bottom Row: Day Plan & AI Study Planner + Vision Scanner */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
        {/* Day Plan & Study To-Do List */}
        <section className="lg:col-span-7 rounded-xl border border-blue-500/35 bg-[#070B16] p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-blue-500/25 pb-4">
            <div>
              <div className="flex items-center gap-2">
                <BookOpen className="h-5 w-5 text-sky-400" />
                <h3 className="text-lg font-semibold text-slate-100">
                  {copy.studyCorner.dayPlanTitle}
                </h3>
              </div>
              <p className="mt-0.5 text-xs text-slate-400">
                {completedCount} of {todos.length} completed today
              </p>
            </div>

            <div className="flex items-center gap-2">
              <input
                type="text"
                value={planWeakAreas}
                onChange={(e) => setPlanWeakAreas(e.target.value)}
                placeholder="Focus topics (optional)..."
                className="w-44 rounded-lg border border-blue-500/35 bg-[#04060D] px-3 py-1.5 text-xs text-slate-100 focus:border-red-500 focus:outline-none"
              />
              <button
                type="button"
                onClick={generateAIPlan}
                disabled={isPlanning}
                className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-red-500 disabled:opacity-50 whitespace-nowrap"
              >
                {isPlanning ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5" />
                )}
                <span>AI Build Day Plan</span>
              </button>
            </div>
          </div>

          <form onSubmit={addTodo} className="grid grid-cols-1 gap-2 sm:grid-cols-12">
            <input
              type="text"
              required
              value={todoTitle}
              onChange={(e) => setTodoTitle(e.target.value)}
              placeholder="Add study topic or daily task (English or සිංහල)..."
              className="sm:col-span-6 rounded-lg border border-blue-500/35 bg-[#04060D] px-3 py-2 text-xs text-slate-100 focus:border-red-500 focus:outline-none"
            />
            <input
              type="text"
              value={todoSubject}
              onChange={(e) => setTodoSubject(e.target.value)}
              placeholder="Subject"
              className="sm:col-span-2 rounded-lg border border-blue-500/35 bg-[#04060D] px-3 py-2 text-xs text-slate-100 focus:border-red-500 focus:outline-none"
            />
            <input
              type="text"
              value={todoTimeSlot}
              onChange={(e) => setTodoTimeSlot(e.target.value)}
              placeholder="Time"
              className="sm:col-span-2 rounded-lg border border-blue-500/35 bg-[#04060D] px-3 py-2 text-xs text-slate-100 focus:border-red-500 focus:outline-none"
            />
            <button
              type="submit"
              className="sm:col-span-2 inline-flex items-center justify-center gap-1 rounded-lg border border-blue-500/40 bg-[#04060D] px-3 py-2 text-xs font-medium text-sky-300 hover:border-sky-400"
            >
              <Plus className="h-3.5 w-3.5" />
              Add
            </button>
          </form>

          <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
            {todos.length === 0 ? (
              <p className="text-sm text-slate-500 py-4">
                Your day plan is empty. Add a study block or click AI Build Day Plan above.
              </p>
            ) : (
              todos.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-3 rounded-lg border border-blue-500/25 bg-[#04060D] px-4 py-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <button
                      type="button"
                      onClick={() =>
                        onTodosChange((prev) =>
                          prev.map((t) =>
                            t.id === item.id ? { ...t, completed: !t.completed } : t
                          )
                        )
                      }
                      className={`h-4 w-4 shrink-0 rounded border flex items-center justify-center ${
                        item.completed
                          ? 'border-red-500 bg-red-600 text-white'
                          : 'border-slate-600'
                      }`}
                    >
                      {item.completed && <Check className="h-3 w-3" />}
                    </button>
                    <div className="min-w-0">
                      <p
                        className={`truncate text-sm ${
                          item.completed
                            ? 'line-through text-slate-500'
                            : 'text-slate-100'
                        }`}
                      >
                        {item.title}
                      </p>
                      <p className="text-xs text-slate-400">
                        {item.subject} · {item.timeSlot} · {item.durationMinutes}m
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {accessToken && (
                      <button
                        type="button"
                        onClick={() =>
                          onRequestConfirmation({
                            title: 'Sync to Google Tasks?',
                            description: `Add "${item.title}" (${item.timeSlot}) to your Google Tasks list?`,
                            confirmLabel: 'Sync Task',
                            onConfirm: async () => {
                              await createTask(
                                accessToken,
                                item.title,
                                `${item.subject} · ${item.timeSlot}`
                              );
                            },
                          })
                        }
                        className="text-xs text-sky-400 hover:underline"
                      >
                        Sync
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        onTodosChange((prev) => prev.filter((t) => t.id !== item.id))
                      }
                      className="text-slate-500 hover:text-rose-400"
                      aria-label="Delete item"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>

        {/* Vision & Study Note Scanner */}
        <section className="lg:col-span-5 rounded-xl border border-blue-500/35 bg-[#070B16] p-6 space-y-4">
          <div>
            <h3 className="text-lg font-semibold text-slate-100">
              {copy.studyCorner.visionTitle}
            </h3>
            <p className="mt-0.5 text-xs text-slate-400">
              Snap a textbook problem, Sinhala/English note, or code screen for instant analysis.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-blue-500/35 bg-[#04060D] px-3 py-2 text-xs font-medium text-slate-200 hover:border-red-500/60">
              <Upload className="h-3.5 w-3.5 text-red-400" />
              <span>Upload Image</span>
              <input
                type="file"
                accept="image/*"
                onChange={handleVisionUpload}
                className="hidden"
              />
            </label>
            <button
              type="button"
              onClick={toggleCamera}
              className="inline-flex items-center gap-1.5 rounded-lg border border-blue-500/35 bg-[#04060D] px-3 py-2 text-xs font-medium text-slate-200 hover:border-sky-400"
            >
              <Camera className="h-3.5 w-3.5 text-sky-400" />
              <span>{cameraOpen ? 'Close Camera' : 'Use Camera'}</span>
            </button>
          </div>

          {cameraOpen && (
            <div className="space-y-2">
              <video
                ref={videoRef}
                autoPlay
                playsInline
                className="w-full rounded-lg border border-blue-500/35 bg-black"
              />
              <button
                type="button"
                onClick={captureCameraFrame}
                className="w-full rounded-lg bg-blue-600 py-2 text-xs font-semibold text-white hover:bg-blue-500"
              >
                Capture Frame
              </button>
            </div>
          )}

          {visionPreview && !cameraOpen && (
            <img
              src={visionPreview}
              alt="Scanned input preview"
              className="max-h-44 w-full rounded-lg border border-blue-500/30 object-contain bg-[#04060D]"
            />
          )}

          <input
            type="text"
            value={visionPrompt}
            onChange={(e) => setVisionPrompt(e.target.value)}
            placeholder="Ask Gideon what to extract or solve..."
            className="w-full rounded-lg border border-blue-500/35 bg-[#04060D] px-3 py-2 text-xs text-slate-100 focus:border-red-500 focus:outline-none"
          />

          <button
            type="button"
            onClick={analyzeVision}
            disabled={!visionBase64 || visionLoading}
            className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-500 disabled:opacity-50"
          >
            {visionLoading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Sparkles className="h-3.5 w-3.5" />
            )}
            <span>Analyze with Gideon Vision</span>
          </button>

          {visionResult && (
            <div className="rounded-lg border border-blue-500/30 bg-[#04060D] p-3.5 text-xs leading-relaxed text-slate-200 whitespace-pre-wrap max-h-56 overflow-y-auto">
              {visionResult}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
