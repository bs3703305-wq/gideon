import {
  ChatMessage,
  ExamCountdown,
  GideonModel,
  LanguageMode,
  MemoryFact,
  PowerMode,
  StudyGoal,
  StudyTodoItem,
  UserMemorySnapshot,
} from '../types';

const LOCAL_PREFIX = 'gideon_mem_v1_';

export function sanitizeMemoryScope(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80);
  return cleaned || 'guest-vault';
}

export function loadLocalMemory(scope: string): Partial<UserMemorySnapshot> | null {
  try {
    const raw = localStorage.getItem(`${LOCAL_PREFIX}${sanitizeMemoryScope(scope)}`);
    if (!raw) return null;
    return JSON.parse(raw) as Partial<UserMemorySnapshot>;
  } catch {
    return null;
  }
}

export function saveLocalMemory(
  scope: string,
  snapshot: Partial<UserMemorySnapshot>
): void {
  try {
    const key = `${LOCAL_PREFIX}${sanitizeMemoryScope(scope)}`;
    const existing = loadLocalMemory(scope) || {};
    const merged: Partial<UserMemorySnapshot> = {
      ...existing,
      ...snapshot,
      scope: sanitizeMemoryScope(scope),
      updatedAt: Date.now(),
    };
    localStorage.setItem(key, JSON.stringify(merged));
  } catch {
    // ignore quota errors
  }
}

export function clearLocalMemory(scope: string): void {
  try {
    localStorage.removeItem(`${LOCAL_PREFIX}${sanitizeMemoryScope(scope)}`);
  } catch {
    // ignore
  }
}

export async function fetchMemoryFromBackend(
  scope: string
): Promise<UserMemorySnapshot | null> {
  try {
    const res = await fetch(
      `/api/memory?scope=${encodeURIComponent(sanitizeMemoryScope(scope))}`
    );
    if (!res.ok) return null;
    return (await res.json()) as UserMemorySnapshot;
  } catch {
    return null;
  }
}

export async function syncMemoryToBackend(payload: {
  scope: string;
  facts?: MemoryFact[];
  chatHistory?: ChatMessage[];
  goals?: StudyGoal[];
  exams?: ExamCountdown[];
  todos?: StudyTodoItem[];
  settings?: {
    lang?: LanguageMode;
    model?: GideonModel;
    powerMode?: PowerMode;
    autoSpeak?: boolean;
  };
}): Promise<UserMemorySnapshot | null> {
  try {
    const res = await fetch('/api/memory', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...payload,
        scope: sanitizeMemoryScope(payload.scope),
      }),
    });
    if (!res.ok) return null;
    return (await res.json()) as UserMemorySnapshot;
  } catch {
    return null;
  }
}

export async function addMemoryFactRemote(
  scope: string,
  text: string,
  category: MemoryFact['category'] = 'personal'
): Promise<MemoryFact[] | null> {
  try {
    const res = await fetch('/api/memory/facts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        scope: sanitizeMemoryScope(scope),
        text,
        category,
      }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { facts?: MemoryFact[] };
    return data.facts ?? null;
  } catch {
    return null;
  }
}

export async function deleteMemoryFactRemote(
  scope: string,
  factId: string
): Promise<MemoryFact[] | null> {
  try {
    const res = await fetch(
      `/api/memory/facts/${encodeURIComponent(factId)}?scope=${encodeURIComponent(
        sanitizeMemoryScope(scope)
      )}`,
      { method: 'DELETE' }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as { facts?: MemoryFact[] };
    return data.facts ?? null;
  } catch {
    return null;
  }
}

export async function clearMemoryBackend(scope: string): Promise<boolean> {
  try {
    const res = await fetch(
      `/api/memory?scope=${encodeURIComponent(sanitizeMemoryScope(scope))}`,
      { method: 'DELETE' }
    );
    return res.ok;
  } catch {
    return false;
  }
}
