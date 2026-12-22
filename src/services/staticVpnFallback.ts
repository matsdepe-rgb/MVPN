import type { ProtocolType, ScanStatus, VpnServerDetails, VpnServerSummary } from '../types/vpn';

const BACKUP_POOL_BASE_URL = 'https://cdn.jsdelivr.net/gh/GeorgeXie2333/vpngate-list-mirror@latest/';
const BACKUP_POOL_URL = `${BACKUP_POOL_BASE_URL}pool/servers.json`;
const BACKUP_CSV_URL = `${BACKUP_POOL_BASE_URL}data/vpngate.csv`;
const BACKUP_CONFIG_PATH_RE = /^pool\/configs\/[a-f0-9]{64}\.json$/;

const BLOCKED_OVPN_DIRECTIVES = new Set([
  'up',
  'down',
  'route-up',
  'route-pre-down',
  'ipchange',
  'client-connect',
  'client-disconnect',
  'plugin',
  'script-security',
  'tls-verify',
  'auth-user-pass-verify',
  'learn-address',
  'setenv',
  'setenv-safe',
  'management',
  'management-client',
  'log',
  'log-append',
  'writepid',
  'daemon',
  'chroot',
  'user',
  'group',
  'cd',
  'config',
  'askpass',
  'tmp-dir',
]);

interface BackupPoolServer {
  hostname?: string;
  ip?: string;
  country_name?: string;
  country_code?: string;
  score?: number;
  ping_ms?: number;
  speed_bps?: number;
  num_vpn_sessions?: number;
  config?: { path?: string };
  probe_targets?: Array<{ ip?: string; port?: number }>;
  vpn_probe?: {
    status?: string;
    protocol?: string;
    connect_ms?: number;
    https_ms?: number;
    last_success_at?: string;
  };
}

export interface StaticServerEntry {
  summary: VpnServerSummary;
  backupConfigPath?: string;
  rawConfig?: string;
  details?: VpnServerDetails;
}

function isPublicIpv4(ip: string): boolean {
  const parts = ip.trim().split('.');
  if (parts.length !== 4) return false;
  const nums: number[] = [];
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return false;
    const n = Number(part);
    if (n < 0 || n > 255) return false;
    nums.push(n);
  }
  const [a, b] = nums;
  if (a === 0 || a === 10 || a === 127) return false;
  if (a === 100 && b >= 64 && b <= 127) return false;
  if (a === 169 && b === 254) return false;
  if (a === 172 && b >= 16 && b <= 31) return false;
  if (a === 192 && b === 168) return false;
  if (a === 192 && b === 0 && (nums[2] === 0 || nums[2] === 2)) return false;
  if (a === 198 && (b === 18 || b === 19)) return false;
  if (a === 198 && b === 51 && nums[2] === 100) return false;
  if (a === 203 && b === 0 && nums[2] === 113) return false;
  if (a >= 224) return false;
  return true;
}

function sanitizeDisplayText(value: string, maxLen = 120): string {
  return value.replace(/[\r\n\t\x00-\x1f\x7f]+/g, ' ').trim().slice(0, maxLen);
}

