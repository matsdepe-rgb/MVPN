import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RefreshCw, Download, Search, X, Info } from 'lucide-react';
import type {
  ScanStatus,
  ServersApiResponse,
  VpnServerSummary,
} from './types/vpn';
import { CountryFlag } from './components/CountryFlag';
import { ServerDrawer } from './components/ServerDrawer';
import { ToastStack, type ToastItem } from './components/Toast';
import { shortenCountryName, triggerFileDownload } from './utils/format';
import {
  fetchStaticRelayPool,
  resolveStaticServerDetails,
  type StaticServerEntry,
} from './services/staticVpnFallback';

type QuickFilter = 'all' | 'udp' | 'tcp' | 'fast';

const BASE_URL = import.meta.env.BASE_URL || '/';
const MVPN_LOGO_URL = `${BASE_URL}assets/aistudio/Build__Logo___1__f13aa236.png`;

const INITIAL_SCAN: ScanStatus = {
  state: 'fetching',
  totalServers: 0,
  probedCount: 0,
  liveCount: 0,
  timeoutCount: 0,
  lastFetchedAt: null,
  lastSweepCompletedAt: null,
  nextRefreshAt: null,
  errorMessage: null,
  refreshIntervalSec: 600,
  sourceUrl: 'vpngate.net/api/iphone/',
};

function ShieldCheckIcon({ className = '' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 88 96"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M44 6L80 20V47C80 68.5 64.5 83.2 44 90C23.5 83.2 8 68.5 8 47V20L44 6Z"
        fill="#3A808E"
        fillOpacity="0.16"
        stroke="#4D9BA9"
        strokeWidth="7.5"
        strokeLinejoin="round"
      />
      <path
        d="M27.5 47.5L39.5 59.5L61.5 37.5"
        stroke="#92DAE6"
        strokeWidth="7.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function CircularPowerIcon({ active }: { active: boolean }) {
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className="w-[52px] h-[52px] sm:w-[58px] sm:h-[58px] shrink-0 transition-transform duration-150 group-hover:scale-[1.05]"
      aria-hidden="true"
    >
      <circle
        cx="32"
        cy="32"
        r="26.5"
        fill={active ? 'rgba(232,252,255,0.14)' : 'rgba(2,66,78,0.08)'}
        stroke={active ? '#F0FDFF' : '#02424E'}
        strokeWidth="4.4"
      />
      <path
        d="M22.5 22.8C17.2 26.8 15.8 34.1 19.3 39.8C22.8 45.5 30 47.7 36.1 45.1C42.2 42.5 45.6 35.8 43.9 29.3C43.1 26.3 41.2 23.8 38.8 22.1"
        stroke={active ? '#F0FDFF' : '#02424E'}
        strokeWidth="4.4"
        strokeLinecap="round"
      />
      <line
        x1="32"
        y1="15.5"
        x2="32"
        y2="29"
        stroke={active ? '#F0FDFF' : '#02424E'}
        strokeWidth="4.4"
        strokeLinecap="round"
      />
    </svg>
  );
}

