import Svg, { Circle, Line, Path, Polyline, Rect } from 'react-native-svg';

interface IconProps {
  color: string;
  size?: number;
}

/** Line icons of the tab bar (design 02, 10, 12). */
export function TicketIcon({ color, size = 28 }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 28 28" fill="none">
      <Rect x={3} y={7} width={22} height={14} rx={3} stroke={color} strokeWidth={2} />
      <Line x1={10} y1={7} x2={10} y2={21} stroke={color} strokeWidth={2} />
    </Svg>
  );
}

export function SearchIcon({ color, size = 28 }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 28 28" fill="none">
      <Circle cx={12} cy={12} r={7} stroke={color} strokeWidth={2} />
      <Line x1={17.5} y1={17.5} x2={24} y2={24} stroke={color} strokeWidth={2} strokeLinecap="round" />
    </Svg>
  );
}

export function SettingsIcon({ color, size = 28 }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 28 28" fill="none">
      <Line x1={4} y1={9} x2={24} y2={9} stroke={color} strokeWidth={2} strokeLinecap="round" />
      <Line x1={4} y1={19} x2={24} y2={19} stroke={color} strokeWidth={2} strokeLinecap="round" />
      <Circle cx={17} cy={9} r={3} fill="#FFFFFF" stroke={color} strokeWidth={2} />
      <Circle cx={10} cy={19} r={3} fill="#FFFFFF" stroke={color} strokeWidth={2} />
    </Svg>
  );
}

/** "›" at the end of a row that opens another screen. */
export function ChevronIcon({ color, size = 20 }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 20 20" fill="none">
      <Polyline
        points="7,4 13,10 7,16"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

/** Line icons of the setup screen (01): evidence, deadlines, offline. */
export function CameraIcon({ color, size = 28 }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 28 28" fill="none">
      <Path
        d="M4 10a2 2 0 0 1 2-2h3l2-3h6l2 3h3a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z"
        stroke={color}
        strokeWidth={2}
        strokeLinejoin="round"
      />
      <Circle cx={14} cy={15} r={4} stroke={color} strokeWidth={2} />
    </Svg>
  );
}

export function ClockIcon({ color, size = 28 }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 28 28" fill="none">
      <Circle cx={14} cy={14} r={10} stroke={color} strokeWidth={2} />
      <Polyline
        points="14,8 14,14 18,16"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function LockIcon({ color, size = 28 }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 28 28" fill="none">
      <Rect x={6} y={12} width={16} height={12} rx={2} stroke={color} strokeWidth={2} />
      <Path d="M10 12V9a4 4 0 0 1 8 0v3" stroke={color} strokeWidth={2} strokeLinecap="round" />
    </Svg>
  );
}
