import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  Fingerprint,
  KeyRound,
  Loader2,
  Lock,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import {
  BiometricSupportStatus,
  checkBiometricSupport,
} from '../lib/webauthnClient';
import {
  BiometricLockSettings,
  EnrolledBiometricCredential,
} from '../types';

interface BiometricVaultPanelProps {
  deviceName: string;
  settings: BiometricLockSettings;
  enrolledCredentials: EnrolledBiometricCredential[];
  vaultToken: string | null;
  onUpdateSettings: (patch: Partial<BiometricLockSettings>) => void;
  onEnroll: () => Promise<void>;
  onLockNow: () => void;
  onRevokeCredential: (credentialId: string) => Promise<void>;
}

export const BiometricVaultPanel: React.FC<BiometricVaultPanelProps> = ({
  deviceName,
  settings,
  enrolledCredentials,
  vaultToken,
  onUpdateSettings,
  onEnroll,
  onLockNow,
  onRevokeCredential,
}) => {
  const [support, setSupport] = useState<BiometricSupportStatus | null>(null);
  const [enrolling, setEnrolling] = useState(false);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    void checkBiometricSupport().then(setSupport);
  }, []);

  const handleEnroll = async () => {
    if (enrolling) return;
    setEnrolling(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      await onEnroll();
      setSuccessMsg(
        `Biometric passkey enrolled for "${deviceName}". Your local session is verified.`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to enroll biometrics.'
      );
    } finally {
      setEnrolling(false);
    }
  };

  const handleRevoke = async (id: string) => {
    setRevokingId(id);
    setErrorMsg(null);
    try {
      await onRevokeCredential(id);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Failed to revoke biometric credential.'
      );
    } finally {
      setRevokingId(null);
    }
  };

  const hasEnrolled = settings.enrolledCredentialIds.length > 0;

  return (
    <section className="rounded-xl border border-slate-800 bg-[#0B0E17] p-6 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-800 bg-[#07090E] text-amber-400">
            <Fingerprint className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-lg font-semibold text-slate-100">
              Biometric Vault Security (WebAuthn)
            </h3>
            <p className="mt-0.5 text-xs text-slate-400">
              Protect this Time Vault local session using Touch ID, Face ID, Windows Hello, or Android Biometrics.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 font-mono text-xs">
          <span
            className={
              vaultToken
                ? 'text-emerald-400'
                : hasEnrolled
                ? 'text-amber-400'
                : 'text-slate-400'
            }
          >
            {vaultToken
              ? '● Session Biometrically Verified'
              : hasEnrolled
              ? '● Passkey Enrolled'
              : '○ Not Enrolled'}
          </span>
        </div>
      </div>

      {support && !support.platformAvailable && (
        <div className="rounded-lg border border-amber-500/30 bg-amber-950/20 px-4 py-3 text-xs text-amber-200 space-y-1">
          <p>{support.reason}</p>
          {support.inIframe && (
            <a
              href={window.location.origin}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-medium text-cyan-300 hover:underline"
            >
              <span>Open Standalone Origin for Platform Biometrics</span>
              <ExternalLink className="h-3 w-3" />
            </a>
          )}
        </div>
      )}

      {errorMsg && (
        <div className="rounded-lg border border-rose-500/40 bg-rose-950/30 px-4 py-3 text-xs text-rose-200 space-y-1">
          <p>{errorMsg}</p>
          {support?.inIframe && (
            <a
              href={window.location.origin}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-medium text-amber-300 hover:underline"
            >
              <span>Open Gideon in New Tab</span>
              <ExternalLink className="h-3 w-3" />
            </a>
          )}
        </div>
      )}

      {successMsg && (
        <div className="rounded-lg border border-emerald-500/40 bg-emerald-950/25 px-4 py-2.5 text-xs text-emerald-200 flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 items-start">
        {/* Controls */}
        <div className="lg:col-span-6 space-y-3 rounded-xl border border-slate-800 bg-[#07090E] p-4">
          <div className="flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={handleEnroll}
              disabled={enrolling || (support !== null && !support.supported)}
              className="inline-flex items-center gap-2 rounded-lg bg-amber-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-400 disabled:opacity-50"
            >
              {enrolling ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Fingerprint className="h-3.5 w-3.5" />
              )}
              <span>
                {enrolling
                  ? 'Waiting for Biometrics...'
                  : hasEnrolled
                  ? 'Add Another Biometric Device'
                  : 'Enable Biometric Lock'}
              </span>
            </button>

            {hasEnrolled && (
              <button
                type="button"
                onClick={onLockNow}
                className="inline-flex items-center gap-2 rounded-lg border border-rose-500/50 bg-rose-500/10 px-4 py-2 text-xs font-semibold text-rose-200 hover:bg-rose-500/20"
              >
                <Lock className="h-3.5 w-3.5" />
                <span>Lock Vault Now</span>
              </button>
            )}
          </div>

          <div className="border-t border-slate-800 pt-3 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs font-medium text-slate-200">
                  Require Biometric Unlock on Launch
                </p>
                <p className="text-[11px] text-slate-500">
                  Seal local Time Vault data automatically when opening this device
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={settings.requireOnLaunch}
                disabled={!hasEnrolled}
                onClick={() =>
                  onUpdateSettings({
                    requireOnLaunch: !settings.requireOnLaunch,
                  })
                }
                className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors disabled:opacity-40 ${
                  settings.requireOnLaunch && hasEnrolled
                    ? 'bg-amber-500'
                    : 'bg-slate-700'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-slate-950 transition-transform ${
                    settings.requireOnLaunch && hasEnrolled
                      ? 'translate-x-6'
                      : 'translate-x-1'
                  }`}
                />
              </button>
            </div>

            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-slate-200">
                  Inactivity Auto-Lock Timer
                </p>
                <p className="text-[11px] text-slate-500">
                  Lock session after idle period when passkey is active
                </p>
              </div>
              <select
                value={settings.autoLockMinutes}
                disabled={!hasEnrolled}
                onChange={(e) =>
                  onUpdateSettings({
                    autoLockMinutes: Number(e.target.value) as 0 | 1 | 5 | 15,
                  })
                }
                className="rounded-lg border border-slate-800 bg-[#0B0E17] px-2.5 py-1.5 font-mono text-xs text-slate-100 disabled:opacity-40 focus:border-amber-500 focus:outline-none"
              >
                <option value={0}>Off</option>
                <option value={1}>1 min</option>
                <option value={5}>5 min</option>
                <option value={15}>15 min</option>
              </select>
            </div>
          </div>
        </div>

        {/* Enrolled Credentials List */}
        <div className="lg:col-span-6 rounded-xl border border-slate-800 bg-[#07090E] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-300 flex items-center gap-1.5">
              <ShieldCheck className="h-4 w-4 text-cyan-400" />
              Enrolled Device Passkeys ({settings.enrolledCredentialIds.length})
            </span>
            <span className="font-mono text-[11px] text-slate-500">
              ES256 / RS256
            </span>
          </div>

          {enrolledCredentials.length === 0 && settings.enrolledCredentialIds.length === 0 ? (
            <p className="text-xs text-slate-500 py-3">
              No biometric passkeys enrolled yet. Click "Enable Biometric Lock" to bind Touch ID, Face ID, or Windows Hello to this vault session.
            </p>
          ) : (
            <div className="space-y-2 max-h-40 overflow-y-auto pr-1">
              {(enrolledCredentials.length > 0
                ? enrolledCredentials
                : settings.enrolledCredentialIds.map((id) => ({
                    credentialId: id,
                    deviceLabel: 'Local Browser Passkey',
                    alg: -7,
                    createdAt: Date.now(),
                  }))
              ).map((cred) => (
                <div
                  key={cred.credentialId}
                  className="flex items-center justify-between gap-3 rounded-lg border border-slate-800 bg-[#0B0E17] px-3 py-2"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <KeyRound className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                    <div className="min-w-0">
                      <p className="truncate text-xs font-medium text-slate-200">
                        {cred.deviceLabel}
                      </p>
                      <p className="font-mono text-[10px] text-slate-500 truncate">
                        ID {cred.credentialId.slice(0, 14)}… ·{' '}
                        {new Date(cred.createdAt).toLocaleDateString()}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={revokingId === cred.credentialId}
                    onClick={() => handleRevoke(cred.credentialId)}
                    className="text-slate-500 hover:text-rose-400 shrink-0"
                    title="Revoke biometric passkey"
                  >
                    {revokingId === cred.credentialId ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
