import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  FileSearch,
  Globe,
  Hash,
  KeyRound,
  Loader2,
  Lock,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  XCircle,
} from 'lucide-react';
import { LanguageMode, MemoryFact, PowerMode } from '../types';

interface CyberSecurityHubProps {
  lang: LanguageMode;
  powerMode: PowerMode;
  isEcoActive: boolean;
  onAddMemoryFact: (fact: string, category?: MemoryFact['category']) => void;
  onAskGideon: (prompt: string) => void;
}

type SecuritySubTool = 'auditor' | 'headers' | 'password' | 'workbench' | 'cve';

interface HeaderAuditItem {
  name: string;
  key: string;
  weight: number;
  present: boolean;
  value: string | null;
  recommendation: string;
}

interface HeaderInspectResult {
  url: string;
  status: number;
  https: boolean;
  score: number;
  grade: string;
  serverBanner: string | null;
  headers: HeaderAuditItem[];
  cookieFlags: {
    hasSecure: boolean;
    hasHttpOnly: boolean;
    hasSameSite: boolean;
  } | null;
  checkedAt: number;
}

interface CveItem {
  id: string;
  published: string;
  score: number | null;
  severity: string;
  description: string;
  url: string;
}

const AUDIT_PRESETS: Array<{
  label: string;
  focus: 'code_audit' | 'log_analysis' | 'config_hardening' | 'ctf_tutor';
  sample: string;
}> = [
  {
    label: 'Express SQLi / Auth Check',
    focus: 'code_audit',
    sample: `app.get('/api/user', async (req, res) => {
  const id = req.query.id;
  const rows = await db.query("SELECT * FROM users WHERE id = '" + id + "'");
  res.json(rows);
});`,
  },
  {
    label: 'Suspicious HTTP Log Triage',
    focus: 'log_analysis',
    sample: `198.51.100.44 - - [26/Nov/2026:05:12:08 +0000] "GET /login?user=admin'%20OR%201=1-- HTTP/1.1" 500 1842
198.51.100.44 - - [26/Nov/2026:05:12:11 +0000] "GET /../../etc/passwd HTTP/1.1" 400 312`,
  },
  {
    label: 'Nginx Hardening Review',
    focus: 'config_hardening',
    sample: `server {
  listen 80;
  server_name example.com;
  location / {
    proxy_pass http://127.0.0.1:3000;
  }
}`,
  },
  {
    label: 'CTF: Understand JWT alg=none',
    focus: 'ctf_tutor',
    sample: `Explain how the JWT "alg: none" vulnerability works in an authorized security lab, how to spot it during code review, and how to enforce explicit algorithm allowlists in Node.js.`,
  },
];

const REFERENCE_PLAYBOOK: Array<{
  title: string;
  category: string;
  command: string;
  purpose: string;
}> = [
  {
    title: 'Authorized Port & Service Discovery',
    category: 'Network Audit',
    command: 'nmap -sV -sC -Pn --top-ports 1000 <authorized-host>',
    purpose: 'Identify open TCP services and banner versions on systems you own or have written permission to test.',
  },
  {
    title: 'TLS Certificate & Cipher Verification',
    category: 'TLS / SSL',
    command: 'openssl s_client -connect example.com:443 -servername example.com < /dev/null',
    purpose: 'Inspect certificate chain validity, expiration date, and negotiated TLS protocol version.',
  },
  {
    title: 'HTTP Response & Security Headers Check',
    category: 'Web Posture',
    command: 'curl -sSIL https://example.com | grep -iE "strict-transport|content-security|x-frame|x-content"',
    purpose: 'Verify HSTS, CSP, frame protection, and MIME-sniffing defenses from any terminal.',
  },
  {
    title: 'Active Listening Sockets (Host Defense)',
    category: 'Host Hardening',
    command: 'ss -tulpn',
    purpose: 'List local TCP/UDP listening ports and owning processes to catch unexpected exposed services.',
  },
  {
    title: 'Git Secret History Audit',
    category: 'Secrets Hygiene',
    command: 'git log -p -S "API_KEY" --all',
    purpose: 'Locate accidentally committed keys or tokens in repository history before rotating them.',
  },
];

const DICEWARE_WORDS = [
  'crimson', 'cobalt', 'vault', 'cipher', 'photon', 'matrix', 'falcon', 'granite',
  'anchor', 'beacon', 'prism', 'obsidian', 'orbit', 'quantum', 'sentinel', 'vector',
  'vertex', 'zephyr', 'signal', 'shield', 'carbon', 'stellar', 'horizon', 'nexus',
  'aegis', 'kestrel', 'meridian', 'solstice', 'titan', 'vortex', 'aurora', 'bastion',
];

