export type LanguageMode = 'bilingual' | 'en' | 'si';

export type GideonModel = 'gemini-4-hydrogen' | 'gemini-3.1-flash-lite';

export type PowerMode = 'auto' | 'eco' | 'performance';

export type AiPersona =
  | 'jarvis'
  | 'research'
  | 'coder'
  | 'tutor'
  | 'translator'
  | 'writer'
  | 'security';

export interface ChatAttachment {
  name: string;
  mimeType: string;
  base64Data?: string;
  textContent?: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  timestamp: number;
  model?: GideonModel;
  persona?: AiPersona;
  attachmentName?: string;
  audioUrl?: string;
  groundingLinks?: Array<{ title: string; uri: string }>;
  executedActions?: Array<{ target: string; action: string; payload?: string }>;
}

export type DeviceType = 'pc' | 'laptop' | 'tablet' | 'mobile';

export interface PairedDevice {
  deviceId: string;
  deviceName: string;
  deviceType: DeviceType;
  platform: string;
  batteryLevel: number | null;
  charging: boolean | null;
  screen: string;
  wakeLock: boolean;
  fullscreen: boolean;
  dimmer: boolean;
  lastSeen: number;
}

export interface DeviceCommandEvent {
  type: 'command';
  action: string;
  payload: string;
  fromDeviceId: string;
  fromDeviceName: string;
  timestamp: number;
}

export interface GeneratedTrack {
  id: string;
  title?: string;
  source?: 'ai' | 'file' | 'youtube';
  youtubeId?: string;
  youtubePlaylistId?: string;
  prompt: string;
  model: string;
  audioDataUrl: string;
  lyrics: string;
  mimeType: string;
  createdAt: number;
}

export interface PendingConfirmation {
  title: string;
  description: string;
  confirmLabel?: string;
  actionLabel?: string;
  destructive?: boolean;
  onConfirm: () => Promise<void>;
}

export interface ExamCountdown {
  id: string;
  title: string;
  examDate: string; // ISO date string YYYY-MM-DDTHH:mm
  targetHoursPerDay: number;
}

export interface StudyTodoItem {
  id: string;
  title: string;
  subject: string;
  timeSlot: string;
  durationMinutes: number;
  completed: boolean;
}

export interface StudyGoal {
  id: string;
  title: string;
  category: 'Academic' | 'Skill' | 'Career' | 'Health';
  progress: number; // 0 to 100
  targetDate?: string;
  completed: boolean;
}

export interface StudyFlashcard {
  question: string;
  answer: string;
}

export interface MemoryFact {
  id: string;
  text: string;
  category: 'preference' | 'study' | 'goal' | 'device' | 'personal';
  createdAt: number;
}

export interface UserMemorySnapshot {
  scope: string;
  facts: MemoryFact[];
  chatHistory: ChatMessage[];
  goals: StudyGoal[];
  exams: ExamCountdown[];
  todos: StudyTodoItem[];
  settings: {
    lang: LanguageMode;
    model: GideonModel;
    powerMode: PowerMode;
    autoSpeak: boolean;
  };
  updatedAt: number;
}

export interface EnrolledBiometricCredential {
  credentialId: string;
  deviceLabel: string;
  alg: number;
  createdAt: number;
  lastUsedAt?: number;
}

export interface BiometricLockSettings {
  requireOnLaunch: boolean;
  autoLockMinutes: 0 | 1 | 5 | 15;
  enrolledCredentialIds: string[];
}