function sanitizeFileSegment(value: string, fallback = 'server'): string {
  const cleaned = value.toLowerCase().replace(/[^a-z0-9._-]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');
  return (cleaned || fallback).slice(0, 48);
}

function decodeBase64Utf8(b64: string): string {
  const binary = atob(b64.replace(/\s+/g, ''));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
}

function parseCsvLine(line: string): string[] {
  const fields: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') {
        current += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        current += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      fields.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  fields.push(current);
  return fields;
}

export function sanitizeOvpnProfile(
  rawConfig: string,
  server: VpnServerSummary
): {
  protocol: ProtocolType;
  port: number;
  cipher: string;
  auth: string;
  devType: string;
  sanitizedConfig: string;
  removedDirectivesCount: number;
} {
  let protocol: ProtocolType = server.protocol || 'tcp';
  let port = server.port || 443;
  let cipher = 'AES-128-CBC';
  let auth = 'SHA1';
  let devType = 'tun';
  let removedDirectivesCount = 0;

  const lines = rawConfig.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  const safeLines: string[] = [];
  let inBlock = false;
  let blockTag = '';

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();

    if (trimmed.startsWith('<') && trimmed.endsWith('>') && !trimmed.startsWith('</')) {
      const tag = trimmed.slice(1, -1).toLowerCase();
      if (tag === 'ca' || tag === 'cert' || tag === 'key' || tag === 'tls-auth' || tag === 'tls-crypt') {
        inBlock = true;
        blockTag = tag;
        safeLines.push(rawLine);
      } else {
        removedDirectivesCount++;
        inBlock = true;
        blockTag = `drop:${tag}`;
      }
      continue;
    }

    if (trimmed.startsWith('</') && trimmed.endsWith('>')) {
      const endTag = trimmed.slice(2, -1).toLowerCase();
      if (inBlock && blockTag === endTag) {
        safeLines.push(rawLine);
      }
      inBlock = false;
      blockTag = '';
      continue;
    }

    if (inBlock) {
      if (!blockTag.startsWith('drop:')) {
        safeLines.push(rawLine);
      }
      continue;
    }

    if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith(';')) {
      safeLines.push(rawLine);
      continue;
    }

    const parts = trimmed.split(/\s+/);
    const directive = parts[0].toLowerCase();

    if (BLOCKED_OVPN_DIRECTIVES.has(directive)) {
      removedDirectivesCount++;
      safeLines.push(`# [Removed for safety: ${directive}]`);
      continue;
    }

    if (directive === 'proto' && parts[1]) {
      protocol = parts[1].toLowerCase().startsWith('udp') ? 'udp' : 'tcp';
    } else if (directive === 'remote' && parts[1]) {
      const parsedPort = Number(parts[2]);
      if (Number.isInteger(parsedPort) && parsedPort >= 1 && parsedPort <= 65535) {
        port = parsedPort;
      }
      const protoSuffix =
        parts[3] && /^(tcp|tcp-client|udp|tcp4|udp4|tcp6|udp6)$/i.test(parts[3])
          ? ` ${parts[3].toLowerCase()}`
          : '';
      safeLines.push(`remote ${server.ip} ${port}${protoSuffix}`);
      continue;
    } else if (
      directive === 'block-outside-dns' ||
      directive === 'register-dns' ||
      directive === 'route-method' ||
      directive === 'resolv-retry' ||
      directive === 'mssfix' ||
      directive === 'tun-mtu' ||
      directive === 'data-ciphers' ||
      directive === 'data-ciphers-fallback' ||
      directive === 'tls-cipher' ||
      directive === 'tls-cert-profile' ||
      directive === 'compat-mode' ||
      directive === 'connect-timeout' ||
      directive === 'connect-retry' ||
      directive === 'ping' ||
      directive === 'ping-restart' ||
      directive === 'ping-timer-rem' ||
      directive === 'persist-key'
    ) {
      continue;
    } else if (directive === 'cipher' && parts[1]) {
      cipher = sanitizeDisplayText(parts[1], 32);
    } else if (directive === 'auth' && parts[1]) {
      auth = sanitizeDisplayText(parts[1], 32);
    } else if (directive === 'dev' && parts[1]) {
      devType = sanitizeDisplayText(parts[1], 16);
    }

    safeLines.push(rawLine);
  }

  const baseConfig = safeLines.join('\r\n');
  const hasRedirectGateway = /^redirect-gateway\b/im.test(baseConfig);
  const fullConfig = [
    `# MVPN Profile — ${sanitizeDisplayText(server.countryLong, 48)} (${sanitizeDisplayText(server.hostName, 48)})`,
    `# Direct IP Endpoint: ${server.ip}:${port} (${protocol.toUpperCase()})`,
    '',
    baseConfig,
    '',
    ...(hasRedirectGateway ? [] : ['redirect-gateway def1 bypass-dhcp']),
    'route-delay 2',
    'resolv-retry 10',
    'connect-timeout 12',
    'connect-retry 2 5',
    'ping 15',
    'ping-restart 60',
    'ping-timer-rem',
    'tun-mtu 1500',
    'mssfix 1360',
    'ignore-unknown-option block-ipv6 data-ciphers data-ciphers-fallback tls-cipher tls-cert-profile compat-mode',
    'block-ipv6',
    'pull-filter ignore "block-outside-dns"',
    'dhcp-option DNS 1.1.1.1',
    'dhcp-option DNS 8.8.8.8',
    'compat-mode 2.4.0',
    'data-ciphers AES-128-CBC:AES-256-GCM:AES-128-GCM:CHACHA20-POLY1305:AES-256-CBC',
    'data-ciphers-fallback AES-128-CBC',
    'tls-cipher DEFAULT:@SECLEVEL=0',
    'tls-cert-profile insecure',
  ].join('\r\n') + '\r\n';

  return {
    protocol,
    port,
    cipher,
    auth,
    devType,
    sanitizedConfig: fullConfig,
    removedDirectivesCount,
  };
}

