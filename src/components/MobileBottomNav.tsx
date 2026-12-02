import React, { useState } from 'react';
import {
  Briefcase,
  Eye,
  Radar,
  Coins,
  Menu,
  X,
  Search,
  Wallet,
  History,
  Newspaper,
  Download,
  Server,
} from 'lucide-react';

export type MobileMainTab = 'portfolio' | 'watch' | 'scans' | 'macro' | 'teb' | 'history';

interface MobileBottomNavProps {
  mainTab: MobileMainTab;
  onSelectTab: (tab: MobileMainTab) => void;
  onOpenScreener: () => void;
  onOpenNewsModal: () => void;
  onOpenCashModal: () => void;
  onOpenBackupModal: () => void;
  onOpenServerModal: () => void;
}

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  mainTab,
  onSelectTab,
  onOpenScreener,
  onOpenNewsModal,
  onOpenCashModal,
  onOpenBackupModal,
  onOpenServerModal,
}) => {
  const [menuOpen, setMenuOpen] = useState(false);

  const navItems: { id: MobileMainTab; label: string; icon: React.ReactNode }[] = [
    { id: 'portfolio', label: 'Portföy', icon: <Briefcase className="w-5 h-5" /> },
    { id: 'watch', label: 'İzleme', icon: <Eye className="w-5 h-5" /> },
    { id: 'scans', label: 'Taramalar', icon: <Radar className="w-5 h-5" /> },
    { id: 'macro', label: 'Makro', icon: <Coins className="w-5 h-5" /> },
  ];

  const isMenuTabActive = mainTab === 'teb' || mainTab === 'history';

  return (
    <>
      {/* Mobile "More" Bottom Sheet */}
      {menuOpen && (
        <div
          className="fixed inset-0 z-40 md:hidden bg-black/60 backdrop-blur-xs flex items-end"
          onClick={() => setMenuOpen(false)}
        >
          <div
            className="w-full rounded-t-2xl bg-slate-900 border-t border-slate-800 p-4 pb-[calc(5rem+env(safe-area-inset-bottom))] space-y-2 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-1 pb-2 border-b border-slate-800">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
                Diğer Araçlar & Modüller
              </span>
              <button
                onClick={() => setMenuOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                onClick={() => {
                  onSelectTab('teb');
                  setMenuOpen(false);
                }}
                className={`flex items-center gap-2.5 p-3 rounded-xl border text-left text-xs font-semibold ${
                  mainTab === 'teb'
                    ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                    : 'bg-slate-950/70 border-slate-800 text-slate-200'
                }`}
              >
                <Wallet className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>TEB Fonları</span>
              </button>

              <button
                onClick={() => {
                  onSelectTab('history');
                  setMenuOpen(false);
                }}
                className={`flex items-center gap-2.5 p-3 rounded-xl border text-left text-xs font-semibold ${
                  mainTab === 'history'
                    ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                    : 'bg-slate-950/70 border-slate-800 text-slate-200'
                }`}
              >
                <History className="w-4 h-4 text-sky-400 shrink-0" />
                <span>İşlem Geçmişi</span>
              </button>

              <button
                onClick={() => {
                  onOpenScreener();
                  setMenuOpen(false);
                }}
                className="flex items-center gap-2.5 p-3 rounded-xl border bg-slate-950/70 border-slate-800 text-slate-200 text-left text-xs font-semibold"
              >
                <Search className="w-4 h-4 text-slate-300 shrink-0" />
                <span>Tüm BIST Hisseleri</span>
              </button>

              <button
                onClick={() => {
                  onOpenNewsModal();
                  setMenuOpen(false);
                }}
                className="flex items-center gap-2.5 p-3 rounded-xl border bg-slate-950/70 border-slate-800 text-slate-200 text-left text-xs font-semibold"
              >
                <Newspaper className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>Ekonomi Haberleri</span>
              </button>

              <button
                onClick={() => {
                  onOpenCashModal();
                  setMenuOpen(false);
                }}
                className="flex items-center gap-2.5 p-3 rounded-xl border bg-slate-950/70 border-slate-800 text-slate-200 text-left text-xs font-semibold"
              >
                <Wallet className="w-4 h-4 text-amber-400 shrink-0" />
                <span>Nakit Yönetimi</span>
              </button>

              <button
                onClick={() => {
                  onOpenBackupModal();
                  setMenuOpen(false);
                }}
                className="flex items-center gap-2.5 p-3 rounded-xl border bg-slate-950/70 border-slate-800 text-slate-200 text-left text-xs font-semibold"
              >
                <Download className="w-4 h-4 text-indigo-400 shrink-0" />
                <span>Yedek / Aktar</span>
              </button>

              <button
                onClick={() => {
                  onOpenServerModal();
                  setMenuOpen(false);
                }}
                className="col-span-2 flex items-center gap-2.5 p-3 rounded-xl border bg-slate-950/70 border-slate-800 text-slate-200 text-left text-xs font-semibold"
              >
                <Server className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>Sunucu & Mobil Bağlantı Ayarları</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Fixed Bottom Navigation Bar (mobile only) */}
      <nav className="fixed bottom-0 inset-x-0 z-40 md:hidden bg-slate-950/95 backdrop-blur-lg border-t border-slate-800/90 pb-[env(safe-area-inset-bottom)]">
        <div className="grid grid-cols-5 h-16">
          {navItems.map((item) => {
            const active = mainTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => {
                  setMenuOpen(false);
                  onSelectTab(item.id);
                }}
                className={`flex flex-col items-center justify-center gap-1 text-[11px] font-semibold transition-colors ${
                  active ? 'text-emerald-400' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            );
          })}
          <button
            onClick={() => setMenuOpen((v) => !v)}
            className={`flex flex-col items-center justify-center gap-1 text-[11px] font-semibold transition-colors ${
              menuOpen || isMenuTabActive ? 'text-emerald-400' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Menu className="w-5 h-5" />
            <span>Menü</span>
          </button>
        </div>
      </nav>
    </>
  );
};
