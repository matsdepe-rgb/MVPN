import { ArrowDown, ArrowUp, Power, Star, RotateCcw, AlertTriangle } from 'lucide-react';
import type { SortMode, VpnServerSummary } from '../types/vpn';
import {
  countryCodeToFlag,
  formatSpeed,
  formatUptime,
  getPingQuality,
  getPingSourceLabel,
} from '../utils/format';

interface ServerTableProps {
  servers: VpnServerSummary[];
  loading: boolean;
  errorMessage: string | null;
  sortMode: SortMode;
  onChangeSort: (mode: SortMode) => void;
  activeServerId: string | null;
  selectedServerId: string | null;
  favorites: Set<string>;
  onToggleFavorite: (id: string) => void;
  onConnect: (server: VpnServerSummary) => void;
  onInspect: (server: VpnServerSummary) => void;
  onResetFilters: () => void;
  onRetryFetch: () => void;
  emptyTitle?: string;
  emptyDescription?: string;
  showResetButton?: boolean;
}

function SignalBars({ bars, barClass }: { bars: number; barClass: string }) {
  return (
    <span className="inline-flex items-end gap-[2px] h-3.5 shrink-0" aria-hidden="true">
      {[1, 2, 3, 4].map((level) => {
        const active = level <= bars;
        const heightClass =
          level === 1 ? 'h-1' : level === 2 ? 'h-1.5' : level === 3 ? 'h-2.5' : 'h-3.5';
        return (
          <span
            key={level}
            className={`w-[3px] rounded-[1px] ${heightClass} ${
              active ? barClass : 'bg-white/[0.12]'
            }`}
          />
        );
      })}
    </span>
  );
}

