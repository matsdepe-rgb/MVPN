import { useState } from 'react';
import { Power, Download, Terminal, SlidersHorizontal } from 'lucide-react';
import type { ConnectActionMode, ScanStatus, VpnServerSummary } from '../types/vpn';
import {
  countryCodeToFlag,
  formatDuration,
  formatSpeed,
  getPingQuality,
  getPingSourceLabel,
} from '../utils/format';

interface QuickConnectBannerProps {
  fastestServer: VpnServerSummary | null;
  activeServer: VpnServerSummary | null;
  connectedSeconds: number;
  scan: ScanStatus;
  connectAction: ConnectActionMode;
  onConnect: (server: VpnServerSummary) => void;
  onDisconnect: () => void;
  onInspect: (server: VpnServerSummary) => void;
  onDownloadOvpn: (server: VpnServerSummary) => void;
  onDownloadCmd: (server: VpnServerSummary) => void;
}

const BACKDROP_URL = '/src/assets/images/fluent_dark_backdrop_1797878212455.jpg';

export function QuickConnectBanner({
  fastestServer,
  activeServer,
  connectedSeconds,
  scan,
  connectAction,
  onConnect,
  onDisconnect,
  onInspect,
  onDownloadOvpn,
  onDownloadCmd,
}: QuickConnectBannerProps) {
  const [imgFailed, setImgFailed] = useState(false);

  const featured = activeServer ?? fastestServer;
  const isActive = Boolean(activeServer);
  const isProbing = scan.state === 'fetching' || scan.state === 'probing';
  const progressPct =
    scan.totalServers > 0
      ? Math.min(100, Math.round((scan.probedCount / scan.totalServers) * 100))
      : scan.state === 'fetching'
        ? 14
        : 0;

  const quality = featured
    ? getPingQuality(featured.effectivePingMs, featured.pingStatus)
    : null;

  const actionCaption =
    connectAction === 'win-cmd'
      ? 'Win11 Launcher'
      : connectAction === 'protocol-uri'
        ? 'Protocol URI'
        : 'OpenVPN Profile';

  return (
    <section
      aria-label="Quick Connect"
      className="relative overflow-hidden rounded-xl border border-white/[0.09] bg-[#212328]"
    >
      {!imgFailed && (
        <img
          src={BACKDROP_URL}
          alt=""
          aria-hidden="true"
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="pointer-events-none absolute inset-0 h-full w-full object-cover object-right opacity-80"
        />
      )}

      {/* Measured contrast scrim ensuring strong WCAG legibility across all widths */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#1D1F24] via-[#1D1F24]/92 to-[#1D1F24]/35"
      />

      <div className="relative z-10 flex flex-col gap-5 p-5 sm:p-6 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[12.5px] text-[#AEB4C0]">
            <span>{isActive ? 'Active OpenVPN profile' : 'Fastest relay ready'}</span>
            <span aria-hidden="true">·</span>
            <span>{actionCaption}</span>
            {isActive && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums text-[#6CCB5F]">
                  {formatDuration(connectedSeconds)}
                </span>
              </>
            )}
          </div>

          {featured ? (
            <>
              <div className="mt-2 flex items-center gap-3 min-w-0">
                <span
                  className="text-2xl leading-none select-none shrink-0"
                  aria-hidden="true"
                >
                  {countryCodeToFlag(featured.countryShort) || '🌐'}
                </span>
                <h2 className="text-[22px] sm:text-[26px] font-semibold tracking-tight text-white truncate">
                  {featured.countryLong}
                </h2>
              </div>

              <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-[#C1C6D0]">
                <span className="font-mono tabular-nums text-[#F5F6F8]">
                  {featured.effectivePingMs !== null ? `${featured.effectivePingMs} ms` : '—'}
                </span>
                {quality && (
                  <span className={`font-medium ${quality.textClass}`}>
                    {quality.label} ({getPingSourceLabel(featured)})
                  </span>
                )}
                <span aria-hidden="true" className="text-white/25">·</span>
                <span className="font-mono tabular-nums">{formatSpeed(featured.speedMbps)}</span>
                <span aria-hidden="true" className="text-white/25">·</span>
                <span className="font-mono tabular-nums uppercase">
                  {featured.protocol} {featured.port}
                </span>
                <span aria-hidden="true" className="text-white/25">·</span>
                <span className="font-mono text-[12.5px] text-[#AEB4C0] truncate max-w-[200px]">
                  {featured.ip}
                </span>
              </div>
            </>
          ) : (
            <div className="mt-2.5">
              <h2 className="text-[22px] font-semibold tracking-tight text-white">
                {scan.state === 'error'
                  ? 'Waiting for VPN Gate connection'
                  : 'Scanning VPN Gate relays...'}
              </h2>
              <p className="mt-1 text-[13px] text-[#AEB4C0]">
                {scan.state === 'error'
                  ? scan.errorMessage || 'Retry syncing to fetch OpenVPN configurations.'
                  : 'Fetching live OpenVPN configs in the background and measuring TCP latency.'}
              </p>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {featured && (
            <>
              <button
                type="button"
                onClick={() => onDownloadOvpn(featured)}
                className="inline-flex items-center gap-2 rounded-lg border border-white/[0.12] bg-[#2C2F36]/85 px-3.5 py-2.5 text-[13px] font-medium text-[#EEF0F4] hover:bg-[#353942] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#60CDFF]/60"
              >
                <Download className="w-4 h-4 text-[#B9BFCB]" />
                <span>.ovpn</span>
              </button>

              <button
                type="button"
                onClick={() => onDownloadCmd(featured)}
                className="inline-flex items-center gap-2 rounded-lg border border-white/[0.12] bg-[#2C2F36]/85 px-3.5 py-2.5 text-[13px] font-medium text-[#EEF0F4] hover:bg-[#353942] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#60CDFF]/60"
              >
                <Terminal className="w-4 h-4 text-[#B9BFCB]" />
                <span>Win11 .cmd</span>
              </button>

              <button
                type="button"
                onClick={() => onInspect(featured)}
                aria-label={`Inspect ${featured.countryLong} details`}
                className="inline-flex items-center justify-center rounded-lg border border-white/[0.12] bg-[#2C2F36]/85 p-2.5 text-[#C7CCD6] hover:bg-[#353942] hover:text-white transition-colors shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#60CDFF]/60"
              >
                <SlidersHorizontal className="w-4 h-4" />
              </button>
            </>
          )}

          {isActive ? (
            <button
              type="button"
              onClick={onDisconnect}
              className="inline-flex items-center gap-2 rounded-lg bg-[#353840] border border-white/[0.16] px-5 py-2.5 text-[13.5px] font-semibold text-white hover:bg-[#41454F] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#60CDFF]/70"
            >
              <Power className="w-4 h-4 text-[#FF99A4]" />
              <span>Disconnect</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={!featured}
              onClick={() => featured && onConnect(featured)}
              className="inline-flex items-center gap-2 rounded-lg bg-[#60CDFF] px-5 py-2.5 text-[13.5px] font-semibold text-[#041D2A] hover:bg-[#7ED7FF] disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
            >
              <Power className="w-4 h-4" />
              <span>Connect</span>
            </button>
          )}
        </div>
      </div>

      {/* Subtle real progress bar only while background fetch/ping sweep runs */}
      {isProbing && (
        <div className="relative z-10 h-[3px] w-full bg-white/[0.06]" role="progressbar" aria-valuenow={progressPct} aria-valuemin={0} aria-valuemax={100}>
          <div
            className="h-full bg-[#60CDFF] transition-all duration-300 ease-out"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      )}
    </section>
  );
}
