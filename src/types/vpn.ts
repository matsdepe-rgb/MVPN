export type ProtocolType = 'tcp' | 'udp';

export type PingStatus = 'live' | 'reported' | 'timeout' | 'pending';

export type MeasureMethod = 'tcp-ovpn' | 'tcp-443' | 'reported' | 'timeout' | 'pending';

export type ConnectActionMode = 'ovpn' | 'win-cmd' | 'protocol-uri';

export type SortMode = 'fastest' | 'ping' | 'speed' | 'uptime' | 'sessions';

export type FilterMode = 'all' | 'low-ping' | 'udp' | 'tcp' | 'saved';

export type NavSection = 'locations' | 'favorites' | 'windows' | 'settings';

export interface VpnServerSummary {
  id: string;
  hostName: string;
  ip: string;
  countryLong: string;
  countryShort: string;
  score: number;
  reportedPingMs: number | null;
  measuredPingMs: number | null;
  effectivePingMs: number | null;
  pingStatus: PingStatus;
  measureMethod: MeasureMethod;
  lastPingedAt: string | null;
  speedBps: number;
  speedMbps: number;
  numVpnSessions: number;
  uptimeMs: number;
  totalUsers: number;
  totalTrafficBytes: number;
  logType: string;
  operator: string;
  message: string;
  protocol: ProtocolType;
  port: number;
  rankScore: number;
  source?: 'vpngate' | 'backup';
  verifiedHttps?: boolean;
}

export interface VpnServerDetails extends VpnServerSummary {
  cipher: string;
  auth: string;
  devType: string;
  remoteHost: string;
  sanitizedConfig: string;
  removedDirectivesCount: number;
  fileName: string;
}

export interface ScanStatus {
  state: 'idle' | 'fetching' | 'probing' | 'error';
  totalServers: number;
  probedCount: number;
  liveCount: number;
  timeoutCount: number;
  lastFetchedAt: string | null;
  lastSweepCompletedAt: string | null;
  nextRefreshAt: string | null;
  errorMessage: string | null;
  refreshIntervalSec: number;
  sourceUrl: string;
}

export interface ServersApiResponse {
  servers: VpnServerSummary[];
  scan: ScanStatus;
  countries: Array<{ code: string; name: string; count: number }>;
}

export interface UserSettings {
  connectAction: ConnectActionMode;
  dnsGuard: boolean;
  preferredProtocol: 'any' | ProtocolType;
  autoPollEnabled: boolean;
  pingThresholdMs: number;
}
