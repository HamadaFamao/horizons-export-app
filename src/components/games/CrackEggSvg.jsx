import React from 'react';

const MATERIAL_PALETTES = {
  normal: {
    highlight: '#ffffff',
    mid: '#f1f5f9',
    shade: '#cbd5e1',
    deep: '#94a3b8',
    stroke: '#64748b',
    band: '#f59e0b',
    bandLight: '#fef3c7',
    coreGlow: '#fbbf24',
  },
  bronze: {
    highlight: '#fed7aa',
    mid: '#d97706',
    shade: '#92400e',
    deep: '#451a03',
    stroke: '#451a03',
    band: '#fbbf24',
    bandLight: '#fef08a',
    coreGlow: '#f59e0b',
  },
  silver: {
    highlight: '#ffffff',
    mid: '#e2e8f0',
    shade: '#94a3b8',
    deep: '#334155',
    stroke: '#1e293b',
    band: '#38bdf8',
    bandLight: '#e0f2fe',
    coreGlow: '#fde047',
  },
  gold: {
    highlight: '#fffbeb',
    mid: '#fbbf24',
    shade: '#d97706',
    deep: '#78350f',
    stroke: '#451a03',
    band: '#e11d48',
    bandLight: '#fef08a',
    coreGlow: '#ffffff',
  },
};

const EGG_SHELL_PATH =
  'M72 24 C95 24 114 58 114 96 C114 132 95 154 72 154 C49 154 30 132 30 96 C30 58 49 24 72 24 Z';

const TOP_HALF_PATH =
  'M72 24 C92 24 109 49 113 78 L98 84 L86 74 L72 86 L58 74 L44 84 L31 77 C35 48 52 24 72 24 Z';

const BOTTOM_HALF_PATH =
  'M31 85 L44 92 L58 82 L72 94 L86 82 L98 92 L113 86 C114 90 114 93 114 96 C114 132 95 154 72 154 C49 154 30 132 30 96 C30 92 30.3 88 31 85 Z';

