import React, { useEffect, useState } from 'react';
import {
  Clock,
  Command,
  Languages,
  Monitor,
  Sparkles,
  Volume2,
  X,
} from 'lucide-react';

export interface CommandPaletteAction {
  id: string;
  label: string;
  category: string;
  shortcut?: string;
  run: () => void;
}

interface CommandPaletteModalProps {
  open: boolean;
  onClose: () => void;
  actions: CommandPaletteAction[];
}

export const CommandPaletteModal: React.FC<CommandPaletteModalProps> = ({
  open,
  onClose,
  actions,
}) => {
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (open) setQuery('');
  }, [open]);

  if (!open) return null;

  const filtered = actions.filter(
    (a) =>
      a.label.toLowerCase().includes(query.toLowerCase()) ||
      a.category.toLowerCase().includes(query.toLowerCase())
  );

  const iconForCategory = (cat: string) => {
    if (cat === 'Voice & Language') return <Languages className="h-4 w-4 text-cyan-400" />;
    if (cat === 'Study & Focus') return <Clock className="h-4 w-4 text-amber-400" />;
    if (cat === 'Device Mesh') return <Monitor className="h-4 w-4 text-emerald-400" />;
    if (cat === 'Audio') return <Volume2 className="h-4 w-4 text-amber-400" />;
    return <Sparkles className="h-4 w-4 text-amber-400" />;
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/75 pt-20 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl rounded-xl border border-slate-800 bg-[#0B0E17] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 border-b border-slate-800 px-4 py-3">
          <Command className="h-4 w-4 text-amber-400 shrink-0" />
          <input
            autoFocus
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Run a Gideon / J.A.R.V.I.S. command..."
            className="flex-1 bg-transparent text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-80 overflow-y-auto p-2 space-y-1">
          {filtered.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-500">
              No matching commands found.
            </p>
          ) : (
            filtered.map((act) => (
              <button
                key={act.id}
                type="button"
                onClick={() => {
                  act.run();
                  onClose();
                }}
                className="w-full flex items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-left hover:bg-[#07090E] transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  {iconForCategory(act.category)}
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-slate-100">
                      {act.label}
                    </p>
                    <p className="text-[11px] text-slate-400">{act.category}</p>
                  </div>
                </div>
                {act.shortcut && (
                  <span className="font-mono text-[11px] text-slate-500">
                    {act.shortcut}
                  </span>
                )}
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
