import React, { useEffect, useState } from 'react';
import {
  ArrowLeftRight,
  BookOpen,
  CloudSun,
  Coins,
  Globe,
  Languages,
  Loader2,
  Newspaper,
  Search,
  Sparkles,
  Volume2,
} from 'lucide-react';
import { LanguageMode } from '../types';

interface FreeApiSuiteCardProps {
  lang: LanguageMode;
  onAskGideon: (prompt: string) => void;
}

interface WeatherData {
  location: string;
  tempC: number | null;
  feelsLikeC: number | null;
  humidity: number | null;
  windKmh: number | null;
  condition: string;
}

interface WikiData {
  title: string;
  description: string;
  extract: string;
  url: string;
}

interface DictData {
  word: string;
  phonetic: string;
  audio: string;
  definitions: Array<{
    partOfSpeech: string;
    definition: string;
    example: string;
  }>;
}

interface NewsItem {
  id: number;
  title: string;
  url: string;
  score: number;
}

interface FxData {
  base: string;
  updated: string;
  rates: Record<string, number>;
}

export const FreeApiSuiteCard: React.FC<FreeApiSuiteCardProps> = ({
  lang,
  onAskGideon,
}) => {
  const [activeTool, setActiveTool] = useState<
    'weather' | 'translate' | 'fx' | 'wiki' | 'dict' | 'news'
  >('weather');
  const [city, setCity] = useState('Colombo');
  const [weather, setWeather] = useState<WeatherData | null>(null);
  const [query, setQuery] = useState('');
  const [wikiLang, setWikiLang] = useState<'en' | 'si'>(lang === 'si' ? 'si' : 'en');
  const [wiki, setWiki] = useState<WikiData | null>(null);
  const [dict, setDict] = useState<DictData | null>(null);
  const [news, setNews] = useState<NewsItem[]>([]);
  const [translateDir, setTranslateDir] = useState<'en-si' | 'si-en'>('en-si');
  const [translateText, setTranslateText] = useState('');
  const [translatedResult, setTranslatedResult] = useState('');
  const [fxBase, setFxBase] = useState<'USD' | 'EUR' | 'GBP'>('USD');
  const [fxData, setFxData] = useState<FxData | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadWeather = async (targetCity = city) => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch(
        `/api/free/weather?city=${encodeURIComponent(targetCity)}`
      );
      const data = (await res.json()) as WeatherData & { error?: string };
      if (!res.ok) throw new Error(data.error || 'Weather lookup failed');
      setWeather(data);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Weather unavailable.');
    } finally {
      setLoading(false);
    }
  };

  const loadNews = async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/free/news');
      const data = (await res.json()) as { headlines?: NewsItem[]; error?: string };
      if (!res.ok) throw new Error(data.error || 'News unavailable');
      setNews(data.headlines || []);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'News unavailable.');
    } finally {
      setLoading(false);
    }
  };

  const loadFx = async (base: 'USD' | 'EUR' | 'GBP' = fxBase) => {
    setFxBase(base);
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/free/fx?base=${base}`);
      const data = (await res.json()) as FxData & { error?: string };
      if (!res.ok) throw new Error(data.error || 'FX rates unavailable');
      setFxData(data);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'FX rates unavailable.');
    } finally {
      setLoading(false);
    }
  };

  const runTranslate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!translateText.trim()) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const [from, to] = translateDir === 'en-si' ? ['en', 'si'] : ['si', 'en'];
      const res = await fetch(
        `/api/free/translate?q=${encodeURIComponent(
          translateText.trim()
        )}&from=${from}&to=${to}`
      );
      const data = (await res.json()) as {
        translatedText?: string;
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || 'Translation failed');
      setTranslatedResult(data.translatedText || '');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Translation unavailable.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadWeather('Colombo');
  }, []);

  const handleLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      if (activeTool === 'wiki') {
        const res = await fetch(
          `/api/free/wiki?q=${encodeURIComponent(query.trim())}&lang=${wikiLang}`
        );
        const data = (await res.json()) as WikiData & { error?: string };
        if (!res.ok) throw new Error(data.error || 'Wikipedia lookup failed');
        setWiki(data);
      } else if (activeTool === 'dict') {
        const res = await fetch(
          `/api/free/define?word=${encodeURIComponent(query.trim())}`
        );
        const data = (await res.json()) as DictData & { error?: string };
        if (!res.ok) throw new Error(data.error || 'Word not found');
        setDict(data);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Lookup failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="rounded-xl border border-blue-500/25 bg-[#070B16] p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Globe className="h-4 w-4 text-sky-400" />
          <h3 className="text-xs font-semibold text-slate-200">
            Free World APIs (Zero-Key Ready)
          </h3>
        </div>
        <span className="font-mono text-[10px] text-emerald-400">FREE LIVE</span>
      </div>

      <div className="grid grid-cols-3 gap-1 rounded-lg border border-slate-800 bg-[#04060D] p-1">
        {(
          [
            { id: 'weather', label: 'Weather', icon: CloudSun },
            { id: 'translate', label: 'EN↔සිං', icon: Languages },
            { id: 'fx', label: 'FX / LKR', icon: Coins },
            { id: 'wiki', label: 'Wiki', icon: BookOpen },
            { id: 'dict', label: 'Dict', icon: Search },
            { id: 'news', label: 'Tech', icon: Newspaper },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setActiveTool(tab.id);
                setErrorMsg(null);
                if (tab.id === 'news' && news.length === 0) void loadNews();
                if (tab.id === 'fx' && !fxData) void loadFx('USD');
              }}
              className={`inline-flex items-center justify-center gap-1 rounded-md py-1.5 text-[11px] font-medium transition-colors whitespace-nowrap ${
                activeTool === tab.id
                  ? 'bg-red-600 text-white'
                  : 'text-slate-400 hover:text-sky-300'
              }`}
            >
              <Icon className="h-3 w-3" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {errorMsg && <p className="text-[11px] text-red-400">{errorMsg}</p>}

      {activeTool === 'weather' && (
        <div className="space-y-2">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void loadWeather(city);
            }}
            className="flex gap-1.5"
          >
            <input
              type="text"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              placeholder="City (e.g., Colombo, Kandy, Tokyo)..."
              className="flex-1 rounded-lg border border-slate-800 bg-[#04060D] px-2.5 py-1.5 text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={loading}
              className="rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-100 hover:bg-slate-700"
            >
              {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : 'Go'}
            </button>
          </form>
          {weather && (
            <div className="rounded-lg border border-slate-800 bg-[#04060D] p-3 text-xs space-y-1">
              <div className="flex items-center justify-between">
                <span className="font-medium text-slate-100">{weather.location}</span>
                <span className="font-mono text-sm font-bold text-red-400 tabular-nums">
                  {weather.tempC !== null ? `${weather.tempC}°C` : '—'}
                </span>
              </div>
              <p className="text-[11px] text-slate-400">
                {weather.condition} · Humidity {weather.humidity ?? '—'}% · Wind{' '}
                {weather.windKmh ?? '—'} km/h
              </p>
            </div>
          )}
        </div>
      )}

      {activeTool === 'translate' && (
        <div className="space-y-2">
          <div className="flex items-center justify-between text-[11px] text-slate-400">
            <span>
              {translateDir === 'en-si' ? 'English → සිංහල' : 'සිංහල → English'}
            </span>
            <button
              type="button"
              onClick={() =>
                setTranslateDir((d) => (d === 'en-si' ? 'si-en' : 'en-si'))
              }
              className="inline-flex items-center gap-1 rounded border border-slate-700 px-2 py-0.5 text-sky-300 hover:border-sky-500"
            >
              <ArrowLeftRight className="h-3 w-3" />
              Swap
            </button>
          </div>
          <form onSubmit={runTranslate} className="flex gap-1.5">
            <input
              type="text"
              value={translateText}
              onChange={(e) => setTranslateText(e.target.value)}
              placeholder={
                translateDir === 'en-si'
                  ? 'Type English text...'
                  : 'සිංහල වචන ලියන්න...'
              }
              className="flex-1 rounded-lg border border-slate-800 bg-[#04060D] px-2.5 py-1.5 text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={loading}
              className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-500"
            >
              {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : 'Go'}
            </button>
          </form>
          {translatedResult && (
            <div className="rounded-lg border border-slate-800 bg-[#04060D] p-2.5 text-xs text-sky-200">
              {translatedResult}
            </div>
          )}
        </div>
      )}

      {activeTool === 'fx' && (
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-1.5">
            <span className="text-[11px] text-slate-400">Base Currency:</span>
            <div className="flex gap-1">
              {(['USD', 'EUR', 'GBP'] as const).map((b) => (
                <button
                  key={b}
                  type="button"
                  onClick={() => void loadFx(b)}
                  className={`rounded px-2 py-0.5 font-mono text-[11px] ${
                    fxBase === b
                      ? 'bg-sky-600 text-white'
                      : 'bg-[#04060D] text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {b}
                </button>
              ))}
            </div>
          </div>
          {loading ? (
            <p className="text-xs text-slate-400 flex items-center gap-1.5">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Fetching live FX rates...
            </p>
          ) : fxData ? (
            <div className="grid grid-cols-2 gap-1.5 rounded-lg border border-slate-800 bg-[#04060D] p-2.5 text-[11px] font-mono tabular-nums">
              {Object.entries(fxData.rates)
                .filter(([code]) => code !== fxData.base)
                .slice(0, 6)
                .map(([code, rate]) => (
                  <div key={code} className="flex items-center justify-between px-1">
                    <span className="text-slate-400">{code}</span>
                    <span className="text-sky-300 font-semibold">{rate.toFixed(2)}</span>
                  </div>
                ))}
            </div>
          ) : null}
        </div>
      )}

      {(activeTool === 'wiki' || activeTool === 'dict') && (
        <div className="space-y-2">
          <form onSubmit={handleLookup} className="flex gap-1.5">
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={
                activeTool === 'wiki'
                  ? 'Topic (e.g., Quantum physics or ශ්‍රී ලංකාව)...'
                  : 'English word to define...'
              }
              className="flex-1 rounded-lg border border-slate-800 bg-[#04060D] px-2.5 py-1.5 text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
            />
            {activeTool === 'wiki' && (
              <button
                type="button"
                onClick={() => setWikiLang((l) => (l === 'en' ? 'si' : 'en'))}
                className="rounded-lg border border-slate-700 bg-[#04060D] px-2 py-1.5 font-mono text-[11px] text-sky-300"
                title="Toggle English / Sinhala Wikipedia"
              >
                {wikiLang === 'si' ? 'සිං' : 'EN'}
              </button>
            )}
            <button
              type="submit"
              disabled={loading}
              className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-500"
            >
              {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : 'Lookup'}
            </button>
          </form>

          {activeTool === 'wiki' && wiki && (
            <div className="rounded-lg border border-slate-800 bg-[#04060D] p-3 text-xs space-y-1.5 max-h-40 overflow-y-auto">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-red-300">{wiki.title}</span>
                <button
                  type="button"
                  onClick={() =>
                    onAskGideon(
                      `Explain "${wiki.title}" in deep detail using this summary: ${wiki.extract}`
                    )
                  }
                  className="inline-flex items-center gap-1 text-[11px] text-sky-400 hover:underline shrink-0"
                >
                  <Sparkles className="h-3 w-3" />
                  Deep AI
                </button>
              </div>
              <p className="text-[11px] leading-relaxed text-slate-300">
                {wiki.extract}
              </p>
            </div>
          )}

          {activeTool === 'dict' && dict && (
            <div className="rounded-lg border border-slate-800 bg-[#04060D] p-3 text-xs space-y-1.5 max-h-40 overflow-y-auto">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-red-300">
                  {dict.word}{' '}
                  <span className="font-mono text-[11px] text-slate-400">
                    {dict.phonetic}
                  </span>
                </span>
                {dict.audio && (
                  <button
                    type="button"
                    onClick={() => {
                      const audio = new Audio(dict.audio);
                      void audio.play();
                    }}
                    className="text-sky-400 hover:text-sky-300"
                    title="Play pronunciation"
                  >
                    <Volume2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
              {dict.definitions.map((d, idx) => (
                <p key={idx} className="text-[11px] text-slate-300 leading-relaxed">
                  <span className="font-mono text-sky-400">{d.partOfSpeech}:</span>{' '}
                  {d.definition}
                </p>
              ))}
            </div>
          )}
        </div>
      )}

      {activeTool === 'news' && (
        <div className="space-y-2 max-h-44 overflow-y-auto pr-1">
          {loading ? (
            <p className="text-xs text-slate-400 flex items-center gap-1.5">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Loading live tech headlines...
            </p>
          ) : (
            news.map((item) => (
              <div
                key={item.id}
                className="rounded-lg border border-slate-800 bg-[#04060D] p-2.5 flex items-start justify-between gap-2"
              >
                <a
                  href={item.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[11px] leading-snug text-slate-200 hover:text-red-300"
                >
                  {item.title}
                </a>
                <button
                  type="button"
                  onClick={() =>
                    onAskGideon(
                      `Analyze this tech headline and explain why it matters: "${item.title}" (${item.url})`
                    )
                  }
                  className="text-[10px] font-mono text-sky-400 hover:underline shrink-0"
                >
                  Ask AI
                </button>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
};