export function ServerTable({
  servers,
  loading,
  errorMessage,
  sortMode,
  onChangeSort,
  activeServerId,
  selectedServerId,
  favorites,
  onToggleFavorite,
  onConnect,
  onInspect,
  onResetFilters,
  onRetryFetch,
  emptyTitle = 'No matching locations',
  emptyDescription = 'Try adjusting your search query, protocol toggle, or ping threshold.',
  showResetButton = true,
}: ServerTableProps) {
  if (errorMessage && servers.length === 0 && !loading) {
    return (
      <div className="rounded-xl border border-[#FF99A4]/25 bg-[#262326] p-8 text-center">
        <AlertTriangle className="w-7 h-7 text-[#FF99A4] mx-auto" />
        <h3 className="mt-3 text-[15px] font-semibold text-white">
          Unable to load VPN Gate relays
        </h3>
        <p className="mt-1.5 text-[13px] text-[#B4B9C4] max-w-md mx-auto">
          {errorMessage}
        </p>
        <button
          type="button"
          onClick={onRetryFetch}
          className="mt-5 inline-flex items-center gap-2 rounded-lg bg-[#60CDFF] px-4 py-2 text-[13px] font-semibold text-[#041D2A] hover:bg-[#7ED7FF] transition-colors cursor-pointer"
        >
          <RotateCcw className="w-4 h-4" />
          <span>Retry Fetch</span>
        </button>
      </div>
    );
  }

  if (loading && servers.length === 0) {
    return (
      <div className="overflow-hidden rounded-xl border border-white/[0.08] bg-[#222328]">
        <div className="grid grid-cols-12 gap-3 border-b border-white/[0.07] px-4 py-3 text-[12px] font-medium text-[#8E94A0]">
          <div className="col-span-5 sm:col-span-4">Location</div>
          <div className="col-span-3 sm:col-span-2 text-right">Ping</div>
          <div className="hidden sm:block sm:col-span-2 text-right">Speed</div>
          <div className="hidden md:block md:col-span-2 text-right">Protocol</div>
          <div className="col-span-4 sm:col-span-2 text-right">Action</div>
        </div>
        <div className="divide-y divide-white/[0.05]">
          {Array.from({ length: 8 }).map((_, idx) => (
            <div key={idx} className="grid grid-cols-12 items-center gap-3 px-4 py-3.5 animate-pulse">
              <div className="col-span-5 sm:col-span-4 flex items-center gap-3">
                <div className="w-6 h-4 rounded bg-white/[0.08]" />
                <div className="space-y-1.5 flex-1">
                  <div className="h-3.5 w-28 rounded bg-white/[0.09]" />
                  <div className="h-2.5 w-20 rounded bg-white/[0.05]" />
                </div>
              </div>
              <div className="col-span-3 sm:col-span-2 flex justify-end">
                <div className="h-3.5 w-14 rounded bg-white/[0.08]" />
              </div>
              <div className="hidden sm:flex sm:col-span-2 justify-end">
                <div className="h-3.5 w-16 rounded bg-white/[0.07]" />
              </div>
              <div className="hidden md:flex md:col-span-2 justify-end">
                <div className="h-3.5 w-16 rounded bg-white/[0.07]" />
              </div>
              <div className="col-span-4 sm:col-span-2 flex justify-end">
                <div className="h-8 w-20 rounded-md bg-white/[0.08]" />
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (servers.length === 0) {
    return (
      <div className="rounded-xl border border-white/[0.08] bg-[#222328] px-6 py-14 text-center">
        <h3 className="text-[15px] font-semibold text-[#F5F6F8]">{emptyTitle}</h3>
        <p className="mt-1.5 text-[13px] text-[#9DA2AE] max-w-md mx-auto">{emptyDescription}</p>
        {showResetButton && (
          <button
            type="button"
            onClick={onResetFilters}
            className="mt-5 inline-flex items-center gap-2 rounded-lg border border-white/[0.12] bg-white/[0.05] px-4 py-2 text-[13px] font-medium text-[#F5F6F8] hover:bg-white/[0.1] transition-colors cursor-pointer"
          >
            Reset filters
          </button>
        )}
      </div>
    );
  }

  const renderSortIndicator = (key: SortMode, direction: 'asc' | 'desc') => {
    if (sortMode !== key) return null;
    const Icon = direction === 'asc' ? ArrowUp : ArrowDown;
    return <Icon className="w-3.5 h-3.5 text-[#60CDFF] shrink-0" />;
  };

  return (
    <div className="overflow-hidden rounded-xl border border-white/[0.08] bg-[#222328]">
      {/* Desktop Table */}
      <div className="hidden md:block overflow-x-auto">
        <table className="w-full border-collapse text-left">
          <thead>
            <tr className="border-b border-white/[0.07] text-[12px] font-medium text-[#959BA8]">
              <th className="py-3 pl-4 pr-2 font-medium w-[34%]">Location</th>
              <th className="py-3 px-3 text-right font-medium">
                <button
                  type="button"
                  onClick={() => onChangeSort('ping')}
                  className={`inline-flex items-center gap-1 hover:text-white transition-colors cursor-pointer ${
                    sortMode === 'ping' || sortMode === 'fastest' ? 'text-[#E4E7EE]' : ''
                  }`}
                >
                  <span>Ping</span>
                  {sortMode === 'ping' ? renderSortIndicator('ping', 'asc') : sortMode === 'fastest' ? renderSortIndicator('fastest', 'asc') : null}
                </button>
              </th>
              <th className="py-3 px-3 text-right font-medium">
                <button
                  type="button"
                  onClick={() => onChangeSort('speed')}
                  className={`inline-flex items-center gap-1 hover:text-white transition-colors cursor-pointer ${
                    sortMode === 'speed' ? 'text-[#E4E7EE]' : ''
                  }`}
                >
                  <span>Speed</span>
                  {renderSortIndicator('speed', 'desc')}
                </button>
              </th>
              <th className="py-3 px-3 text-right font-medium">Protocol</th>
              <th className="py-3 px-3 text-right font-medium hidden lg:table-cell">
                <button
                  type="button"
                  onClick={() => onChangeSort('uptime')}
                  className={`inline-flex items-center gap-1 hover:text-white transition-colors cursor-pointer ${
                    sortMode === 'uptime' ? 'text-[#E4E7EE]' : ''
                  }`}
                >
                  <span>Uptime</span>
                  {renderSortIndicator('uptime', 'desc')}
                </button>
              </th>
              <th className="py-3 px-3 text-right font-medium hidden xl:table-cell">
                <button
                  type="button"
                  onClick={() => onChangeSort('sessions')}
                  className={`inline-flex items-center gap-1 hover:text-white transition-colors cursor-pointer ${
                    sortMode === 'sessions' ? 'text-[#E4E7EE]' : ''
                  }`}
                >
                  <span>Sessions</span>
                  {renderSortIndicator('sessions', 'desc')}
                </button>
              </th>
              <th className="py-3 pl-3 pr-4 text-right font-medium w-[150px]">Action</th>
            </tr>
          </thead>

          <tbody className="divide-y divide-white/[0.05]">
            {servers.map((server) => {
              const isFav = favorites.has(server.id);
              const isActive = activeServerId === server.id;
              const isSelected = selectedServerId === server.id;
              const quality = getPingQuality(server.effectivePingMs, server.pingStatus);

              return (
                <tr
                  key={server.id}
                  onClick={() => onInspect(server)}
                  className={`group transition-colors duration-100 cursor-pointer ${
                    isActive
                      ? 'bg-[#60CDFF]/[0.07] hover:bg-[#60CDFF]/[0.1]'
                      : isSelected
                        ? 'bg-white/[0.06]'
                        : 'hover:bg-white/[0.035]'
                  }`}
                >
                  <td className="py-3 pl-4 pr-2">
                    <div className="flex items-center gap-3 min-w-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleFavorite(server.id);
                        }}
                        aria-label={isFav ? `Remove ${server.countryLong} from favorites` : `Save ${server.countryLong} to favorites`}
                        className={`rounded p-1 transition-colors shrink-0 cursor-pointer ${
                          isFav
                            ? 'text-[#F2B84B]'
                            : 'text-[#6D7380] hover:text-[#CBD0DA] opacity-70 group-hover:opacity-100'
                        }`}
                      >
                        <Star className={`w-3.5 h-3.5 ${isFav ? 'fill-current' : ''}`} />
                      </button>

                      <span className="text-lg leading-none select-none shrink-0" aria-hidden="true">
                        {countryCodeToFlag(server.countryShort) || '🌐'}
                      </span>

                      <div className="min-w-0">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-[13.5px] font-medium text-[#F2F4F7] truncate">
                            {server.countryLong}
                          </span>
                          {isActive && (
                            <span className="text-[11.5px] font-medium text-[#60CDFF] whitespace-nowrap shrink-0">
                              Active
                            </span>
                          )}
                        </div>
                        <div className="text-[12px] text-[#8D93A0] font-mono truncate">
                          {server.hostName} · {server.ip}
                        </div>
                      </div>
                    </div>
                  </td>

                  <td className="py-3 px-3 text-right whitespace-nowrap">
                    <div className="inline-flex items-center justify-end gap-2.5">
                      <div className="text-right">
                        <div className={`font-mono text-[13px] font-medium tabular-nums ${quality.textClass}`}>
                          {server.effectivePingMs !== null ? `${server.effectivePingMs} ms` : 'Timeout'}
                        </div>
                        <div className="text-[11px] text-[#858B98]">
                          {quality.label} · {getPingSourceLabel(server)}
                        </div>
                      </div>
                      <SignalBars bars={quality.bars} barClass={quality.barClass} />
                    </div>
                  </td>

                  <td className="py-3 px-3 text-right font-mono text-[13px] tabular-nums text-[#E2E5EC] whitespace-nowrap">
                    {formatSpeed(server.speedMbps)}
                  </td>

                  <td className="py-3 px-3 text-right whitespace-nowrap">
                    <span className="font-mono text-[12.5px] tabular-nums uppercase text-[#C4C9D4]">
                      {server.protocol}
                    </span>
                    <span className="font-mono text-[12px] tabular-nums text-[#7F8592]">
                      /{server.port}
                    </span>
                  </td>

                  <td className="py-3 px-3 text-right font-mono text-[12.5px] tabular-nums text-[#AEB4C0] whitespace-nowrap hidden lg:table-cell">
                    {formatUptime(server.uptimeMs)}
                  </td>

                  <td className="py-3 px-3 text-right font-mono text-[12.5px] tabular-nums text-[#AEB4C0] whitespace-nowrap hidden xl:table-cell">
                    {server.numVpnSessions}
                  </td>

                  <td className="py-3 pl-3 pr-4 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onConnect(server);
                      }}
                      className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[12.5px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#60CDFF]/60 ${
                        isActive
                          ? 'bg-[#60CDFF]/18 text-[#7AD6FF] hover:bg-[#60CDFF]/26'
                          : 'bg-white/[0.08] text-[#F5F6F8] hover:bg-[#60CDFF] hover:text-[#041D2A]'
                      }`}
                    >
                      <Power className="w-3.5 h-3.5" />
                      <span>{isActive ? 'Reconnect' : 'Connect'}</span>
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Mobile Compact Rows */}
      <div className="divide-y divide-white/[0.06] md:hidden">
        {servers.map((server) => {
          const isFav = favorites.has(server.id);
          const isActive = activeServerId === server.id;
          const quality = getPingQuality(server.effectivePingMs, server.pingStatus);

          return (
            <div
              key={server.id}
              onClick={() => onInspect(server)}
              className={`flex items-center justify-between gap-3 px-4 py-3.5 transition-colors cursor-pointer ${
                isActive ? 'bg-[#60CDFF]/[0.07]' : 'active:bg-white/[0.04]'
              }`}
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-base leading-none shrink-0" aria-hidden="true">
                    {countryCodeToFlag(server.countryShort) || '🌐'}
                  </span>
                  <span className="text-[14px] font-medium text-[#F5F6F8] truncate">
                    {server.countryLong}
                  </span>
                  {isFav && <Star className="w-3.5 h-3.5 text-[#F2B84B] fill-current shrink-0" />}
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px] text-[#9DA2AE]">
                  <span className={`font-mono tabular-nums font-medium ${quality.textClass}`}>
                    {server.effectivePingMs !== null ? `${server.effectivePingMs} ms` : 'Timeout'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">{formatSpeed(server.speedMbps)}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono uppercase">{server.protocol}/{server.port}</span>
                </div>
              </div>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onConnect(server);
                }}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-[12.5px] font-semibold shrink-0 cursor-pointer ${
                  isActive
                    ? 'bg-[#60CDFF]/20 text-[#7ED7FF]'
                    : 'bg-[#60CDFF] text-[#041D2A]'
                }`}
              >
                <Power className="w-3.5 h-3.5" />
                <span>{isActive ? 'Again' : 'Connect'}</span>
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
