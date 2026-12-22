interface CountryFlagProps {
  code: string;
  countryName?: string;
  size?: 'card' | 'header';
  className?: string;
}

export function CountryFlag({
  code,
  countryName = '',
  size = 'card',
  className = '',
}: CountryFlagProps) {
  const iso = (code || '').trim().toUpperCase().slice(0, 2);
  const dims =
    size === 'header'
      ? 'w-[86px] h-[54px] rounded-[4px]'
      : 'w-[104px] h-[64px] sm:w-[116px] sm:h-[70px] rounded-[14px]';

  const base = `shrink-0 overflow-hidden select-none shadow-sm ${dims} ${className}`;

  const renderSvg = () => {
    switch (iso) {
      case 'JP':
        return (
          <svg viewBox="0 0 90 60" className="w-full h-full block" aria-hidden="true">
            <rect width="90" height="60" fill="#FFFFFF" />
            <circle cx="45" cy="30" r="17" fill="#BC002D" />
          </svg>
        );
      case 'RU':
        return (
          <svg viewBox="0 0 90 60" className="w-full h-full block" aria-hidden="true">
            <rect width="90" height="20" y="0" fill="#FFFFFF" />
            <rect width="90" height="20" y="20" fill="#0039A6" />
            <rect width="90" height="20" y="40" fill="#D52B1E" />
          </svg>
        );
      case 'IR':
        return (
          <svg viewBox="0 0 90 60" className="w-full h-full block" aria-hidden="true">
            <rect width="90" height="20" y="0" fill="#239F40" />
            <rect width="90" height="20" y="20" fill="#FFFFFF" />
            <rect width="90" height="20" y="40" fill="#DA0000" />
            <circle cx="45" cy="30" r="5" fill="none" stroke="#DA0000" strokeWidth="1.7" />
            <line x1="45" y1="24" x2="45" y2="36" stroke="#DA0000" strokeWidth="1.7" />
          </svg>
        );
      case 'KR':
        return (
          <svg viewBox="0 0 90 60" className="w-full h-full block" aria-hidden="true">
            <rect width="90" height="60" fill="#FFFFFF" />
            <g transform="translate(45,30) rotate(-33)">
              <path d="M-13,0 A13,13 0 0,1 13,0 Z" fill="#CD2E3A" />
              <path d="M-13,0 A13,13 0 0,0 13,0 Z" fill="#0047A0" />
              <circle cx="-6.5" cy="0" r="6.5" fill="#CD2E3A" />
              <circle cx="6.5" cy="0" r="6.5" fill="#0047A0" />
            </g>
            <g stroke="#111111" strokeWidth="2.2">
              <path d="M18,16 L26,10 M20,19 L28,13 M22,22 L30,16" />
              <path d="M60,44 L68,38 M62,47 L70,41 M64,50 L72,44" />
              <path d="M64,10 L72,16 M62,13 L70,19 M60,16 L68,22" />
              <path d="M18,44 L26,50 M20,41 L28,47 M22,38 L30,44" />
            </g>
          </svg>
        );
      case 'US':
        return (
          <svg viewBox="0 0 90 60" className="w-full h-full block" aria-hidden="true">
            <rect width="90" height="60" fill="#FFFFFF" />
            {[0, 2, 4, 6, 8, 10, 12].map((i) => (
              <rect key={i} width="90" height={60 / 13} y={(i * 60) / 13} fill="#B22234" />
            ))}
            <rect width="38" height={(7 * 60) / 13} fill="#3C3B6E" />
            {[7, 15, 23, 31].map((x) =>
              [6, 14, 22].map((y) => (
                <circle key={`${x}-${y}`} cx={x} cy={y} r="1.4" fill="#FFFFFF" />
              ))
            )}
          </svg>
        );
      case 'GB':
        return (
          <svg viewBox="0 0 90 60" className="w-full h-full block" aria-hidden="true">
            <rect width="90" height="60" fill="#012169" />
            <path d="M0,0 L90,60 M90,0 L0,60" stroke="#FFFFFF" strokeWidth="10" />
            <path d="M0,0 L90,60 M90,0 L0,60" stroke="#C8102E" strokeWidth="5" />
            <path d="M45,0 V60 M0,30 H90" stroke="#FFFFFF" strokeWidth="14" />
            <path d="M45,0 V60 M0,30 H90" stroke="#C8102E" strokeWidth="8" />
          </svg>
        );
      case 'DE':
        return (
          <svg viewBox="0 0 90 60" className="w-full h-full block" aria-hidden="true">
            <rect width="90" height="20" y="0" fill="#000000" />
            <rect width="90" height="20" y="20" fill="#DD0000" />
            <rect width="90" height="20" y="40" fill="#FFCE00" />
          </svg>
        );
      case 'FR':
        return (
          <svg viewBox="0 0 90 60" className="w-full h-full block" aria-hidden="true">
            <rect width="30" height="60" x="0" fill="#0055A4" />
            <rect width="30" height="60" x="30" fill="#FFFFFF" />
            <rect width="30" height="60" x="60" fill="#EF4135" />
          </svg>
        );
      case 'IT':
        return (
          <svg viewBox="0 0 90 60" className="w-full h-full block" aria-hidden="true">
            <rect width="30" height="60" x="0" fill="#009246" />
            <rect width="30" height="60" x="30" fill="#FFFFFF" />
            <rect width="30" height="60" x="60" fill="#CE2B37" />
          </svg>
        );
      case 'NL':
        return (
          <svg viewBox="0 0 90 60" className="w-full h-full block" aria-hidden="true">
            <rect width="90" height="20" y="0" fill="#AE1C28" />
            <rect width="90" height="20" y="20" fill="#FFFFFF" />
            <rect width="90" height="20" y="40" fill="#21468B" />
          </svg>
        );
      case 'MX':
        return (
          <svg viewBox="0 0 90 60" className="w-full h-full block" aria-hidden="true">
            <rect width="30" height="60" x="0" fill="#006847" />
            <rect width="30" height="60" x="30" fill="#FFFFFF" />
            <rect width="30" height="60" x="60" fill="#CE1126" />
            <circle cx="45" cy="30" r="6" fill="#7D5224" />
            <circle cx="45" cy="29" r="3.2" fill="#A06C31" />
          </svg>
        );
      case 'TH':
        return (
          <svg viewBox="0 0 90 60" className="w-full h-full block" aria-hidden="true">
            <rect width="90" height="60" fill="#A51931" />
            <rect width="90" height="40" y="10" fill="#F4F5F8" />
            <rect width="90" height="20" y="20" fill="#2D2A4A" />
          </svg>
        );
      case 'VN':
        return (
          <svg viewBox="0 0 90 60" className="w-full h-full block" aria-hidden="true">
            <rect width="90" height="60" fill="#DA251D" />
            <polygon
              points="45,14 49.5,27.5 63.5,27.5 52,36 56.5,49.5 45,41 33.5,49.5 38,36 26.5,27.5 40.5,27.5"
              fill="#FFCD00"
            />
          </svg>
        );
      case 'ID':
        return (
          <svg viewBox="0 0 90 60" className="w-full h-full block" aria-hidden="true">
            <rect width="90" height="30" y="0" fill="#CE1126" />
            <rect width="90" height="30" y="30" fill="#FFFFFF" />
          </svg>
        );
      case 'PL':
        return (
          <svg viewBox="0 0 90 60" className="w-full h-full block" aria-hidden="true">
            <rect width="90" height="30" y="0" fill="#FFFFFF" />
            <rect width="90" height="30" y="30" fill="#DC143C" />
          </svg>
        );
      case 'UA':
        return (
          <svg viewBox="0 0 90 60" className="w-full h-full block" aria-hidden="true">
            <rect width="90" height="30" y="0" fill="#005BBB" />
            <rect width="90" height="30" y="30" fill="#FFD500" />
          </svg>
        );
      case 'RO':
        return (
          <svg viewBox="0 0 90 60" className="w-full h-full block" aria-hidden="true">
            <rect width="30" height="60" x="0" fill="#002B7F" />
            <rect width="30" height="60" x="30" fill="#FCD116" />
            <rect width="30" height="60" x="60" fill="#CE1126" />
          </svg>
        );
      case 'TW':
        return (
          <svg viewBox="0 0 90 60" className="w-full h-full block" aria-hidden="true">
            <rect width="90" height="60" fill="#FE0000" />
            <rect width="45" height="30" fill="#000095" />
            <circle cx="22.5" cy="15" r="8" fill="#FFFFFF" />
          </svg>
        );
      case 'SG':
        return (
          <svg viewBox="0 0 90 60" className="w-full h-full block" aria-hidden="true">
            <rect width="90" height="30" y="0" fill="#EF3340" />
            <rect width="90" height="30" y="30" fill="#FFFFFF" />
            <circle cx="22" cy="15" r="9" fill="#FFFFFF" />
            <circle cx="25.5" cy="15" r="8" fill="#EF3340" />
          </svg>
        );
      case 'CA':
        return (
          <svg viewBox="0 0 90 60" className="w-full h-full block" aria-hidden="true">
            <rect width="90" height="60" fill="#FFFFFF" />
            <rect width="22" height="60" x="0" fill="#D80621" />
            <rect width="22" height="60" x="68" fill="#D80621" />
            <polygon points="45,14 49,26 59,24 53,33 56,37 47,36 47,46 43,46 43,36 34,37 37,33 31,24 41,26" fill="#D80621" />
          </svg>
        );
      case 'CH':
        return (
          <svg viewBox="0 0 90 60" className="w-full h-full block" aria-hidden="true">
            <rect width="90" height="60" fill="#DA291C" />
            <rect x="39" y="14" width="12" height="32" fill="#FFFFFF" />
            <rect x="29" y="24" width="32" height="12" fill="#FFFFFF" />
          </svg>
        );
      case 'SE':
        return (
          <svg viewBox="0 0 90 60" className="w-full h-full block" aria-hidden="true">
            <rect width="90" height="60" fill="#006AA7" />
            <rect x="26" y="0" width="11" height="60" fill="#FECC00" />
            <rect x="0" y="24.5" width="90" height="11" fill="#FECC00" />
          </svg>
        );
      case 'FI':
        return (
          <svg viewBox="0 0 90 60" className="w-full h-full block" aria-hidden="true">
            <rect width="90" height="60" fill="#FFFFFF" />
            <rect x="26" y="0" width="12" height="60" fill="#003580" />
            <rect x="0" y="24" width="90" height="12" fill="#003580" />
          </svg>
        );
      case 'NO':
        return (
          <svg viewBox="0 0 90 60" className="w-full h-full block" aria-hidden="true">
            <rect width="90" height="60" fill="#BA0C2F" />
            <rect x="24" y="0" width="14" height="60" fill="#FFFFFF" />
            <rect x="0" y="23" width="90" height="14" fill="#FFFFFF" />
            <rect x="27.5" y="0" width="7" height="60" fill="#00205B" />
            <rect x="0" y="26.5" width="90" height="7" fill="#00205B" />
          </svg>
        );
      case 'AT':
        return (
          <svg viewBox="0 0 90 60" className="w-full h-full block" aria-hidden="true">
            <rect width="90" height="20" y="0" fill="#ED2939" />
            <rect width="90" height="20" y="20" fill="#FFFFFF" />
            <rect width="90" height="20" y="40" fill="#ED2939" />
          </svg>
        );
      case 'BE':
        return (
          <svg viewBox="0 0 90 60" className="w-full h-full block" aria-hidden="true">
            <rect width="30" height="60" x="0" fill="#000000" />
            <rect width="30" height="60" x="30" fill="#FAE042" />
            <rect width="30" height="60" x="60" fill="#ED2939" />
          </svg>
        );
      case 'IE':
        return (
          <svg viewBox="0 0 90 60" className="w-full h-full block" aria-hidden="true">
            <rect width="30" height="60" x="0" fill="#169B62" />
            <rect width="30" height="60" x="30" fill="#FFFFFF" />
            <rect width="30" height="60" x="60" fill="#FF883E" />
          </svg>
        );
      case 'TR':
        return (
          <svg viewBox="0 0 90 60" className="w-full h-full block" aria-hidden="true">
            <rect width="90" height="60" fill="#E30A17" />
            <circle cx="34" cy="30" r="14" fill="#FFFFFF" />
            <circle cx="38" cy="30" r="11.2" fill="#E30A17" />
            <polygon points="56,30 62,27.5 58.5,33 58.5,27 62,32.5" fill="#FFFFFF" />
          </svg>
        );
      case 'BR':
        return (
          <svg viewBox="0 0 90 60" className="w-full h-full block" aria-hidden="true">
            <rect width="90" height="60" fill="#009B3A" />
            <polygon points="45,8 78,30 45,52 12,30" fill="#FEDF00" />
            <circle cx="45" cy="30" r="12" fill="#002776" />
          </svg>
        );
      case 'IN':
        return (
          <svg viewBox="0 0 90 60" className="w-full h-full block" aria-hidden="true">
            <rect width="90" height="20" y="0" fill="#FF9933" />
            <rect width="90" height="20" y="20" fill="#FFFFFF" />
            <rect width="90" height="20" y="40" fill="#138808" />
            <circle cx="45" cy="30" r="7" fill="none" stroke="#000080" strokeWidth="1.8" />
          </svg>
        );
      case 'ES':
        return (
          <svg viewBox="0 0 90 60" className="w-full h-full block" aria-hidden="true">
            <rect width="90" height="60" fill="#AA151B" />
            <rect width="90" height="30" y="15" fill="#F1BF00" />
          </svg>
        );
      case 'HK':
        return (
          <svg viewBox="0 0 90 60" className="w-full h-full block" aria-hidden="true">
            <rect width="90" height="60" fill="#DE2910" />
            <circle cx="45" cy="30" r="12" fill="none" stroke="#FFFFFF" strokeWidth="4" strokeDasharray="7 5" />
          </svg>
        );
      case 'AU':
      case 'NZ':
        return (
          <svg viewBox="0 0 90 60" className="w-full h-full block" aria-hidden="true">
            <rect width="90" height="60" fill="#00247D" />
            <path d="M0,0 L45,30 M45,0 L0,30" stroke="#FFFFFF" strokeWidth="6" />
            <path d="M0,0 L45,30 M45,0 L0,30" stroke="#CF142B" strokeWidth="2.8" />
            <path d="M22.5,0 V30 M0,15 H45" stroke="#FFFFFF" strokeWidth="8" />
            <path d="M22.5,0 V30 M0,15 H45" stroke="#CF142B" strokeWidth="4.5" />
            <circle cx="66" cy="20" r="2.6" fill={iso === 'NZ' ? '#CF142B' : '#FFFFFF'} />
            <circle cx="74" cy="29" r="2.6" fill={iso === 'NZ' ? '#CF142B' : '#FFFFFF'} />
            <circle cx="65" cy="40" r="2.6" fill={iso === 'NZ' ? '#CF142B' : '#FFFFFF'} />
            <circle cx="57" cy="29" r="2.6" fill={iso === 'NZ' ? '#CF142B' : '#FFFFFF'} />
          </svg>
        );
      default:
        return (
          <div className="w-full h-full flex items-center justify-center bg-[#0C5D6C] text-white font-semibold tracking-wider text-lg">
            {iso || 'VPN'}
          </div>
        );
    }
  };

  return (
    <div className={base} title={countryName || iso} role="img" aria-label={countryName ? `${countryName} flag` : `${iso} flag`}>
      {renderSvg()}
    </div>
  );
}
