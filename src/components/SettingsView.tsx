import { Trash2, RotateCcw } from 'lucide-react';
import type { ConnectActionMode, ProtocolType, UserSettings } from '../types/vpn';

interface SettingsViewProps {
  settings: UserSettings;
  favoritesCount: number;
  onUpdateSettings: (patch: Partial<UserSettings>) => void;
  onClearFavorites: () => void;
  onResetDefaults: () => void;
}

function FluentToggle({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-[22px] w-[42px] shrink-0 items-center rounded-full border transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#60CDFF]/70 ${
        checked
          ? 'bg-[#60CDFF] border-[#60CDFF]'
          : 'bg-[#2E3037] border-white/25 hover:border-white/40'
      }`}
    >
      <span
        className={`inline-block h-[14px] w-[14px] rounded-full transition-transform duration-150 ${
          checked
            ? 'translate-x-[23px] bg-[#041D2A]'
            : 'translate-x-[3px] bg-[#D6DAE2]'
        }`}
      />
    </button>
  );
}

export function SettingsView({
  settings,
  favoritesCount,
  onUpdateSettings,
  onClearFavorites,
  onResetDefaults,
}: SettingsViewProps) {
  const connectModes: Array<{ id: ConnectActionMode; title: string; hint: string }> = [
    {
      id: 'ovpn',
      title: 'Download .ovpn profile',
      hint: 'Opens directly in OpenVPN Connect on Windows 11.',
    },
    {
      id: 'win-cmd',
      title: 'Download Win11 .cmd launcher',
      hint: 'Auto-saves profile and invokes OpenVPN Connect or GUI.',
    },
    {
      id: 'protocol-uri',
      title: 'Launch vpngate-ovpn:// URI',
      hint: 'Requires the optional protocol handler from Windows 11 Setup.',
    },
  ];

  const protocolOptions: Array<{ id: 'any' | ProtocolType; label: string }> = [
    { id: 'any', label: 'Any' },
    { id: 'udp', label: 'UDP' },
    { id: 'tcp', label: 'TCP' },
  ];

  return (
    <div className="space-y-6 max-w-3xl">
      {/* Connection Action */}
      <section className="rounded-xl border border-white/[0.08] bg-[#222328] divide-y divide-white/[0.07]">
        <div className="px-5 py-4">
          <h2 className="text-[15px] font-semibold text-white">One-Tap Connect Behavior</h2>
          <p className="mt-1 text-[12.5px] text-[#9DA2AE]">
            Choose what happens when you click Connect on a location.
          </p>
          <div className="mt-4 grid grid-cols-1 gap-2">
            {connectModes.map((mode) => {
              const selected = settings.connectAction === mode.id;
              return (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => onUpdateSettings({ connectAction: mode.id })}
                  className={`flex items-start justify-between gap-3 rounded-lg border px-4 py-3 text-left transition-colors cursor-pointer ${
                    selected
                      ? 'border-[#60CDFF]/60 bg-[#60CDFF]/[0.09]'
                      : 'border-white/[0.08] bg-[#1C1D22]/60 hover:bg-white/[0.05]'
                  }`}
                >
                  <div>
                    <p className={`text-[13.5px] font-medium ${selected ? 'text-white' : 'text-[#DCE0E8]'}`}>
                      {mode.title}
                    </p>
                    <p className="mt-0.5 text-[12px] text-[#959BA8]">{mode.hint}</p>
                  </div>
                  <span
                    className={`mt-1 h-4 w-4 rounded-full border-2 shrink-0 transition-colors ${
                      selected ? 'border-[#60CDFF] bg-[#60CDFF]' : 'border-white/30 bg-transparent'
                    }`}
                    aria-hidden="true"
                  />
                </button>
              );
            })}
          </div>
        </div>

        {/* DNS Guard */}
        <div className="flex items-center justify-between gap-6 px-5 py-4">
          <div className="min-w-0">
            <h3 className="text-[14px] font-medium text-[#F5F6F8]">Windows 11 DNS Leak Guard</h3>
            <p className="mt-0.5 text-[12.5px] text-[#9DA2AE]">
              Adds <span className="font-mono text-[#D6DAE2]">block-outside-dns</span> to exported OpenVPN profiles.
            </p>
          </div>
          <FluentToggle
            checked={settings.dnsGuard}
            onChange={(next) => onUpdateSettings({ dnsGuard: next })}
            label="Toggle Windows 11 DNS Leak Guard"
          />
        </div>

        {/* Auto-polling */}
        <div className="flex items-center justify-between gap-6 px-5 py-4">
          <div className="min-w-0">
            <h3 className="text-[14px] font-medium text-[#F5F6F8]">Live background updates</h3>
            <p className="mt-0.5 text-[12.5px] text-[#9DA2AE]">
              Automatically keep latency rankings synced as the server finishes probing VPN Gate relays.
            </p>
          </div>
          <FluentToggle
            checked={settings.autoPollEnabled}
            onChange={(next) => onUpdateSettings({ autoPollEnabled: next })}
            label="Toggle live background updates"
          />
        </div>
      </section>

      {/* Filtering Defaults */}
      <section className="rounded-xl border border-white/[0.08] bg-[#222328] divide-y divide-white/[0.07]">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 px-5 py-4">
          <div>
            <h3 className="text-[14px] font-medium text-[#F5F6F8]">Default protocol filter</h3>
            <p className="mt-0.5 text-[12.5px] text-[#9DA2AE]">
              Prefer UDP for speed or TCP 443 for restrictive networks.
            </p>
          </div>
          <div className="inline-flex items-center gap-1 rounded-lg border border-white/[0.08] bg-[#18191D] p-1 shrink-0">
            {protocolOptions.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onUpdateSettings({ preferredProtocol: opt.id })}
                className={`rounded-md px-3 py-1.5 text-[12.5px] font-medium transition-colors cursor-pointer ${
                  settings.preferredProtocol === opt.id
                    ? 'bg-white/[0.12] text-white'
                    : 'text-[#9DA2AE] hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 px-5 py-4">
          <div>
            <h3 className="text-[14px] font-medium text-[#F5F6F8]">Low ping filter threshold</h3>
            <p className="mt-0.5 text-[12.5px] text-[#9DA2AE]">
              Maximum latency shown when the Low Ping filter tab is active.
            </p>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <input
              type="range"
              min={40}
              max={250}
              step={10}
              value={settings.pingThresholdMs}
              onChange={(e) => onUpdateSettings({ pingThresholdMs: Number(e.target.value) })}
              aria-label="Low ping filter threshold in milliseconds"
              className="w-32 accent-[#60CDFF] cursor-pointer"
            />
            <span className="font-mono text-[13px] tabular-nums text-[#E5E8EF] w-14 text-right">
              {settings.pingThresholdMs} ms
            </span>
          </div>
        </div>
      </section>

      {/* Local Data */}
      <section className="rounded-xl border border-white/[0.08] bg-[#222328] px-5 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h3 className="text-[14px] font-medium text-[#F5F6F8]">Saved preferences & favorites</h3>
          <p className="mt-0.5 text-[12.5px] text-[#9DA2AE]">
            Stored locally in this browser ({favoritesCount} saved {favoritesCount === 1 ? 'relay' : 'relays'}).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={favoritesCount === 0}
            onClick={onClearFavorites}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.12] bg-white/[0.04] px-3.5 py-2 text-[12.5px] font-medium text-[#E5E8EF] hover:bg-white/[0.09] disabled:opacity-40 transition-colors cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Clear favorites</span>
          </button>
          <button
            type="button"
            onClick={onResetDefaults}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.12] bg-white/[0.04] px-3.5 py-2 text-[12.5px] font-medium text-[#E5E8EF] hover:bg-white/[0.09] transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset defaults</span>
          </button>
        </div>
      </section>
    </div>
  );
}
