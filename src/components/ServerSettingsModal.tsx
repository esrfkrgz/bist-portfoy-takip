import React, { useState } from 'react';
import { X, Server, CheckCircle2, AlertCircle, RotateCcw, Smartphone, Key } from 'lucide-react';
import { Capacitor } from '@capacitor/core';
import { getEffectiveApiBase, getStoredApiBase, setStoredApiBase } from '../config';

const GEMINI_KEY_STORAGE = 'bist_gemini_api_key';

interface ServerSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSaved: () => void;
}

export const ServerSettingsModal: React.FC<ServerSettingsModalProps> = ({
  isOpen,
  onClose,
  onSaved,
}) => {
  const [urlInput, setUrlInput] = useState<string>(() => getStoredApiBase() || getEffectiveApiBase());
  const [geminiKey, setGeminiKey] = useState<string>(() => {
    try {
      return localStorage.getItem(GEMINI_KEY_STORAGE) || '';
    } catch {
      return '';
    }
  });
  const [testing, setTesting] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; message: string } | null>(null);
  const isNative = Capacitor.isNativePlatform();

  if (!isOpen) return null;

  const normalizeUrl = (raw: string) => raw.trim().replace(/\/+$/, '');

  const handleTest = async () => {
    const base = normalizeUrl(urlInput);
    const target = base ? `${base}/api/health` : '/api/health';
    setTesting(true);
    setStatus(null);
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 6000);
      const res = await fetch(target, { signal: controller.signal });
      clearTimeout(timer);
      const data = await res.json();
      if (res.ok && data?.status === 'ok') {
        setStatus({ ok: true, message: 'Sunucu bağlantısı başarılı!' });
      } else {
        setStatus({ ok: false, message: `Beklenmeyen yanıt (${res.status})` });
      }
    } catch (err: any) {
      setStatus({
        ok: false,
        message: err?.name === 'AbortError'
          ? 'Bağlantı zaman aşımına uğradı.'
          : 'Sunucuya erişilemedi. Adresi ve sunucunun açık olduğunu kontrol edin.',
      });
    } finally {
      setTesting(false);
    }
  };

  const handleSave = () => {
    setStoredApiBase(normalizeUrl(urlInput));
    try {
      const k = geminiKey.trim();
      if (k) localStorage.setItem(GEMINI_KEY_STORAGE, k);
      else localStorage.removeItem(GEMINI_KEY_STORAGE);
    } catch {
      // ignore
    }
    onSaved();
    onClose();
  };

  const handleReset = () => {
    setUrlInput('');
    setStoredApiBase('');
    setStatus(null);
    onSaved();
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm p-0 sm:p-4">
      <div className="w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl bg-slate-900 border border-slate-800 shadow-2xl p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
              <Server className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-white">Sunucu & Mobil Bağlantı</h2>
              <p className="text-[11px] text-slate-400">APK veya harici sunucu API adresi</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-3 text-xs">
          <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-[11px] text-slate-200 space-y-1">
            <div className="flex items-center gap-1.5 font-semibold text-emerald-400">
              <Smartphone className="w-3.5 h-3.5" />
              <span>
                {isNative && !urlInput.trim()
                  ? 'Bağımsız Telefon Modu Aktif (PC Gerekmez)'
                  : 'Bağımsız Çalışma & Harici Sunucu'}
              </span>
            </div>
            <p className="text-slate-400 leading-relaxed">
              Android APK içinde veriler (TradingView, Yahoo Finance, TEB, Haberler) doğrudan telefondan çekilir; bilgisayar gerekmez. İsterseniz aşağıya harici bir sunucu adresi de girebilirsiniz.
            </p>
          </div>

          <div>
            <label className="block text-slate-300 font-semibold mb-1.5 flex items-center gap-1.5">
              <Key className="w-3.5 h-3.5 text-amber-400" />
              <span>Gemini API Anahtarı (İsteğe Bağlı)</span>
            </label>
            <input
              type="password"
              value={geminiKey}
              onChange={(e) => setGeminiKey(e.target.value)}
              placeholder="AIza... (boşsa kural tabanlı analiz çalışır)"
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-emerald-500 font-mono text-xs"
            />
          </div>

          <div>
            <label className="block text-slate-300 font-semibold mb-1.5">
              Harici Sunucu URL (Boş = Cihaz İçi Mod)
            </label>
            <input
              type="url"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="Boş bırakın (bağımsız mod) veya http://..."
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-emerald-500 font-mono text-xs"
            />
          </div>

          {status && (
            <div
              className={`p-2.5 rounded-xl border flex items-center gap-2 text-xs ${
                status.ok
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                  : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
              }`}
            >
              {status.ok ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0" />
              )}
              <span>{status.message}</span>
            </div>
          )}

          <div className="flex items-center gap-2 pt-2">
            <button
              type="button"
              onClick={handleTest}
              disabled={testing}
              className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold transition-colors disabled:opacity-50"
            >
              {testing ? 'Test ediliyor...' : 'Bağlantıyı Test Et'}
            </button>
            <button
              type="button"
              onClick={handleReset}
              className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300"
              title="Varsayılana Sıfırla"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="flex-1 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold transition-colors"
            >
              Kaydet & Yenile
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