function analyzePasswordLocally(pw: string) {
  const length = pw.length;
  const hasLower = /[a-z]/.test(pw);
  const hasUpper = /[A-Z]/.test(pw);
  const hasDigit = /[0-9]/.test(pw);
  const hasSymbol = /[^a-zA-Z0-9]/.test(pw);

  let pool = 0;
  if (hasLower) pool += 26;
  if (hasUpper) pool += 26;
  if (hasDigit) pool += 10;
  if (hasSymbol) pool += 33;

  const entropyBits = length > 0 && pool > 0 ? Math.round(length * Math.log2(pool)) : 0;

  const warnings: string[] = [];
  if (length > 0 && length < 12) warnings.push('Shorter than recommended 12+ characters');
  if (/(.)\1{2,}/.test(pw)) warnings.push('Contains repeated character sequence');
  if (/1234|abcd|qwerty|password|admin|welcome/i.test(pw)) {
    warnings.push('Contains common keyboard walk or dictionary pattern');
  }
  if (/19\d\d|20[0-2]\d/.test(pw)) warnings.push('Contains a predictable year pattern');

  let rating: 'Critical' | 'Weak' | 'Moderate' | 'Strong' | 'Vault-Grade' = 'Critical';
  if (entropyBits >= 95 && warnings.length === 0) rating = 'Vault-Grade';
  else if (entropyBits >= 72 && warnings.length <= 1) rating = 'Strong';
  else if (entropyBits >= 50) rating = 'Moderate';
  else if (entropyBits >= 28) rating = 'Weak';

  // Estimate offline GPU crack time at 10^10 guesses/sec (conservatively assuming fast hash)
  let crackEstimate = 'Instant';
  if (entropyBits >= 100) crackEstimate = 'Trillions of years';
  else if (entropyBits >= 80) crackEstimate = 'Centuries to millennia';
  else if (entropyBits >= 64) crackEstimate = 'Months to years';
  else if (entropyBits >= 48) crackEstimate = 'Hours to days';
  else if (entropyBits >= 32) crackEstimate = 'Seconds to minutes';

  return {
    length,
    hasLower,
    hasUpper,
    hasDigit,
    hasSymbol,
    entropyBits,
    warnings,
    rating,
    crackEstimate,
  };
}

function generateCryptoPassword(len = 20): string {
  const chars =
    'abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789!@#$%^&*()-_=+';
  const buf = new Uint32Array(len);
  crypto.getRandomValues(buf);
  return Array.from(buf, (n) => chars[n % chars.length]).join('');
}

function generateCryptoPassphrase(words = 5): string {
  const buf = new Uint32Array(words + 1);
  crypto.getRandomValues(buf);
  const picked = Array.from(
    { length: words },
    (_, i) => DICEWARE_WORDS[buf[i] % DICEWARE_WORDS.length]
  );
  const suffix = String(buf[words] % 90 + 10);
  return `${picked.join('-')}-${suffix}`;
}

function decodeJwtToken(raw: string) {
  const parts = raw.trim().split('.');
  if (parts.length < 2 || parts.length > 3) {
    throw new Error('JWT must contain 2 or 3 dot-separated segments.');
  }
  const decodeSeg = (seg: string) => {
    const b64 = seg.replace(/-/g, '+').replace(/_/g, '/');
    const pad = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
    const json = decodeURIComponent(
      atob(pad)
        .split('')
        .map((c) => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2))
        .join('')
    );
    return JSON.parse(json) as Record<string, unknown>;
  };
  const header = decodeSeg(parts[0]);
  const payload = decodeSeg(parts[1]);
  const warnings: string[] = [];

  if (String(header.alg || '').toLowerCase() === 'none') {
    warnings.push('CRITICAL: Header specifies "alg: none" (unsigned token bypass risk).');
  }
  if (typeof payload.exp === 'number') {
    if (payload.exp * 1000 < Date.now()) {
      warnings.push(
        `Expired token (exp: ${new Date(payload.exp * 1000).toLocaleString()}).`
      );
    }
  } else {
    warnings.push('No "exp" expiration claim detected.');
  }
  if (!parts[2]) {
    warnings.push('Missing cryptographic signature segment.');
  }

  return { header, payload, hasSignature: Boolean(parts[2]), warnings };
}

