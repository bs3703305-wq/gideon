import React, { useState } from 'react';
import {
  BatteryCharging,
  Bell,
  Clipboard,
  Copy,
  Download,
  Laptop,
  Maximize2,
  Minimize2,
  Monitor,
  Moon,
  Send,
  Smartphone,
  Sun,
  Tablet,
  Vibrate,
  Volume2,
  Check,
  ExternalLink,
} from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import {
  BiometricLockSettings,
  DeviceType,
  EnrolledBiometricCredential,
  LanguageMode,
  PairedDevice,
} from '../types';
import { BiometricVaultPanel } from './BiometricVaultPanel';
import { CameraSignalLab } from './CameraSignalLab';
import { DeviceBatteryWidget } from './DeviceBatteryWidget';

interface DeviceControlDeckProps {
  vaultCode: string;
  onVaultCodeChange: (code: string) => void;
  currentDeviceId: string;
  currentDeviceName: string;
  onDeviceNameChange: (name: string) => void;
  currentDeviceType: DeviceType;
  onDeviceTypeChange: (type: DeviceType) => void;
  devices: PairedDevice[];
  meshConnected: boolean;
  wakeLockActive: boolean;
  fullscreenActive: boolean;
  dimmerActive: boolean;
  onToggleLocalFullscreen: () => void;
  onToggleLocalWakeLock: () => void;
  onToggleLocalDimmer: () => void;
  onSendCommand: (targetDeviceIdOrAll: string, action: string, payload?: string) => void;
  lang: LanguageMode;
  recentLogs: string[];
  onCameraAction?: (action: string, detail?: string) => void;
  biometricSettings: BiometricLockSettings;
  enrolledCredentials: EnrolledBiometricCredential[];
  vaultToken: string | null;
  onUpdateBiometricSettings: (patch: Partial<BiometricLockSettings>) => void;
  onEnrollBiometric: () => Promise<void>;
  onLockVaultNow: () => void;
  onRevokeBiometric: (credentialId: string) => Promise<void>;
}

const DEVICE_ICONS: Record<DeviceType, React.FC<{ className?: string }>> = {
  pc: Monitor,
  laptop: Laptop,
  tablet: Tablet,
  mobile: Smartphone,
};

