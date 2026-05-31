/**
 * Иконка молекулы дофамина - упрощённая скелетная формула.
 * Бензольное кольцо с двумя OH (катехол) + аминоэтильный "хвост".
 * Неоновое свечение через filter.
 */
export function DopamineIcon({
  className = "",
  color = "#e9d5ff", // мягкая неоновая лаванда
  glow = "rgba(16, 185, 129,0.9)",
}: {
  className?: string;
  color?: string;
  glow?: string;
}) {
  return (
    <svg
      viewBox="0 0 48 28"
      className={className}
      fill="none"
      stroke={color}
      strokeWidth="1.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      style={{ filter: `drop-shadow(0 0 2px ${glow}) drop-shadow(0 0 4px ${glow})` }}
      aria-hidden="true"
    >
      {/* Бензольное кольцо (шестиугольник) с намёком на двойные связи */}
      <polygon points="10,14 15,6 24,6 29,14 24,22 15,22" />
      {/* Внутренний намёк на двойные связи (малый шестиугольник) */}
      <polygon points="13,14 17,8 22,8 26,14 22,20 17,20" opacity="0.5" />
      {/* Левая OH */}
      <line x1="10" y1="14" x2="5" y2="14" />
      <text x="1" y="17" fontSize="5.5" fill={color} stroke="none" fontFamily="Inter, sans-serif" fontWeight="700">HO</text>
      {/* Нижняя левая OH */}
      <line x1="15" y1="22" x2="12" y2="26" />
      <text x="6" y="27" fontSize="5.5" fill={color} stroke="none" fontFamily="Inter, sans-serif" fontWeight="700">HO</text>
      {/* Этиламиновый хвост (зигзаг до NH2) */}
      <polyline points="29,14 34,11 39,14" />
      {/* NH2 */}
      <text x="41" y="16.5" fontSize="5.5" fill={color} stroke="none" fontFamily="Inter, sans-serif" fontWeight="700">NH₂</text>
    </svg>
  );
}
