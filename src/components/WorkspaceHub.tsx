import React, { useEffect, useState } from 'react';
import { User } from 'firebase/auth';
import {
  Calendar,
  CheckSquare,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  ClipboardList,
  Loader2,
  LogOut,
  Mail,
  MessageSquare,
  Plus,
  RefreshCw,
  Send,
  StickyNote,
  Users,
  Video,
} from 'lucide-react';
import {
  CalendarEventItem,
  ChatMessageItem,
  ChatSpace,
  ContactPerson,
  createCalendarEvent,
  createGoogleMeetSpace,
  createTask,
  DriveFileItem,
  FormSummary,
  GmailSummary,
  listCalendarEvents,
  listChatMessages,
  listChatSpaces,
  listContacts,
  listDriveFiles,
  listGmailMessages,
  listTasks,
  MeetSpaceResult,
  readGoogleDoc,
  readGoogleForm,
  readGoogleSheetMetadataAndValues,
  sendChatMessage,
  sendGmailMessage,
  TaskItem,
  toggleTaskStatus,
} from '../lib/workspaceApi';
import { PendingConfirmation } from '../types';

type ServiceId =
  | 'gmail'
  | 'calendar'
  | 'tasks'
  | 'drive'
  | 'docs'
  | 'sheets'
  | 'forms'
  | 'meet'
  | 'contacts'
  | 'chat'
  | 'keep';

interface WorkspaceHubProps {
  user: User | null;
  accessToken: string | null;
  needsAuth: boolean;
  isLoggingIn: boolean;
  onLogin: () => void;
  onLogout: () => void;
  onRequestConfirmation: (conf: PendingConfirmation) => void;
  onAskGideon: (prompt: string) => void;
  onContextUpdate: (summary: string) => void;
}

const SERVICES: Array<{
  id: ServiceId;
  label: string;
  icon: React.FC<{ className?: string }>;
}> = [
  { id: 'gmail', label: 'Gmail', icon: Mail },
  { id: 'calendar', label: 'Calendar', icon: Calendar },
  { id: 'tasks', label: 'Tasks', icon: CheckSquare },
  { id: 'drive', label: 'Drive', icon: FolderOpen },
  { id: 'docs', label: 'Docs', icon: FileText },
  { id: 'sheets', label: 'Sheets', icon: FileSpreadsheet },
  { id: 'forms', label: 'Forms', icon: ClipboardList },
  { id: 'meet', label: 'Meet', icon: Video },
  { id: 'contacts', label: 'Contacts', icon: Users },
  { id: 'chat', label: 'Chat', icon: MessageSquare },
  { id: 'keep', label: 'Keep Notes', icon: StickyNote },
];