export default function CrackEggSvg({
  group = 'normal',
  crackStage = 0,
  state = 'idle',
  isCheckpoint = false,
  eggOrder = 1,
  className = 'w-36 h-44',
}) {
  const safeGroup = MATERIAL_PALETTES[group] ? group : 'normal';
  const palette = MATERIAL_PALETTES[safeGroup];
  const safeStage = Math.max(0, Math.min(4, Math.trunc(Number(crackStage || 0))));
  const safeState = state || 'idle';
  const isCracked = safeState === 'cracked';
  const isImpact = safeState === 'striking' || safeState === 'impact';
  const isFail = safeState === 'fail' || safeState === 'step_back';

  const idSuffix = React.useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const gradShell = `egg-shell-${idSuffix}`;
  const gradCore = `egg-core-${idSuffix}`;
  const gradBand = `egg-band-${idSuffix}`;
  const gradCoin = `egg-coin-${idSuffix}`;
  const gradShield = `egg-shield-${idSuffix}`;
  const clipEgg = `egg-clip-${idSuffix}`;

  const motionClass = isImpact
    ? 'scale-[0.97] -rotate-2'
    : isFail
      ? 'rotate-2'
      : 'scale-100 rotate-0';

  const renderMaterialMotif = () => {
    if (safeGroup === 'normal') {
      return (
        <>
          {/* Pearl porcelain filigree girdle & subtle rose-gold band */}
          <path
            d="M30 94 Q72 104 114 94"
            fill="none"
            stroke={`url(#${gradBand})`}
            strokeWidth="3.5"
            opacity="0.7"
          />
          <path
            d="M32 87 Q72 97 112 87"
            fill="none"
            stroke="#fbbf24"
            strokeWidth="1.2"
            strokeDasharray="3 3"
            opacity="0.7"
          />
          <circle cx="72" cy="98" r="5" fill="#fef3c7" stroke="#d97706" strokeWidth="1.2" />
        </>
      );
    }

    if (safeGroup === 'bronze') {
      return (
        <>
          {/* Forged bronze riveted belt & shield crest */}
          <path
            d="M29 90 Q72 102 115 90 L114 103 Q72 115 30 103 Z"
            fill={`url(#${gradBand})`}
            stroke="#451a03"
            strokeWidth="1.5"
            opacity="0.88"
          />
          {[38, 52, 92, 106].map((rx) => (
            <circle
              key={rx}
              cx={rx}
              cy={rx === 52 || rx === 92 ? 99.5 : 96}
              r="2.1"
              fill="#fef08a"
              stroke="#78350f"
              strokeWidth="0.8"
            />
          ))}
          <path
            d="M72 78 L86 85 V100 C86 110 72 118 72 118 C72 118 58 110 58 100 V85 Z"
            fill="#451a03"
            stroke="#fbbf24"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
          <path
            d="M72 83 L80 88 V99 C80 105 72 111 72 111 C72 111 64 105 64 99 V88 Z"
            fill="#d97706"
          />
        </>
      );
    }

    if (safeGroup === 'silver') {
      return (
        <>
          {/* Crystal silver geometric facets & platinum lattice */}
          <polygon
            points="72,38 98,74 72,114 46,74"
            fill="rgba(255,255,255,0.22)"
            stroke="#f8fafc"
            strokeWidth="1.2"
          />
          <polygon
            points="72,54 88,76 72,102 56,76"
            fill="rgba(56,189,248,0.28)"
            stroke="#bae6fd"
            strokeWidth="1.4"
          />
          <line x1="34" y1="74" x2="110" y2="74" stroke="rgba(255,255,255,0.45)" strokeWidth="1.1" />
          <line x1="72" y1="26" x2="72" y2="152" stroke="rgba(255,255,255,0.28)" strokeWidth="1" />
          <polygon points="72,66 79,76 72,88 65,76" fill="#e0f2fe" stroke="#0284c7" strokeWidth="1.1" />
        </>
      );
    }

    // gold: Crowned Royal Gold with filigree girdle & ruby center jewel
    return (
      <>
        <path
          d="M29 90 Q72 103 115 90 L114 104 Q72 117 30 104 Z"
          fill="rgba(120,53,15,0.55)"
          stroke="#fef08a"
          strokeWidth="1.4"
        />
        <path
          d="M34 94 Q53 102 72 99 Q91 102 110 94"
          fill="none"
          stroke="#fde047"
          strokeWidth="1.4"
        />
        {/* Royal ruby center jewel */}
        <polygon
          points="72,76 85,89 85,104 72,116 59,104 59,89"
          fill="#fbbf24"
          stroke="#78350f"
          strokeWidth="1.5"
        />
        <polygon
          points="72,82 80,91 80,101 72,110 64,101 64,91"
          fill="#e11d48"
          stroke="#fda4af"
          strokeWidth="1"
        />
        <polygon points="72,85 76,92 72,99 68,92" fill="#ffe4e6" opacity="0.7" />
      </>
    );
  };

  const renderCrackLines = () => {
    if (safeStage <= 0 || isCracked) return null;
    return (
      <g>
        {/* Stage 1: initial hairline fracture */}
        {safeStage >= 1 ? (
          <g data-crack-layer="1">
            <polyline
              points="89,36 79,50 86,59 74,73"
              fill="none"
              stroke="#451a03"
              strokeWidth="3.1"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <polyline
              points="89,36 79,50 86,59 74,73"
              fill="none"
              stroke="#fbbf24"
              strokeWidth="1.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </g>
        ) : null}

        {/* Stage 2: branching waist fissure */}
        {safeStage >= 2 ? (
          <g data-crack-layer="2">
            <polyline
              points="74,73 61,85 68,96 52,112"
              fill="none"
              stroke="#451a03"
              strokeWidth="3.3"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <polyline
              points="74,73 61,85 68,96 52,112"
              fill="none"
              stroke="#fde047"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <polyline
              points="79,50 64,56 56,64"
              fill="none"
              stroke="#451a03"
              strokeWidth="2.4"
              strokeLinecap="round"
            />
            <polyline
              points="79,50 64,56 56,64"
              fill="none"
              stroke="#fbbf24"
              strokeWidth="1.1"
              strokeLinecap="round"
            />
          </g>
        ) : null}

        {/* Stage 3: radiating spiderweb fractures + shell chips */}
        {safeStage >= 3 ? (
          <g data-crack-layer="3">
            <polyline
              points="86,59 98,69 94,85 106,98"
              fill="none"
              stroke="#451a03"
              strokeWidth="3.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <polyline
              points="86,59 98,69 94,85 106,98"
              fill="none"
              stroke="#fef08a"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <polyline
              points="61,85 43,82 36,92"
              fill="none"
              stroke="#451a03"
              strokeWidth="2.6"
              strokeLinecap="round"
            />
            <polyline
              points="61,85 43,82 36,92"
              fill="none"
              stroke="#fde047"
              strokeWidth="1.2"
              strokeLinecap="round"
            />
            <polygon points="99,52 104,49 102,56" fill={palette.mid} stroke="#451a03" strokeWidth="0.9" />
          </g>
        ) : null}

        {/* Stage 4: critical near-shatter molten glow web */}
        {safeStage >= 4 ? (
          <g data-crack-layer="4">
            <polyline
              points="68,96 81,112 73,128 84,144"
              fill="none"
              stroke="#451a03"
              strokeWidth="3.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <polyline
              points="68,96 81,112 73,128 84,144"
              fill="none"
              stroke="#ffffff"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <polyline
              points="52,112 41,123 48,136"
              fill="none"
              stroke="#451a03"
              strokeWidth="2.8"
              strokeLinecap="round"
            />
            <polyline
              points="52,112 41,123 48,136"
              fill="none"
              stroke="#fef08a"
              strokeWidth="1.5"
              strokeLinecap="round"
            />
            <circle cx="74" cy="73" r="4" fill="#fffbeb" opacity="0.85" />
          </g>
        ) : null}
      </g>
    );
  };

  return (
    <svg
      data-testid="crack-egg-svg"
      data-group={safeGroup}
      data-crack-stage={safeStage}
      data-state={safeState}
      data-checkpoint={isCheckpoint ? 'true' : 'false'}
      data-egg-order={eggOrder}
      viewBox="0 0 144 176"
      className={`inline-block shrink-0 transition-transform duration-200 ${motionClass} ${className}`.trim()}
      aria-hidden="true"
    >
      <defs>
        <radialGradient id={gradShell} cx="35%" cy="28%" r="74%">
          <stop offset="0%" stopColor={palette.highlight} />
          <stop offset="36%" stopColor={palette.mid} />
          <stop offset="78%" stopColor={palette.shade} />
          <stop offset="100%" stopColor={palette.deep} />
        </radialGradient>
        <radialGradient id={gradCore} cx="50%" cy="50%" r="55%">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="45%" stopColor="#fef08a" />
          <stop offset="80%" stopColor={palette.coreGlow} stopOpacity="0.65" />
          <stop offset="100%" stopColor={palette.coreGlow} stopOpacity="0" />
        </radialGradient>
        <linearGradient id={gradBand} x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor={palette.deep} />
          <stop offset="50%" stopColor={palette.band} />
          <stop offset="100%" stopColor={palette.deep} />
        </linearGradient>
        <linearGradient id={gradCoin} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#fef9c3" />
          <stop offset="45%" stopColor="#fbbf24" />
          <stop offset="100%" stopColor="#b45309" />
        </linearGradient>
        <linearGradient id={gradShield} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#34d399" />
          <stop offset="55%" stopColor="#059669" />
          <stop offset="100%" stopColor="#064e3b" />
        </linearGradient>
        <clipPath id={clipEgg}>
          <path d={EGG_SHELL_PATH} />
        </clipPath>
      </defs>

      {/* Pedestal base shadow (no filter/blur) */}
      <ellipse cx="72" cy="158" rx="40" ry="8" fill="rgba(2,6,23,0.55)" />
      <ellipse cx="72" cy="157" rx="28" ry="4.5" fill="rgba(245,158,11,0.18)" />

      {/* Royal gold crown atop gold egg */}
      {safeGroup === 'gold' && !isCracked ? (
        <g data-royal-crown="true">
          <polygon
            points="48,27 53,10 63,19 72,7 81,19 91,10 96,27"
            fill={`url(#${gradCoin})`}
            stroke="#78350f"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
          <rect x="47" y="24" width="50" height="5.5" rx="2.5" fill="#fbbf24" stroke="#78350f" strokeWidth="1.3" />
          <circle cx="72" cy="14" r="2.2" fill="#e11d48" />
          <circle cx="53" cy="13" r="1.8" fill="#fffbeb" />
          <circle cx="91" cy="13" r="1.8" fill="#fffbeb" />
        </g>
      ) : null}

      {isCracked ? (
        <g data-cracked-shell="true">
          {/* Glowing treasure core between split halves */}
          <circle cx="72" cy="82" r="36" fill={`url(#${gradCore})`} />
          <polygon points="72,38 77,74 67,74" fill="#fef08a" opacity="0.7" />
          <polygon points="44,58 70,80 63,86" fill="#fde047" opacity="0.6" />
          <polygon points="100,58 81,86 74,80" fill="#fde047" opacity="0.6" />

          {/* Bottom cracked shell cup */}
          <g transform="translate(1, 7)">
            <path
              d={BOTTOM_HALF_PATH}
              fill={`url(#${gradShell})`}
              stroke={palette.stroke}
              strokeWidth="2.4"
              strokeLinejoin="round"
            />
            <path
              d="M35 88 L44 92 L58 82 L72 94 L86 82 L98 92 L110 87"
              fill="none"
              stroke="#fef08a"
              strokeWidth="2"
              strokeLinejoin="round"
            />
          </g>

          {/* Bursting vector gold coins */}
          {[
            { cx: 52, cy: 62, r: 9 },
            { cx: 72, cy: 48, r: 10.5 },
            { cx: 92, cy: 64, r: 8.5 },
          ].map((coin, idx) => (
            <g key={idx}>
              <circle
                cx={coin.cx}
                cy={coin.cy}
                r={coin.r}
                fill={`url(#${gradCoin})`}
                stroke="#78350f"
                strokeWidth="1.4"
              />
              <circle
                cx={coin.cx}
                cy={coin.cy}
                r={coin.r * 0.62}
                fill="none"
                stroke="#fffbeb"
                strokeWidth="1"
              />
            </g>
          ))}

          {/* Lifted top shell cap */}
          <g transform="translate(-8, -16) rotate(-15 72 60)">
            <path
              d={TOP_HALF_PATH}
              fill={`url(#${gradShell})`}
              stroke={palette.stroke}
              strokeWidth="2.4"
              strokeLinejoin="round"
            />
            <path
              d="M44 45 C40 53 39 62 40 70"
              fill="none"
              stroke="#ffffff"
              strokeWidth="3.5"
              strokeLinecap="round"
              opacity="0.72"
            />
          </g>

          {/* Sparkle stars */}
          <path d="M26 42 L28 47 L33 49 L28 51 L26 56 L24 51 L19 49 L24 47 Z" fill="#fef08a" />
          <path d="M116 38 L118 43 L123 45 L118 47 L116 52 L114 47 L109 45 L114 43 Z" fill="#ffffff" />
        </g>
      ) : (
        <g>
          {/* Intact or fracturing egg shell */}
          <path
            d={EGG_SHELL_PATH}
            fill={`url(#${gradShell})`}
            stroke={palette.stroke}
            strokeWidth="2.4"
          />

          <g clipPath={`url(#${clipEgg})`}>
            {renderMaterialMotif()}

            {/* Specular ceramic/metal rim highlights */}
            <path
              d="M45 42 C38 56 36 74 39 95"
              fill="none"
              stroke="#ffffff"
              strokeWidth="5"
              strokeLinecap="round"
              opacity="0.62"
            />
            <circle cx="48" cy="36" r="3.2" fill="#ffffff" opacity="0.82" />
            <path
              d="M46 135 C58 148 86 148 99 134"
              fill="none"
              stroke="rgba(0,0,0,0.22)"
              strokeWidth="5"
              strokeLinecap="round"
            />

            {renderCrackLines()}
          </g>

          {/* Inner rim sheen */}
          <path
            d={EGG_SHELL_PATH}
            fill="none"
            stroke="rgba(255,255,255,0.28)"
            strokeWidth="1.2"
          />

          {/* Impact starburst rays on strike */}
          {isImpact ? (
            <g data-impact-flash="true">
              <path
                d="M90 42 L94 50 L102 52 L94 54 L90 62 L86 54 L78 52 L86 50 Z"
                fill="#ffffff"
              />
              <circle cx="90" cy="52" r="14" fill="none" stroke="#fef08a" strokeWidth="1.8" opacity="0.75" />
            </g>
          ) : null}
        </g>
      )}

      {/* Safety Checkpoint Shield Crest on Egg #6 & #9 */}
      {isCheckpoint ? (
        <g data-checkpoint-shield="true" transform="translate(97, 118)">
          <path
            d="M17 2 L32 8 V20 C32 30 17 38 17 38 C17 38 2 30 2 20 V8 Z"
            fill={`url(#${gradShield})`}
            stroke="#fef08a"
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <polyline
            points="10.5,19.5 15.5,24.5 24,14.5"
            fill="none"
            stroke="#ffffff"
            strokeWidth="2.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>
      ) : null}
    </svg>
  );
}
