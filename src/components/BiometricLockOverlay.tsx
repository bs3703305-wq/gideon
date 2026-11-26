import React, { useState } from 'react';
import { ExternalLink, Fingerprint, Loader2, ShieldAlert } from 'lucide-react';
import { LanguageMode } from '../types';
import { GideonHoloCore } from './GideonHoloCore';

interface BiometricLockOverlayProps {
  lang: LanguageMode;
  enrolledCount: number;
  onUnlock: () => Promise<void>;
  errorMsg: string | null;
}

export const BiometricLockOverlay: React.FC<BiometricLockOverlayProps> = ({
  lang,
  enrolledCount,
  onUnlock,
  errorMsg,
}) => {
  const [verifying, setVerifying] = useState(false);

  const handleUnlock = async () => {
    if (verifying) return;
    setVerifying(true);
    try {
      await onUnlock();
    } finally {
      setVerifying(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="biometric-lock-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#04060D]/95 backdrop-blur-xl p-4"
    >
      <div className="w-full max-w-md rounded-2xl border border-blue-500/35 bg-[#070B16] overflow-hidden shadow-2xl">
        <GideonHoloCore
          state={verifying ? 'thinking' : 'locked'}
          label={
            verifying
              ? 'Verifying Biometric Signature...'
              : 'Time Vault Security Seal Active'
          }
          compact
        />

        <div className="border-t border-blue-500/25 p-6 space-y-5 text-center">
          <div>
            <h2
              id="biometric-lock-title"
              className="text-xl font-semibold tracking-tight text-slate-100"
            >
              {lang === 'si'
                ? 'ගිඩියන් Time Vault අගුලු දමා ඇත'
                : 'Gideon Time Vault Locked'}
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-400">
              {lang === 'si'
                ? 'දේශීය සැසිය විවෘත කිරීමට ඔබගේ උපාංගයේ Touch ID, Face ID, Windows Hello හෝ Fingerprint සත්‍යාපනය භාවිතා කරන්න.'
                : 'Verify your identity with device biometrics (Touch ID, Face ID, Windows Hello, or Fingerprint) to unlock your local session.'}
            </p>
            <p className="mt-2 font-mono text-[11px] text-sky-400">
              WebAuthn Platform Verification · {enrolledCount}{' '}
              {enrolledCount === 1 ? 'passkey' : 'passkeys'} enrolled
            </p>
          </div>

          {errorMsg && (
            <div className="rounded-lg border border-rose-500/40 bg-rose-950/30 p-3 text-left text-xs leading-relaxed text-rose-200 flex items-start gap-2">
              <ShieldAlert className="h-4 w-4 shrink-0 text-rose-400 mt-0.5" />
              <div className="space-y-1.5">
                <p>{errorMsg}</p>
                <a
                  href={window.location.origin}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-medium text-sky-300 hover:underline"
                >
                  <span>Open Gideon in Standalone Window</span>
                  <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={handleUnlock}
            disabled={verifying}
            className="w-full inline-flex items-center justify-center gap-2.5 rounded-xl bg-red-600 px-5 py-3 text-sm font-semibold text-white hover:bg-red-500 disabled:opacity-60 transition-colors"
          >
            {verifying ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Fingerprint className="h-5 w-5" />
            )}
            <span>
              {verifying
                ? 'Verifying Biometrics...'
                : lang === 'si'
                ? 'ජෛවමිතික සත්‍යාපනයෙන් විවෘත කරන්න'
                : 'Unlock with Biometrics'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