export async function fetchStaticRelayPool(): Promise<{
  entries: Map<string, StaticServerEntry>;
  servers: VpnServerSummary[];
  scan: ScanStatus;
}> {
  const entries = new Map<string, StaticServerEntry>();
  const servers: VpnServerSummary[] = [];
  const seenEndpoints = new Set<string>();
  const fetchedAt = new Date().toISOString();

  // 1. Fetch verified HTTPS/TCP backup pool first (direct CORS support via jsDelivr)
  try {
    const res = await fetch(BACKUP_POOL_URL, { cache: 'no-store' });
    if (res.ok) {
      const json = (await res.json()) as { servers?: BackupPoolServer[] };
      const candidates = (json.servers || [])
        .filter((s) => {
          if (!s || !s.ip || !isPublicIpv4(s.ip)) return false;
          if (!s.vpn_probe || s.vpn_probe.status !== 'verified' || s.vpn_probe.protocol !== 'tcp') return false;
          if (!s.config?.path || !BACKUP_CONFIG_PATH_RE.test(s.config.path)) return false;
          const port = Number(s.probe_targets?.[0]?.port || 443);
          return Number.isInteger(port) && port >= 1 && port <= 65535;
        })
        .sort((a, b) => {
          const aTime = Date.parse(a.vpn_probe?.last_success_at || '') || 0;
          const bTime = Date.parse(b.vpn_probe?.last_success_at || '') || 0;
          if (bTime !== aTime) return bTime - aTime;
          return (a.vpn_probe?.https_ms ?? 99999) - (b.vpn_probe?.https_ms ?? 99999);
        })
        .slice(0, 60);

      for (const s of candidates) {
        const ip = String(s.ip).trim();
        const port = Number(s.probe_targets?.[0]?.port || 443);
        const key = `${ip}:${port}:tcp`;
        if (seenEndpoints.has(key)) continue;
        seenEndpoints.add(key);

        const ping =
          typeof s.vpn_probe?.connect_ms === 'number' && s.vpn_probe.connect_ms > 0
            ? Math.round(s.vpn_probe.connect_ms)
            : typeof s.ping_ms === 'number' && s.ping_ms > 0 && s.ping_ms < 10_000
              ? Math.round(s.ping_ms)
              : null;
        const speedBps = Math.max(0, Number(s.speed_bps) || 0);
        const speedMbps = Math.round((speedBps / 1_000_000) * 10) / 10;
        const countryLong = sanitizeDisplayText(s.country_name || 'Unknown', 64);
        const countryShort =
          String(s.country_code || 'XX').replace(/[^a-zA-Z]/g, '').toUpperCase().slice(0, 2) || 'XX';
        const hostName = sanitizeDisplayText(s.hostname || ip, 64);
        const id = `b-${sanitizeFileSegment(ip)}-${port}-tcp`;

        const summary: VpnServerSummary = {
          id,
          hostName,
          ip,
          countryLong,
          countryShort,
          score: Math.max(0, Number(s.score) || 0),
          reportedPingMs: ping,
          measuredPingMs: ping,
          effectivePingMs: ping,
          pingStatus: ping !== null ? 'live' : 'reported',
          measureMethod: ping !== null ? 'tcp-ovpn' : 'reported',
          lastPingedAt: fetchedAt,
          speedBps,
          speedMbps,
          numVpnSessions: Math.max(0, Number(s.num_vpn_sessions) || 0),
          uptimeMs: 0,
          totalUsers: 0,
          totalTrafficBytes: 0,
          logType: '2weeks',
          operator: 'Verified Backup Pool',
          message: 'Verified TCP OpenVPN + HTTPS',
          protocol: 'tcp',
          port,
          rankScore: Math.max(0, (ping ?? 500) - Math.min(speedMbps * 0.06, 24)),
          source: 'backup',
          verifiedHttps: true,
        };

        entries.set(id, { summary, backupConfigPath: s.config?.path });
        servers.push(summary);
      }
    }
  } catch {
    // ignore backup JSON failure and continue to CSV mirror
  }

  // 2. Also fetch VPN Gate CSV mirror via jsDelivr for UDP + additional countries
  try {
    const res = await fetch(BACKUP_CSV_URL, { cache: 'no-store' });
    if (res.ok) {
      const text = await res.text();
      const lines = text.split(/\r?\n/);
      let count = 0;
      for (const rawLine of lines) {
        if (!rawLine || rawLine.startsWith('*') || rawLine.startsWith('#')) continue;
        const fields = parseCsvLine(rawLine);
        if (fields.length < 15) continue;
        const ip = fields[1]?.trim() || '';
        const b64 = fields[14]?.trim() || '';
        if (!isPublicIpv4(ip) || !b64) continue;

        let rawConfig = '';
        try {
          rawConfig = decodeBase64Utf8(b64);
        } catch {
          continue;
        }
        if (!rawConfig.includes('remote ') || !rawConfig.includes('<ca>')) continue;

        const isUdp = /^\s*proto\s+udp\b/im.test(rawConfig);
        const protocol: ProtocolType = isUdp ? 'udp' : 'tcp';
        const remoteMatch = rawConfig.match(/^\s*remote\s+\S+\s+(\d{1,5})/im);
        const port = remoteMatch ? Number(remoteMatch[1]) : 443;
        const endpointKey = `${ip}:${port}:${protocol}`;
        if (seenEndpoints.has(endpointKey)) continue;
        seenEndpoints.add(endpointKey);

        const pingNum = Number(fields[3]);
        const ping = Number.isFinite(pingNum) && pingNum > 0 && pingNum < 10_000 ? Math.round(pingNum) : null;
        const speedBps = Math.max(0, Number(fields[4]) || 0);
        const speedMbps = Math.round((speedBps / 1_000_000) * 10) / 10;
        const countryLong = sanitizeDisplayText(fields[5] || 'Unknown', 64);
        const countryShort = (fields[6] || 'XX').replace(/[^a-zA-Z]/g, '').toUpperCase().slice(0, 2) || 'XX';
        const hostName = sanitizeDisplayText(fields[0] || ip, 64);
        const id = `c-${sanitizeFileSegment(ip)}-${port}-${protocol}`;

        const summary: VpnServerSummary = {
          id,
          hostName,
          ip,
          countryLong,
          countryShort,
          score: Math.max(0, Number(fields[2]) || 0),
          reportedPingMs: ping,
          measuredPingMs: null,
          effectivePingMs: ping,
          pingStatus: ping !== null ? 'reported' : 'timeout',
          measureMethod: ping !== null ? 'reported' : 'timeout',
          lastPingedAt: fetchedAt,
          speedBps,
          speedMbps,
          numVpnSessions: Math.max(0, Number(fields[7]) || 0),
          uptimeMs: Math.max(0, Number(fields[8]) || 0),
          totalUsers: Math.max(0, Number(fields[9]) || 0),
          totalTrafficBytes: Math.max(0, Number(fields[10]) || 0),
          logType: sanitizeDisplayText(fields[11] || '2weeks', 24),
          operator: sanitizeDisplayText(fields[12] || 'Volunteer', 64),
          message: sanitizeDisplayText(fields[13] || '', 120),
          protocol,
          port,
          rankScore: 1000 + Math.max(0, (ping ?? 500) - Math.min(speedMbps * 0.06, 24)),
          source: 'vpngate',
          verifiedHttps: false,
        };

        entries.set(id, { summary, rawConfig });
        servers.push(summary);
        count++;
        if (count >= 90) break;
      }
    }
  } catch {
    // ignore CSV mirror failure if backup pool loaded
  }

  servers.sort((a, b) => a.rankScore - b.rankScore);

  return {
    entries,
    servers,
    scan: {
      state: servers.length > 0 ? 'idle' : 'error',
      totalServers: servers.length,
      probedCount: servers.length,
      liveCount: servers.filter((s) => s.pingStatus === 'live').length,
      timeoutCount: servers.filter((s) => s.pingStatus === 'timeout').length,
      lastFetchedAt: fetchedAt,
      lastSweepCompletedAt: fetchedAt,
      nextRefreshAt: null,
      errorMessage: servers.length === 0 ? 'Unable to reach VPN mirror from browser.' : null,
      refreshIntervalSec: 600,
      sourceUrl: 'vpngate-list-mirror (CDN)',
    },
  };
}