export const CyberSecurityHub: React.FC<CyberSecurityHubProps> = ({
  lang,
  powerMode,
  isEcoActive,
  onAddMemoryFact,
  onAskGideon,
}) => {
  const [activeTool, setActiveTool] = useState<SecuritySubTool>('auditor');

  // 1. AI Security Auditor state
  const [auditFocus, setAuditFocus] = useState<
    'code_audit' | 'log_analysis' | 'config_hardening' | 'ctf_tutor'
  >('code_audit');
  const [auditInput, setAuditInput] = useState(AUDIT_PRESETS[0].sample);
  const [auditOutput, setAuditOutput] = useState('');
  const [auditLoading, setAuditLoading] = useState(false);
  const [auditError, setAuditError] = useState<string | null>(null);
  const [auditModelUsed, setAuditModelUsed] = useState<string | null>(null);

  // 2. HTTP Header Posture Inspector state
  const [targetUrl, setTargetUrl] = useState('https://example.com');
  const [headerLoading, setHeaderLoading] = useState(false);
  const [headerError, setHeaderError] = useState<string | null>(null);
  const [headerResult, setHeaderResult] = useState<HeaderInspectResult | null>(null);

  // 3. Password & Entropy Lab state (local only)
  const [passwordTest, setPasswordTest] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // 4. JWT, Hash & Codec Workbench state (local only)
  const [jwtInput, setJwtInput] = useState('');
  const [hashInput, setHashInput] = useState('');
  const [hashAlgo, setHashAlgo] = useState<'SHA-256' | 'SHA-384' | 'SHA-512'>('SHA-256');
  const [hashDigest, setHashDigest] = useState('');
  const [codecInput, setCodecInput] = useState('');
  const [codecOutput, setCodecOutput] = useState('');

  // 5. CVE Intelligence Lookup state
  const [cveQuery, setCveQuery] = useState('openssl');
  const [cveLoading, setCveLoading] = useState(false);
  const [cveError, setCveError] = useState<string | null>(null);
  const [cveResults, setCveResults] = useState<CveItem[]>([]);

  const passwordMetrics = useMemo(
    () => analyzePasswordLocally(passwordTest),
    [passwordTest]
  );

  const jwtParsed = useMemo(() => {
    if (!jwtInput.trim()) return null;
    try {
      return { ok: true as const, data: decodeJwtToken(jwtInput) };
    } catch (err) {
      return {
        ok: false as const,
        error: err instanceof Error ? err.message : 'Unable to decode JWT.',
      };
    }
  }, [jwtInput]);

  const copyText = async (id: string, value: string) => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(id);
      window.setTimeout(() => {
        setCopiedId((curr) => (curr === id ? null : curr));
      }, 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const runAiAudit = async () => {
    if (!auditInput.trim() || auditLoading) return;
    setAuditLoading(true);
    setAuditError(null);
    try {
      const res = await fetch('/api/security/ai-audit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          content: auditInput,
          focus: auditFocus,
          lang,
          powerMode: isEcoActive ? 'eco' : powerMode,
        }),
      });
      const data = (await res.json()) as {
        analysis?: string;
        modelUsed?: string;
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || `Audit failed (${res.status})`);
      setAuditOutput(data.analysis || '');
      setAuditModelUsed(data.modelUsed || null);
    } catch (err) {
      setAuditError(err instanceof Error ? err.message : 'Security audit failed.');
    } finally {
      setAuditLoading(false);
    }
  };

  const runHeaderInspection = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!targetUrl.trim() || headerLoading) return;
    setHeaderLoading(true);
    setHeaderError(null);
    try {
      const res = await fetch('/api/security/inspect-headers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: targetUrl.trim() }),
      });
      const data = (await res.json()) as HeaderInspectResult & { error?: string };
      if (!res.ok) throw new Error(data.error || `Inspection failed (${res.status})`);
      setHeaderResult(data);
    } catch (err) {
      setHeaderError(err instanceof Error ? err.message : 'Header scan failed.');
      setHeaderResult(null);
    } finally {
      setHeaderLoading(false);
    }
  };

  const computeWebCryptoHash = async (text: string, algo: 'SHA-256' | 'SHA-384' | 'SHA-512') => {
    setHashInput(text);
    setHashAlgo(algo);
    if (!text) {
      setHashDigest('');
      return;
    }
    const encoded = new TextEncoder().encode(text);
    const digest = await crypto.subtle.digest(algo, encoded);
    const hex = Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    setHashDigest(hex);
  };

  const runCodec = (mode: 'b64enc' | 'b64dec' | 'urlenc' | 'urldec' | 'hexenc') => {
    try {
      if (mode === 'b64enc') {
        const bytes = new TextEncoder().encode(codecInput);
        let bin = '';
        bytes.forEach((b) => (bin += String.fromCharCode(b)));
        setCodecOutput(btoa(bin));
      } else if (mode === 'b64dec') {
        const clean = codecInput.trim().replace(/-/g, '+').replace(/_/g, '/');
        const pad = clean + '='.repeat((4 - (clean.length % 4)) % 4);
        const bin = atob(pad);
        const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
        setCodecOutput(new TextDecoder().decode(bytes));
      } else if (mode === 'urlenc') {
        setCodecOutput(encodeURIComponent(codecInput));
      } else if (mode === 'urldec') {
        setCodecOutput(decodeURIComponent(codecInput));
      } else if (mode === 'hexenc') {
        const bytes = new TextEncoder().encode(codecInput);
        setCodecOutput(
          Array.from(bytes)
            .map((b) => b.toString(16).padStart(2, '0'))
            .join('')
        );
      }
    } catch {
      setCodecOutput('Invalid input format for selected operation.');
    }
  };

  const runCveLookup = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!cveQuery.trim() || cveLoading) return;
    setCveLoading(true);
    setCveError(null);
    try {
      const res = await fetch(
        `/api/security/cve-search?q=${encodeURIComponent(cveQuery.trim())}`
      );
      const data = (await res.json()) as { items?: CveItem[]; error?: string };
      if (!res.ok) throw new Error(data.error || `CVE lookup failed (${res.status})`);
      setCveResults(data.items || []);
    } catch (err) {
      setCveError(err instanceof Error ? err.message : 'CVE lookup failed.');
      setCveResults([]);
    } finally {
      setCveLoading(false);
    }
  };

  const subTabs: Array<{ id: SecuritySubTool; label: string; icon: React.ElementType }> = [
    {
      id: 'auditor',
      label: lang === 'si' ? 'AI කේත හා ලොග් පරීක්ෂකය' : 'AI Code & Log Auditor',
      icon: FileSearch,
    },
    {
      id: 'headers',
      label: lang === 'si' ? 'HTTP ආරක්ෂණ ශීර්ෂ' : 'HTTP Security Headers',
      icon: Globe,
    },
    {
      id: 'password',
      label: lang === 'si' ? 'මුරපද Entropy විද්‍යාගාරය' : 'Password Entropy Lab',
      icon: KeyRound,
    },
    {
      id: 'workbench',
      label: lang === 'si' ? 'JWT, Hash හා Codec' : 'JWT & Hash Workbench',
      icon: Hash,
    },
    {
      id: 'cve',
      label: lang === 'si' ? 'CVE හා OWASP මාර්ගෝපදේශය' : 'CVE & Audit Playbook',
      icon: Terminal,
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="rounded-xl border border-red-500/35 bg-[#070B16] p-5 sm:p-6">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2.5 text-xs font-medium text-sky-400">
              <ShieldCheck className="h-4 w-4 text-red-400" />
              <span>
                {lang === 'si'
                  ? 'අවසර ලත් සයිබර් ආරක්ෂණ සහ Ethical Hacking සහායක පද්ධතිය'
                  : 'Authorized Cyber Defense & Ethical Security Helping System'}
              </span>
            </div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-slate-100">
              {lang === 'si'
                ? 'Gideon Cyber Defense & Security Lab'
                : 'Gideon Cyber Defense & Security Lab'}
            </h1>
            <p className="max-w-3xl text-sm text-slate-400">
              {lang === 'si'
                ? 'කේත දෝෂ පරීක්ෂාව, HTTP ආරක්ෂණ ශීර්ෂ විශ්ලේෂණය, Local Entropy/JWT/SHA-256 මෙවලම් සහ CVE අවදානම් සෙවුම — ආරක්ෂිත හා නීත්‍යානුකූල පද්ධති ශක්තිමත් කිරීම සඳහා.'
                : 'Audit code and server logs, inspect live public HTTP security headers, evaluate password entropy locally, decode JWTs, compute WebCrypto hashes, and research CVEs for defensive hardening.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() =>
                onAskGideon(
                  lang === 'si'
                    ? 'මගේ ව්‍යාපෘතිය සඳහා OWASP Top 10 ආරක්ෂණ පරීක්ෂණ ලැයිස්තුවක් සාදා දෙන්න.'
                    : 'Give me an actionable OWASP Top 10 defensive hardening checklist for my web application.'
                )
              }
              className="inline-flex items-center gap-2 rounded-lg border border-sky-500/40 bg-sky-500/10 px-4 py-2 text-xs font-semibold text-sky-300 hover:bg-sky-500/20 transition-colors whitespace-nowrap shrink-0"
            >
              <ShieldAlert className="h-4 w-4" />
              {lang === 'si' ? 'Gideon Security Chat' : 'Ask Gideon Security'}
            </button>
          </div>
        </div>

        {/* Sub-tool Selector */}
        <div className="mt-5 flex flex-wrap items-center gap-1.5 border-t border-slate-800/80 pt-4">
          {subTabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTool === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTool(tab.id)}
                className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'border border-red-500/50 bg-red-500/15 text-red-300'
                    : 'border border-slate-800 bg-[#04060D] text-slate-400 hover:border-sky-500/35 hover:text-sky-300'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* TOOL 1: AI Code & Log Vulnerability Auditor */}
      {activeTool === 'auditor' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="rounded-xl border border-slate-800 bg-[#070B16] p-5 lg:col-span-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-slate-100">
                01. Code, Config & Log Security Auditor
              </h2>
              <span className="text-xs text-slate-400">
                {isEcoActive ? 'Eco AI (Flash-Lite)' : 'Gideon Hydrogen Core'}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {(
                [
                  { id: 'code_audit', label: 'Code Audit' },
                  { id: 'log_analysis', label: 'Log Triage' },
                  { id: 'config_hardening', label: 'Hardening' },
                  { id: 'ctf_tutor', label: 'Pentest Tutor' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setAuditFocus(f.id)}
                  className={`rounded-lg border px-2.5 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                    auditFocus === f.id
                      ? 'border-sky-500/50 bg-sky-500/15 text-sky-300'
                      : 'border-slate-800 bg-[#04060D] text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap gap-1.5">
              {AUDIT_PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => {
                    setAuditFocus(preset.focus);
                    setAuditInput(preset.sample);
                  }}
                  className="rounded-md border border-slate-800 bg-[#04060D] px-2.5 py-1 text-[11px] text-slate-300 hover:border-red-500/40 hover:text-red-300 transition-colors"
                >
                  {preset.label}
                </button>
              ))}
            </div>

            <textarea
              value={auditInput}
              onChange={(e) => setAuditInput(e.target.value)}
              rows={11}
              spellCheck={false}
              placeholder="Paste source code, server logs, firewall/Nginx config, or an ethical security question..."
              className="w-full rounded-lg border border-slate-800 bg-[#04060D] p-3.5 font-mono text-xs leading-relaxed text-slate-200 placeholder:text-slate-600 focus:border-sky-500/60 focus:outline-none"
            />

            <div className="flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={runAiAudit}
                disabled={auditLoading || !auditInput.trim()}
                className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-500 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
              >
                {auditLoading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <ShieldCheck className="h-4 w-4" />
                )}
                {auditLoading ? 'Auditing...' : 'Analyze Security'}
              </button>

              {auditOutput && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => copyText('audit-out', auditOutput)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#04060D] px-3 py-1.5 text-xs text-slate-300 hover:border-sky-500/40"
                  >
                    {copiedId === 'audit-out' ? (
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    Copy Report
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onAddMemoryFact(
                        `Security Audit Note (${auditFocus}): ${auditOutput
                          .replace(/\s+/g, ' ')
                          .slice(0, 140)}...`,
                        'device'
                      )
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/10 px-3 py-1.5 text-xs text-sky-300 hover:bg-sky-500/20"
                  >
                    Save to Memory
                  </button>
                </div>
              )}
            </div>

            {auditError && (
              <div className="rounded-lg border border-red-500/40 bg-red-950/30 p-3 text-xs text-red-300">
                {auditError}
              </div>
            )}
          </div>

          <div className="rounded-xl border border-slate-800 bg-[#070B16] p-5 lg:col-span-6 flex flex-col">
            <div className="mb-3 flex items-center justify-between border-b border-slate-800 pb-3">
              <h2 className="text-base font-semibold text-slate-100">
                Defensive Findings & Remediation
              </h2>
              {auditModelUsed && (
                <span className="font-mono text-[11px] text-sky-400">
                  {auditModelUsed}
                </span>
              )}
            </div>

            {auditLoading ? (
              <div className="flex flex-1 flex-col items-center justify-center gap-3 py-16 text-sm text-slate-400">
                <Loader2 className="h-6 w-6 animate-spin text-red-400" />
                <span>Scanning patterns, OWASP vectors & hardening rules...</span>
              </div>
            ) : auditOutput ? (
              <div className="max-h-[430px] flex-1 overflow-y-auto whitespace-pre-wrap rounded-lg border border-slate-800/80 bg-[#04060D] p-4 text-xs leading-relaxed text-slate-200 font-mono">
                {auditOutput}
              </div>
            ) : (
              <div className="flex flex-1 flex-col items-center justify-center gap-2 py-16 text-center text-sm text-slate-500">
                <ShieldCheck className="h-8 w-8 text-slate-600" />
                <p>Paste code, logs, or a defensive security scenario and click Analyze Security.</p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TOOL 2: HTTP Security Header Posture Inspector */}
      {activeTool === 'headers' && (
        <div className="rounded-xl border border-slate-800 bg-[#070B16] p-5 sm:p-6 space-y-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-base font-semibold text-slate-100">
                02. Public HTTP Security Header Posture Scanner
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Inspects public HTTPS/HTTP response headers for defensive hardening (HSTS, CSP, Frame, Sniffing, Referrer, Permissions). Private IPs are blocked.
              </p>
            </div>
          </div>

          <form onSubmit={runHeaderInspection} className="flex flex-col gap-3 sm:flex-row">
            <input
              type="text"
              value={targetUrl}
              onChange={(e) => setTargetUrl(e.target.value)}
              placeholder="https://example.com"
              className="flex-1 rounded-lg border border-slate-800 bg-[#04060D] px-4 py-2.5 text-sm text-slate-100 placeholder:text-slate-600 focus:border-sky-500/60 focus:outline-none"
            />
            <button
              type="submit"
              disabled={headerLoading || !targetUrl.trim()}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-sky-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-sky-500 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              {headerLoading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Globe className="h-4 w-4" />
              )}
              {headerLoading ? 'Scanning...' : 'Inspect Headers'}
            </button>
          </form>

          {headerError && (
            <div className="rounded-lg border border-red-500/40 bg-red-950/30 p-3 text-xs text-red-300">
              {headerError}
            </div>
          )}

          {headerResult ? (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-lg border border-slate-800 bg-[#04060D] p-3.5">
                  <div className="text-[11px] text-slate-400">Security Grade</div>
                  <div
                    className={`mt-1 font-display text-2xl font-bold tabular-nums ${
                      headerResult.grade === 'A' || headerResult.grade === 'B'
                        ? 'text-emerald-400'
                        : headerResult.grade === 'C'
                        ? 'text-amber-400'
                        : 'text-red-400'
                    }`}
                  >
                    {headerResult.grade} ({headerResult.score}/100)
                  </div>
                </div>
                <div className="rounded-lg border border-slate-800 bg-[#04060D] p-3.5">
                  <div className="text-[11px] text-slate-400">HTTP Status</div>
                  <div className="mt-1 font-mono text-xl font-semibold text-slate-100 tabular-nums">
                    {headerResult.status}
                  </div>
                </div>
                <div className="rounded-lg border border-slate-800 bg-[#04060D] p-3.5">
                  <div className="text-[11px] text-slate-400">Transport</div>
                  <div className="mt-1 text-sm font-semibold text-slate-100">
                    {headerResult.https ? 'HTTPS Encrypted' : 'HTTP Unencrypted'}
                  </div>
                </div>
                <div className="rounded-lg border border-slate-800 bg-[#04060D] p-3.5">
                  <div className="text-[11px] text-slate-400">Server Header</div>
                  <div className="mt-1 truncate font-mono text-xs text-slate-300">
                    {headerResult.serverBanner || 'Hidden (Good)'}
                  </div>
                </div>
              </div>

              <div className="overflow-x-auto rounded-lg border border-slate-800">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-800 bg-[#04060D] text-slate-400">
                    <tr>
                      <th className="px-4 py-2.5 font-medium">Security Header</th>
                      <th className="px-4 py-2.5 font-medium">Status</th>
                      <th className="px-4 py-2.5 font-medium">Observed Value / Remediation</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70 bg-[#070B16]">
                    {headerResult.headers.map((h) => (
                      <tr key={h.key} className="hover:bg-slate-900/40">
                        <td className="px-4 py-3 font-mono font-medium text-slate-200 whitespace-nowrap">
                          {h.name}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          {h.present ? (
                            <span className="inline-flex items-center gap-1 text-emerald-400 font-medium">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Present
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-red-400 font-medium">
                              <XCircle className="h-3.5 w-3.5" />
                              Missing
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 font-mono text-[11px] text-slate-300 break-all">
                          {h.present ? h.value : h.recommendation}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <div className="rounded-lg border border-slate-800/80 bg-[#04060D] p-8 text-center text-xs text-slate-500">
              Enter a public domain or URL above and click Inspect Headers to generate a defensive header audit.
            </div>
          )}
        </div>
      )}

      {/* TOOL 3: Local Password Entropy & Passphrase Lab */}
      {activeTool === 'password' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="rounded-xl border border-slate-800 bg-[#070B16] p-5 lg:col-span-7 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-100">
                03. Zero-Transmission Password Entropy Analyzer
              </h2>
              <span className="text-xs text-emerald-400">100% Local Browser Check</span>
            </div>

            <div className="flex gap-2">
              <div className="relative flex-1">
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={passwordTest}
                  onChange={(e) => setPasswordTest(e.target.value)}
                  placeholder="Type or generate a password to measure entropy..."
                  className="w-full rounded-lg border border-slate-800 bg-[#04060D] px-4 py-2.5 pr-20 font-mono text-sm text-slate-100 placeholder:text-slate-600 focus:border-sky-500/60 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-slate-400 hover:text-sky-300"
                >
                  {showPassword ? 'Hide' : 'Show'}
                </button>
              </div>
              <button
                type="button"
                onClick={() => copyText('pw-gen', passwordTest)}
                disabled={!passwordTest}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#04060D] px-3.5 py-2 text-xs text-slate-200 hover:border-sky-500/40 disabled:opacity-40 whitespace-nowrap"
              >
                {copiedId === 'pw-gen' ? (
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                Copy
              </button>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  setShowPassword(true);
                  setPasswordTest(generateCryptoPassword(20));
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-red-500 transition-colors"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Generate 20-Char Key
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowPassword(true);
                  setPasswordTest(generateCryptoPassphrase(5));
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/10 px-3.5 py-2 text-xs font-semibold text-sky-300 hover:bg-sky-500/20 transition-colors"
              >
                <KeyRound className="h-3.5 w-3.5" />
                Generate 5-Word Passphrase
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 pt-2">
              <div className="rounded-lg border border-slate-800 bg-[#04060D] p-3">
                <div className="text-[11px] text-slate-400">Entropy</div>
                <div className="mt-1 font-mono text-lg font-bold text-sky-300 tabular-nums">
                  {passwordMetrics.entropyBits} bits
                </div>
              </div>
              <div className="rounded-lg border border-slate-800 bg-[#04060D] p-3">
                <div className="text-[11px] text-slate-400">Strength Tier</div>
                <div className="mt-1 text-sm font-semibold text-slate-100">
                  {passwordMetrics.rating}
                </div>
              </div>
              <div className="rounded-lg border border-slate-800 bg-[#04060D] p-3 col-span-2 sm:col-span-1">
                <div className="text-[11px] text-slate-400">Brute-Force Est.</div>
                <div className="mt-1 text-sm font-semibold text-slate-100">
                  {passwordMetrics.crackEstimate}
                </div>
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-[#070B16] p-5 lg:col-span-5 space-y-4">
            <h3 className="text-sm font-semibold text-slate-100">
              Character Diversity & Weakness Audit
            </h3>
            <div className="grid grid-cols-2 gap-2 text-xs">
              {[
                { label: 'Length >= 12', ok: passwordMetrics.length >= 12 },
                { label: 'Uppercase (A-Z)', ok: passwordMetrics.hasUpper },
                { label: 'Lowercase (a-z)', ok: passwordMetrics.hasLower },
                { label: 'Digits (0-9)', ok: passwordMetrics.hasDigit },
                { label: 'Symbols (!@#$)', ok: passwordMetrics.hasSymbol },
                {
                  label: 'No Easy Patterns',
                  ok: passwordMetrics.length > 0 && passwordMetrics.warnings.length === 0,
                },
              ].map((check) => (
                <div
                  key={check.label}
                  className="flex items-center gap-2 rounded-lg border border-slate-800 bg-[#04060D] px-3 py-2"
                >
                  {check.ok ? (
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                  ) : (
                    <XCircle className="h-3.5 w-3.5 text-slate-600 shrink-0" />
                  )}
                  <span className={check.ok ? 'text-slate-200' : 'text-slate-500'}>
                    {check.label}
                  </span>
                </div>
              ))}
            </div>

            {passwordMetrics.warnings.length > 0 && (
              <div className="rounded-lg border border-amber-500/40 bg-amber-950/20 p-3 space-y-1">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-300">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  Pattern Warnings
                </div>
                <ul className="list-disc pl-4 text-xs text-amber-200/90 space-y-0.5">
                  {passwordMetrics.warnings.map((w) => (
                    <li key={w}>{w}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TOOL 4: JWT Decoder, SHA Hasher & Codec Workbench */}
      {activeTool === 'workbench' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          {/* JWT Inspector */}
          <div className="rounded-xl border border-slate-800 bg-[#070B16] p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-100">
                JWT Token Inspector (Local)
              </h2>
              <span className="text-[11px] text-slate-400">Offline Client Decode</span>
            </div>
            <textarea
              value={jwtInput}
              onChange={(e) => setJwtInput(e.target.value)}
              rows={3}
              spellCheck={false}
              placeholder="Paste a JWT (eyJhbGciOi...) to inspect header, claims, and expiry flags..."
              className="w-full rounded-lg border border-slate-800 bg-[#04060D] p-3 font-mono text-xs text-slate-200 placeholder:text-slate-600 focus:border-sky-500/60 focus:outline-none"
            />
            {jwtParsed && jwtParsed.ok ? (
              <div className="space-y-2.5 text-xs">
                {jwtParsed.data.warnings.length > 0 && (
                  <div className="rounded-lg border border-red-500/40 bg-red-950/30 p-2.5 text-red-300 space-y-1">
                    {jwtParsed.data.warnings.map((w) => (
                      <div key={w}>{w}</div>
                    ))}
                  </div>
                )}
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <pre className="overflow-x-auto rounded-lg border border-slate-800 bg-[#04060D] p-3 font-mono text-[11px] text-sky-300">
                    {JSON.stringify(jwtParsed.data.header, null, 2)}
                  </pre>
                  <pre className="overflow-x-auto rounded-lg border border-slate-800 bg-[#04060D] p-3 font-mono text-[11px] text-slate-200">
                    {JSON.stringify(jwtParsed.data.payload, null, 2)}
                  </pre>
                </div>
              </div>
            ) : jwtParsed && !jwtParsed.ok ? (
              <div className="text-xs text-red-400">{jwtParsed.error}</div>
            ) : (
              <div className="text-xs text-slate-500">
                Checks algorithm headers (`alg: none`), expiration (`exp`), and signature presence locally.
              </div>
            )}
          </div>

          {/* WebCrypto Hash & Codec */}
          <div className="rounded-xl border border-slate-800 bg-[#070B16] p-5 space-y-4">
            <h2 className="text-base font-semibold text-slate-100">
              WebCrypto Hash & Safe Codec
            </h2>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs text-slate-400">SHA Digest (Client WebCrypto)</label>
                <div className="flex gap-1">
                  {(['SHA-256', 'SHA-384', 'SHA-512'] as const).map((alg) => (
                    <button
                      key={alg}
                      type="button"
                      onClick={() => void computeWebCryptoHash(hashInput, alg)}
                      className={`rounded px-2 py-1 text-[11px] font-mono ${
                        hashAlgo === alg
                          ? 'bg-sky-600 text-white'
                          : 'bg-[#04060D] text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {alg}
                    </button>
                  ))}
                </div>
              </div>
              <input
                type="text"
                value={hashInput}
                onChange={(e) => void computeWebCryptoHash(e.target.value, hashAlgo)}
                placeholder="Enter text to compute cryptographic SHA hash..."
                className="w-full rounded-lg border border-slate-800 bg-[#04060D] px-3 py-2 font-mono text-xs text-slate-100 placeholder:text-slate-600 focus:border-sky-500/60 focus:outline-none"
              />
              {hashDigest && (
                <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-800 bg-[#04060D] p-2.5">
                  <span className="truncate font-mono text-[11px] text-emerald-300">
                    {hashDigest}
                  </span>
                  <button
                    type="button"
                    onClick={() => copyText('hash-out', hashDigest)}
                    className="text-slate-400 hover:text-sky-300 shrink-0"
                    title="Copy hash"
                  >
                    {copiedId === 'hash-out' ? (
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>
              )}
            </div>

            <div className="border-t border-slate-800 pt-3 space-y-2">
              <label className="text-xs text-slate-400">Base64 / URL / Hex Encoder-Decoder</label>
              <textarea
                value={codecInput}
                onChange={(e) => setCodecInput(e.target.value)}
                rows={2}
                placeholder="Input string..."
                className="w-full rounded-lg border border-slate-800 bg-[#04060D] p-2.5 font-mono text-xs text-slate-200 placeholder:text-slate-600 focus:outline-none"
              />
              <div className="flex flex-wrap gap-1.5">
                {[
                  { id: 'b64enc', label: 'Base64 Encode' },
                  { id: 'b64dec', label: 'Base64 Decode' },
                  { id: 'urlenc', label: 'URL Encode' },
                  { id: 'urldec', label: 'URL Decode' },
                  { id: 'hexenc', label: 'To Hex' },
                ].map((btn) => (
                  <button
                    key={btn.id}
                    type="button"
                    onClick={() =>
                      runCodec(btn.id as 'b64enc' | 'b64dec' | 'urlenc' | 'urldec' | 'hexenc')
                    }
                    className="rounded-md border border-slate-800 bg-[#04060D] px-2.5 py-1 text-[11px] text-slate-300 hover:border-sky-500/40 hover:text-sky-300"
                  >
                    {btn.label}
                  </button>
                ))}
              </div>
              {codecOutput && (
                <div className="rounded-lg border border-slate-800 bg-[#04060D] p-2.5 font-mono text-[11px] text-sky-300 break-all">
                  {codecOutput}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TOOL 5: NVD CVE Intelligence & Ethical Audit Playbook */}
      {activeTool === 'cve' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="rounded-xl border border-slate-800 bg-[#070B16] p-5 lg:col-span-6 space-y-4">
            <div>
              <h2 className="text-base font-semibold text-slate-100">
                05. Live NVD CVE Vulnerability Lookup
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Query official NIST NVD CVE records to check known advisories and patch targets.
              </p>
            </div>

            <form onSubmit={runCveLookup} className="flex gap-2">
              <input
                type="text"
                value={cveQuery}
                onChange={(e) => setCveQuery(e.target.value)}
                placeholder="Search software/library (e.g. openssl, nginx, express)..."
                className="flex-1 rounded-lg border border-slate-800 bg-[#04060D] px-3.5 py-2 text-xs text-slate-100 placeholder:text-slate-600 focus:border-sky-500/60 focus:outline-none"
              />
              <button
                type="submit"
                disabled={cveLoading || !cveQuery.trim()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-500 disabled:opacity-50 whitespace-nowrap"
              >
                {cveLoading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Search className="h-3.5 w-3.5" />
                )}
                Search NVD
              </button>
            </form>

            {cveError && (
              <div className="rounded-lg border border-red-500/40 bg-red-950/30 p-3 text-xs text-red-300">
                {cveError}
              </div>
            )}

            <div className="max-h-[400px] space-y-2.5 overflow-y-auto pr-1">
              {cveResults.length > 0 ? (
                cveResults.map((cve) => (
                  <div
                    key={cve.id}
                    className="rounded-lg border border-slate-800 bg-[#04060D] p-3.5 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <a
                        href={cve.url}
                        target="_blank"
                        rel="noreferrer"
                        className="font-mono text-xs font-bold text-sky-400 hover:underline"
                      >
                        {cve.id}
                      </a>
                      <span
                        className={`font-mono text-[11px] font-semibold tabular-nums ${
                          cve.severity === 'CRITICAL' || cve.severity === 'HIGH'
                            ? 'text-red-400'
                            : cve.severity === 'MEDIUM'
                            ? 'text-amber-400'
                            : 'text-slate-400'
                        }`}
                      >
                        {cve.severity}
                        {cve.score !== null ? ` · CVSS ${cve.score}` : ''}
                      </span>
                    </div>
                    <p className="text-xs leading-relaxed text-slate-300">
                      {cve.description}
                    </p>
                  </div>
                ))
              ) : (
                <div className="rounded-lg border border-slate-800/80 bg-[#04060D] p-6 text-center text-xs text-slate-500">
                  Search any package or stack name to inspect recent published CVEs.
                </div>
              )}
            </div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-[#070B16] p-5 lg:col-span-6 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-100">
                Authorized Defensive & Audit Commands
              </h2>
              <span className="inline-flex items-center gap-1 text-[11px] text-emerald-400">
                <Lock className="h-3 w-3" />
                Authorized Scope Only
              </span>
            </div>

            <div className="space-y-2.5">
              {REFERENCE_PLAYBOOK.map((item) => (
                <div
                  key={item.title}
                  className="rounded-lg border border-slate-800 bg-[#04060D] p-3.5 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-100">
                      {item.title}
                    </span>
                    <span className="text-[11px] text-sky-400">{item.category}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2 rounded border border-slate-800/90 bg-[#070B16] px-3 py-2">
                    <code className="overflow-x-auto font-mono text-[11px] text-red-300">
                      {item.command}
                    </code>
                    <button
                      type="button"
                      onClick={() => copyText(item.title, item.command)}
                      className="text-slate-400 hover:text-sky-300 shrink-0"
                      title="Copy command"
                    >
                      {copiedId === item.title ? (
                        <Check className="h-3.5 w-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>
                  <p className="text-[11px] text-slate-400">{item.purpose}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