export default function App() {
  const [servers, setServers] = useState<VpnServerSummary[]>([]);
  const [scan, setScan] = useState<ScanStatus>(INITIAL_SCAN);
  const [initialLoading, setInitialLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const [activeServerId, setActiveServerId] = useState<string | null>(null);
  const [selectedServerId, setSelectedServerId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [quickFilter, setQuickFilter] = useState<QuickFilter>('all');
  const [showAppModal, setShowAppModal] = useState(false);
  const [logoFailed, setLogoFailed] = useState(false);
  const [staticMode, setStaticMode] = useState(false);
  const staticEntriesRef = useRef<Map<string, StaticServerEntry>>(new Map());

  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const toastIdRef = useRef(1);

  const notify = useCallback((tone: ToastItem['tone'], title: string, description?: string) => {
    const id = toastIdRef.current++;
    setToasts((prev) => [...prev.slice(-2), { id, tone, title, description }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4200);
  }, []);

  const dismissToast = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const loadStaticPool = useCallback(async () => {
    const result = await fetchStaticRelayPool();
    staticEntriesRef.current = result.entries;
    setServers(result.servers);
    setScan(result.scan);
  }, []);

  const fetchServers = useCallback(async () => {
    try {
      const response = await fetch('/api/servers');
      const contentType = response.headers.get('content-type') || '';
      if (!response.ok || !contentType.includes('application/json')) {
        throw new Error(`HTTP ${response.status}`);
      }
      const data: ServersApiResponse = await response.json();
      setStaticMode(false);
      setServers(data.servers);
      setScan(data.scan);
    } catch {
      // Static host (e.g. GitHub Pages): fall back seamlessly to CORS-enabled jsDelivr VPN mirror
      setStaticMode(true);
      await loadStaticPool();
    } finally {
      setInitialLoading(false);
    }
  }, [loadStaticPool]);

  useEffect(() => {
    void fetchServers();
  }, [fetchServers]);

  useEffect(() => {
    if (staticMode) return;
    const isBusy = scan.state === 'fetching' || scan.state === 'probing';
    const intervalMs = isBusy ? 2500 : 30_000;
    const timer = window.setInterval(() => {
      void fetchServers();
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [scan.state, staticMode, fetchServers]);

  const handleRefresh = useCallback(async () => {
    setIsRefreshing(true);
    try {
      if (staticMode) {
        await loadStaticPool();
        notify('info', 'Relays refreshed', 'Loaded latest verified OpenVPN pool.');
        return;
      }
      const res = await fetch('/api/refresh', { method: 'POST' });
      const data = await res.json();
      if (res.status === 429) {
        notify('info', 'Refresh cooling down', data.message);
      } else if (res.ok) {
        notify('info', 'Pinging VPN Gate relays', 'Sorting fastest direct-IP relays first.');
        await fetchServers();
      }
    } catch {
      notify('error', 'Could not refresh relays');
    } finally {
      setIsRefreshing(false);
    }
  }, [fetchServers, loadStaticPool, notify, staticMode]);

  const handleDownloadOvpn = useCallback(
    async (server: VpnServerSummary) => {
      const shortName = shortenCountryName(server.countryLong, server.countryShort);
      const name = `mvpn-${server.countryShort.toLowerCase()}-${server.ip}-${server.port}.ovpn`;

      if (staticMode) {
        const entry = staticEntriesRef.current.get(server.id);
        const details = entry ? await resolveStaticServerDetails(entry) : null;
        if (!details) {
          notify('error', 'Could not fetch .ovpn config');
          return;
        }
        const blob = new Blob([details.sanitizedConfig], { type: 'application/x-openvpn-profile' });
        const blobUrl = URL.createObjectURL(blob);
        triggerFileDownload(blobUrl, name);
        window.setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);
        notify(
          'success',
          'MVPN profile downloaded',
          `${shortName} (${server.ip}) · Full tunnel, IPv6 blocked, DNS 1.1.1.1`
        );
        return;
      }

      const url = `/api/servers/${encodeURIComponent(server.id)}/ovpn`;
      triggerFileDownload(url, name);
      notify(
        'success',
        'MVPN profile downloaded',
        `${shortName} (${server.ip}) · Full tunnel, IPv6 blocked, DNS 1.1.1.1`
      );
    },
    [notify, staticMode]
  );

  const handleConnect = useCallback(
    (server: VpnServerSummary) => {
      const shortName = shortenCountryName(server.countryLong, server.countryShort);
      if (activeServerId === server.id) {
        setActiveServerId(null);
        notify('info', 'Disconnected', `Closed ${shortName} selection.`);
        return;
      }
      setActiveServerId(server.id);
      void handleDownloadOvpn(server);
    },
    [activeServerId, handleDownloadOvpn, notify]
  );

  const handleDisconnect = useCallback(() => {
    setActiveServerId(null);
    notify('info', 'Disconnected');
  }, [notify]);

  const handleSinglePing = useCallback(
    async (server: VpnServerSummary) => {
      if (staticMode) {
        notify(
          'info',
          'Static browser preview',
          'Live TCP socket pinging runs inside the Windows 11 MVPN app or Node server.'
        );
        return;
      }
      try {
        const res = await fetch(`/api/servers/${encodeURIComponent(server.id)}/ping`, {
          method: 'POST',
        });
        const data = await res.json();
        if (!res.ok) {
          notify('info', 'Ping skipped', data.error);
          return;
        }
        const updated: VpnServerSummary = data.server;
        setServers((prev) =>
          prev
            .map((item) => (item.id === updated.id ? updated : item))
            .sort((a, b) => a.rankScore - b.rankScore)
        );
        notify(
          'success',
          `${shortenCountryName(updated.countryLong, updated.countryShort)} updated`,
          updated.effectivePingMs !== null ? `${updated.effectivePingMs} ms` : 'Timeout'
        );
      } catch {
        notify('error', 'Ping failed');
      }
    },
    [notify, staticMode]
  );

  const handleCopyText = useCallback(
    async (text: string, label: string) => {
      try {
        await navigator.clipboard.writeText(text);
        notify('success', label);
      } catch {
        notify('error', 'Clipboard unavailable');
      }
    },
    [notify]
  );

  const handleDownloadWindowsApp = useCallback(() => {
    const url = staticMode
      ? `${BASE_URL}downloads/MVPN-Windows11-Setup.cmd`
      : '/api/windows/MVPN-Setup.cmd';
    triggerFileDownload(url, 'MVPN-Windows11-Setup.cmd');
    notify(
      'success',
      'Downloaded MVPN for Windows 11',
      'Double-click to compile MVPN.exe with your logo, verified IP check, and live search.'
    );
  }, [notify, staticMode]);

  const handleDownloadSource = useCallback(() => {
    const url = staticMode ? `${BASE_URL}downloads/MVPN.cs` : '/api/windows/MVPN.cs';
    triggerFileDownload(url, 'MVPN.cs');
    notify('info', 'Downloaded MVPN.cs source');
  }, [notify, staticMode]);

  const resolveStaticDetails = useCallback(async (server: VpnServerSummary) => {
    const entry = staticEntriesRef.current.get(server.id);
    return entry ? await resolveStaticServerDetails(entry) : null;
  }, []);

  const activeServer = useMemo(
    () => (activeServerId ? servers.find((s) => s.id === activeServerId) ?? null : null),
    [servers, activeServerId]
  );

  const selectedServer = useMemo(
    () => (selectedServerId ? servers.find((s) => s.id === selectedServerId) ?? null : null),
    [servers, selectedServerId]
  );

  const visibleServers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return servers.filter((s) => {
      if (quickFilter === 'udp' && s.protocol !== 'udp') return false;
      if (quickFilter === 'tcp' && s.protocol !== 'tcp') return false;
      if (quickFilter === 'fast' && (s.effectivePingMs === null || s.effectivePingMs > 120)) {
        return false;
      }
      if (q) {
        const shortName = shortenCountryName(s.countryLong, s.countryShort);
        const hay = `${shortName} ${s.countryLong} ${s.countryShort} ${s.ip} ${s.hostName}`.toLowerCase();
        return hay.includes(q);
      }
      return true;
    });
  }, [servers, searchQuery, quickFilter]);

  const isBusy = isRefreshing || scan.state === 'fetching' || scan.state === 'probing';
  const progressPct =
    scan.totalServers > 0
      ? Math.min(100, Math.round((scan.probedCount / scan.totalServers) * 100))
      : scan.state === 'fetching'
        ? 15
        : 0;

  return (
    <div className="h-screen w-screen overflow-hidden bg-[#004A58] text-white flex flex-col">
      {/* Custom MVPN Top Bar */}
      <div className="shrink-0 h-[46px] w-full bg-[#003843] border-b border-[#3F8998]/45 flex items-center justify-between px-4 select-none">
        <div className="flex items-center gap-2.5 min-w-0">
          {!logoFailed ? (
            <img
              src={MVPN_LOGO_URL}
              alt="MVPN logo"
              onError={() => setLogoFailed(true)}
              className="w-6 h-6 rounded-[5px] object-cover shrink-0 ring-1 ring-white/15"
            />
          ) : (
            <div className="w-6 h-6 rounded-[5px] bg-[#1E6C7A] flex items-center justify-center text-[10px] font-bold shrink-0">
              M
            </div>
          )}
          <span className="text-[14.5px] font-bold tracking-wide text-white whitespace-nowrap">
            MVPN
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handleRefresh}
            disabled={isBusy}
            title="Refresh & re-ping relays"
            aria-label="Refresh and re-ping relays"
            className="rounded-md p-2 text-[#BEE0E6] hover:bg-white/10 hover:text-white disabled:opacity-45 transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${isBusy ? 'animate-spin' : ''}`} />
          </button>

          <button
            type="button"
            onClick={() => setShowAppModal(true)}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#2E7483] border border-[#65B0BE]/40 px-2.5 py-1.5 text-[12px] font-medium text-white hover:bg-[#3A8494] transition-colors whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Windows App</span>
          </button>
        </div>
      </div>

      {/* Main Status Header */}
      <header className="relative shrink-0 w-full bg-gradient-to-b from-[#0A5B6B] to-[#004A58]">
        <div className="mx-auto w-full max-w-[680px] px-6 sm:px-8 pt-6 pb-6 min-h-[146px] flex flex-col items-center justify-center">
          {!activeServer ? (
            <div className="text-center">
              <h1 className="text-[38px] sm:text-[46px] font-bold tracking-[-0.02em] text-white select-none leading-none">
                Not connected
              </h1>
              <p className="mt-2.5 text-[13px] text-[#C5E4EA] tabular-nums">
                {scan.state === 'fetching'
                  ? 'Fetching live VPN Gate relays...'
                  : scan.state === 'probing'
                    ? `Pinging ${scan.probedCount} of ${scan.totalServers} relays · ${scan.liveCount} reachable`
                    : servers.length > 0
                      ? `${servers.length} relays (VPN Gate + backup pool) · direct IP`
                      : 'Waiting for VPN Gate & backup pool'}
              </p>
            </div>
          ) : (
            <div className="w-full flex items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="text-[26px] sm:text-[32px] font-bold tracking-[-0.015em] text-white leading-tight">
                  Connected to:
                </p>
                <div className="mt-3 flex items-center gap-4 min-w-0">
                  <CountryFlag
                    code={activeServer.countryShort}
                    countryName={shortenCountryName(activeServer.countryLong, activeServer.countryShort)}
                    size="header"
                    className="ring-1 ring-black/15"
                  />
                  <div className="min-w-0">
                    <p className="text-[25px] sm:text-[30px] font-normal leading-tight text-white truncate">
                      {shortenCountryName(activeServer.countryLong, activeServer.countryShort)}
                    </p>
                    <p className="mt-0.5 text-[18px] sm:text-[22px] font-light font-mono tracking-tight text-white/95 tabular-nums truncate">
                      {activeServer.ip}
                    </p>
                    <p className="mt-0.5 text-[12px] text-[#BCE2E9] tabular-nums truncate">
                      Direct IP · IPv6 blocked · DNS 1.1.1.1
                    </p>
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={handleDisconnect}
                title="Click to disconnect"
                aria-label={`Disconnect from ${shortenCountryName(activeServer.countryLong, activeServer.countryShort)}`}
                className="group shrink-0 rounded-2xl p-1 transition-transform duration-150 hover:scale-[1.05] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
              >
                <ShieldCheckIcon className="w-[80px] h-[88px] sm:w-[98px] sm:h-[106px]" />
              </button>
            </div>
          )}
        </div>

        {isBusy && (
          <div className="h-[2px] w-full bg-white/10">
            <div
              className="h-full bg-[#92E3F0] transition-all duration-300 ease-out"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        )}
      </header>

      {/* Divider */}
      <div className="shrink-0 w-full border-t border-[#4E9AA8]/55" />

      {/* Always-visible Search & Quick Filter Bar */}
      <div className="shrink-0 mx-auto w-full max-w-[680px] px-5 sm:px-7 pt-4 pb-1 flex flex-col sm:flex-row sm:items-center gap-2.5">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-white/70" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search countries (Japan, Russia, Iran...)"
            aria-label="Search countries"
            className="w-full rounded-xl bg-[#003844] border border-[#5AA5B3]/45 pl-10 pr-9 py-2.5 text-[14px] text-white placeholder:text-white/55 focus:outline-none focus:border-[#8AD2DE]"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Clear search"
              className="absolute right-3 top-1/2 -translate-y-1/2 text-white/65 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0 overflow-x-auto">
          {([
            { id: 'all', label: 'All' },
            { id: 'fast', label: '<120ms' },
            { id: 'udp', label: 'UDP' },
            { id: 'tcp', label: 'TCP' },
          ] as Array<{ id: QuickFilter; label: string }>).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setQuickFilter(tab.id)}
              className={`rounded-lg px-2.5 py-2 text-[12px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                quickFilter === tab.id
                  ? 'bg-white text-[#003E4A]'
                  : 'bg-[#003945] text-[#C6E4EA] hover:bg-[#1A5E6C]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Scrollable Location Card Stack */}
      <main className="flex-1 min-h-0 w-full overflow-y-auto teal-scroll">
        <div className="mx-auto w-full max-w-[680px] px-5 sm:px-7 py-4 flex flex-col gap-3.5">
          {initialLoading && servers.length === 0 ? (
            Array.from({ length: 5 }).map((_, idx) => (
              <div
                key={idx}
                className="h-[90px] rounded-[20px] bg-[#3B818F]/55 border border-white/10 animate-pulse flex items-center gap-4 px-3.5"
              >
                <div className="w-[104px] h-[64px] sm:w-[114px] sm:h-[68px] rounded-[13px] bg-white/15 shrink-0" />
                <div className="flex-1 space-y-2.5">
                  <div className="h-5 w-28 rounded bg-white/20" />
                  <div className="h-4 w-36 rounded bg-white/15" />
                </div>
                <div className="w-[52px] h-[52px] rounded-full bg-[#02424E]/60 shrink-0" />
              </div>
            ))
          ) : visibleServers.length === 0 ? (
            <div className="rounded-[20px] bg-[#3B818F]/55 border border-white/10 px-6 py-10 text-center">
              <p className="text-[18px] font-medium text-white">No countries found</p>
              <p className="mt-1 text-[13.5px] text-white/80">
                Try searching another country name or reset your filters.
              </p>
              {(searchQuery || quickFilter !== 'all') && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setQuickFilter('all');
                  }}
                  className="mt-4 rounded-xl bg-white px-4 py-2 text-[13px] font-semibold text-[#004451] cursor-pointer"
                >
                  Reset filters
                </button>
              )}
            </div>
          ) : (
            visibleServers.map((server) => {
              const shortName = shortenCountryName(server.countryLong, server.countryShort);
              const isConnected = activeServerId === server.id;
              const speedDisplay = server.speedMbps > 0 ? Math.round(server.speedMbps) : 0;
              const pingDisplay = server.effectivePingMs !== null ? server.effectivePingMs : '--';
              const pingTone =
                server.effectivePingMs === null
                  ? 'text-white/75'
                  : server.effectivePingMs < 90
                    ? 'text-[#B8F4C8]'
                    : server.effectivePingMs > 220
                      ? 'text-[#FFE29A]'
                      : 'text-white';

              return (
                <div
                  key={server.id}
                  onClick={() => handleConnect(server)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      handleConnect(server);
                    }
                  }}
                  aria-label={`${isConnected ? 'Disconnect from' : 'Connect to'} ${shortName} (${server.ip}), ${speedDisplay} megabits per second, ${pingDisplay} milliseconds ping`}
                  className={`group flex items-center gap-3 sm:gap-4 rounded-[20px] px-3 sm:px-3.5 py-2.5 border shadow-[0_6px_18px_-8px_rgba(0,26,32,0.55)] transition-all duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/75 ${
                    isConnected
                      ? 'bg-[#4B9BA9] border-white/45'
                      : 'bg-[#3B818F] border-white/[0.12] hover:bg-[#46909F] hover:border-white/[0.22]'
                  }`}
                >
                  <CountryFlag
                    code={server.countryShort}
                    countryName={shortName}
                    size="card"
                    className="ring-1 ring-black/12"
                  />

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="text-[20px] sm:text-[24px] font-normal leading-[1.15] text-white truncate">
                        {shortName}
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedServerId(server.id);
                        }}
                        title="Relay details & .ovpn config"
                        aria-label={`Inspect ${shortName} relay details`}
                        className="rounded-md p-1 text-white/60 hover:text-white hover:bg-white/15 opacity-75 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity shrink-0 cursor-pointer"
                      >
                        <Info className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <p className="mt-0.5 text-[15px] sm:text-[18.5px] font-light font-mono tracking-[-0.02em] text-white/95 tabular-nums truncate">
                      {server.ip}
                      <span
                        className={`ml-2 text-[11px] font-sans font-semibold tracking-wider uppercase ${
                          server.verifiedHttps ? 'text-[#B8F4C8]' : 'text-white/60'
                        }`}
                      >
                        {server.protocol}
                        {server.verifiedHttps ? ' ✓' : ''}
                      </span>
                    </p>
                  </div>

                  <div className="flex flex-col justify-center items-start text-left shrink-0 min-w-[72px] sm:min-w-[82px] leading-[1.28] tabular-nums">
                    <span className="text-[14.5px] sm:text-[16.5px] text-white whitespace-nowrap">
                      <span className="font-light">{speedDisplay}</span>
                      <span className="font-bold">mbps</span>
                    </span>
                    <span className={`text-[14.5px] sm:text-[16.5px] whitespace-nowrap ${pingTone}`}>
                      <span className="font-light">{pingDisplay}</span>
                      <span className="font-bold">ms</span>
                    </span>
                  </div>

                  <div className="shrink-0 pr-0.5">
                    <CircularPowerIcon active={isConnected} />
                  </div>
                </div>
              );
            })
          )}
        </div>
      </main>

      {/* MVPN Windows 11 Standalone App Download Dialog */}
      {showAppModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Download MVPN for Windows 11"
        >
          <div
            className="fixed inset-0 bg-[#00242C]/75 backdrop-blur-xs"
            onClick={() => setShowAppModal(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 w-full max-w-[468px] rounded-2xl border border-[#5DA9B7]/45 bg-[#00414E] p-6 text-white shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <img
                  src={MVPN_LOGO_URL}
                  alt="MVPN logo"
                  className="w-11 h-11 rounded-xl object-cover shrink-0 ring-1 ring-white/20"
                />
                <div>
                  <h2 className="text-[20px] font-bold">MVPN for Windows 11</h2>
                  <p className="text-[12.5px] text-[#BFE2E8]">
                    Frameless desktop app · Custom icon &amp; top bar
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowAppModal(false)}
                aria-label="Close download dialog"
                className="rounded-lg p-1.5 text-white/75 hover:bg-white/10 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <ul className="space-y-2 text-[13px] text-[#D8EEF2] border-y border-white/15 py-3.5">
              <li>1. Launches a clean dark-teal installer UI (hides the command and PowerShell windows) that compiles 64-bit <span className="font-mono text-white">MVPN.exe</span> and sets up OpenVPN&apos;s Interactive Service once.</li>
              <li>2. Includes built-in <span className="font-mono text-white">All / &lt;120ms / TCP / UDP</span> filters, country search, live OpenVPN stage status, and an <span className="font-mono text-white">Open log</span> button if a relay fails.</li>
              <li>3. Pulls live VPN Gate relays plus a verified HTTPS-tested OpenVPN TCP backup pool—strictly raw public IPv4 addresses, never blocked hostnames.</li>
            </ul>

            <div className="flex flex-col sm:flex-row gap-2.5">
              <button
                type="button"
                onClick={handleDownloadWindowsApp}
                className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-white px-4 py-2.5 text-[13.5px] font-bold text-[#003E4A] hover:bg-[#E7F7FA] transition-colors cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>Download MVPN</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadSource}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#3B818F] px-4 py-2.5 text-[13px] font-medium text-white hover:bg-[#4995A4] transition-colors cursor-pointer"
              >
                <span>View .cs Source</span>
              </button>
            </div>
          </div>
        </div>
      )}

      <ServerDrawer
        server={selectedServer}
        isActive={selectedServer ? activeServerId === selectedServer.id : false}
        onClose={() => setSelectedServerId(null)}
        onConnect={handleConnect}
        onDisconnect={handleDisconnect}
        onDownloadOvpn={handleDownloadOvpn}
        onSinglePing={handleSinglePing}
        onCopyText={handleCopyText}
        resolveStaticDetails={staticMode ? resolveStaticDetails : undefined}
      />

      <ToastStack toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
