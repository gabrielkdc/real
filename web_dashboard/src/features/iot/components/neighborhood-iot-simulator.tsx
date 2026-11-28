interface NeighborhoodIoTSimulatorProps {
  lightsOn: boolean;
  sirenOn: boolean;
}

const BEACON = { x: 410, y: 86 };
const STARS = [
  [30, 30],
  [90, 55],
  [150, 22],
  [210, 48],
  [275, 18],
  [330, 42],
  [370, 70],
  [455, 95],
];

/** SVG mock-up of a house and its block at night: exterior floodlights and the community siren pole. */
export function NeighborhoodIoTSimulator({ lightsOn, sirenOn }: NeighborhoodIoTSimulatorProps) {
  return (
    <svg
      viewBox="0 0 480 270"
      role="img"
      aria-label={`Maqueta de la cuadra: luces exteriores ${lightsOn ? "encendidas" : "apagadas"}, sirena ${
        sirenOn ? "activa" : "inactiva"
      }`}
      className="w-full overflow-hidden rounded-xl border border-line"
    >
      <defs>
        <linearGradient id="iot-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#04070e" />
          <stop offset="1" stopColor="#131b2c" />
        </linearGradient>
        <radialGradient id="iot-flood" cx="0.5" cy="0" r="1">
          <stop offset="0" stopColor="#fff7c2" stopOpacity="0.95" />
          <stop offset="1" stopColor="#fde68a" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="iot-beacon-glow">
          <stop offset="0" stopColor="#ef4444" stopOpacity="0.85" />
          <stop offset="1" stopColor="#ef4444" stopOpacity="0" />
        </radialGradient>
      </defs>

      <rect width="480" height="270" fill="url(#iot-sky)" />
      {STARS.map(([x, y]) => (
        <circle key={`${x}-${y}`} cx={x} cy={y} r="1.2" fill="#cbd5e1" opacity="0.7" />
      ))}
      <circle cx="440" cy="36" r="14" fill="#e2e8f0" opacity="0.85" />

      {/* Neighbor houses */}
      <path d="M8 202 V150 L48 122 L88 150 V202 Z" fill="#0d1422" />
      <rect x="30" y="165" width="14" height="14" fill="#1e293b" />
      <path d="M340 202 V158 L372 136 L404 158 V202 Z" fill="#0d1422" />

      {/* Street */}
      <rect y="202" width="480" height="68" fill="#0a0e15" />
      <rect y="228" width="480" height="20" fill="#1a2232" />
      <line x1="0" y1="238" x2="480" y2="238" stroke="#475569" strokeWidth="2" strokeDasharray="18 14" />

      {/* Floodlight cones */}
      {lightsOn ? (
        <g className="iot-flood">
          <polygon points="172,140 105,224 235,224" fill="url(#iot-flood)" />
          <polygon points="308,140 245,224 375,224" fill="url(#iot-flood)" />
          <ellipse cx="240" cy="222" rx="150" ry="10" fill="#fde68a" opacity="0.35" />
        </g>
      ) : null}

      {/* Main house */}
      <polygon points="150,132 240,72 330,132" fill={lightsOn ? "#4a3b3b" : "#1f2433"} />
      <rect x="165" y="132" width="150" height="70" fill={lightsOn ? "#3c4559" : "#1b2130"} />
      <rect x="226" y="160" width="28" height="42" fill="#0f141e" />
      <rect x="182" y="148" width="26" height="22" fill="#2b3346" />
      <rect x="272" y="148" width="26" height="22" fill="#2b3346" />
      <rect x="166" y="134" width="12" height="7" rx="2" fill={lightsOn ? "#fff7c2" : "#4b5563"} />
      <rect x="302" y="134" width="12" height="7" rx="2" fill={lightsOn ? "#fff7c2" : "#4b5563"} />

      {/* Community siren pole */}
      <rect x={BEACON.x - 4} y={BEACON.y + 8} width="8" height={202 - BEACON.y - 8} fill="#374151" />
      {sirenOn ? (
        <>
          <circle cx={BEACON.x} cy={BEACON.y} r="38" fill="url(#iot-beacon-glow)" className="iot-beacon-glow" />
          <g
            className="iot-beacon-spin"
            style={{ transformOrigin: `${BEACON.x}px ${BEACON.y}px`, transformBox: "view-box" }}
          >
            <path
              d={`M${BEACON.x} ${BEACON.y} L${BEACON.x + 70} ${BEACON.y - 18} L${BEACON.x + 70} ${BEACON.y + 18} Z`}
              fill="#ef4444"
              opacity="0.4"
            />
            <path
              d={`M${BEACON.x} ${BEACON.y} L${BEACON.x - 70} ${BEACON.y - 18} L${BEACON.x - 70} ${BEACON.y + 18} Z`}
              fill="#ef4444"
              opacity="0.4"
            />
          </g>
          {[16, 26, 36].map((r, i) => (
            <path
              key={r}
              d={`M${BEACON.x + r} ${BEACON.y - r * 0.7} A ${r} ${r} 0 0 1 ${BEACON.x + r} ${BEACON.y + r * 0.7}`}
              fill="none"
              stroke="#fca5a5"
              strokeWidth="2"
              className="iot-siren-wave"
              style={{ animationDelay: `${i * 200}ms` }}
            />
          ))}
        </>
      ) : null}
      <circle cx={BEACON.x} cy={BEACON.y} r="9" fill={sirenOn ? "#ef4444" : "#4b1d1d"} />
    </svg>
  );
}