export const DeviceControlDeck: React.FC<DeviceControlDeckProps> = ({
  vaultCode,
  onVaultCodeChange,
  currentDeviceId,
  currentDeviceName,
  onDeviceNameChange,
  currentDeviceType,
  onDeviceTypeChange,
  devices,
  meshConnected,
  wakeLockActive,
  fullscreenActive,
  dimmerActive,
  onToggleLocalFullscreen,
  onToggleLocalWakeLock,
  onToggleLocalDimmer,
  onSendCommand,
  lang,
  recentLogs,
  onCameraAction,
  biometricSettings,
  enrolledCredentials,
  vaultToken,
  onUpdateBiometricSettings,
  onEnrollBiometric,
  onLockVaultNow,
  onRevokeBiometric,
}) => {
  const [deckMode, setDeckMode] = useState<'mesh' | 'camera'>('mesh');
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [vaultInput, setVaultInput] = useState(vaultCode);
  const [copiedLink, setCopiedLink] = useState(false);
  const [selectedTarget, setSelectedTarget] = useState<string>('all');
  const [speakPayload, setSpeakPayload] = useState(
    lang === 'si'
      ? 'සියලුම උපාංග සම්බන්ධ කර ඇත'
      : 'Gideon Time Vault link synchronized across devices'
  );
  const [clipboardPayload, setClipboardPayload] = useState('');
  const [urlPayload, setUrlPayload] = useState('https://meet.google.com');

  const pairingUrl = `${window.location.origin}/?vault=${encodeURIComponent(vaultCode)}`;

  const copyPairingLink = async () => {
    try {
      await navigator.clipboard.writeText(pairingUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      // ignore
    }
  };

  const applyVaultCode = (e: React.FormEvent) => {
    e.preventDefault();
    if (vaultInput.trim()) {
      onVaultCodeChange(vaultInput.trim().toUpperCase());
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-lg border border-slate-800 bg-[#0B0E17] p-1">
          <button
            type="button"
            onClick={() => setDeckMode('mesh')}
            className={`rounded-md px-4 py-1.5 text-xs font-medium transition-colors ${
              deckMode === 'mesh'
                ? 'bg-amber-500 text-slate-950'
                : 'text-slate-300 hover:text-slate-100'
            }`}
          >
            Device Mesh &amp; D3 Battery
          </button>
          <button
            type="button"
            onClick={() => setDeckMode('camera')}
            className={`rounded-md px-4 py-1.5 text-xs font-medium transition-colors ${
              deckMode === 'camera'
                ? 'bg-amber-500 text-slate-950'
                : 'text-slate-300 hover:text-slate-100'
            }`}
          >
            Camera &amp; Body Signals
          </button>
        </div>
      </div>

      {deckMode === 'camera' ? (
        <CameraSignalLab
          lang={lang}
          onCameraAction={(action, detail) =>
            onCameraAction?.(action, detail)
          }
        />
      ) : (
        <>
          {/* D3 Battery & Power Telemetry Overview */}
          <DeviceBatteryWidget devices={devices} currentDeviceId={currentDeviceId} />

          {/* Top Mesh Header + Pairing Controls */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="lg:col-span-5 rounded-xl border border-slate-800 bg-[#0B0E17] p-6 space-y-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="text-xl font-semibold text-slate-100">
                Cross-Device Mesh
              </h2>
              <p className="mt-1 text-sm text-slate-400">
                Pair PC, Laptop, Tablet, and Mobile terminals into one live control vault.
              </p>
            </div>
            <span
              className={`font-mono text-xs whitespace-nowrap ${
                meshConnected ? 'text-emerald-400' : 'text-amber-400'
              }`}
            >
              {meshConnected ? '● Mesh Online' : '▲ Connecting'}
            </span>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1.5">
                This Device Name
              </label>
              <input
                type="text"
                value={currentDeviceName}
                onChange={(e) => onDeviceNameChange(e.target.value)}
                className="w-full rounded-lg border border-slate-800 bg-[#07090E] px-3 py-2 text-sm text-slate-100 focus:border-amber-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1.5">
                Device Form Factor
              </label>
              <select
                value={currentDeviceType}
                onChange={(e) => onDeviceTypeChange(e.target.value as DeviceType)}
                className="w-full rounded-lg border border-slate-800 bg-[#07090E] px-3 py-2 text-sm text-slate-100 focus:border-amber-500 focus:outline-none"
              >
                <option value="pc">Desktop PC</option>
                <option value="laptop">Laptop</option>
                <option value="tablet">Tablet</option>
                <option value="mobile">Mobile Phone</option>
              </select>
            </div>
          </div>

          <form onSubmit={applyVaultCode} className="space-y-2">
            <label className="block text-xs font-medium text-slate-400">
              Vault Pairing Code (Open the same link on other devices)
            </label>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={vaultInput}
                onChange={(e) => setVaultInput(e.target.value)}
                className="flex-1 rounded-lg border border-slate-800 bg-[#07090E] px-3 py-2 font-mono text-sm text-amber-300 uppercase focus:border-amber-500 focus:outline-none"
              />
              <button
                type="submit"
                className="rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-100 hover:bg-slate-800"
              >
                Join
              </button>
              <button
                type="button"
                onClick={copyPairingLink}
                className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-400"
              >
                {copiedLink ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copiedLink ? 'Copied' : 'Copy Link'}</span>
              </button>
            </div>
          </form>

          {/* Local Hardware Control Matrix */}
          <div className="border-t border-slate-800 pt-4">
            <p className="text-xs font-medium text-slate-400 mb-3">
              Local Terminal Hardware Controls
            </p>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={onToggleLocalFullscreen}
                className={`flex items-center justify-center gap-2 rounded-lg border px-3 py-2.5 text-xs font-medium transition-colors ${
                  fullscreenActive
                    ? 'border-amber-500 bg-amber-500/15 text-amber-300'
                    : 'border-slate-800 bg-[#07090E] text-slate-200 hover:border-slate-700'
                }`}
              >
                {fullscreenActive ? (
                  <Minimize2 className="h-3.5 w-3.5" />
                ) : (
                  <Maximize2 className="h-3.5 w-3.5" />
                )}
                <span>{fullscreenActive ? 'Exit Fullscreen' : 'Fullscreen'}</span>
              </button>

              <button
                type="button"
                onClick={onToggleLocalWakeLock}
                className={`flex items-center justify-center gap-2 rounded-lg border px-3 py-2.5 text-xs font-medium transition-colors ${
                  wakeLockActive
                    ? 'border-amber-500 bg-amber-500/15 text-amber-300'
                    : 'border-slate-800 bg-[#07090E] text-slate-200 hover:border-slate-700'
                }`}
              >
                <Sun className="h-3.5 w-3.5" />
                <span>{wakeLockActive ? 'Wake Lock On' : 'Keep Awake'}</span>
              </button>

              <button
                type="button"
                onClick={onToggleLocalDimmer}
                className={`flex items-center justify-center gap-2 rounded-lg border px-3 py-2.5 text-xs font-medium transition-colors ${
                  dimmerActive
                    ? 'border-cyan-500 bg-cyan-500/15 text-cyan-300'
                    : 'border-slate-800 bg-[#07090E] text-slate-200 hover:border-slate-700'
                }`}
              >
                <Moon className="h-3.5 w-3.5" />
                <span>{dimmerActive ? 'Night Shield On' : 'Night Shield'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  if (navigator.vibrate) navigator.vibrate([120, 60, 120]);
                  if ('Notification' in window && Notification.permission === 'default') {
                    Notification.requestPermission();
                  }
                  onSendCommand(currentDeviceId, 'ping', 'Local calibration ping');
                }}
                className="flex items-center justify-center gap-2 rounded-lg border border-slate-800 bg-[#07090E] px-3 py-2.5 text-xs font-medium text-slate-200 hover:border-slate-700"
              >
                <Bell className="h-3.5 w-3.5 text-amber-400" />
                <span>Test Alert & Haptics</span>
              </button>
            </div>
          </div>
        </section>

        {/* Right: Connected Devices & Remote Dispatch */}
        <section className="lg:col-span-7 rounded-xl border border-slate-800 bg-[#0B0E17] p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-lg font-semibold text-slate-100">
                Active Vault Terminals ({devices.length})
              </h3>
              <p className="text-xs text-slate-400">
                Select a device or target all paired PC, Laptop, Tablet, and Mobile screens.
              </p>
            </div>
            <select
              value={selectedTarget}
              onChange={(e) => setSelectedTarget(e.target.value)}
              className="rounded-lg border border-slate-800 bg-[#07090E] px-3 py-1.5 text-xs font-medium text-amber-300 focus:border-amber-500 focus:outline-none"
            >
              <option value="all">Target: All Paired Devices</option>
              {devices.map((d) => (
                <option key={d.deviceId} value={d.deviceId}>
                  {d.deviceName} ({d.deviceType.toUpperCase()})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {devices.map((dev) => {
              const Icon = DEVICE_ICONS[dev.deviceType] || Monitor;
              const isSelf = dev.deviceId === currentDeviceId;
              return (
                <div
                  key={dev.deviceId}
                  onClick={() => setSelectedTarget(dev.deviceId)}
                  className={`cursor-pointer rounded-xl border p-4 transition-colors ${
                    selectedTarget === dev.deviceId
                      ? 'border-amber-500 bg-amber-500/10'
                      : 'border-slate-800 bg-[#07090E] hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-800 bg-[#0B0E17] text-amber-400">
                        <Icon className="h-4 w-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-slate-100">
                          {dev.deviceName} {isSelf ? '(This Device)' : ''}
                        </p>
                        <p className="text-xs text-slate-400">
                          {dev.deviceType.toUpperCase()} · {dev.screen}
                        </p>
                      </div>
                    </div>
                    {dev.batteryLevel !== null && (
                      <span className="inline-flex items-center gap-1 font-mono text-xs text-slate-300">
                        {dev.charging && <BatteryCharging className="h-3.5 w-3.5 text-emerald-400" />}
                        {Math.round(dev.batteryLevel * 100)}%
                      </span>
                    )}
                  </div>
                  <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px] font-mono text-slate-400">
                    <span>WakeLock: {dev.wakeLock ? 'ON' : 'OFF'}</span>
                    <span aria-hidden="true">·</span>
                    <span>Fullscreen: {dev.fullscreen ? 'ON' : 'OFF'}</span>
                    <span aria-hidden="true">·</span>
                    <span>Dimmer: {dev.dimmer ? 'ON' : 'OFF'}</span>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Remote Command Dispatch */}
          <div className="border-t border-slate-800 pt-4 space-y-3">
            <p className="text-xs font-medium text-slate-400">
              Remote Command Dispatch (English or සිංහල)
            </p>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => onSendCommand(selectedTarget, 'vibrate')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 bg-[#07090E] px-3 py-1.5 text-xs text-slate-200 hover:border-amber-500/50"
              >
                <Vibrate className="h-3.5 w-3.5 text-amber-400" />
                Vibrate Mobile
              </button>
              <button
                type="button"
                onClick={() => onSendCommand(selectedTarget, 'fullscreen')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 bg-[#07090E] px-3 py-1.5 text-xs text-slate-200 hover:border-amber-500/50"
              >
                <Maximize2 className="h-3.5 w-3.5 text-cyan-400" />
                Toggle Fullscreen
              </button>
              <button
                type="button"
                onClick={() => onSendCommand(selectedTarget, 'wakelock')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 bg-[#07090E] px-3 py-1.5 text-xs text-slate-200 hover:border-amber-500/50"
              >
                <Sun className="h-3.5 w-3.5 text-amber-400" />
                Toggle Wake Lock
              </button>
              <button
                type="button"
                onClick={() => onSendCommand(selectedTarget, 'dimmer')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 bg-[#07090E] px-3 py-1.5 text-xs text-slate-200 hover:border-amber-500/50"
              >
                <Moon className="h-3.5 w-3.5 text-cyan-400" />
                Toggle Night Shield
              </button>
              <button
                type="button"
                onClick={() => onSendCommand(selectedTarget, 'ping', 'Time Vault Ping')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 bg-[#07090E] px-3 py-1.5 text-xs text-slate-200 hover:border-amber-500/50"
              >
                <Bell className="h-3.5 w-3.5 text-amber-400" />
                Ping Device
              </button>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div className="flex gap-2">
                <input
                  type="text"
                  value={speakPayload}
                  onChange={(e) => setSpeakPayload(e.target.value)}
                  placeholder="Speak TTS alert (EN / සිංහල)..."
                  className="flex-1 rounded-lg border border-slate-800 bg-[#07090E] px-3 py-2 text-xs text-slate-100 focus:border-amber-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => onSendCommand(selectedTarget, 'speak', speakPayload)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-400 whitespace-nowrap"
                >
                  <Volume2 className="h-3.5 w-3.5" />
                  Speak
                </button>
              </div>

              <div className="flex gap-2">
                <input
                  type="text"
                  value={clipboardPayload}
                  onChange={(e) => setClipboardPayload(e.target.value)}
                  placeholder="Push text/note to target clipboard..."
                  className="flex-1 rounded-lg border border-slate-800 bg-[#07090E] px-3 py-2 text-xs text-slate-100 focus:border-amber-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() =>
                    onSendCommand(selectedTarget, 'clipboard', clipboardPayload)
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-100 hover:bg-slate-800 whitespace-nowrap"
                >
                  <Clipboard className="h-3.5 w-3.5" />
                  Push
                </button>
              </div>

              <div className="flex gap-2 sm:col-span-2">
                <input
                  type="url"
                  value={urlPayload}
                  onChange={(e) => setUrlPayload(e.target.value)}
                  placeholder="Open URL or Google Meet link on target device..."
                  className="flex-1 rounded-lg border border-slate-800 bg-[#07090E] px-3 py-2 text-xs text-slate-100 focus:border-amber-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => onSendCommand(selectedTarget, 'open_url', urlPayload)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-100 hover:bg-slate-800 whitespace-nowrap"
                >
                  <Send className="h-3.5 w-3.5" />
                  Launch on Device
                </button>
              </div>
            </div>

            {recentLogs.length > 0 && (
              <div className="rounded-lg border border-slate-800 bg-[#07090E] p-3 space-y-1 max-h-28 overflow-y-auto">
                {recentLogs.map((log, i) => (
                  <p key={i} className="font-mono text-[11px] text-slate-400">
                    {log}
                  </p>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Biometric Vault Security Layer */}
      <BiometricVaultPanel
        deviceName={currentDeviceName}
        settings={biometricSettings}
        enrolledCredentials={enrolledCredentials}
        vaultToken={vaultToken}
        onUpdateSettings={onUpdateBiometricSettings}
        onEnroll={onEnrollBiometric}
        onLockNow={onLockVaultNow}
        onRevokeCredential={onRevokeBiometric}
      />

      {/* Installable PWA Section for PC, Laptop, Tablet & Mobile */}
      <section className="rounded-xl border border-slate-800 bg-[#0B0E17] p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h3 className="text-lg font-semibold text-slate-100">
              Install Gideon Across All Devices
            </h3>
            <p className="mt-1 text-sm text-slate-400">
              Installable standalone Progressive Web App for PC, Laptop, Tablet, and Mobile.
            </p>
          </div>
          {isInstallable && !isInstalled && (
            <button
              type="button"
              onClick={install}
              className="inline-flex items-center gap-2 rounded-lg bg-amber-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-400"
            >
              <Download className="h-4 w-4" />
              Install on This Device Now
            </button>
          )}
          {isInstalled && (
            <span className="font-mono text-xs text-emerald-400">
              ● Running as Installed App
            </span>
          )}
        </div>

        <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-lg border border-slate-800 bg-[#07090E] p-4">
            <div className="flex items-center gap-2 text-sm font-medium text-amber-400">
              <Monitor className="h-4 w-4" />
              <span>Desktop PC</span>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-slate-300">
              Open in Chrome or Edge on Windows/Linux and click the address-bar Install icon to pin Gideon to your desktop and taskbar.
            </p>
          </div>

          <div className="rounded-lg border border-slate-800 bg-[#07090E] p-4">
            <div className="flex items-center gap-2 text-sm font-medium text-cyan-400">
              <Laptop className="h-4 w-4" />
              <span>Laptop (macOS / Win)</span>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-slate-300">
              Install via Chrome/Edge Dock app or Safari File → Add to Dock for native standalone window control.
            </p>
          </div>

          <div className="rounded-lg border border-slate-800 bg-[#07090E] p-4">
            <div className="flex items-center gap-2 text-sm font-medium text-amber-400">
              <Tablet className="h-4 w-4" />
              <span>Tablet (iPad / Android)</span>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-slate-300">
              On iPadOS Safari tap Share → Add to Home Screen. On Android tablets use Chrome Menu → Install App.
            </p>
          </div>

          <div className="rounded-lg border border-slate-800 bg-[#07090E] p-4">
            <div className="flex items-center gap-2 text-sm font-medium text-cyan-400">
              <Smartphone className="h-4 w-4" />
              <span>Mobile (iOS / Android)</span>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-slate-300">
              {isIOS
                ? 'Tap Safari Share → Add to Home Screen to launch Gideon full-screen with haptic & voice support.'
                : 'Install via Chrome Menu → Add to Home Screen or open the pairing link above to sync with your PC.'}
            </p>
            <a
              href={pairingUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-2 inline-flex items-center gap-1 text-[11px] text-amber-400 hover:underline"
            >
              <span>Open Pairing URL</span>
              <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        </div>
      </section>
        </>
      )}
    </div>
  );
};
