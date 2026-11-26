import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import { BiometricLockOverlay } from './components/BiometricLockOverlay';
import {
  CommandPaletteAction,
  CommandPaletteModal,
} from './components/CommandPaletteModal';
import { ConfirmActionModal } from './components/ConfirmActionModal';
import { CyberSecurityHub } from './components/CyberSecurityHub';
import { DeviceControlDeck } from './components/DeviceControlDeck';
import { GideonSuperCommandCenter } from './components/GideonSuperCommandCenter';
import { LiveVoiceConsole } from './components/LiveVoiceConsole';
import { MusicMixStudio } from './components/MusicMixStudio';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallBanner';
import { StudyJarvisHub } from './components/StudyJarvisHub';
import { TimeVaultConsole } from './components/TimeVaultConsole';
import { WorkspaceHub } from './components/WorkspaceHub';
import { googleSignIn, initAuth, logout } from './lib/firebaseAuth';
import { getGideonCopy } from './lib/i18n';
import {
  authenticateWithBiometric,
  enrollDeviceBiometric,
  fetchEnrolledCredentials,
  revokeEnrolledCredential,
} from './lib/webauthnClient';
import {
  clearLocalMemory,
  clearMemoryBackend,
  addMemoryFactRemote,
  deleteMemoryFactRemote,
  fetchMemoryFromBackend,
  loadLocalMemory,
  saveLocalMemory,
  syncMemoryToBackend,
} from './lib/memoryClient';
import {
  BiometricLockSettings,
  ChatMessage,
  DeviceCommandEvent,
  DeviceType,
  EnrolledBiometricCredential,
  ExamCountdown,
  GideonModel,
  LanguageMode,
  MemoryFact,
  PairedDevice,
  PendingConfirmation,
  PowerMode,
  StudyGoal,
  StudyTodoItem,
} from './types';

type ActiveTab =
  | 'command'
  | 'vault'
  | 'voice'
  | 'music'
  | 'planner'
  | 'security'
  | 'devices'
  | 'workspace';

function detectDefaultDeviceType(): DeviceType {
  const ua = navigator.userAgent.toLowerCase();
  const w = window.innerWidth;
  if (/iphone|android.*mobile/.test(ua) || w < 640) return 'mobile';
  if (/ipad|tablet/.test(ua) || (w >= 640 && w < 1024)) return 'tablet';
  if (/macintosh|windows|linux/.test(ua) && navigator.maxTouchPoints > 0) return 'laptop';
  return 'pc';
}

function getOrCreateDeviceId(): string {
  const key = 'gideon_device_id';
  const existing = localStorage.getItem(key);
  if (existing) return existing;
  const fresh = `dev-${Math.random().toString(36).slice(2, 10)}`;
  localStorage.setItem(key, fresh);
  return fresh;
}

function loadStoredJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('command');
  const [hudFullscreen, setHudFullscreen] = useState(false);
  const [lang, setLang] = useState<LanguageMode>('bilingual');
  const [model, setModel] = useState<GideonModel>('gemini-4-hydrogen');
  const [powerMode, setPowerMode] = useState<PowerMode>(() =>
    loadStoredJson<PowerMode>('gideon_power_mode', 'auto')
  );
  const [localBatteryPct, setLocalBatteryPct] = useState<number | null>(null);
  const [localCharging, setLocalCharging] = useState<boolean | null>(null);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);

  const initialWelcomeMessage = useMemo<ChatMessage>(
    () => ({
      id: 'welcome-1',
      role: 'model',
      timestamp: Date.now(),
      model: 'gemini-4-hydrogen',
      text: 'Welcome to the Time Vault. I am Gideon.\n\nආයුබෝවන්. මම ගිඩියන් — S.T.A.R. Labs Time Vault AI. Speak or write in English or සිංහල, manage your Study Plan & Exam Countdown, run J.A.R.V.I.S. briefings (⌘K), create music, control paired devices, or connect Google Workspace.',
    }),
    []
  );

  const [messages, setMessages] = useState<ChatMessage[]>(() => [initialWelcomeMessage]);
  const [memoryFacts, setMemoryFacts] = useState<MemoryFact[]>([]);
  const [memorySyncedAt, setMemorySyncedAt] = useState<number | null>(null);

  // Auth state (token stays strictly in-memory via firebaseAuth)
  const [user, setUser] = useState<User | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [needsAuth, setNeedsAuth] = useState(true);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [workspaceContext, setWorkspaceContext] = useState('');
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirmation | null>(null);
  const [queuedPrompt, setQueuedPrompt] = useState<string | null>(null);

  // Study Planner, Exam Countdown & Timer state
  const [exams, setExams] = useState<ExamCountdown[]>(() =>
    loadStoredJson<ExamCountdown[]>('gideon_exams', [
      {
        id: 'ex-default',
        title: 'Final Examination Target',
        examDate: new Date(Date.now() + 21 * 24 * 60 * 60 * 1000)
          .toISOString()
          .slice(0, 16),
        targetHoursPerDay: 4,
      },
    ])
  );
  const [todos, setTodos] = useState<StudyTodoItem[]>(() =>
    loadStoredJson<StudyTodoItem[]>('gideon_study_todos', [
      {
        id: 'td-1',
        title: 'Review core concepts & past paper questions',
        subject: 'Core Study',
        timeSlot: '06:00 PM',
        durationMinutes: 50,
        completed: false,
      },
    ])
  );
  const [goals, setGoals] = useState<StudyGoal[]>(() =>
    loadStoredJson<StudyGoal[]>('gideon_goals', [
      {
        id: 'goal-1',
        title: 'Complete Daily Focus Target & Past Papers',
        category: 'Academic',
        progress: 40,
        targetDate: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000)
          .toISOString()
          .slice(0, 10),
        completed: false,
      },
      {
        id: 'goal-2',
        title: 'Build Real-Time Bilingual AI Command Skills',
        category: 'Skill',
        progress: 65,
        targetDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)
          .toISOString()
          .slice(0, 10),
        completed: false,
      },
    ])
  );

  const [timerTotalSeconds, setTimerTotalSeconds] = useState(25 * 60);
  const [timerSecondsLeft, setTimerSecondsLeft] = useState(25 * 60);
  const [timerRunning, setTimerRunning] = useState(false);
  const [timerLabel, setTimerLabel] = useState('25m Focus');

  // Device Mesh state
  const [vaultCode, setVaultCode] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    return (params.get('vault') || 'STAR-VAULT-01').toUpperCase();
  });
  const [deviceId] = useState(() => getOrCreateDeviceId());
  const [deviceName, setDeviceName] = useState(
    () => localStorage.getItem('gideon_device_name') || 'Time Vault Terminal'
  );
  const [deviceType, setDeviceType] = useState<DeviceType>(detectDefaultDeviceType);
  const [devices, setDevices] = useState<PairedDevice[]>([]);
  const [meshConnected, setMeshConnected] = useState(false);
  const [wakeLockActive, setWakeLockActive] = useState(false);
  const [fullscreenActive, setFullscreenActive] = useState(false);
  const [dimmerActive, setDimmerActive] = useState(false);
  const [deviceLogs, setDeviceLogs] = useState<string[]>([]);
  const [toastBanner, setToastBanner] = useState<string | null>(null);
  const [musicSignal, setMusicSignal] = useState<{
    action: 'toggle' | 'next';
    seq: number;
  } | null>(null);

  // WebAuthn Biometric Local Session Security
  const [biometricSettings, setBiometricSettings] = useState<BiometricLockSettings>(
    () =>
      loadStoredJson<BiometricLockSettings>('gideon_biometric_settings', {
        requireOnLaunch: false,
        autoLockMinutes: 0,
        enrolledCredentialIds: [],
      })
  );
  const [enrolledCredentials, setEnrolledCredentials] = useState<
    EnrolledBiometricCredential[]
  >([]);
  const [vaultToken, setVaultToken] = useState<string | null>(null);
  const [biometricLocked, setBiometricLocked] = useState<boolean>(() => {
    const initial = loadStoredJson<BiometricLockSettings>(
      'gideon_biometric_settings',
      { requireOnLaunch: false, autoLockMinutes: 0, enrolledCredentialIds: [] }
    );
    return initial.requireOnLaunch && initial.enrolledCredentialIds.length > 0;
  });
  const [biometricError, setBiometricError] = useState<string | null>(null);

  const meshWsRef = useRef<WebSocket | null>(null);
  const wakeLockSentinelRef = useRef<WakeLockSentinel | null>(null);
  const hydratedScopeRef = useRef<string | null>(null);

  const operatorName = useMemo(() => {
    const display = user?.displayName?.trim();
    if (display) return display.split(' ')[0];
    if (user?.email) return user.email.split('@')[0];
    return lang === 'si' ? 'මෙහෙයුම්කරු' : 'Commander';
  }, [user, lang]);

  const memoryScope = useMemo(
    () => (user?.uid ? `user-${user.uid}` : `vault-${vaultCode}`),
    [user?.uid, vaultCode]
  );

  const isEcoActive =
    powerMode === 'eco' ||
    (powerMode === 'auto' &&
      localBatteryPct !== null &&
      localCharging === false &&
      localBatteryPct <= 25);

  useEffect(() => {
    localStorage.setItem('gideon_device_name', deviceName);
  }, [deviceName]);

  useEffect(() => {
    localStorage.setItem('gideon_power_mode', JSON.stringify(powerMode));
  }, [powerMode]);

  // Monitor live local device battery for Power-Friendly Eco AI
  useEffect(() => {
    let cancelled = false;
    let batteryObj: {
      level: number;
      charging: boolean;
      addEventListener?: (ev: string, fn: () => void) => void;
      removeEventListener?: (ev: string, fn: () => void) => void;
    } | null = null;

    const syncBatteryTelemetry = () => {
      if (!batteryObj || cancelled) return;
      const pct = Math.round(batteryObj.level * 100);
      setLocalBatteryPct(pct);
      setLocalCharging(batteryObj.charging);
      if (meshWsRef.current?.readyState === WebSocket.OPEN) {
        meshWsRef.current.send(
          JSON.stringify({
            type: 'telemetry',
            telemetry: {
              batteryLevel: batteryObj.level,
              charging: batteryObj.charging,
            },
          })
        );
      }
    };

    const navAny = navigator as unknown as {
      getBattery?: () => Promise<typeof batteryObj>;
    };
    if (navAny.getBattery) {
      navAny
        .getBattery()
        .then((bat) => {
          if (!bat || cancelled) return;
          batteryObj = bat;
          syncBatteryTelemetry();
          bat.addEventListener?.('levelchange', syncBatteryTelemetry);
          bat.addEventListener?.('chargingchange', syncBatteryTelemetry);
        })
        .catch(() => {
          // Battery API unavailable
        });
    }

    return () => {
      cancelled = true;
      batteryObj?.removeEventListener?.('levelchange', syncBatteryTelemetry);
      batteryObj?.removeEventListener?.('chargingchange', syncBatteryTelemetry);
    };
  }, []);

  // Hydrate persistent memory from frontend cache + backend store per signed-in user / vault scope
  useEffect(() => {
    let cancelled = false;
    hydratedScopeRef.current = null;

    const localSnap = loadLocalMemory(memoryScope);
    if (localSnap) {
      setMemoryFacts(Array.isArray(localSnap.facts) ? localSnap.facts : []);
      if (Array.isArray(localSnap.chatHistory) && localSnap.chatHistory.length > 0) {
        setMessages(localSnap.chatHistory);
      }
      if (Array.isArray(localSnap.goals) && localSnap.goals.length > 0) {
        setGoals(localSnap.goals);
      }
      if (Array.isArray(localSnap.exams) && localSnap.exams.length > 0) {
        setExams(localSnap.exams);
      }
      if (Array.isArray(localSnap.todos) && localSnap.todos.length > 0) {
        setTodos(localSnap.todos);
      }
      if (localSnap.settings?.lang) setLang(localSnap.settings.lang);
      if (localSnap.settings?.model) setModel(localSnap.settings.model);
      if (localSnap.settings?.powerMode) setPowerMode(localSnap.settings.powerMode);
      if (localSnap.updatedAt) setMemorySyncedAt(localSnap.updatedAt);
    } else {
      setMemoryFacts([]);
    }

    void fetchMemoryFromBackend(memoryScope).then((remoteSnap) => {
      if (cancelled) return;
      if (remoteSnap) {
        const localUpdated = localSnap?.updatedAt ?? 0;
        const remoteNewerOrNoLocal = !localSnap || remoteSnap.updatedAt >= localUpdated;

        setMemoryFacts((prev) => {
          const map = new Map<string, MemoryFact>();
          for (const f of remoteSnap.facts || []) map.set(f.id, f);
          for (const f of prev) if (!map.has(f.id)) map.set(f.id, f);
          return Array.from(map.values()).sort((a, b) => b.createdAt - a.createdAt);
        });

        if (remoteNewerOrNoLocal) {
          if (remoteSnap.chatHistory?.length > 1) {
            setMessages(remoteSnap.chatHistory);
          }
          if (remoteSnap.goals?.length > 0) {
            setGoals(remoteSnap.goals);
          }
          if (remoteSnap.exams?.length > 0) {
            setExams(remoteSnap.exams);
          }
          if (remoteSnap.todos?.length > 0) {
            setTodos(remoteSnap.todos);
          }
          if (remoteSnap.settings?.lang) setLang(remoteSnap.settings.lang);
          if (remoteSnap.settings?.model) setModel(remoteSnap.settings.model);
          if (remoteSnap.settings?.powerMode) setPowerMode(remoteSnap.settings.powerMode);
        }
        setMemorySyncedAt(remoteSnap.updatedAt || Date.now());
      }
      hydratedScopeRef.current = memoryScope;
    });

    return () => {
      cancelled = true;
    };
  }, [memoryScope]);

  // Debounced hybrid sync (localStorage + backend JSON store)
  useEffect(() => {
    if (hydratedScopeRef.current !== memoryScope) return;
    const payload = {
      scope: memoryScope,
      facts: memoryFacts,
      chatHistory: messages.slice(-60),
      goals,
      exams,
      todos,
      settings: {
        lang,
        model,
        powerMode,
        autoSpeak: false,
      },
    };
    saveLocalMemory(memoryScope, payload);
    const timer = window.setTimeout(() => {
      void syncMemoryToBackend(payload).then((res) => {
        if (res?.updatedAt) {
          setMemorySyncedAt(res.updatedAt);
        }
      });
    }, 800);
    return () => window.clearTimeout(timer);
  }, [memoryScope, memoryFacts, messages, goals, exams, todos, lang, model, powerMode]);

  useEffect(() => {
    localStorage.setItem('gideon_exams', JSON.stringify(exams));
  }, [exams]);

  useEffect(() => {
    localStorage.setItem('gideon_study_todos', JSON.stringify(todos));
  }, [todos]);

  useEffect(() => {
    localStorage.setItem('gideon_goals', JSON.stringify(goals));
  }, [goals]);

  useEffect(() => {
    localStorage.setItem(
      'gideon_biometric_settings',
      JSON.stringify(biometricSettings)
    );
  }, [biometricSettings]);

  useEffect(() => {
    void fetchEnrolledCredentials(biometricSettings.enrolledCredentialIds).then(
      setEnrolledCredentials
    );
  }, [biometricSettings.enrolledCredentialIds]);

  const lockVaultNow = useCallback(() => {
    if (biometricSettings.enrolledCredentialIds.length === 0) return;
    setVaultToken(null);
    setBiometricError(null);
    setBiometricLocked(true);
  }, [biometricSettings.enrolledCredentialIds.length]);

  useEffect(() => {
    const mins = biometricSettings.autoLockMinutes;
    if (
      !mins ||
      biometricLocked ||
      biometricSettings.enrolledCredentialIds.length === 0
    ) {
      return;
    }
    let timer = window.setTimeout(lockVaultNow, mins * 60 * 1000);
    const resetTimer = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(lockVaultNow, mins * 60 * 1000);
    };
    const events: Array<keyof WindowEventMap> = [
      'pointerdown',
      'keydown',
      'touchstart',
    ];
    events.forEach((ev) => window.addEventListener(ev, resetTimer, { passive: true }));
    return () => {
      window.clearTimeout(timer);
      events.forEach((ev) => window.removeEventListener(ev, resetTimer));
    };
  }, [
    biometricSettings.autoLockMinutes,
    biometricSettings.enrolledCredentialIds.length,
    biometricLocked,
    lockVaultNow,
  ]);

  // Global Cmd/Ctrl + K Command Palette shortcut
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandPaletteOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, []);

  const showToast = useCallback((msg: string) => {
    setToastBanner(msg);
    setTimeout(() => {
      setToastBanner((curr) => (curr === msg ? null : curr));
    }, 4500);
  }, []);

  const handleAddMemoryFact = useCallback(
    (factText: string, category: MemoryFact['category'] = 'personal') => {
      const clean = factText.trim();
      if (!clean) return;
      const newFact: MemoryFact = {
        id: `mem-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        text: clean,
        category,
        createdAt: Date.now(),
      };
      setMemoryFacts((prev) => {
        const dup = prev.some((f) => f.text.toLowerCase() === clean.toLowerCase());
        if (dup) return prev;
        return [newFact, ...prev].slice(0, 80);
      });
      void addMemoryFactRemote(memoryScope, clean, category).then((facts) => {
        if (facts) {
          setMemoryFacts(facts);
          setMemorySyncedAt(Date.now());
        }
      });
      showToast(
        lang === 'si' ? `මතකයට සුරකින ලදී: ${clean}` : `Saved to Memory Bank: ${clean}`
      );
    },
    [memoryScope, lang, showToast]
  );

  const handleDeleteMemoryFact = useCallback(
    (id: string) => {
      setMemoryFacts((prev) => prev.filter((f) => f.id !== id));
      void deleteMemoryFactRemote(memoryScope, id).then((facts) => {
        if (facts) {
          setMemoryFacts(facts);
          setMemorySyncedAt(Date.now());
        }
      });
    },
    [memoryScope]
  );

  const handleClearAllMemory = useCallback(() => {
    setMemoryFacts([]);
    setMessages([initialWelcomeMessage]);
    clearLocalMemory(memoryScope);
    void clearMemoryBackend(memoryScope).then(() => {
      setMemorySyncedAt(Date.now());
    });
    showToast(
      lang === 'si'
        ? 'මතක බැංකුව හිස් කරන ලදී'
        : 'Cleared local & backend Memory Bank'
    );
  }, [memoryScope, initialWelcomeMessage, lang, showToast]);

  const speakAlertOnDevice = useCallback(async (text: string) => {
    if (!text.trim()) return;
    try {
      const res = await fetch('/api/gemini/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: text.slice(0, 600),
          voiceName: 'Kore',
          model: 'gemini-3.8-flash-lite-tts',
        }),
      });
      const data = (await res.json()) as { audioDataUrl?: string };
      if (data.audioDataUrl) {
        const audio = new Audio(data.audioDataUrl);
        await audio.play();
      }
    } catch {
      if ('speechSynthesis' in window) {
        const utter = new SpeechSynthesisUtterance(text);
        window.speechSynthesis.speak(utter);
      }
    }
  }, []);

  // Study / Exam Countdown Timer Tick
  useEffect(() => {
    if (!timerRunning) return;
    const id = setInterval(() => {
      setTimerSecondsLeft((prev) => {
        if (prev <= 1) {
          setTimerRunning(false);
          const msg =
            lang === 'si'
              ? `අධ්‍යයන කාලය අවසන් (${timerLabel}). හොඳින් කළා!`
              : `Study timer complete (${timerLabel}). Well done.`;
          showToast(msg);
          void speakAlertOnDevice(msg);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [timerRunning, timerLabel, lang, showToast, speakAlertOnDevice]);

  const startStudyTimer = useCallback(
    (minutes: number, label?: string) => {
      const secs = Math.max(60, Math.round(minutes * 60));
      setTimerTotalSeconds(secs);
      setTimerSecondsLeft(secs);
      setTimerLabel(label || `${minutes}m Focus`);
      setTimerRunning(true);
      showToast(`Timer started: ${label || `${minutes}m Focus`}`);
    },
    [showToast]
  );

  const addStudyTodo = useCallback(
    (title: string, subject = 'Study', timeSlot = 'Today') => {
      setTodos((prev) => [
        {
          id: `td-${Date.now()}`,
          title,
          subject,
          timeSlot,
          durationMinutes: 45,
          completed: false,
        },
        ...prev,
      ]);
      showToast(`Added to Day Plan: ${title}`);
    },
    [showToast]
  );

  // Initialize Firebase Auth state
  useEffect(() => {
    const unsub = initAuth(
      (authedUser, token) => {
        setUser(authedUser);
        setAccessToken(token);
        setNeedsAuth(false);
      },
      () => {
        setAccessToken(null);
        setNeedsAuth(true);
      }
    );
    return unsub;
  }, []);

  const handleLogin = async () => {
    setIsLoggingIn(true);
    try {
      const res = await googleSignIn();
      if (res) {
        setUser(res.user);
        setAccessToken(res.accessToken);
        setNeedsAuth(false);
      }
    } catch {
      // handled in UI
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleLogout = async () => {
    await logout();
    setUser(null);
    setAccessToken(null);
    setNeedsAuth(true);
  };

  const toggleLocalFullscreen = useCallback(async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
        setFullscreenActive(true);
      } else {
        await document.exitFullscreen();
        setFullscreenActive(false);
      }
    } catch {
      showToast('Fullscreen requires direct user gesture on this browser.');
    }
  }, [showToast]);

  const toggleLocalWakeLock = useCallback(async () => {
    try {
      if (wakeLockSentinelRef.current) {
        await wakeLockSentinelRef.current.release();
        wakeLockSentinelRef.current = null;
        setWakeLockActive(false);
      } else if ('wakeLock' in navigator) {
        wakeLockSentinelRef.current = await navigator.wakeLock.request('screen');
        setWakeLockActive(true);
        wakeLockSentinelRef.current.addEventListener('release', () => {
          setWakeLockActive(false);
          wakeLockSentinelRef.current = null;
        });
      }
    } catch {
      showToast('Screen Wake Lock unavailable on this device.');
    }
  }, [showToast]);

  const toggleLocalDimmer = useCallback(() => {
    setDimmerActive((v) => !v);
  }, []);

  // Connect Device Mesh WebSocket
  useEffect(() => {
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const screenStr = `${window.screen.width}x${window.screen.height}`;
    const ws = new WebSocket(
      `${proto}//${window.location.host}/ws/devices?vaultCode=${encodeURIComponent(
        vaultCode
      )}&deviceId=${encodeURIComponent(deviceId)}&deviceName=${encodeURIComponent(
        deviceName
      )}&deviceType=${encodeURIComponent(deviceType)}&screen=${encodeURIComponent(
        screenStr
      )}`
    );
    meshWsRef.current = ws;

    ws.onopen = async () => {
      setMeshConnected(true);
      let batteryLevel: number | null = null;
      let charging: boolean | null = null;
      try {
        const navAny = navigator as unknown as {
          getBattery?: () => Promise<{ level: number; charging: boolean }>;
        };
        if (navAny.getBattery) {
          const bat = await navAny.getBattery();
          batteryLevel = bat.level;
          charging = bat.charging;
        }
      } catch {
        // ignore
      }
      ws.send(
        JSON.stringify({
          type: 'telemetry',
          telemetry: {
            deviceName,
            deviceType,
            screen: `${window.screen.width}x${window.screen.height}`,
            batteryLevel,
            charging,
            wakeLock: wakeLockActive,
            fullscreen: fullscreenActive,
            dimmer: dimmerActive,
          },
        })
      );
    };

    ws.onmessage = async (event) => {
      const msg = JSON.parse(event.data) as
        | { type: 'roster'; devices: PairedDevice[] }
        | DeviceCommandEvent;

      if (msg.type === 'roster') {
        setDevices(msg.devices);
      } else if (msg.type === 'command') {
        const logLine = `${new Date().toLocaleTimeString()} · ${msg.fromDeviceName} → ${msg.action}${
          msg.payload ? ` (${msg.payload})` : ''
        }`;
        setDeviceLogs((prev) => [logLine, ...prev.slice(0, 14)]);

        if (msg.action === 'vibrate' && navigator.vibrate) {
          navigator.vibrate([150, 75, 150]);
          showToast(`Haptic pulse received from ${msg.fromDeviceName}`);
        } else if (msg.action === 'ping' || msg.action === 'notify') {
          showToast(msg.payload || `Ping from ${msg.fromDeviceName}`);
          if ('Notification' in window && Notification.permission === 'granted') {
            new Notification('Gideon Time Vault', {
              body: msg.payload || `Ping from ${msg.fromDeviceName}`,
            });
          }
        } else if (msg.action === 'speak') {
          showToast(`Speaking: ${msg.payload}`);
          await speakAlertOnDevice(msg.payload);
        } else if (msg.action === 'fullscreen') {
          await toggleLocalFullscreen();
        } else if (msg.action === 'wakelock') {
          await toggleLocalWakeLock();
        } else if (msg.action === 'dimmer') {
          toggleLocalDimmer();
        } else if (msg.action === 'clipboard' && msg.payload) {
          try {
            await navigator.clipboard.writeText(msg.payload);
            showToast(`Clipboard synced from ${msg.fromDeviceName}`);
          } catch {
            showToast(`Received note: ${msg.payload}`);
          }
        } else if (msg.action === 'open_url' && msg.payload) {
          showToast(`Link received from ${msg.fromDeviceName}: ${msg.payload}`);
        } else if (msg.action === 'eco_mode' || msg.action === 'power_saver') {
          const turnOff = msg.payload?.toLowerCase() === 'off';
          if (turnOff) {
            setPowerMode('auto');
            setDimmerActive(false);
            showToast(
              lang === 'si'
                ? 'Eco AI බල සුරැකුම් ප්‍රකාරය අක්‍රිය කරන ලදී'
                : `Eco AI Power Saver disabled (${msg.fromDeviceName})`
            );
          } else {
            setPowerMode('eco');
            setDimmerActive(true);
            if (wakeLockSentinelRef.current) {
              void wakeLockSentinelRef.current.release();
              wakeLockSentinelRef.current = null;
              setWakeLockActive(false);
            }
            showToast(
              lang === 'si'
                ? 'Eco AI බල සුරැකුම් ප්‍රකාරය සක්‍රියයි'
                : `Eco AI Power Saver active (${msg.fromDeviceName})`
            );
          }
        } else if (msg.action === 'battery_report') {
          try {
            const navAny = navigator as unknown as {
              getBattery?: () => Promise<{ level: number; charging: boolean }>;
            };
            if (navAny.getBattery) {
              const bat = await navAny.getBattery();
              const pct = Math.round(bat.level * 100);
              setLocalBatteryPct(pct);
              setLocalCharging(bat.charging);
              if (meshWsRef.current?.readyState === WebSocket.OPEN) {
                meshWsRef.current.send(
                  JSON.stringify({
                    type: 'telemetry',
                    telemetry: {
                      batteryLevel: bat.level,
                      charging: bat.charging,
                    },
                  })
                );
              }
              showToast(
                `Battery Telemetry: ${pct}% (${bat.charging ? 'Charging' : 'On Battery'})`
              );
            }
          } catch {
            // ignore
          }
        }
      }
    };

    ws.onclose = () => setMeshConnected(false);

    return () => {
      ws.close();
      meshWsRef.current = null;
    };
  }, [
    vaultCode,
    deviceId,
    deviceName,
    deviceType,
    showToast,
    speakAlertOnDevice,
    toggleLocalFullscreen,
    toggleLocalWakeLock,
    toggleLocalDimmer,
  ]);

  // Sync hardware toggles to mesh telemetry
  useEffect(() => {
    if (meshWsRef.current?.readyState === WebSocket.OPEN) {
      meshWsRef.current.send(
        JSON.stringify({
          type: 'telemetry',
          telemetry: {
            deviceName,
            deviceType,
            wakeLock: wakeLockActive,
            fullscreen: fullscreenActive,
            dimmer: dimmerActive,
          },
        })
      );
    }
  }, [deviceName, deviceType, wakeLockActive, fullscreenActive, dimmerActive]);

  const sendDeviceCommand = useCallback(
    (target: string, action: string, payload?: string) => {
      const ws = meshWsRef.current;
      if (!ws || ws.readyState !== WebSocket.OPEN) return;

      const isKnownType = ['all', 'pc', 'laptop', 'tablet', 'mobile'].includes(
        target.toLowerCase()
      );
      ws.send(
        JSON.stringify({
          type: 'command',
          ...(target === 'current'
            ? { targetDeviceId: deviceId }
            : isKnownType
            ? { targetType: target.toLowerCase() }
            : { targetDeviceId: target }),
          action,
          payload: payload || '',
          fromDeviceName: deviceName,
        })
      );
    },
    [deviceId, deviceName]
  );

  const handleCameraAction = useCallback(
    (action: string, detail?: string) => {
      if (action === 'music_toggle') {
        setMusicSignal({ action: 'toggle', seq: Date.now() });
        showToast(detail || 'Camera gesture: Toggled Music Playback');
      } else if (action === 'music_next') {
        setMusicSignal({ action: 'next', seq: Date.now() });
        showToast(detail || 'Camera gesture: Next Track');
      } else if (action === 'dimmer') {
        toggleLocalDimmer();
        showToast(detail || 'Camera gesture: Toggled Night Shield Dimmer');
      } else if (action === 'acknowledge') {
        sendDeviceCommand('all', 'ping', 'Camera Thumbs Up Acknowledge');
        void speakAlertOnDevice(
          lang === 'si' ? 'සංඥාව ලැබුණා' : 'Signal acknowledged'
        );
      } else if (action === 'speak' && detail) {
        void speakAlertOnDevice(detail);
      }
    },
    [lang, sendDeviceCommand, showToast, speakAlertOnDevice, toggleLocalDimmer]
  );

  const handleEnrollBiometric = useCallback(async () => {
    const { credential, vaultToken: freshToken } = await enrollDeviceBiometric(
      deviceName,
      user?.email
    );
    setVaultToken(freshToken);
    setBiometricLocked(false);
    setBiometricError(null);
    setBiometricSettings((prev) => ({
      ...prev,
      requireOnLaunch: true,
      enrolledCredentialIds: Array.from(
        new Set([credential.credentialId, ...prev.enrolledCredentialIds])
      ),
    }));
    showToast(`Biometric passkey enrolled for ${deviceName}`);
  }, [deviceName, user?.email, showToast]);

  const handleUnlockBiometric = useCallback(async () => {
    setBiometricError(null);
    try {
      const { vaultToken: freshToken } = await authenticateWithBiometric(
        biometricSettings.enrolledCredentialIds
      );
      setVaultToken(freshToken);
      setBiometricLocked(false);
      showToast('Time Vault unlocked via biometric verification');
    } catch (err) {
      setBiometricError(
        err instanceof Error ? err.message : 'Biometric unlock failed.'
      );
    }
  }, [biometricSettings.enrolledCredentialIds, showToast]);

  const handleRevokeBiometric = useCallback(
    async (credentialId: string) => {
      let token = vaultToken;
      if (!token) {
        const res = await authenticateWithBiometric(
          biometricSettings.enrolledCredentialIds
        );
        token = res.vaultToken;
        setVaultToken(token);
      }
      await revokeEnrolledCredential(credentialId, token);
      setBiometricSettings((prev) => {
        const remaining = prev.enrolledCredentialIds.filter(
          (id) => id !== credentialId
        );
        return {
          ...prev,
          requireOnLaunch: remaining.length > 0 ? prev.requireOnLaunch : false,
          enrolledCredentialIds: remaining,
        };
      });
      showToast('Biometric passkey revoked');
    },
    [vaultToken, biometricSettings.enrolledCredentialIds, showToast]
  );

  const updateBiometricSettings = useCallback(
    (patch: Partial<BiometricLockSettings>) => {
      setBiometricSettings((prev) => ({ ...prev, ...patch }));
    },
    []
  );

  const combinedContext = useMemo(() => {
    const examLines = exams
      .map((e) => `${e.title} (${new Date(e.examDate).toLocaleDateString()})`)
      .join(', ');
    const pendingTodos = todos
      .filter((t) => !t.completed)
      .slice(0, 6)
      .map((t) => `${t.title} [${t.timeSlot}]`)
      .join(', ');
    const activeGoals = goals
      .filter((g) => !g.completed)
      .slice(0, 5)
      .map((g) => `${g.title} (${g.progress}%)`)
      .join(', ');
    const memoryLines = memoryFacts
      .slice(0, 12)
      .map((m) => `[${m.category}] ${m.text}`)
      .join('; ');
    return [
      `Active Operator: ${operatorName}${user?.email ? ` (${user.email})` : ''}`,
      `Power Profile: ${isEcoActive ? 'Eco AI Power Saver' : powerMode}${
        localBatteryPct !== null
          ? ` | Battery ${localBatteryPct}% (${localCharging ? 'Charging' : 'Discharging'})`
          : ''
      }`,
      workspaceContext,
      memoryLines ? `Pinned Memory Facts: ${memoryLines}` : '',
      examLines ? `Upcoming Exams: ${examLines}` : '',
      pendingTodos ? `Pending Day Plan Tasks: ${pendingTodos}` : '',
      activeGoals ? `Active Personal Goals: ${activeGoals}` : '',
    ]
      .filter(Boolean)
      .join('\n');
  }, [
    operatorName,
    user?.email,
    isEcoActive,
    powerMode,
    localBatteryPct,
    localCharging,
    workspaceContext,
    memoryFacts,
    exams,
    todos,
    goals,
  ]);

  const runJarvisBriefing = useCallback(async () => {
    setActiveTab('vault');
    let liveSummary = '';
    try {
      const res = await fetch('/api/free/briefing-pack?city=Colombo');
      if (res.ok) {
        const pack = (await res.json()) as {
          weather?: { location: string; tempC: number | null; condition: string } | null;
          headlines?: string[];
          dailyFact?: string;
        };
        const parts = [
          pack.weather
            ? `Live Weather (${pack.weather.location}): ${pack.weather.tempC ?? '—'}°C, ${pack.weather.condition}`
            : '',
          pack.headlines && pack.headlines.length > 0
            ? `Live Tech Headlines: ${pack.headlines.join(' | ')}`
            : '',
          pack.dailyFact ? `Daily Fact: ${pack.dailyFact}` : '',
        ].filter(Boolean);
        if (parts.length > 0) liveSummary = `\n\nLive World Telemetry:\n${parts.join('\n')}`;
      }
    } catch {
      // fallback without briefing pack
    }

    setQueuedPrompt(
      (lang === 'si'
        ? 'මගේ අද දින J.A.R.V.I.S. විධායක සාරාංශය (Daily Briefing) ලබා දෙන්න: වේලාව, කාලගුණය, විභාග ඉලක්ක, දෛනික කාර්යයන්, සම්බන්ධිත උපාංග සහ වැදගත් පුවත් ඇතුළත් කරන්න.'
        : 'Deliver my J.A.R.V.I.S. Daily Briefing: summarize current time, live weather, my upcoming exam countdowns, today’s pending study/day-plan tasks, connected Workspace highlights, online devices, and key global news headlines.') +
        liveSummary
    );
  }, [lang]);

  const commandActions: CommandPaletteAction[] = useMemo(
    () => [
      {
        id: 'briefing',
        label: 'Run J.A.R.V.I.S. Daily Executive Briefing',
        category: 'Intelligence',
        shortcut: 'Briefing',
        run: runJarvisBriefing,
      },
      {
        id: 'timer-25',
        label: 'Start 25-Minute Study Focus Timer',
        category: 'Study & Focus',
        shortcut: '25m',
        run: () => {
          startStudyTimer(25, '25m Focus');
          setActiveTab('planner');
        },
      },
      {
        id: 'timer-50',
        label: 'Start 50-Minute Deep Study Timer',
        category: 'Study & Focus',
        shortcut: '50m',
        run: () => {
          startStudyTimer(50, '50m Deep');
          setActiveTab('planner');
        },
      },
      {
        id: 'lang-si',
        label: 'Switch Language to සිංහල (Sinhala)',
        category: 'Voice & Language',
        run: () => setLang('si'),
      },
      {
        id: 'lang-bi',
        label: 'Switch Language to Bilingual (EN / සිංහල)',
        category: 'Voice & Language',
        run: () => setLang('bilingual'),
      },
      {
        id: 'ping-all',
        label: 'Ping & Alert All Paired Devices',
        category: 'Device Mesh',
        run: () => sendDeviceCommand('all', 'ping', 'Gideon J.A.R.V.I.S. Pulse'),
      },
      {
        id: 'wakelock-all',
        label: 'Toggle Keep Awake (Wake Lock) on All Devices',
        category: 'Device Mesh',
        run: () => sendDeviceCommand('all', 'wakelock'),
      },
      {
        id: 'eco-all',
        label: isEcoActive
          ? 'Disable Eco AI Power Saver on All Devices'
          : 'Enable Power-Friendly Eco AI on All Devices',
        category: 'Power Control',
        shortcut: 'Eco AI',
        run: () => {
          const nextOff = isEcoActive;
          setPowerMode(nextOff ? 'auto' : 'eco');
          setDimmerActive(!nextOff);
          sendDeviceCommand('all', 'eco_mode', nextOff ? 'off' : 'on');
        },
      },
      {
        id: 'goto-voice',
        label: 'Open Real-Time Live Voice & TTS Studio',
        category: 'Audio',
        run: () => setActiveTab('voice'),
      },
      {
        id: 'goto-music',
        label: 'Open S.T.A.R. Labs Music & Mix Studio',
        category: 'Audio',
        run: () => setActiveTab('music'),
      },
      {
        id: 'goto-devices',
        label: 'Open Device Control Deck & Battery D3 Telemetry',
        category: 'Device Mesh',
        run: () => setActiveTab('devices'),
      },
      {
        id: 'goto-security',
        label: 'Open Cyber Defense & Ethical Hacking Lab',
        category: 'Security',
        shortcut: 'SecLab',
        run: () => setActiveTab('security'),
      },
      ...(biometricSettings.enrolledCredentialIds.length > 0
        ? [
            {
              id: 'lock-vault',
              label: 'Lock Gideon Time Vault (Biometric Seal)',
              category: 'Security',
              run: lockVaultNow,
            },
          ]
        : []),
    ],
    [
      runJarvisBriefing,
      startStudyTimer,
      sendDeviceCommand,
      isEcoActive,
      biometricSettings.enrolledCredentialIds.length,
      lockVaultNow,
    ]
  );

  const handleAskGideonFromWorkspace = (prompt: string) => {
    setActiveTab('vault');
    setQueuedPrompt(prompt);
  };

  const copy = useMemo(() => getGideonCopy(lang), [lang]);

  return (
    <div className="min-h-screen bg-[#04060D] text-slate-100 flex flex-col">
      {/* Night Shield Hardware Dimmer Overlay */}
      {dimmerActive && (
        <div
          className="pointer-events-none fixed inset-0 z-40 bg-blue-950/40 mix-blend-multiply"
          aria-hidden="true"
        />
      )}

      {/* Three-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 border-b border-blue-500/30 bg-[#04060D]/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1320px] items-center justify-between gap-6 px-4 py-3.5 sm:px-6">
          {/* Zone 1: Brand Wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('command')}
            className="font-display text-lg font-extrabold tracking-[0.12em] text-transparent bg-clip-text bg-gradient-to-r from-white via-red-400 to-sky-400 whitespace-nowrap shrink-0"
          >
            GIDEON SUPER
          </button>

          {/* Zone 2: Concise Single-Line Navigation Links */}
          <nav
            aria-label="Primary sections"
            className="flex items-center gap-4 sm:gap-5 overflow-x-auto text-sm font-medium"
          >
            {(
              [
                { id: 'command', label: copy.nav.command },
                { id: 'vault', label: copy.nav.vault },
                { id: 'voice', label: copy.nav.voice },
                { id: 'music', label: copy.nav.music },
                { id: 'planner', label: copy.nav.planner },
                { id: 'security', label: copy.nav.security },
                { id: 'devices', label: copy.nav.devices },
                { id: 'workspace', label: copy.nav.workspace },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setHudFullscreen(false);
                  setActiveTab(item.id);
                }}
                className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === item.id
                    ? 'border-red-500 text-red-400'
                    : 'border-transparent text-slate-400 hover:text-sky-300'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          {/* Zone 3: Single Primary Action */}
          <div className="shrink-0">
            <PWAInstallButton onOpenDeviceInstall={() => setActiveTab('devices')} />
          </div>
        </div>
      </header>

      {/* Main Viewport */}
      <main className="mx-auto w-full max-w-[1320px] flex-1 px-4 py-5 sm:px-6">
        {toastBanner && (
          <div className="mb-5 flex items-center justify-between rounded-lg border border-red-500/45 bg-[#070B16] px-4 py-2.5 text-xs text-sky-200">
            <span>{toastBanner}</span>
            <button
              type="button"
              onClick={() => setToastBanner(null)}
              className="text-slate-400 hover:text-slate-100"
            >
              Dismiss
            </button>
          </div>
        )}

        {activeTab === 'command' && (
          <GideonSuperCommandCenter
            operatorName={operatorName}
            userEmail={user?.email ?? null}
            userPhotoUrl={user?.photoURL ?? null}
            isSignedIn={Boolean(user)}
            isSigningIn={isLoggingIn}
            onSignIn={handleLogin}
            onSignOut={handleLogout}
            lang={lang}
            onLangChange={setLang}
            model={model}
            powerMode={powerMode}
            onPowerModeChange={setPowerMode}
            isEcoActive={isEcoActive}
            localBatteryPct={localBatteryPct}
            localCharging={localCharging}
            dimmerActive={dimmerActive}
            wakeLockActive={wakeLockActive}
            onToggleLocalDimmer={toggleLocalDimmer}
            onToggleLocalWakeLock={toggleLocalWakeLock}
            memoryScope={memoryScope}
            memoryFacts={memoryFacts}
            memorySyncedAt={memorySyncedAt}
            onAddMemoryFact={handleAddMemoryFact}
            onDeleteMemoryFact={handleDeleteMemoryFact}
            onClearAllMemory={handleClearAllMemory}
            messages={messages}
            onMessagesChange={setMessages}
            workspaceContext={combinedContext}
            devices={devices}
            meshConnected={meshConnected}
            timerRunning={timerRunning}
            timerSecondsLeft={timerSecondsLeft}
            timerLabel={timerLabel}
            onExecuteDeviceCommand={sendDeviceCommand}
            onAddStudyTodo={addStudyTodo}
            onStartStudyTimer={startStudyTimer}
            onRunBriefing={runJarvisBriefing}
            onNavigateTab={(tab) => {
              setHudFullscreen(false);
              setActiveTab(tab);
            }}
            onOpenCommandPalette={() => setCommandPaletteOpen(true)}
            canLockVault={biometricSettings.enrolledCredentialIds.length > 0}
            onLockVaultNow={lockVaultNow}
            hudFullscreen={hudFullscreen}
            onToggleHudFullscreen={() => setHudFullscreen((v) => !v)}
          />
        )}

        {activeTab === 'vault' && (
          <TimeVaultConsole
            lang={lang}
            onLangChange={setLang}
            model={model}
            onModelChange={setModel}
            messages={messages}
            onMessagesChange={setMessages}
            workspaceContext={combinedContext}
            devices={devices}
            onExecuteDeviceCommand={sendDeviceCommand}
            queuedPrompt={queuedPrompt}
            onConsumeQueuedPrompt={() => setQueuedPrompt(null)}
            onAddStudyTodo={addStudyTodo}
            onStartStudyTimer={startStudyTimer}
            onRememberFact={handleAddMemoryFact}
            memoryScope={memoryScope}
            operatorName={operatorName}
            powerMode={isEcoActive ? 'eco' : powerMode}
            onOpenCommandPalette={() => setCommandPaletteOpen(true)}
            canLockVault={biometricSettings.enrolledCredentialIds.length > 0}
            onLockVaultNow={lockVaultNow}
          />
        )}

        {activeTab === 'voice' && (
          <LiveVoiceConsole lang={lang} onLangChange={setLang} />
        )}

        {activeTab === 'music' && (
          <MusicMixStudio
            externalSignal={musicSignal}
            onBroadcastMusicAction={(action, payload) =>
              sendDeviceCommand('all', action, payload)
            }
          />
        )}

        {activeTab === 'planner' && (
          <StudyJarvisHub
            lang={lang}
            onLangChange={setLang}
            exams={exams}
            onExamsChange={setExams}
            todos={todos}
            onTodosChange={setTodos}
            goals={goals}
            onGoalsChange={setGoals}
            timerSecondsLeft={timerSecondsLeft}
            timerTotalSeconds={timerTotalSeconds}
            timerRunning={timerRunning}
            timerLabel={timerLabel}
            onStartTimer={startStudyTimer}
            onToggleTimer={() => setTimerRunning((r) => !r)}
            onResetTimer={() => {
              setTimerRunning(false);
              setTimerSecondsLeft(timerTotalSeconds);
            }}
            accessToken={accessToken}
            onRequestConfirmation={setPendingConfirm}
            onRunBriefing={runJarvisBriefing}
            onAskGideon={handleAskGideonFromWorkspace}
          />
        )}

        {activeTab === 'security' && (
          <CyberSecurityHub
            lang={lang}
            powerMode={powerMode}
            isEcoActive={isEcoActive}
            onAddMemoryFact={handleAddMemoryFact}
            onAskGideon={handleAskGideonFromWorkspace}
          />
        )}

        {activeTab === 'devices' && (
          <DeviceControlDeck
            vaultCode={vaultCode}
            onVaultCodeChange={setVaultCode}
            currentDeviceId={deviceId}
            currentDeviceName={deviceName}
            onDeviceNameChange={setDeviceName}
            currentDeviceType={deviceType}
            onDeviceTypeChange={setDeviceType}
            devices={devices}
            meshConnected={meshConnected}
            wakeLockActive={wakeLockActive}
            fullscreenActive={fullscreenActive}
            dimmerActive={dimmerActive}
            onToggleLocalFullscreen={toggleLocalFullscreen}
            onToggleLocalWakeLock={toggleLocalWakeLock}
            onToggleLocalDimmer={toggleLocalDimmer}
            onSendCommand={sendDeviceCommand}
            lang={lang}
            recentLogs={deviceLogs}
            onCameraAction={handleCameraAction}
            biometricSettings={biometricSettings}
            enrolledCredentials={enrolledCredentials}
            vaultToken={vaultToken}
            onUpdateBiometricSettings={updateBiometricSettings}
            onEnrollBiometric={handleEnrollBiometric}
            onLockVaultNow={lockVaultNow}
            onRevokeBiometric={handleRevokeBiometric}
          />
        )}

        {activeTab === 'workspace' && (
          <WorkspaceHub
            user={user}
            accessToken={accessToken}
            needsAuth={needsAuth}
            isLoggingIn={isLoggingIn}
            onLogin={handleLogin}
            onLogout={handleLogout}
            onRequestConfirmation={setPendingConfirm}
            onAskGideon={handleAskGideonFromWorkspace}
            onContextUpdate={setWorkspaceContext}
          />
        )}
      </main>

      <CommandPaletteModal
        open={commandPaletteOpen}
        onClose={() => setCommandPaletteOpen(false)}
        actions={commandActions}
      />
      <ConfirmActionModal
        confirmation={pendingConfirm}
        onClose={() => setPendingConfirm(null)}
      />
      {biometricLocked && (
        <BiometricLockOverlay
          lang={lang}
          enrolledCount={biometricSettings.enrolledCredentialIds.length}
          onUnlock={handleUnlockBiometric}
          errorMsg={biometricError}
        />
      )}
      <OfflineIndicator />
    </div>
  );
}