export async function resolveStaticServerDetails(
  entry: StaticServerEntry
): Promise<VpnServerDetails | null> {
  if (entry.details) return entry.details;

  let rawConfig = entry.rawConfig || '';
  if (!rawConfig && entry.backupConfigPath && BACKUP_CONFIG_PATH_RE.test(entry.backupConfigPath)) {
    try {
      const res = await fetch(BACKUP_POOL_BASE_URL + entry.backupConfigPath, { cache: 'no-store' });
      if (!res.ok) return null;
      const json = (await res.json()) as { openvpn_config_base64?: string };
      const b64 = (json.openvpn_config_base64 || '').trim();
      if (!b64) return null;
      rawConfig = decodeBase64Utf8(b64);
      entry.rawConfig = rawConfig;
    } catch {
      return null;
    }
  }

  if (!rawConfig) return null;
  const meta = sanitizeOvpnProfile(rawConfig, entry.summary);
  const details: VpnServerDetails = {
    ...entry.summary,
    cipher: meta.cipher,
    auth: meta.auth,
    devType: meta.devType,
    remoteHost: entry.summary.ip,
    sanitizedConfig: meta.sanitizedConfig,
    removedDirectivesCount: meta.removedDirectivesCount,
    fileName: `mvpn-${sanitizeFileSegment(entry.summary.countryShort, 'xx')}-${sanitizeFileSegment(entry.summary.ip)}-${meta.port}.ovpn`,
  };
  entry.details = details;
  return details;
}
