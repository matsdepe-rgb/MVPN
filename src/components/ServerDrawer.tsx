import { useEffect, useState } from 'react';
import { X, Power, Download, Copy, Check, RefreshCw, ShieldCheck } from 'lucide-react';
import type { VpnServerDetails, VpnServerSummary } from '../types/vpn';
import { formatSpeed, formatTraffic, formatUptime, getPingSourceLabel, shortenCountryName } from '../utils/format';
import { CountryFlag } from './CountryFlag';

interface ServerDrawerProps {
  server: VpnServerSummary | null;
  isActive: boolean;
  onClose: () => void;
  onConnect: (server: VpnServerSummary) => void;
  onDisconnect: () => void;
  onDownloadOvpn: (server: VpnServerSummary) => void;
  onSinglePing: (server: VpnServerSummary) => Promise<void>;
  onCopyText: (text: string, label: string) => void;
  resolveStaticDetails?: (server: VpnServerSummary) => Promise<VpnServerDetails | null>;
}

export function ServerDrawer({
  server,
  isActive,
  onClose,
  onConnect,
  onDisconnect,
  onDownloadOvpn,
  onSinglePing,
  onCopyText,
  resolveStaticDetails,
}: ServerDrawerProps) {
  const [details, setDetails] = useState<VpnServerDetails | null>(null);
  const [loading, setLoading] = useState(false);
  const [pinging, setPinging] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!server) {
      setDetails(null);
      return;
    }
    let cancelled = false;
    setLoading(true);

    const loadDetails = async () => {
      if (resolveStaticDetails) {
        return await resolveStaticDetails(server);
      }
      const res = await fetch(`/api/servers/${encodeURIComponent(server.id)}/details`);
      return res.ok ? ((await res.json()) as VpnServerDetails) : null;
    };

    loadDetails()
      .then((data) => {
        if (!cancelled) setDetails(data);
      })
      .catch(() => {
        if (!cancelled) setDetails(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [server?.id, resolveStaticDetails]);

  useEffect(() => {
    if (!server) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [server, onClose]);

  if (!server) return null;

  const handlePing = async () => {
    setPinging(true);
    try {
      await onSinglePing(server);
    } finally {
      setPinging(false);
    }
  };

  const handleCopyConfig = () => {
    if (!details) return;
    onCopyText(details.sanitizedConfig, 'Copied sanitized .ovpn config');
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label={`${server.countryLong} details`}
    >
      <div
        className="fixed inset-0 bg-[#002830]/65 backdrop-blur-xs"
        onClick={onClose}
        aria-hidden="true"
      />

      <div className="relative z-10 flex h-full w-full max-w-[420px] flex-col border-l border-[#59A5B4]/40 bg-[#004451] text-white shadow-2xl">
        <div className="flex items-center justify-between gap-3 border-b border-[#4B98A6]/45 px-5 py-4">
          <div className="flex items-center gap-3 min-w-0">
            <CountryFlag code={server.countryShort} countryName={shortenCountryName(server.countryLong, server.countryShort)} size="header" className="!w-[56px] !h-[36px] !rounded-md" />
            <div className="min-w-0">
              <h2 className="text-[18px] font-semibold leading-tight truncate">{shortenCountryName(server.countryLong, server.countryShort)}</h2>
              <p className="text-[13px] font-light text-white/80 tabular-nums truncate">
                {server.ip}:{server.port} · {server.protocol.toUpperCase()}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close details"
            className="rounded-lg p-2 text-white/75 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto teal-scroll px-5 py-5 space-y-5">
          <div className="flex gap-2.5">
            <button
              type="button"
              onClick={() => (isActive ? onDisconnect() : onConnect(server))}
              className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-white px-4 py-2.5 text-[14px] font-semibold text-[#004451] hover:bg-[#E7F7FA] transition-colors cursor-pointer"
            >
              <Power className="w-4 h-4" />
              <span>{isActive ? 'Disconnect' : 'Connect'}</span>
            </button>
            <button
              type="button"
              onClick={handlePing}
              disabled={pinging}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#3B818F] px-3.5 py-2.5 text-[13px] font-medium text-white hover:bg-[#4995A4] disabled:opacity-60 transition-colors cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${pinging ? 'animate-spin' : ''}`} />
              <span>Ping</span>
            </button>
            <button
              type="button"
              onClick={() => onDownloadOvpn(server)}
              title="Download sanitized .ovpn profile"
              aria-label="Download sanitized .ovpn profile"
              className="inline-flex items-center justify-center rounded-xl bg-[#3B818F] px-3.5 py-2.5 text-white hover:bg-[#4995A4] transition-colors cursor-pointer"
            >
              <Download className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-2 gap-4 rounded-xl bg-[#003944]/70 p-4">
            <div>
              <p className="text-[12px] text-white/65">Speed</p>
              <p className="mt-0.5 text-[19px] font-light tabular-nums">
                {formatSpeed(server.speedMbps)}
              </p>
            </div>
            <div>
              <p className="text-[12px] text-white/65">Ping ({getPingSourceLabel(server)})</p>
              <p className="mt-0.5 text-[19px] font-light tabular-nums">
                {server.effectivePingMs !== null ? `${server.effectivePingMs} ms` : 'Timeout'}
              </p>
            </div>
            <div>
              <p className="text-[12px] text-white/65">Uptime</p>
              <p className="mt-0.5 text-[14px] tabular-nums">{formatUptime(server.uptimeMs)}</p>
            </div>
            <div>
              <p className="text-[12px] text-white/65">Active Sessions</p>
              <p className="mt-0.5 text-[14px] tabular-nums">{server.numVpnSessions}</p>
            </div>
          </div>

          <dl className="space-y-2 text-[13px] border-t border-white/15 pt-4">
            <div className="flex justify-between gap-4">
              <dt className="text-white/65">Hostname</dt>
              <dd className="font-mono text-[12px] truncate">{server.hostName}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-white/65">Operator</dt>
              <dd className="text-right truncate max-w-[230px]">{server.operator || 'Volunteer'}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-white/65">Cipher / Auth</dt>
              <dd className="font-mono text-[12px]">
                {details ? `${details.cipher} · ${details.auth}` : 'Loading...'}
              </dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-white/65">Traffic</dt>
              <dd className="font-mono text-[12px] tabular-nums">{formatTraffic(server.totalTrafficBytes)}</dd>
            </div>
          </dl>

          <div className="flex items-start gap-2.5 text-[12.5px] text-[#D2F0F4]">
            <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-[#85E8B3]" />
            <p className="leading-relaxed">
              Uses direct IP <span className="font-mono">{server.ip}</span>, native full-tunnel IPv4 routing with <span className="font-mono">mssfix 1360</span>, IPv6 leak blocking, legacy VPN Gate cipher support, and keeps relay DNS with <span className="font-mono">1.1.1.1</span> / <span className="font-mono">8.8.8.8</span> fallback.
            </p>
          </div>

          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-[12.5px] font-medium text-white/85">OpenVPN Profile Preview</span>
              {details && (
                <button
                  type="button"
                  onClick={handleCopyConfig}
                  className="inline-flex items-center gap-1 text-[12px] text-[#9BE5F2] hover:text-white cursor-pointer"
                >
                  {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copied ? 'Copied' : 'Copy'}</span>
                </button>
              )}
            </div>
            <pre className="max-h-48 overflow-auto teal-scroll rounded-xl bg-[#00323C] p-3 font-mono text-[11px] text-[#C8E6EC] whitespace-pre-wrap break-all">
              {loading
                ? 'Loading config...'
                : details
                  ? details.sanitizedConfig.slice(0, 1400) + (details.sanitizedConfig.length > 1400 ? '\n# ...' : '')
                  : 'Unable to load preview.'}
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
}
