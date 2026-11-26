import React, { useState } from 'react';
import { Download, Laptop, Monitor, Smartphone, Tablet, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC<{ onOpenDeviceInstall?: () => void }> = ({
  onOpenDeviceInstall,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    if (onOpenDeviceInstall && !isIOS) {
      onOpenDeviceInstall();
      return;
    }
    setShowGuide(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className="inline-flex items-center gap-2 rounded-lg bg-amber-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-400 transition-colors whitespace-nowrap shrink-0"
      >
        <Download className="h-3.5 w-3.5" />
        Install App
      </button>

      {showGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-xl border border-slate-800 bg-[#0B0E17] p-6 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold text-slate-100">
                Install Gideon on Your Device
              </h3>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-2 text-sm text-slate-400">
              Install Gideon as a standalone app across PC, Laptop, Tablet, and Mobile.
            </p>
            <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-lg border border-slate-800 bg-[#07090E] p-3.5">
                <div className="flex items-center gap-2 text-sm font-medium text-amber-400">
                  <Monitor className="h-4 w-4" />
                  <span>PC & Laptop</span>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
                  In Chrome or Edge, click the install icon in the address bar or open Menu → Save and share → Install Gideon.
                </p>
              </div>
              <div className="rounded-lg border border-slate-800 bg-[#07090E] p-3.5">
                <div className="flex items-center gap-2 text-sm font-medium text-cyan-400">
                  <Smartphone className="h-4 w-4" />
                  <span>iPhone & iPad</span>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
                  In Safari, tap the Share button, scroll down, and tap Add to Home Screen.
                </p>
              </div>
              <div className="rounded-lg border border-slate-800 bg-[#07090E] p-3.5 sm:col-span-2">
                <div className="flex items-center gap-2 text-sm font-medium text-slate-200">
                  <Tablet className="h-4 w-4" />
                  <Laptop className="h-4 w-4" />
                  <span>Android Phone & Tablet</span>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
                  In Chrome, tap the browser menu (⋮) and choose Add to Home screen or Install app.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-5 w-full rounded-lg border border-slate-700 bg-slate-900 py-2 text-sm font-medium text-slate-200 hover:bg-slate-800 transition-colors"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </>
  );
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div className="fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-lg border border-amber-500/40 bg-[#0B0E17] px-3.5 py-2 text-xs font-medium text-amber-300 shadow-lg">
      <WifiOff className="h-3.5 w-3.5" />
      <span>Offline Mode — Cached interface active</span>
    </div>
  );
};
