import type { PingStatus, VpnServerSummary } from '../types/vpn';

export interface PingQuality {
  label: string;
  textClass: string;
  barClass: string;
  bars: number; // 1..4
}

export function getPingQuality(pingMs: number | null, status: PingStatus): PingQuality {
  if (status === 'timeout' || pingMs === null) {
    return {
      label: status === 'pending' ? 'Probing' : 'Timeout',
      textClass: 'text-[#8E94A0]',
      barClass: 'bg-white/20',
      bars: 0,
    };
  }
  if (pingMs < 70) {
    return {
      label: 'Fast',
      textClass: 'text-[#6CCB5F]',
      barClass: 'bg-[#6CCB5F]',
      bars: 4,
    };
  }
  if (pingMs < 140) {
    return {
      label: 'Good',
      textClass: 'text-[#9AD96B]',
      barClass: 'bg-[#9AD96B]',
      bars: 3,
    };
  }
  if (pingMs < 240) {
    return {
      label: 'Fair',
      textClass: 'text-[#F2B84B]',
      barClass: 'bg-[#F2B84B]',
      bars: 2,
    };
  }
  return {
    label: 'Slow',
    textClass: 'text-[#FF99A4]',
    barClass: 'bg-[#FF99A4]',
    bars: 1,
  };
}

export function formatUptime(uptimeMs: number): string {
  if (!uptimeMs || uptimeMs <= 0) return '—';
  const totalMinutes = Math.floor(uptimeMs / 60_000);
  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  const mins = totalMinutes % 60;
  if (days >= 1) return `${days}d ${hours}h`;
  if (hours >= 1) return `${hours}h ${mins}m`;
  return `${mins}m`;
}

export function formatTraffic(bytes: number): string {
  if (!bytes || bytes <= 0) return '—';
  const tb = bytes / 1e12;
  if (tb >= 1) return `${tb.toFixed(1)} TB`;
  const gb = bytes / 1e9;
  if (gb >= 1) return `${gb.toFixed(0)} GB`;
  const mb = bytes / 1e6;
  return `${mb.toFixed(0)} MB`;
}

export function formatSpeed(mbps: number): string {
  if (!mbps || mbps <= 0) return '—';
  if (mbps >= 1000) return `${(mbps / 1000).toFixed(2)} Gbps`;
  if (mbps >= 100) return `${Math.round(mbps)} Mbps`;
  return `${mbps.toFixed(1)} Mbps`;
}

export function formatRelativeTime(iso: string | null): string {
  if (!iso) return 'Not yet synced';
  const deltaSec = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (deltaSec < 10) return 'Just now';
  if (deltaSec < 60) return `${deltaSec}s ago`;
  const mins = Math.floor(deltaSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  return `${hrs}h ago`;
}

export function formatDuration(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  if (h > 0) {
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function countryCodeToFlag(iso2: string): string {
  const clean = (iso2 || '').trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(clean)) return '';
  const codePoints = [...clean].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65);
  return String.fromCodePoint(...codePoints);
}

export function getPingSourceLabel(server: VpnServerSummary): string {
  switch (server.measureMethod) {
    case 'tcp-ovpn':
      return 'Live TCP';
    case 'tcp-443':
      return 'Live RTT';
    case 'reported':
      return 'Relay est.';
    case 'timeout':
      return 'No reply';
    default:
      return 'Queued';
  }
}

export function shortenCountryName(rawName: string, iso2?: string): string {
  const iso = (iso2 || '').trim().toUpperCase();
  const byIso: Record<string, string> = {
    RU: 'Russia',
    IR: 'Iran',
    KR: 'South Korea',
    KP: 'North Korea',
    US: 'United States',
    GB: 'United Kingdom',
    TW: 'Taiwan',
    VN: 'Vietnam',
    MD: 'Moldova',
    CZ: 'Czechia',
    SY: 'Syria',
    VE: 'Venezuela',
    BO: 'Bolivia',
    TZ: 'Tanzania',
    LA: 'Laos',
    MK: 'North Macedonia',
    BN: 'Brunei',
    TR: 'Turkey',
    HK: 'Hong Kong',
    MO: 'Macau',
    PS: 'Palestine',
    CD: 'DR Congo',
    CG: 'Congo',
    CI: 'Ivory Coast',
    AE: 'UAE',
    BA: 'Bosnia',
  };
  if (iso && byIso[iso]) return byIso[iso];

  let cleaned = (rawName || '').trim();
  // Strip parenthetical long titles like "Iran (Islamic Republic of Iran)"
  cleaned = cleaned.replace(/\s*\([^)]*\)\s*/g, ' ').trim();
  // Strip trailing ", Republic of" / ", Islamic Republic of" / ", Province of China" etc.
  cleaned = cleaned.replace(/,\s*(Islamic\s+|Democratic\s+|Bolivarian\s+|Plurinational\s+|United\s+|Federal\s+|Arab\s+)*(Republic|Kingdom|Federation|State|Province|Territory).*$/i, '').trim();
  cleaned = cleaned.replace(/\s+Federation$/i, '').trim();
  cleaned = cleaned.replace(/^Viet\s+Nam$/i, 'Vietnam');
  cleaned = cleaned.replace(/^Russian\s+Federation$/i, 'Russia');
  cleaned = cleaned.replace(/^Korea\s+Republic\s+of$/i, 'South Korea');
  return cleaned || rawName || 'Unknown';
}

export function triggerFileDownload(url: string, fallbackName?: string): void {
  const anchor = document.createElement('a');
  anchor.href = url;
  if (fallbackName) anchor.download = fallbackName;
  anchor.rel = 'noopener noreferrer';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
}
