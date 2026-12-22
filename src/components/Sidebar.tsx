import { Globe2, Star, MonitorDown, Settings, RefreshCw, X } from 'lucide-react';
import type { NavSection, ScanStatus } from '../types/vpn';
import { formatRelativeTime } from '../utils/format';
import { BrandMark } from './BrandMark';

interface SidebarProps {
  activeSection: NavSection;
  onSelectSection: (section: NavSection) => void;
  favoritesCount: number;
  scan: ScanStatus;
  onRefresh: () => void;
  isRefreshing: boolean;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const NAV_ITEMS: Array<{ id: NavSection; label: string; icon: typeof Globe2 }> = [
  { id: 'locations', label: 'Locations', icon: Globe2 },
  { id: 'favorites', label: 'Favorites', icon: Star },
  { id: 'windows', label: 'Windows 11 Setup', icon: MonitorDown },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export function Sidebar({
  activeSection,
  onSelectSection,
  favoritesCount,
  scan,
  onRefresh,
  isRefreshing,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const isBusy = isRefreshing || scan.state === 'fetching' || scan.state === 'probing';

  const content = (
    <div className="flex h-full flex-col justify-between px-3 py-4 select-none">
      <div>
        <div className="flex items-center justify-between px-2.5 pb-5">
          <div className="flex items-center gap-2.5 min-w-0">
            <BrandMark className="w-7 h-7 shrink-0" />
            <span className="text-[15px] font-semibold tracking-tight text-[#F5F6F8] whitespace-nowrap">
              GateShift
            </span>
          </div>
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close navigation menu"
            className="lg:hidden rounded-md p-1.5 text-[#9DA2AE] hover:bg-white/[0.08] hover:text-white transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav className="flex flex-col gap-1" aria-label="Main navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelectSection(item.id);
                  onCloseMobile();
                }}
                className={`group flex items-center justify-between gap-2.5 rounded-lg px-3 py-2.5 text-[13.5px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#60CDFF]/60 ${
                  active
                    ? 'bg-white/[0.09] text-[#FFFFFF]'
                    : 'text-[#B2B7C2] hover:bg-white/[0.05] hover:text-[#F5F6F8]'
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Icon
                    className={`w-[17px] h-[17px] shrink-0 transition-colors ${
                      active ? 'text-[#60CDFF]' : 'text-[#8E94A0] group-hover:text-[#CBD0DA]'
                    }`}
                  />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.id === 'favorites' && favoritesCount > 0 && (
                  <span className="font-mono text-[11px] tabular-nums text-[#9DA2AE]">
                    {favoritesCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      <div className="mt-6 border-t border-white/[0.07] pt-3.5 px-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[12px] font-medium text-[#D6DAE2] truncate">
              {scan.state === 'fetching'
                ? 'Fetching relays'
                : scan.state === 'probing'
                  ? `Pinging ${scan.probedCount}/${scan.totalServers}`
                  : scan.state === 'error'
                    ? 'Sync interrupted'
                    : 'VPN Gate feed'}
            </p>
            <p className="mt-0.5 text-[11.5px] text-[#8E94A0] tabular-nums truncate">
              {scan.lastFetchedAt ? `Updated ${formatRelativeTime(scan.lastFetchedAt)}` : 'Starting sync...'}
            </p>
          </div>
          <button
            type="button"
            onClick={onRefresh}
            disabled={isBusy}
            title="Refresh and re-ping all relays"
            aria-label="Refresh and re-ping all relays"
            className="rounded-md p-2 text-[#B2B7C2] hover:bg-white/[0.08] hover:text-[#F5F6F8] disabled:opacity-50 transition-colors shrink-0 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isBusy ? 'animate-spin text-[#60CDFF]' : ''}`} />
          </button>
        </div>

        <p className="mt-3 text-[11px] text-[#7A808C] leading-relaxed">
          Windows 11 Dark · OpenVPN
        </p>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:flex lg:w-[236px] lg:shrink-0 flex-col border-r border-white/[0.07] bg-[#1C1D21]/90 backdrop-blur-md">
        {content}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-xs"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-[256px] max-w-[82vw] h-full border-r border-white/[0.1] bg-[#1D1E22] shadow-2xl">
            {content}
          </aside>
        </div>
      )}
    </>
  );
}
