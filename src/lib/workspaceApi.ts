async function wsFetch<T>(
  url: string,
  accessToken: string,
  options: RequestInit = {}
): Promise<T> {
  const res = await fetch(url, {
    ...options,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(options.headers || {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const errMsg =
      (data as { error?: { message?: string } })?.error?.message ||
      `Workspace API error (${res.status})`;
    const error = new Error(errMsg) as Error & { status?: number };
    error.status = res.status;
    throw error;
  }
  return data as T;
}

// 1. Gmail
export interface GmailSummary {
  id: string;
  threadId: string;
  subject: string;
  from: string;
  date: string;
  snippet: string;
}

export async function listGmailMessages(
  token: string,
  maxResults = 12
): Promise<GmailSummary[]> {
  const list = await wsFetch<{ messages?: Array<{ id: string; threadId: string }> }>(
    `https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=${maxResults}`,
    token
  );
  const items = list.messages || [];
  const details = await Promise.all(
    items.slice(0, maxResults).map((m) =>
      wsFetch<{
        id: string;
        threadId: string;
        snippet: string;
        payload?: { headers?: Array<{ name: string; value: string }> };
      }>(
        `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(
          m.id
        )}?format=metadata&metadataHeaders=Subject&metadataHeaders=From&metadataHeaders=Date`,
        token
      )
    )
  );
  return details.map((d) => {
    const headers = d.payload?.headers || [];
    const getHeader = (name: string) =>
      headers.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value || '';
    return {
      id: d.id,
      threadId: d.threadId,
      subject: getHeader('Subject') || '(No Subject)',
      from: getHeader('From') || 'Unknown Sender',
      date: getHeader('Date'),
      snippet: d.snippet || '',
    };
  });
}

export async function sendGmailMessage(
  token: string,
  to: string,
  subject: string,
  bodyText: string
) {
  const mime = [
    `To: ${to}`,
    `Subject: =?UTF-8?B?${btoa(unescape(encodeURIComponent(subject)))}?=`,
    'Content-Type: text/plain; charset="UTF-8"',
    'MIME-Version: 1.0',
    '',
    bodyText,
  ].join('\r\n');
  const encoded = btoa(unescape(encodeURIComponent(mime)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

  return wsFetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', token, {
    method: 'POST',
    body: JSON.stringify({ raw: encoded }),
  });
}

// 2. Google Calendar
export interface CalendarEventItem {
  id: string;
  summary: string;
  start: string;
  end: string;
  location?: string;
  hangoutLink?: string;
  htmlLink?: string;
}

export async function listCalendarEvents(token: string): Promise<CalendarEventItem[]> {
  const timeMin = new Date().toISOString();
  const data = await wsFetch<{
    items?: Array<{
      id: string;
      summary?: string;
      start?: { dateTime?: string; date?: string };
      end?: { dateTime?: string; date?: string };
      location?: string;
      hangoutLink?: string;
      htmlLink?: string;
    }>;
  }>(
    `https://www.googleapis.com/calendar/v3/calendars/primary/events?timeMin=${encodeURIComponent(
      timeMin
    )}&maxResults=15&singleEvents=true&orderBy=startTime`,
    token
  );
  return (data.items || []).map((ev) => ({
    id: ev.id,
    summary: ev.summary || '(Untitled Event)',
    start: ev.start?.dateTime || ev.start?.date || '',
    end: ev.end?.dateTime || ev.end?.date || '',
    location: ev.location,
    hangoutLink: ev.hangoutLink,
    htmlLink: ev.htmlLink,
  }));
}

export async function createCalendarEvent(
  token: string,
  summary: string,
  startIso: string,
  endIso: string,
  description?: string
) {
  return wsFetch(
    'https://www.googleapis.com/calendar/v3/calendars/primary/events',
    token,
    {
      method: 'POST',
      body: JSON.stringify({
        summary,
        description,
        start: { dateTime: startIso },
        end: { dateTime: endIso },
      }),
    }
  );
}

// 3. Google Tasks
export interface TaskListSummary {
  id: string;
  title: string;
}

export interface TaskItem {
  id: string;
  title: string;
  status: 'needsAction' | 'completed';
  due?: string;
  notes?: string;
}

export async function listTaskLists(token: string): Promise<TaskListSummary[]> {
  const data = await wsFetch<{ items?: Array<{ id: string; title: string }> }>(
    'https://tasks.googleapis.com/tasks/v1/users/@me/lists',
    token
  );
  return data.items || [];
}

export async function listTasks(token: string, tasklistId = '@default'): Promise<TaskItem[]> {
  const data = await wsFetch<{ items?: TaskItem[] }>(
    `https://tasks.googleapis.com/tasks/v1/lists/${encodeURIComponent(
      tasklistId
    )}/tasks?showCompleted=true&maxResults=25`,
    token
  );
  return data.items || [];
}

export async function createTask(
  token: string,
  title: string,
  notes?: string,
  tasklistId = '@default'
) {
  return wsFetch<TaskItem>(
    `https://tasks.googleapis.com/tasks/v1/lists/${encodeURIComponent(tasklistId)}/tasks`,
    token,
    {
      method: 'POST',
      body: JSON.stringify({ title, notes }),
    }
  );
}

export async function toggleTaskStatus(
  token: string,
  taskId: string,
  completed: boolean,
  tasklistId = '@default'
) {
  return wsFetch<TaskItem>(
    `https://tasks.googleapis.com/tasks/v1/lists/${encodeURIComponent(
      tasklistId
    )}/tasks/${encodeURIComponent(taskId)}`,
    token,
    {
      method: 'PATCH',
      body: JSON.stringify({
        status: completed ? 'completed' : 'needsAction',
      }),
    }
  );
}

// 4. Google Drive (+ filtered Docs / Sheets / Forms discovery)
export interface DriveFileItem {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime?: string;
  webViewLink?: string;
}

export async function listDriveFiles(
  token: string,
  mimeFilter?: string,
  query?: string
): Promise<DriveFileItem[]> {
  const clauses: string[] = ['trashed = false'];
  if (mimeFilter) {
    clauses.push(`mimeType = '${mimeFilter}'`);
  }
  if (query?.trim()) {
    const safeQ = query.trim().replace(/'/g, "\\'");
    clauses.push(`name contains '${safeQ}'`);
  }
  const q = encodeURIComponent(clauses.join(' and '));
  const data = await wsFetch<{ files?: DriveFileItem[] }>(
    `https://www.googleapis.com/drive/v3/files?q=${q}&pageSize=20&orderBy=modifiedTime desc&fields=files(id,name,mimeType,modifiedTime,webViewLink)`,
    token
  );
  return data.files || [];
}

// 5. Google Docs
export async function readGoogleDoc(
  token: string,
  documentId: string
): Promise<{ title: string; text: string }> {
  const doc = await wsFetch<{
    title?: string;
    body?: {
      content?: Array<{
        paragraph?: {
          elements?: Array<{ textRun?: { content?: string } }>;
        };
      }>;
    };
  }>(`https://docs.googleapis.com/v1/documents/${encodeURIComponent(documentId)}`, token);

  const lines: string[] = [];
  for (const block of doc.body?.content || []) {
    if (block.paragraph?.elements) {
      const line = block.paragraph.elements
        .map((el) => el.textRun?.content || '')
        .join('');
      if (line.trim()) lines.push(line);
    }
  }
  return {
    title: doc.title || 'Untitled Document',
    text: lines.join('\n'),
  };
}

// 6. Google Sheets (dynamic tab discovery — never hardcode Sheet1)
export async function readGoogleSheetMetadataAndValues(
  token: string,
  spreadsheetId: string,
  requestedSheetTitle?: string
): Promise<{
  title: string;
  sheets: string[];
  activeSheet: string;
  values: string[][];
}> {
  const safeId = encodeURIComponent(spreadsheetId);
  const meta = await wsFetch<{
    properties?: { title?: string };
    sheets?: Array<{ properties?: { title?: string } }>;
  }>(`https://sheets.googleapis.com/v4/spreadsheets/${safeId}?fields=properties.title,sheets.properties.title`, token);

  const sheets = (meta.sheets || [])
    .map((s) => s.properties?.title || '')
    .filter(Boolean);
  const activeSheet =
    requestedSheetTitle && sheets.includes(requestedSheetTitle)
      ? requestedSheetTitle
      : sheets[0] || '';

  let values: string[][] = [];
  if (activeSheet) {
    const range = encodeURIComponent(`'${activeSheet}'!A1:J25`);
    const valRes = await wsFetch<{ values?: string[][] }>(
      `https://sheets.googleapis.com/v4/spreadsheets/${safeId}/values/${range}`,
      token
    );
    values = valRes.values || [];
  }

  return {
    title: meta.properties?.title || 'Untitled Spreadsheet',
    sheets,
    activeSheet,
    values,
  };
}

// 7. Google Forms
export interface FormSummary {
  formId: string;
  title: string;
  description?: string;
  responderUri?: string;
  questions: Array<{ title: string; kind: string }>;
  responseCount: number;
  responses: Array<{ responseId: string; createTime: string }>;
}

export async function readGoogleForm(
  token: string,
  formId: string
): Promise<FormSummary> {
  const safeFormId = encodeURIComponent(formId.trim());
  const form = await wsFetch<{
    formId: string;
    info?: { title?: string; description?: string };
    responderUri?: string;
    items?: Array<{
      title?: string;
      questionItem?: { question?: Record<string, unknown> };
    }>;
  }>(`https://forms.googleapis.com/v1/forms/${safeFormId}`, token);

  let responses: Array<{ responseId: string; createTime: string }> = [];
  try {
    const resData = await wsFetch<{
      responses?: Array<{ responseId: string; createTime: string }>;
    }>(`https://forms.googleapis.com/v1/forms/${safeFormId}/responses`, token);
    responses = resData.responses || [];
  } catch {
    responses = [];
  }

  const questions = (form.items || []).map((item) => {
    const qObj = item.questionItem?.question || {};
    const kind = Object.keys(qObj).find((k) => k.endsWith('Question')) || 'item';
    return {
      title: item.title || 'Untitled Question',
      kind,
    };
  });

  return {
    formId: form.formId,
    title: form.info?.title || 'Untitled Form',
    description: form.info?.description,
    responderUri: form.responderUri,
    questions,
    responseCount: responses.length,
    responses,
  };
}

// 8. Google Meet
export interface MeetSpaceResult {
  name: string;
  meetingUri: string;
  meetingCode: string;
}

export async function createGoogleMeetSpace(token: string): Promise<MeetSpaceResult> {
  return wsFetch<MeetSpaceResult>('https://meet.googleapis.com/v2/spaces', token, {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

// 9. Contacts (People API)
export interface ContactPerson {
  resourceName: string;
  name: string;
  email: string;
  phone: string;
  photoUrl?: string;
}

export async function listContacts(token: string): Promise<ContactPerson[]> {
  const data = await wsFetch<{
    connections?: Array<{
      resourceName: string;
      names?: Array<{ displayName?: string }>;
      emailAddresses?: Array<{ value?: string }>;
      phoneNumbers?: Array<{ value?: string }>;
      photos?: Array<{ url?: string }>;
    }>;
  }>(
    'https://people.googleapis.com/v1/people/me/connections?personFields=names,emailAddresses,phoneNumbers,photos&pageSize=40',
    token
  );
  return (data.connections || []).map((c) => ({
    resourceName: c.resourceName,
    name: c.names?.[0]?.displayName || 'Unnamed Contact',
    email: c.emailAddresses?.[0]?.value || '',
    phone: c.phoneNumbers?.[0]?.value || '',
    photoUrl: c.photos?.[0]?.url,
  }));
}

// 10. Google Chat
export interface ChatSpace {
  name: string;
  displayName?: string;
  spaceType?: string;
}

export interface ChatMessageItem {
  name: string;
  text?: string;
  createTime?: string;
  sender?: { displayName?: string; type?: string };
}

export async function listChatSpaces(token: string): Promise<ChatSpace[]> {
  const data = await wsFetch<{ spaces?: ChatSpace[] }>(
    'https://chat.googleapis.com/v1/spaces?pageSize=20',
    token
  );
  return data.spaces || [];
}

export async function listChatMessages(
  token: string,
  spaceName: string
): Promise<ChatMessageItem[]> {
  const data = await wsFetch<{ messages?: ChatMessageItem[] }>(
    `https://chat.googleapis.com/v1/${spaceName}/messages?pageSize=20`,
    token
  );
  return data.messages || [];
}

export async function sendChatMessage(
  token: string,
  spaceName: string,
  text: string
) {
  return wsFetch<ChatMessageItem>(
    `https://chat.googleapis.com/v1/${spaceName}/messages`,
    token,
    {
      method: 'POST',
      body: JSON.stringify({ text }),
    }
  );
}