export const WorkspaceHub: React.FC<WorkspaceHubProps> = ({
  user,
  accessToken,
  needsAuth,
  isLoggingIn,
  onLogin,
  onLogout,
  onRequestConfirmation,
  onAskGideon,
  onContextUpdate,
}) => {
  const [activeService, setActiveService] = useState<ServiceId>('gmail');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Service data states
  const [emails, setEmails] = useState<GmailSummary[]>([]);
  const [mailTo, setMailTo] = useState('');
  const [mailSubject, setMailSubject] = useState('');
  const [mailBody, setMailBody] = useState('');

  const [events, setEvents] = useState<CalendarEventItem[]>([]);
  const [evSummary, setEvSummary] = useState('');
  const [evStart, setEvStart] = useState('');
  const [evEnd, setEvEnd] = useState('');

  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [newTaskTitle, setNewTaskTitle] = useState('');

  const [driveFiles, setDriveFiles] = useState<DriveFileItem[]>([]);
  const [driveQuery, setDriveQuery] = useState('');

  const [docFiles, setDocFiles] = useState<DriveFileItem[]>([]);
  const [selectedDoc, setSelectedDoc] = useState<{ title: string; text: string } | null>(
    null
  );

  const [sheetFiles, setSheetFiles] = useState<DriveFileItem[]>([]);
  const [selectedSheetId, setSelectedSheetId] = useState<string>('');
  const [sheetData, setSheetData] = useState<{
    title: string;
    sheets: string[];
    activeSheet: string;
    values: string[][];
  } | null>(null);

  const [formFiles, setFormFiles] = useState<DriveFileItem[]>([]);
  const [selectedForm, setSelectedForm] = useState<FormSummary | null>(null);

  const [meetSpace, setMeetSpace] = useState<MeetSpaceResult | null>(null);
  const [contacts, setContacts] = useState<ContactPerson[]>([]);
  const [contactFilter, setContactFilter] = useState('');

  const [chatSpaces, setChatSpaces] = useState<ChatSpace[]>([]);
  const [selectedSpace, setSelectedSpace] = useState<string>('');
  const [chatMessages, setChatMessages] = useState<ChatMessageItem[]>([]);
  const [chatInput, setChatInput] = useState('');

  const [vaultNoteTitle, setVaultNoteTitle] = useState('');
  const [vaultNoteBody, setVaultNoteBody] = useState('');

  const loadService = async (service: ServiceId) => {
    if (!accessToken) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      if (service === 'gmail') {
        const list = await listGmailMessages(accessToken);
        setEmails(list);
        onContextUpdate(
          `Recent Gmail subjects: ${list
            .slice(0, 5)
            .map((e) => e.subject)
            .join(' | ')}`
        );
      } else if (service === 'calendar') {
        const evs = await listCalendarEvents(accessToken);
        setEvents(evs);
        onContextUpdate(
          `Upcoming Calendar events: ${evs
            .slice(0, 5)
            .map((e) => `${e.summary} (${e.start})`)
            .join(' | ')}`
        );
      } else if (service === 'tasks') {
        const list = await listTasks(accessToken);
        setTasks(list);
      } else if (service === 'drive') {
        const files = await listDriveFiles(accessToken, undefined, driveQuery);
        setDriveFiles(files);
      } else if (service === 'docs') {
        const files = await listDriveFiles(
          accessToken,
          'application/vnd.google-apps.document'
        );
        setDocFiles(files);
      } else if (service === 'sheets') {
        const files = await listDriveFiles(
          accessToken,
          'application/vnd.google-apps.spreadsheet'
        );
        setSheetFiles(files);
      } else if (service === 'forms') {
        const files = await listDriveFiles(
          accessToken,
          'application/vnd.google-apps.form'
        );
        setFormFiles(files);
      } else if (service === 'contacts') {
        const list = await listContacts(accessToken);
        setContacts(list);
      } else if (service === 'chat') {
        const spaces = await listChatSpaces(accessToken);
        setChatSpaces(spaces);
        if (spaces[0]) {
          setSelectedSpace(spaces[0].name);
          const msgs = await listChatMessages(accessToken, spaces[0].name);
          setChatMessages(msgs);
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Workspace request failed.';
      setErrorMsg(msg);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (accessToken) {
      loadService(activeService);
    }
  }, [accessToken, activeService]);

  if (needsAuth || !accessToken) {
    return (
      <div className="rounded-xl border border-slate-800 bg-[#0B0E17] p-8 md:p-12 text-center max-w-2xl mx-auto">
        <h2 className="text-2xl font-semibold text-slate-100">
          Connect Google Workspace
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-slate-400">
          Sign in with your Google account to unlock Gmail, Calendar, Tasks, Drive, Docs, Sheets, Forms, Meet, Contacts, and Chat inside Gideon.
        </p>

        <div className="mt-6 flex justify-center">
          <button
            type="button"
            onClick={onLogin}
            disabled={isLoggingIn}
            className="gsi-material-button"
          >
            <div className="gsi-material-button-state" />
            <div className="gsi-material-button-content-wrapper">
              <div className="gsi-material-button-icon">
                <svg
                  version="1.1"
                  xmlns="http://www.w3.org/2000/svg"
                  viewBox="0 0 48 48"
                  style={{ display: 'block' }}
                >
                  <path
                    fill="#EA4335"
                    d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                  />
                  <path
                    fill="#4285F4"
                    d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                  />
                  <path
                    fill="#34A853"
                    d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                  />
                  <path fill="none" d="M0 0h48v48H0z" />
                </svg>
              </div>
              <span className="gsi-material-button-contents">
                {isLoggingIn ? 'Connecting...' : 'Sign in with Google'}
              </span>
            </div>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
      {/* Left Service Navigation */}
      <aside className="lg:col-span-3 rounded-xl border border-slate-800 bg-[#0B0E17] p-4 space-y-4">
        <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-3">
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-slate-100">
              {user?.displayName || 'Workspace User'}
            </p>
            <p className="truncate text-xs text-slate-400">{user?.email}</p>
          </div>
          <button
            type="button"
            onClick={onLogout}
            title="Sign out"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>

        <nav className="grid grid-cols-2 gap-1.5 lg:grid-cols-1">
          {SERVICES.map((svc) => {
            const Icon = svc.icon;
            return (
              <button
                key={svc.id}
                type="button"
                onClick={() => setActiveService(svc.id)}
                className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                  activeService === svc.id
                    ? 'bg-amber-500 text-slate-950'
                    : 'text-slate-300 hover:bg-[#07090E] hover:text-slate-100'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{svc.label}</span>
              </button>
            );
          })}
        </nav>
      </aside>

      {/* Right Active Service Viewport */}
      <section className="lg:col-span-9 rounded-xl border border-slate-800 bg-[#0B0E17] p-6 space-y-5 min-h-[540px]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
          <h2 className="text-lg font-semibold text-slate-100">
            {SERVICES.find((s) => s.id === activeService)?.label}
          </h2>
          <button
            type="button"
            onClick={() => loadService(activeService)}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 bg-[#07090E] px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-amber-500/50"
          >
            {loading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <RefreshCw className="h-3.5 w-3.5" />
            )}
            <span>Refresh</span>
          </button>
        </div>

        {errorMsg && (
          <div className="rounded-lg border border-rose-500/40 bg-rose-950/30 p-3.5 text-xs leading-relaxed text-rose-200">
            {errorMsg}
            {activeService === 'chat' && errorMsg.toLowerCase().includes('chat app') && (
              <div className="mt-2">
                <a
                  href="https://console.cloud.google.com/apis/api/chat.googleapis.com/hangouts-chat?project=gen-lang-client-0168950471"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-amber-300 underline"
                >
                  Configure Google Chat App in Cloud Console
                  <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            )}
          </div>
        )}

        {/* 1. GMAIL */}
        {activeService === 'gmail' && (
          <div className="space-y-6">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!mailTo.trim() || !mailSubject.trim()) return;
                onRequestConfirmation({
                  title: 'Send Email via Gmail?',
                  description: `Send email "${mailSubject}" to ${mailTo}?`,
                  confirmLabel: 'Send Email',
                  onConfirm: async () => {
                    await sendGmailMessage(accessToken, mailTo, mailSubject, mailBody);
                    setMailTo('');
                    setMailSubject('');
                    setMailBody('');
                    await loadService('gmail');
                  },
                });
              }}
              className="rounded-xl border border-slate-800 bg-[#07090E] p-4 space-y-3"
            >
              <p className="text-xs font-medium text-slate-400">Compose Email</p>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <input
                  type="email"
                  required
                  value={mailTo}
                  onChange={(e) => setMailTo(e.target.value)}
                  placeholder="Recipient email"
                  className="rounded-lg border border-slate-800 bg-[#0B0E17] px-3 py-2 text-xs text-slate-100 focus:border-amber-500 focus:outline-none"
                />
                <input
                  type="text"
                  required
                  value={mailSubject}
                  onChange={(e) => setMailSubject(e.target.value)}
                  placeholder="Subject"
                  className="rounded-lg border border-slate-800 bg-[#0B0E17] px-3 py-2 text-xs text-slate-100 focus:border-amber-500 focus:outline-none"
                />
              </div>
              <textarea
                rows={2}
                value={mailBody}
                onChange={(e) => setMailBody(e.target.value)}
                placeholder="Message body (English or සිංහල)..."
                className="w-full rounded-lg border border-slate-800 bg-[#0B0E17] p-3 text-xs text-slate-100 focus:border-amber-500 focus:outline-none"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-400"
              >
                <Send className="h-3.5 w-3.5" />
                Send Email
              </button>
            </form>

            <div className="space-y-2.5">
              {emails.map((em) => (
                <div
                  key={em.id}
                  className="rounded-lg border border-slate-800 bg-[#07090E] p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="text-sm font-medium text-slate-100">{em.subject}</h4>
                    <button
                      type="button"
                      onClick={() =>
                        onAskGideon(
                          `Summarize this email clearly in my active language:\nFrom: ${em.from}\nSubject: ${em.subject}\nSnippet: ${em.snippet}`
                        )
                      }
                      className="text-xs font-medium text-amber-400 hover:underline"
                    >
                      Summarize with Gideon
                    </button>
                  </div>
                  <p className="mt-1 text-xs text-slate-400">
                    {em.from} {em.date ? `· ${em.date}` : ''}
                  </p>
                  <p className="mt-2 text-xs leading-relaxed text-slate-300">
                    {em.snippet}
                  </p>
                </div>
              ))}
              {!loading && emails.length === 0 && (
                <p className="text-sm text-slate-500">No recent emails found.</p>
              )}
            </div>
          </div>
        )}

        {/* 2. CALENDAR */}
        {activeService === 'calendar' && (
          <div className="space-y-6">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!evSummary.trim() || !evStart || !evEnd) return;
                onRequestConfirmation({
                  title: 'Create Calendar Event?',
                  description: `Add "${evSummary}" from ${evStart} to ${evEnd} on your primary Google Calendar?`,
                  confirmLabel: 'Create Event',
                  onConfirm: async () => {
                    await createCalendarEvent(
                      accessToken,
                      evSummary,
                      new Date(evStart).toISOString(),
                      new Date(evEnd).toISOString()
                    );
                    setEvSummary('');
                    await loadService('calendar');
                  },
                });
              }}
              className="rounded-xl border border-slate-800 bg-[#07090E] p-4 grid grid-cols-1 gap-3 sm:grid-cols-3"
            >
              <input
                type="text"
                required
                value={evSummary}
                onChange={(e) => setEvSummary(e.target.value)}
                placeholder="Event title"
                className="rounded-lg border border-slate-800 bg-[#0B0E17] px-3 py-2 text-xs text-slate-100 focus:border-amber-500 focus:outline-none"
              />
              <input
                type="datetime-local"
                required
                value={evStart}
                onChange={(e) => setEvStart(e.target.value)}
                className="rounded-lg border border-slate-800 bg-[#0B0E17] px-3 py-2 text-xs text-slate-100 focus:border-amber-500 focus:outline-none"
              />
              <div className="flex gap-2">
                <input
                  type="datetime-local"
                  required
                  value={evEnd}
                  onChange={(e) => setEvEnd(e.target.value)}
                  className="flex-1 rounded-lg border border-slate-800 bg-[#0B0E17] px-3 py-2 text-xs text-slate-100 focus:border-amber-500 focus:outline-none"
                />
                <button
                  type="submit"
                  className="rounded-lg bg-amber-500 px-3 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-400 whitespace-nowrap"
                >
                  Add
                </button>
              </div>
            </form>

            <div className="space-y-2.5">
              {events.map((ev) => (
                <div
                  key={ev.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-800 bg-[#07090E] p-4"
                >
                  <div>
                    <p className="text-sm font-medium text-slate-100">{ev.summary}</p>
                    <p className="mt-1 font-mono text-xs text-slate-400">
                      {new Date(ev.start).toLocaleString()}
                      {ev.location ? ` · ${ev.location}` : ''}
                    </p>
                  </div>
                  {ev.hangoutLink && (
                    <a
                      href={ev.hangoutLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-medium text-cyan-400 hover:underline"
                    >
                      Join Meet
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>
              ))}
              {!loading && events.length === 0 && (
                <p className="text-sm text-slate-500">No upcoming events found.</p>
              )}
            </div>
          </div>
        )}

        {/* 3. TASKS */}
        {activeService === 'tasks' && (
          <div className="space-y-5">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!newTaskTitle.trim()) return;
                onRequestConfirmation({
                  title: 'Add Google Task?',
                  description: `Create task "${newTaskTitle}" in your default Google Tasks list?`,
                  confirmLabel: 'Create Task',
                  onConfirm: async () => {
                    await createTask(accessToken, newTaskTitle);
                    setNewTaskTitle('');
                    await loadService('tasks');
                  },
                });
              }}
              className="flex gap-2"
            >
              <input
                type="text"
                value={newTaskTitle}
                onChange={(e) => setNewTaskTitle(e.target.value)}
                placeholder="New task title (English or සිංහල)..."
                className="flex-1 rounded-lg border border-slate-800 bg-[#07090E] px-3.5 py-2 text-sm text-slate-100 focus:border-amber-500 focus:outline-none"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-400"
              >
                <Plus className="h-4 w-4" />
                Add Task
              </button>
            </form>

            <div className="space-y-2">
              {tasks.map((task) => {
                const isDone = task.status === 'completed';
                return (
                  <div
                    key={task.id}
                    className="flex items-center justify-between gap-3 rounded-lg border border-slate-800 bg-[#07090E] px-4 py-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <button
                        type="button"
                        onClick={() =>
                          onRequestConfirmation({
                            title: isDone ? 'Reopen Task?' : 'Complete Task?',
                            description: `Mark "${task.title}" as ${
                              isDone ? 'needs action' : 'completed'
                            }?`,
                            confirmLabel: 'Update Task',
                            onConfirm: async () => {
                              await toggleTaskStatus(accessToken, task.id, !isDone);
                              await loadService('tasks');
                            },
                          })
                        }
                        className={`h-4 w-4 rounded border flex items-center justify-center ${
                          isDone
                            ? 'border-amber-500 bg-amber-500 text-slate-950'
                            : 'border-slate-600'
                        }`}
                      >
                        {isDone && '✓'}
                      </button>
                      <span
                        className={`truncate text-sm ${
                          isDone ? 'line-through text-slate-500' : 'text-slate-100'
                        }`}
                      >
                        {task.title}
                      </span>
                    </div>
                    <span className="font-mono text-xs text-slate-400">
                      {isDone ? 'Done' : 'Pending'}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* 4. DRIVE */}
        {activeService === 'drive' && (
          <div className="space-y-4">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                loadService('drive');
              }}
              className="flex gap-2"
            >
              <input
                type="text"
                value={driveQuery}
                onChange={(e) => setDriveQuery(e.target.value)}
                placeholder="Search Google Drive files by name..."
                className="flex-1 rounded-lg border border-slate-800 bg-[#07090E] px-3.5 py-2 text-sm text-slate-100 focus:border-amber-500 focus:outline-none"
              />
              <button
                type="submit"
                className="rounded-lg bg-amber-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-400"
              >
                Search
              </button>
            </form>

            <div className="space-y-2">
              {driveFiles.map((f) => (
                <div
                  key={f.id}
                  className="flex items-center justify-between gap-3 rounded-lg border border-slate-800 bg-[#07090E] px-4 py-3"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-slate-100">{f.name}</p>
                    <p className="font-mono text-xs text-slate-400 mt-0.5">
                      {f.mimeType.replace('application/vnd.google-apps.', 'google/')}
                    </p>
                  </div>
                  {f.webViewLink && (
                    <a
                      href={f.webViewLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs text-amber-400 hover:underline shrink-0"
                    >
                      Open
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 5. DOCS */}
        {activeService === 'docs' && (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
            <div className="md:col-span-5 space-y-2">
              {docFiles.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={async () => {
                    setLoading(true);
                    try {
                      const doc = await readGoogleDoc(accessToken, d.id);
                      setSelectedDoc(doc);
                    } catch (err) {
                      setErrorMsg(err instanceof Error ? err.message : 'Failed to load doc');
                    } finally {
                      setLoading(false);
                    }
                  }}
                  className="w-full rounded-lg border border-slate-800 bg-[#07090E] p-3 text-left text-xs font-medium text-slate-200 hover:border-amber-500/50"
                >
                  {d.name}
                </button>
              ))}
              {!loading && docFiles.length === 0 && (
                <p className="text-xs text-slate-500">No Google Docs found.</p>
              )}
            </div>
            <div className="md:col-span-7 rounded-xl border border-slate-800 bg-[#07090E] p-4 space-y-3">
              {selectedDoc ? (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-sm font-semibold text-slate-100">
                      {selectedDoc.title}
                    </h4>
                    <button
                      type="button"
                      onClick={() =>
                        onAskGideon(
                          `Summarize this Google Doc ("${selectedDoc.title}"):\n\n${selectedDoc.text.slice(
                            0,
                            3000
                          )}`
                        )
                      }
                      className="text-xs font-medium text-amber-400 hover:underline"
                    >
                      Summarize with Gideon
                    </button>
                  </div>
                  <p className="text-xs leading-relaxed text-slate-300 whitespace-pre-wrap max-h-80 overflow-y-auto">
                    {selectedDoc.text || '(Document has no plain text paragraphs)'}
                  </p>
                </>
              ) : (
                <p className="text-xs text-slate-500">
                  Select a Google Doc on the left to inspect its contents.
                </p>
              )}
            </div>
          </div>
        )}

        {/* 6. SHEETS */}
        {activeService === 'sheets' && (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-2">
              {sheetFiles.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={async () => {
                    setLoading(true);
                    setSelectedSheetId(s.id);
                    try {
                      const res = await readGoogleSheetMetadataAndValues(accessToken, s.id);
                      setSheetData(res);
                    } catch (err) {
                      setErrorMsg(err instanceof Error ? err.message : 'Failed to load sheet');
                    } finally {
                      setLoading(false);
                    }
                  }}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-medium ${
                    selectedSheetId === s.id
                      ? 'border-amber-500 bg-amber-500/15 text-amber-300'
                      : 'border-slate-800 bg-[#07090E] text-slate-200 hover:border-slate-700'
                  }`}
                >
                  {s.name}
                </button>
              ))}
            </div>

            {sheetData && (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  {sheetData.sheets.map((tab) => (
                    <button
                      key={tab}
                      type="button"
                      onClick={async () => {
                        const res = await readGoogleSheetMetadataAndValues(
                          accessToken,
                          selectedSheetId,
                          tab
                        );
                        setSheetData(res);
                      }}
                      className={`rounded-md px-2.5 py-1 text-xs ${
                        sheetData.activeSheet === tab
                          ? 'bg-amber-500 text-slate-950 font-semibold'
                          : 'bg-slate-800 text-slate-300'
                      }`}
                    >
                      {tab}
                    </button>
                  ))}
                </div>
                <div className="overflow-x-auto rounded-lg border border-slate-800">
                  <table className="w-full text-left text-xs">
                    <tbody>
                      {sheetData.values.map((row, rIdx) => (
                        <tr
                          key={rIdx}
                          className="border-b border-slate-800/80 last:border-b-0"
                        >
                          {row.map((cell, cIdx) => (
                            <td
                              key={cIdx}
                              className={`px-3 py-2 font-mono ${
                                rIdx === 0
                                  ? 'bg-[#07090E] font-semibold text-amber-300'
                                  : 'text-slate-300'
                              }`}
                            >
                              {cell}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}

        {/* 7. FORMS */}
        {activeService === 'forms' && (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
            <div className="md:col-span-5 space-y-2">
              {formFiles.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={async () => {
                    setLoading(true);
                    try {
                      const summary = await readGoogleForm(accessToken, f.id);
                      setSelectedForm(summary);
                    } catch (err) {
                      setErrorMsg(err instanceof Error ? err.message : 'Failed to load form');
                    } finally {
                      setLoading(false);
                    }
                  }}
                  className="w-full rounded-lg border border-slate-800 bg-[#07090E] p-3 text-left text-xs font-medium text-slate-200 hover:border-amber-500/50"
                >
                  {f.name}
                </button>
              ))}
              {!loading && formFiles.length === 0 && (
                <p className="text-xs text-slate-500">No Google Forms found.</p>
              )}
            </div>
            <div className="md:col-span-7 rounded-xl border border-slate-800 bg-[#07090E] p-4 space-y-3">
              {selectedForm ? (
                <>
                  <div className="flex items-center justify-between">
                    <h4 className="text-sm font-semibold text-slate-100">
                      {selectedForm.title}
                    </h4>
                    <span className="font-mono text-xs text-amber-400">
                      {selectedForm.responseCount} responses
                    </span>
                  </div>
                  <div className="space-y-1.5">
                    {selectedForm.questions.map((q, idx) => (
                      <div key={idx} className="text-xs text-slate-300">
                        {idx + 1}. {q.title}{' '}
                        <span className="font-mono text-slate-500">({q.kind})</span>
                      </div>
                    ))}
                  </div>
                </>
              ) : (
                <p className="text-xs text-slate-500">
                  Select a Google Form to inspect questions and response counts.
                </p>
              )}
            </div>
          </div>
        )}

        {/* 8. MEET */}
        {activeService === 'meet' && (
          <div className="space-y-5">
            <p className="text-sm text-slate-300">
              Generate an instant Google Meet conference room and launch it on this or any paired device.
            </p>
            <button
              type="button"
              onClick={() =>
                onRequestConfirmation({
                  title: 'Create Google Meet Space?',
                  description:
                    'Create a new Google Meet conference space under your Google account?',
                  confirmLabel: 'Create Meet Room',
                  onConfirm: async () => {
                    const space = await createGoogleMeetSpace(accessToken);
                    setMeetSpace(space);
                  },
                })
              }
              className="inline-flex items-center gap-2 rounded-lg bg-amber-500 px-4 py-2.5 text-xs font-semibold text-slate-950 hover:bg-amber-400"
            >
              <Video className="h-4 w-4" />
              Create New Meet Space
            </button>

            {meetSpace && (
              <div className="rounded-xl border border-slate-800 bg-[#07090E] p-4 space-y-2">
                <p className="font-mono text-xs text-amber-400">
                  Code: {meetSpace.meetingCode}
                </p>
                <a
                  href={meetSpace.meetingUri}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-sm font-medium text-cyan-400 hover:underline"
                >
                  {meetSpace.meetingUri}
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>
            )}
          </div>
        )}

        {/* 9. CONTACTS */}
        {activeService === 'contacts' && (
          <div className="space-y-4">
            <input
              type="text"
              value={contactFilter}
              onChange={(e) => setContactFilter(e.target.value)}
              placeholder="Filter contacts by name or email..."
              className="w-full rounded-lg border border-slate-800 bg-[#07090E] px-3.5 py-2 text-sm text-slate-100 focus:border-amber-500 focus:outline-none"
            />
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {contacts
                .filter(
                  (c) =>
                    c.name.toLowerCase().includes(contactFilter.toLowerCase()) ||
                    c.email.toLowerCase().includes(contactFilter.toLowerCase())
                )
                .map((c) => (
                  <div
                    key={c.resourceName}
                    className="rounded-lg border border-slate-800 bg-[#07090E] p-3.5 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-slate-100">
                        {c.name}
                      </p>
                      <p className="truncate text-xs text-slate-400">
                        {c.email || c.phone || 'No details'}
                      </p>
                    </div>
                    {c.email && (
                      <button
                        type="button"
                        onClick={() => {
                          setMailTo(c.email);
                          setActiveService('gmail');
                        }}
                        className="text-xs font-medium text-amber-400 hover:underline shrink-0"
                      >
                        Email
                      </button>
                    )}
                  </div>
                ))}
            </div>
          </div>
        )}

        {/* 10. CHAT */}
        {activeService === 'chat' && (
          <div className="space-y-4">
            <p className="text-xs text-slate-400">
              Google Chat requires a Business/Enterprise Workspace account and a configured Chat App in Google Cloud Console.
            </p>
            <div className="flex flex-wrap gap-2">
              {chatSpaces.map((sp) => (
                <button
                  key={sp.name}
                  type="button"
                  onClick={async () => {
                    setSelectedSpace(sp.name);
                    const msgs = await listChatMessages(accessToken, sp.name);
                    setChatMessages(msgs);
                  }}
                  className={`rounded-lg border px-3 py-1.5 text-xs ${
                    selectedSpace === sp.name
                      ? 'border-amber-500 bg-amber-500/15 text-amber-300'
                      : 'border-slate-800 bg-[#07090E] text-slate-300'
                  }`}
                >
                  {sp.displayName || sp.name}
                </button>
              ))}
            </div>

            {selectedSpace && (
              <div className="space-y-3">
                <div className="rounded-lg border border-slate-800 bg-[#07090E] p-4 space-y-2 max-h-60 overflow-y-auto">
                  {chatMessages.map((m) => (
                    <div key={m.name} className="text-xs text-slate-200">
                      <span className="font-semibold text-amber-400 mr-2">
                        {m.sender?.displayName || 'Member'}:
                      </span>
                      <span>{m.text}</span>
                    </div>
                  ))}
                </div>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!chatInput.trim()) return;
                    onRequestConfirmation({
                      title: 'Send Google Chat Message?',
                      description: `Post "${chatInput}" to ${selectedSpace}?`,
                      confirmLabel: 'Send Message',
                      onConfirm: async () => {
                        await sendChatMessage(accessToken, selectedSpace, chatInput);
                        setChatInput('');
                        const msgs = await listChatMessages(accessToken, selectedSpace);
                        setChatMessages(msgs);
                      },
                    });
                  }}
                  className="flex gap-2"
                >
                  <input
                    type="text"
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    placeholder="Send message to space..."
                    className="flex-1 rounded-lg border border-slate-800 bg-[#07090E] px-3 py-2 text-xs text-slate-100"
                  />
                  <button
                    type="submit"
                    className="rounded-lg bg-amber-500 px-4 py-2 text-xs font-semibold text-slate-950"
                  >
                    Send
                  </button>
                </form>
              </div>
            )}
          </div>
        )}

        {/* 11. KEEP NOTES */}
        {activeService === 'keep' && (
          <div className="space-y-4">
            <div className="rounded-lg border border-slate-800 bg-[#07090E] p-4 text-xs leading-relaxed text-slate-300">
              Google Keep API requires a Google Workspace Enterprise administrator account with domain-wide delegation. For consumer accounts, save quick notes directly into your synced Google Tasks list below.
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!vaultNoteTitle.trim()) return;
                onRequestConfirmation({
                  title: 'Save Quick Note to Google Tasks?',
                  description: `Save "${vaultNoteTitle}" as a synced note in Google Tasks?`,
                  confirmLabel: 'Save Note',
                  onConfirm: async () => {
                    await createTask(accessToken, vaultNoteTitle, vaultNoteBody);
                    setVaultNoteTitle('');
                    setVaultNoteBody('');
                    setActiveService('tasks');
                  },
                });
              }}
              className="space-y-3"
            >
              <input
                type="text"
                value={vaultNoteTitle}
                onChange={(e) => setVaultNoteTitle(e.target.value)}
                placeholder="Note title (English or සිංහල)..."
                className="w-full rounded-lg border border-slate-800 bg-[#07090E] px-3.5 py-2 text-sm text-slate-100 focus:border-amber-500 focus:outline-none"
              />
              <textarea
                rows={3}
                value={vaultNoteBody}
                onChange={(e) => setVaultNoteBody(e.target.value)}
                placeholder="Note details..."
                className="w-full rounded-lg border border-slate-800 bg-[#07090E] p-3 text-sm text-slate-100 focus:border-amber-500 focus:outline-none"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-400"
              >
                <Plus className="h-4 w-4" />
                Save to Synced Tasks
              </button>
            </form>
          </div>
        )}
      </section>
    </div>
  );
};
