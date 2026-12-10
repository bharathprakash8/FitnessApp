import React from 'react';
import { AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig } from 'remotion';
import {
  alpha,
  Card,
  Chip,
  clamp,
  Count,
  FONT,
  Hi,
  Logo,
  Phone,
  Pitch,
  SERIF,
  shade,
  Split,
  useBrand,
  useIn,
  useLayout,
} from './ui';

const INK = '#2B1A12';
const MUTED = '#8A776B';

// ---------------------------------------------------------------- small in-phone pieces
const Btn: React.FC<{ children: React.ReactNode; delay?: number; pulse?: boolean }> = ({ children, delay = 0, pulse }) => {
  const b = useBrand();
  const p = useIn(delay);
  const frame = useCurrentFrame();
  const s = pulse ? 1 + Math.sin(frame / 5) * 0.025 : 1;
  return (
    <div
      style={{
        background: b.colors.primary,
        color: '#fff',
        borderRadius: 16,
        padding: '14px 16px',
        textAlign: 'center',
        fontWeight: 700,
        fontSize: 18,
        opacity: p,
        transform: `scale(${(0.9 + 0.1 * p) * s})`,
        boxShadow: `0 8px 20px ${alpha(b.colors.primary, 0.35)}`,
      }}
    >
      {children}
    </div>
  );
};

const Row: React.FC<{ l: React.ReactNode; r: React.ReactNode; delay?: number; bold?: boolean }> = ({ l, r, delay = 0, bold }) => {
  const p = useIn(delay);
  return (
    <div
      style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        padding: '9px 0',
        borderBottom: `1px solid ${alpha(INK, 0.07)}`,
        fontSize: 17,
        fontWeight: bold ? 700 : 500,
        opacity: p,
        transform: `translateX(${(1 - p) * 30}px)`,
      }}
    >
      <span>{l}</span>
      <span>{r}</span>
    </div>
  );
};

const Tag: React.FC<{ children: React.ReactNode; color?: string }> = ({ children, color }) => {
  const b = useBrand();
  const c = color ?? b.colors.primary;
  return (
    <span style={{ fontSize: 13, fontWeight: 700, color: c, background: alpha(c, 0.12), padding: '3px 9px', borderRadius: 20 }}>{children}</span>
  );
};

const Typing: React.FC<{ text: string; start: number; speed?: number }> = ({ text, start, speed = 1.4 }) => {
  const frame = useCurrentFrame();
  const n = Math.max(0, Math.floor((frame - start) * speed));
  const caret = frame % 16 < 8 && n < text.length + 4 ? '|' : '';
  return (
    <>
      {text.slice(0, n)}
      <span style={{ opacity: 0.6 }}>{caret}</span>
    </>
  );
};

const Ring: React.FC<{ pct: number; size: number; stroke?: number; color?: string; track?: string; children?: React.ReactNode }> = ({
  pct,
  size,
  stroke = 14,
  color,
  track,
  children,
}) => {
  const b = useBrand();
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <div style={{ position: 'relative', width: size, height: size }}>
      <svg width={size} height={size} style={{ transform: 'rotate(-90deg)' }}>
        <circle cx={size / 2} cy={size / 2} r={r} stroke={track ?? alpha(INK, 0.08)} strokeWidth={stroke} fill="none" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={color ?? b.colors.primary}
          strokeWidth={stroke}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - Math.min(1, pct))}
        />
      </svg>
      <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column' }}>{children}</div>
    </div>
  );
};

// ---------------------------------------------------------------- 1. hook
export const Hook: React.FC = () => {
  const b = useBrand();
  const frame = useCurrentFrame();
  const { square } = useLayout();
  const a = useIn(4, 14, 120);
  const c = useIn(48, 12, 90);
  const sweep = interpolate(frame, [10, 40, 60, 120], [0, 1 / 24, 1 / 24, 1], { ...clamp, easing: (x) => 1 - Math.pow(1 - x, 2) });
  const size = square ? 560 : 640;
  const r = size / 2 - 30;
  const circ = 2 * Math.PI * r;
  const arc = (from: number, to: number, color: string, w: number) => (
    <circle
      cx={size / 2}
      cy={size / 2}
      r={r}
      stroke={color}
      strokeWidth={w}
      fill="none"
      strokeLinecap="round"
      strokeDasharray={`${circ * Math.max(0, to - from)} ${circ}`}
      strokeDashoffset={-circ * from}
    />
  );
  return (
    <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', fontFamily: FONT, color: '#fff' }}>
      <div style={{ position: 'relative', width: size, height: size, transform: `scale(${0.85 + 0.15 * a})`, opacity: a }}>
        <svg width={size} height={size} style={{ transform: 'rotate(-90deg)' }}>
          {arc(0, 1, alpha('#ffffff', 0.08), 22)}
          {arc(1 / 24, Math.max(1 / 24, sweep), alpha(b.colors.accent, 0.9), 22)}
          {arc(0, Math.min(sweep, 1 / 24), b.colors.primary, 34)}
        </svg>
        <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
          <div style={{ fontSize: 34, fontWeight: 600, opacity: 0.8 }}>With you</div>
          <div style={{ fontSize: 120, fontWeight: 900, lineHeight: 1, color: shade(b.colors.primary, 0.35) }}>1 hr</div>
          <div style={{ height: 24 }} />
          <div style={{ opacity: c, transform: `translateY(${(1 - c) * 30}px)`, textAlign: 'center' }}>
            <div style={{ fontSize: 34, fontWeight: 600, opacity: 0.8 }}>On their own</div>
            <div style={{ fontSize: 150, fontWeight: 900, lineHeight: 1 }}>
              <Hi>
                <Count to={23} start={50} dur={40} /> hrs
              </Hi>
            </div>
          </div>
        </div>
      </div>
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------- 2. intro
export const Intro: React.FC = () => {
  const b = useBrand();
  const { square } = useLayout();
  const frame = useCurrentFrame();
  const l = useIn(0, 12, 100);
  const name = b.appName;
  const sub = useIn(30);
  const flash = interpolate(frame, [0, 6, 20], [0.9, 0.5, 0], clamp);
  return (
    <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', fontFamily: FONT, color: '#fff' }}>
      <AbsoluteFill style={{ background: `radial-gradient(circle, ${alpha(b.colors.accent, flash)} 0%, transparent 60%)` }} />
      <div style={{ transform: `scale(${l * 1}) rotate(${(1 - l) * -90}deg)` }}>
        <Logo size={square ? 200 : 230} glow />
      </div>
      <div style={{ display: 'flex', marginTop: 40, fontSize: square ? 120 : 150, fontWeight: 900, letterSpacing: -3 }}>
        {name.split('').map((ch, i) => {
          const p = interpolate(frame, [8 + i * 2, 20 + i * 2], [0, 1], clamp);
          return (
            <span key={i} style={{ opacity: p, transform: `translateY(${(1 - p) * 80}px)`, display: 'inline-block', whiteSpace: 'pre' }}>
              {ch}
            </span>
          );
        })}
      </div>
      {b.gymName !== b.appName && (
        <div style={{ fontFamily: SERIF, fontStyle: 'italic', fontSize: 44, opacity: sub, color: b.colors.accent, marginTop: 6 }}>by {b.gymName}</div>
      )}
      <div style={{ display: 'flex', gap: 16, marginTop: 34 }}>
        <Chip delay={34}>🤖 Android app</Chip>
        <Chip delay={40}>🍎 iPhone app</Chip>
        <Chip delay={46}>Your gym's name &amp; colours</Chip>
      </div>
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------- 3. admin
export const Admin: React.FC = () => {
  const b = useBrand();
  const frame = useCurrentFrame();
  const member = b.memberName ?? 'Priya';
  const wa = useIn(95, 13, 120);
  return (
    <Split
      left={<Pitch kicker="Admin console" title={<>Members in. <Hi>In seconds.</Hi></>} chips={['Add & deactivate', 'Map to a trainer', 'WhatsApp setup code']} />}
      right={
        <div style={{ position: 'relative' }}>
          <Phone title="Add a person">
            <Card delay={4}>
              <div style={{ fontSize: 13, color: MUTED, fontWeight: 600 }}>Full name</div>
              <div style={{ fontSize: 21, fontWeight: 600, padding: '6px 0 12px', borderBottom: `2px solid ${b.colors.primary}` }}>
                <Typing text={`${member} Sharma`} start={12} />
              </div>
              <div style={{ fontSize: 13, color: MUTED, fontWeight: 600, marginTop: 14 }}>Phone</div>
              <div style={{ fontSize: 21, fontWeight: 600, padding: '6px 0 12px', borderBottom: `1px solid ${alpha(INK, 0.15)}` }}>
                <Typing text="98450 12345" start={34} />
              </div>
              <div style={{ display: 'flex', gap: 8, marginTop: 16 }}>
                {['Client', 'Trainer', 'Admin'].map((r, i) => (
                  <div
                    key={r}
                    style={{
                      flex: 1,
                      textAlign: 'center',
                      padding: '9px 0',
                      borderRadius: 12,
                      fontWeight: 700,
                      fontSize: 15,
                      background: i === 0 && frame > 50 ? b.colors.primary : alpha(INK, 0.06),
                      color: i === 0 && frame > 50 ? '#fff' : INK,
                    }}
                  >
                    {r}
                  </div>
                ))}
              </div>
            </Card>
            <Card delay={55}>
              <div style={{ fontSize: 13, color: MUTED, fontWeight: 600 }}>Trainer</div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 8 }}>
                <div style={{ width: 36, height: 36, borderRadius: 18, background: b.colors.accent, display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800 }}>
                  {(b.trainerName ?? 'R')[0]}
                </div>
                <div style={{ fontWeight: 700, fontSize: 18 }}>{b.trainerName ?? 'Ravi'}</div>
                <div style={{ marginLeft: 'auto' }}>
                  <Tag>12 clients</Tag>
                </div>
              </div>
            </Card>
            <Btn delay={70} pulse={frame > 75 && frame < 95}>
              Save and send WhatsApp code
            </Btn>
          </Phone>
          <div
            style={{
              position: 'absolute',
              left: -330,
              top: 470,
              width: 360,
              background: '#DCF8C6',
              color: '#111',
              borderRadius: '22px 22px 22px 4px',
              padding: '16px 20px',
              fontFamily: FONT,
              fontSize: 19,
              boxShadow: `0 20px 50px ${alpha('#000', 0.45)}`,
              opacity: wa,
              transform: `translate(${(1 - wa) * 120}px, ${(1 - wa) * 60}px) scale(${0.7 + 0.3 * wa})`,
            }}
          >
            <div style={{ fontWeight: 800, color: '#128C7E', fontSize: 16, marginBottom: 4 }}>WhatsApp</div>
            Hi {member}! Your {b.appName} setup code:
            <div style={{ fontFamily: 'Consolas, monospace', fontSize: 30, fontWeight: 800, letterSpacing: 3, margin: '6px 0' }}>KX7P-M3QD</div>
            <span style={{ fontSize: 14, opacity: 0.6 }}>Works once · 7 days ✓✓</span>
          </div>
        </div>
      }
    />
  );
};

// ---------------------------------------------------------------- 4. food photo
const Thali: React.FC<{ size: number }> = ({ size }) => (
  <div
    style={{
      width: size,
      height: size,
      borderRadius: '50%',
      background: 'radial-gradient(circle, #e9e9e9 55%, #cfcfcf 56%, #f4f4f4 70%, #bdbdbd 100%)',
      position: 'relative',
    }}
  >
    {/* idlis */}
    {[
      [0.3, 0.32],
      [0.48, 0.26],
      [0.4, 0.46],
    ].map(([x, y], i) => (
      <div
        key={i}
        style={{
          position: 'absolute',
          left: x * size,
          top: y * size,
          width: size * 0.2,
          height: size * 0.16,
          borderRadius: '50%',
          background: 'radial-gradient(circle at 40% 35%, #fffdf6, #efe6cf 70%, #d9caa6)',
          boxShadow: '0 4px 8px rgba(0,0,0,0.2)',
        }}
      />
    ))}
    {/* sambar */}
    <div
      style={{
        position: 'absolute',
        left: size * 0.58,
        top: size * 0.5,
        width: size * 0.26,
        height: size * 0.26,
        borderRadius: '50%',
        background: 'radial-gradient(circle, #c8641f 0%, #a8501a 60%, #d9d9d9 62%, #bcbcbc 100%)',
      }}
    />
    {/* chutney */}
    <div
      style={{
        position: 'absolute',
        left: size * 0.22,
        top: size * 0.62,
        width: size * 0.2,
        height: size * 0.2,
        borderRadius: '50%',
        background: 'radial-gradient(circle, #f3f0e0 0%, #e8e2c4 60%, #d9d9d9 62%, #bcbcbc 100%)',
      }}
    />
  </div>
);

export const Food: React.FC = () => {
  const b = useBrand();
  const frame = useCurrentFrame();
  const scan = interpolate(frame, [20, 70], [0, 1], clamp);
  const shot = interpolate(frame, [72, 76, 90], [0, 1, 0], clamp);
  const result = useIn(88);
  const items = [
    ['Idli', '3 pieces', 210, 6],
    ['Sambar', '1 bowl', 140, 7],
    ['Coconut chutney', '2 tbsp', 90, 1],
  ] as const;
  return (
    <Split
      flip
      left={<Pitch kicker="Snap. Done." title={<>Photo of the plate → <Hi>calories & protein.</Hi></>} chips={['Knows Indian food', 'Estimated, always editable', 'Or just type it']} />}
      right={
        <Phone title="Log a meal">
          <div style={{ position: 'relative', height: 330, borderRadius: 24, overflow: 'hidden', background: '#3b2a22', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Thali size={290} />
            {frame < 88 && (
              <div
                style={{
                  position: 'absolute',
                  left: 0,
                  right: 0,
                  top: `${scan * 100}%`,
                  height: 4,
                  background: b.colors.accent,
                  boxShadow: `0 0 24px 8px ${alpha(b.colors.accent, 0.7)}`,
                }}
              />
            )}
            {['0 0', '100% 0', '0 100%', '100% 100%'].map((p, i) => (
              <div
                key={i}
                style={{
                  position: 'absolute',
                  width: 40,
                  height: 40,
                  [i % 2 ? 'right' : 'left']: 18,
                  [i > 1 ? 'bottom' : 'top']: 18,
                  borderColor: '#fff',
                  borderStyle: 'solid',
                  borderWidth: `${i > 1 ? 0 : 4}px ${i % 2 ? 4 : 0}px ${i > 1 ? 4 : 0}px ${i % 2 ? 0 : 4}px`,
                  borderRadius: 6,
                }}
              />
            ))}
            <AbsoluteFill style={{ background: '#fff', opacity: shot }} />
          </div>
          <div style={{ opacity: result, transform: `translateY(${(1 - result) * 40}px)`, marginTop: 12 }}>
            <Card>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                <b style={{ fontSize: 18 }}>Breakfast</b>
                <Tag color={shade(b.colors.accent, -0.3)}>Estimated</Tag>
              </div>
              {items.map(([n, p, k], i) => (
                <Row key={n} delay={92 + i * 8} l={<><b>{n}</b> <span style={{ color: MUTED, fontSize: 14 }}>{p}</span></>} r={<>{k} kcal</>} />
              ))}
              <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 10, fontSize: 20, fontWeight: 800 }}>
                <span>Total</span>
                <span style={{ color: b.colors.primary }}>
                  <Count to={440} start={95} dur={40} /> kcal · <Count to={14} start={95} dur={40} /> g protein
                </span>
              </div>
            </Card>
          </div>
        </Phone>
      }
    />
  );
};

// ---------------------------------------------------------------- 5. portion
export const Portion: React.FC = () => {
  const b = useBrand();
  const frame = useCurrentFrame();
  const fill = interpolate(frame, [10, 60], [0, 0.62], { ...clamp, easing: (x) => 1 - Math.pow(1 - x, 3) });
  return (
    <Split
      left={<Pitch kicker="How much should I eat?" title={<>The <Hi>right portion</Hi>, every meal.</>} chips={['Fits the day’s target', 'Real amounts: ½ chapati', 'One tap to log']} />}
      right={
        <Phone title="Lunch">
          <Card delay={2} style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
            <Ring pct={fill} size={130} color={b.colors.primary}>
              <div style={{ fontSize: 26, fontWeight: 800 }}>
                <Count to={640} start={10} dur={45} />
              </div>
              <div style={{ fontSize: 12, color: MUTED }}>kcal left</div>
            </Ring>
            <div style={{ fontSize: 16, lineHeight: 1.5 }}>
              <div>
                <b>Lunch budget</b>
              </div>
              <div style={{ color: MUTED }}>Protein still needed</div>
              <div style={{ fontSize: 24, fontWeight: 800, color: b.colors.primary }}>
                <Count to={38} start={20} dur={40} /> g
              </div>
            </div>
          </Card>
          <Card delay={30}>
            <div style={{ fontWeight: 800, fontSize: 18, marginBottom: 6 }}>Eat this much</div>
            <Row delay={36} l="Chapati" r={<><s style={{ color: MUTED }}>3</s> → <b>2</b></>} />
            <Row delay={42} l="Rajma" r={<><b>1 bowl</b></>} />
            <Row delay={48} l="Rice" r={<><s style={{ color: MUTED }}>1 cup</s> → <b>½ cup</b></>} />
            <Row delay={54} l={<span style={{ color: b.colors.primary, fontWeight: 700 }}>+ Add curd</span>} r={<Tag>+9 g protein</Tag>} />
          </Card>
          <Btn delay={66}>Log this portion</Btn>
        </Phone>
      }
    />
  );
};

// ---------------------------------------------------------------- 6. workouts
const Body: React.FC<{ glow: number; color: string }> = ({ glow, color }) => {
  const g = (k: number) => alpha(color, 0.15 + 0.85 * Math.min(1, glow * k));
  const base = alpha(INK, 0.12);
  return (
    <svg width="150" height="260" viewBox="0 0 150 260">
      <circle cx="75" cy="22" r="17" fill={base} />
      <rect x="45" y="44" width="60" height="46" rx="14" fill={g(1)} />
      <rect x="49" y="92" width="52" height="46" rx="10" fill={g(0.6)} />
      <rect x="22" y="48" width="20" height="70" rx="10" fill={g(0.8)} />
      <rect x="108" y="48" width="20" height="70" rx="10" fill={g(0.8)} />
      <rect x="16" y="120" width="18" height="56" rx="9" fill={base} />
      <rect x="116" y="120" width="18" height="56" rx="9" fill={base} />
      <rect x="50" y="140" width="23" height="72" rx="11" fill={g(0.35)} />
      <rect x="77" y="140" width="23" height="72" rx="11" fill={g(0.35)} />
      <rect x="52" y="214" width="19" height="40" rx="9" fill={base} />
      <rect x="79" y="214" width="19" height="40" rx="9" fill={base} />
    </svg>
  );
};

export const Workouts: React.FC = () => {
  const b = useBrand();
  const frame = useCurrentFrame();
  const days = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
  const rest = interpolate(frame, [60, 330], [90, 0], clamp);
  const glow = interpolate(frame, [70, 160], [0, 1], clamp);
  const sets = [
    ['Bench press', '40 kg × 8'],
    ['Bench press', '42.5 kg × 6'],
    ['Incline DB press', '14 kg × 10'],
  ];
  return (
    <Split
      flip
      left={<Pitch kicker="Workouts" title={<>Weekly plans. <Hi>Every set logged.</Hi></>} chips={['~150 exercises', 'Rest timer', 'Muscle map', 'Personal bests']} />}
      right={
        <Phone title="Push day">
          <Card delay={2} style={{ padding: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              {days.map((d, i) => {
                const done = i < 2 || (i === 2 && frame > 50);
                const rest = i === 3 || i === 6;
                return (
                  <div
                    key={i}
                    style={{
                      width: 40,
                      height: 40,
                      borderRadius: 20,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontWeight: 800,
                      fontSize: 15,
                      background: done ? b.colors.primary : rest ? 'transparent' : alpha(INK, 0.06),
                      color: done ? '#fff' : rest ? MUTED : INK,
                      border: i === 2 ? `2px solid ${b.colors.accent}` : 'none',
                    }}
                  >
                    {done ? '✓' : d}
                  </div>
                );
              })}
            </div>
          </Card>
          <Card delay={10}>
            {sets.map(([n, s], i) => {
              const on = frame > 22 + i * 14;
              return (
                <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 0', borderBottom: `1px solid ${alpha(INK, 0.07)}` }}>
                  <div
                    style={{
                      width: 28,
                      height: 28,
                      borderRadius: 14,
                      background: on ? '#2E9E5B' : alpha(INK, 0.08),
                      color: '#fff',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontWeight: 900,
                      transform: `scale(${on ? 1 : 0.8})`,
                    }}
                  >
                    {on ? '✓' : ''}
                  </div>
                  <div style={{ flex: 1, fontWeight: 600, fontSize: 16 }}>{n}</div>
                  <b style={{ fontSize: 16 }}>{s}</b>
                </div>
              );
            })}
          </Card>
          <div style={{ display: 'flex', gap: 12 }}>
            <Card delay={40} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
              <Ring pct={rest / 90} size={120} stroke={10} color={b.colors.accent}>
                <div style={{ fontSize: 30, fontWeight: 800 }}>{Math.ceil(rest)}s</div>
                <div style={{ fontSize: 12, color: MUTED }}>rest</div>
              </Ring>
            </Card>
            <Card delay={55} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', padding: 8 }}>
              <div style={{ transform: 'scale(0.62)', margin: '-48px 0' }}>
                <Body glow={glow} color={b.colors.primary} />
              </div>
              <div style={{ fontSize: 13, fontWeight: 700 }}>
                Chest <Count to={80} start={70} dur={80} suffix="%" />
              </div>
            </Card>
          </div>
        </Phone>
      }
    />
  );
};

// ---------------------------------------------------------------- 7. burn
export const Burn: React.FC = () => {
  const b = useBrand();
  const { square } = useLayout();
  const frame = useCurrentFrame();
  const big = useIn(40, 12, 90);
  const src = (label: string, icon: string, delay: number, x: number) => {
    const p = useIn(delay);
    return (
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 14,
          padding: '18px 26px',
          borderRadius: 24,
          background: alpha('#ffffff', 0.08),
          border: `1.5px solid ${alpha('#ffffff', 0.15)}`,
          fontSize: 30,
          fontWeight: 700,
          opacity: p,
          transform: `translateX(${(1 - p) * x}px)`,
        }}
      >
        <span style={{ fontSize: 40 }}>{icon}</span> {label}
      </div>
    );
  };
  const dot = (i: number) => {
    const t = ((frame - 20 - i * 6) % 40) / 40;
    return frame > 20 + i * 6 ? t : -1;
  };
  return (
    <AbsoluteFill style={{ fontFamily: FONT, color: '#fff', alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ position: 'absolute', top: square ? 80 : 90, textAlign: 'center', width: '100%' }}>
        <Pitch align="center" kicker="Calories burnt" title={<>From their phone & watch. <Hi>Counted once.</Hi></>} />
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: square ? 30 : 90, marginTop: square ? 260 : 220, flexDirection: square ? 'column' : 'row' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          {src('Health Connect', '🤖', 10, -200)}
          {src('Apple Health', '⌚', 18, -200)}
        </div>
        {!square && (
          <div style={{ position: 'relative', width: 200, height: 10 }}>
            {[0, 1, 2, 3, 4].map((i) => {
              const t = dot(i);
              return t < 0 ? null : (
                <div
                  key={i}
                  style={{ position: 'absolute', left: t * 200, top: -6, width: 22, height: 22, borderRadius: 11, background: b.colors.accent, boxShadow: `0 0 20px ${b.colors.accent}`, opacity: 1 - t }}
                />
              );
            })}
          </div>
        )}
        <div
          style={{
            padding: '34px 50px',
            borderRadius: 36,
            background: `linear-gradient(145deg, ${b.colors.primary}, ${shade(b.colors.primary, -0.35)})`,
            boxShadow: `0 30px 80px ${alpha(b.colors.primary, 0.5)}`,
            transform: `scale(${0.7 + 0.3 * big})`,
            opacity: big,
            textAlign: 'center',
          }}
        >
          <div style={{ fontSize: 28, opacity: 0.85, fontWeight: 600 }}>Burnt today</div>
          <div style={{ fontSize: 110, fontWeight: 900, lineHeight: 1.05 }}>
            <Count to={2160} start={44} dur={50} />
          </div>
          <div style={{ fontSize: 26, opacity: 0.9 }}>
            Active <Count to={540} start={44} dur={50} /> · Resting <Count to={1620} start={44} dur={50} />
          </div>
        </div>
      </div>
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------- 8. AI coach
const Bubble: React.FC<{ me?: boolean; delay: number; children: React.ReactNode; kn?: boolean }> = ({ me, delay, children }) => {
  const b = useBrand();
  const p = useIn(delay, 14, 150);
  return (
    <div style={{ display: 'flex', justifyContent: me ? 'flex-end' : 'flex-start', marginBottom: 10, opacity: p, transform: `translateY(${(1 - p) * 30}px) scale(${0.85 + 0.15 * p})` }}>
      <div
        style={{
          maxWidth: '82%',
          padding: '11px 15px',
          borderRadius: me ? '20px 20px 4px 20px' : '20px 20px 20px 4px',
          background: me ? b.colors.primary : '#fff',
          color: me ? '#fff' : INK,
          fontSize: 16.5,
          lineHeight: 1.35,
          boxShadow: `0 4px 12px ${alpha(INK, 0.08)}`,
        }}
      >
        {children}
      </div>
    </div>
  );
};

export const Coach: React.FC = () => {
  const b = useBrand();
  const frame = useCurrentFrame();
  const approve = useIn(150, 14, 120);
  const tapped = frame > 205;
  return (
    <Split
      left={<Pitch kicker="AI coach" title={<>Answers 24×7. <Hi>Your trainers decide.</Hi></>} chips={['English & ಕನ್ನಡ', 'Morning & evening nudges', 'Trainer approves changes']} />}
      right={
        <div style={{ position: 'relative' }}>
          <Phone title="Ask coach">
            <div style={{ paddingTop: 6 }}>
              <Bubble me delay={6}>Can I have biryani tonight? 🍛</Bubble>
              <Bubble delay={30}>
                Yes! One plate fits today – you have 720 kcal left. Add raita for extra protein 💪
              </Bubble>
              <Bubble me delay={70}>ನಾಳೆ ಬೆಳಿಗ್ಗೆ ಯಾವ ವ್ಯಾಯಾಮ?</Bubble>
              <Bubble delay={95}>ನಾಳೆ: Push day – 6 ವ್ಯಾಯಾಮಗಳು, ಸುಮಾರು 45 ನಿಮಿಷ 🔥</Bubble>
              {frame > 25 && frame < 30 && <div style={{ fontSize: 13, color: MUTED }}>Coach is typing…</div>}
            </div>
          </Phone>
          <div
            style={{
              position: 'absolute',
              left: -260,
              bottom: 70,
              width: 380,
              background: '#fff',
              borderRadius: 26,
              padding: 22,
              fontFamily: FONT,
              color: INK,
              boxShadow: `0 30px 70px ${alpha('#000', 0.5)}`,
              opacity: approve,
              transform: `translateX(${(1 - approve) * -150}px) rotate(${(1 - approve) * -6}deg)`,
            }}
          >
            <div style={{ fontSize: 14, fontWeight: 800, color: b.colors.primary, letterSpacing: 1 }}>SUGGESTION FOR {(b.trainerName ?? 'Ravi').toUpperCase()}</div>
            <div style={{ fontSize: 19, fontWeight: 700, margin: '8px 0 4px' }}>Raise protein target</div>
            <div style={{ fontSize: 16, color: MUTED }}>{b.memberName ?? 'Priya'} · 85 g → 95 g a day</div>
            <div style={{ display: 'flex', gap: 10, marginTop: 14 }}>
              <div
                style={{
                  flex: 1,
                  textAlign: 'center',
                  padding: '11px 0',
                  borderRadius: 14,
                  fontWeight: 800,
                  background: tapped ? '#2E9E5B' : b.colors.primary,
                  color: '#fff',
                  transform: `scale(${frame > 198 && frame < 206 ? 0.92 : 1})`,
                }}
              >
                {tapped ? 'Approved ✓' : 'Approve'}
              </div>
              <div style={{ flex: 1, textAlign: 'center', padding: '11px 0', borderRadius: 14, fontWeight: 700, background: alpha(INK, 0.06) }}>Not now</div>
            </div>
          </div>
        </div>
      }
    />
  );
};

// ---------------------------------------------------------------- 9. trainer dashboard
export const Trainer: React.FC = () => {
  const b = useBrand();
  const people = [
    ['Arjun', 'No food logged in 2 days', '#D0402B'],
    ['Meena', 'Eating 62% of target', '#D88A12'],
    [b.memberName ?? 'Priya', 'Missed 2 planned workouts', '#D88A12'],
    ['Kiran', 'Weekly summary ready', '#2E9E5B'],
  ];
  return (
    <Split
      flip
      left={<Pitch kicker={`${b.trainerName ?? 'Trainer'}’s morning`} title={<>See who <Hi>needs you</Hi> – first.</>} chips={['Smart flags', 'Weekly AI summaries', 'Log a workout for them']} />}
      right={
        <Phone title="Clients">
          {people.map(([n, f, c], i) => (
            <Card key={n} delay={6 + i * 10} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: 14 }}>
              <div style={{ width: 46, height: 46, borderRadius: 23, background: alpha(b.colors.primary, 0.15), color: b.colors.primary, fontWeight: 800, fontSize: 19, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                {n[0]}
              </div>
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: 800, fontSize: 18 }}>{n}</div>
                <div style={{ fontSize: 14.5, color: c, fontWeight: 600 }}>● {f}</div>
              </div>
            </Card>
          ))}
          <Card delay={55} style={{ background: `linear-gradient(145deg, ${b.colors.primary}, ${shade(b.colors.primary, -0.3)})`, color: '#fff' }}>
            <div style={{ fontSize: 13, fontWeight: 800, letterSpacing: 1, opacity: 0.85 }}>WEEK IN REVIEW · DRAFT</div>
            <div style={{ fontSize: 16, marginTop: 6, lineHeight: 1.4 }}>Kiran logged food 6 of 7 days and trained 4 times. Average 1,980 kcal vs 2,000 target…</div>
            <div style={{ marginTop: 10, display: 'inline-block', background: '#fff', color: b.colors.primary, fontWeight: 800, padding: '7px 14px', borderRadius: 12 }}>Share</div>
          </Card>
        </Phone>
      }
    />
  );
};

// ---------------------------------------------------------------- 10. sessions + reminders
export const Sessions: React.FC = () => {
  const b = useBrand();
  const { fps } = useVideoConfig();
  const n1 = useIn(40, 13, 140);
  const n2 = useIn(70, 13, 140);
  const note = (p: number, icon: string, title: string, body: string, top: number) => (
    <div
      style={{
        position: 'absolute',
        left: 18,
        right: 18,
        top,
        background: alpha('#ffffff', 0.96),
        borderRadius: 20,
        padding: '12px 14px',
        display: 'flex',
        gap: 12,
        alignItems: 'center',
        boxShadow: `0 14px 30px ${alpha('#000', 0.25)}`,
        transform: `translateY(${(1 - p) * -140}px)`,
        opacity: p,
        zIndex: 5,
      }}
    >
      <Logo size={36} />
      <div>
        <div style={{ fontWeight: 800, fontSize: 15 }}>
          {icon} {title}
        </div>
        <div style={{ fontSize: 14, color: MUTED }}>{body}</div>
      </div>
    </div>
  );
  void fps;
  return (
    <Split
      left={<Pitch kicker="Sessions & reminders" title={<>Classes booked. <Hi>Nudges on time.</Hi></>} chips={['In person or Google Meet', 'Calendar invites', 'Meal & workout reminders']} />}
      right={
        <Phone>
          {note(n1, '🍛', 'Time to log your lunch', 'Snap your plate – it takes 5 seconds', 52)}
          {note(n2, '🏋️', 'Session in 15 minutes', `Strength class with ${b.trainerName ?? 'Ravi'}`, 136)}
          <div style={{ height: 250 }} />
          <Card delay={4}>
            <div style={{ fontSize: 13, color: MUTED, fontWeight: 700, letterSpacing: 1 }}>NEXT SESSION</div>
            <div style={{ fontSize: 22, fontWeight: 800, margin: '6px 0' }}>Strength class</div>
            <div style={{ fontSize: 16, color: MUTED }}>Today · 6:30 PM · 45 min · Google Meet</div>
            <div style={{ marginTop: 14 }}>
              <Btn delay={20} pulse>
                Join
              </Btn>
            </div>
          </Card>
        </Phone>
      }
    />
  );
};

// ---------------------------------------------------------------- 11. montage
export const More: React.FC = () => {
  const b = useBrand();
  const { square } = useLayout();
  const frame = useCurrentFrame();
  const tile = (i: number, children: React.ReactNode, label: string) => {
    const p = useIn(6 + i * 8, 14, 120);
    return (
      <div
        style={{
          width: square ? 440 : 380,
          height: square ? 300 : 340,
          borderRadius: 32,
          background: alpha('#ffffff', 0.07),
          border: `1.5px solid ${alpha('#ffffff', 0.14)}`,
          padding: 26,
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          opacity: p,
          transform: `translateY(${(1 - p) * 80}px) rotateX(${(1 - p) * 30}deg)`,
          backdropFilter: 'blur(10px)',
        }}
      >
        <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{children}</div>
        <div style={{ fontSize: 28, fontWeight: 800, color: '#fff' }}>{label}</div>
      </div>
    );
  };
  const pts = [80, 79.4, 79.6, 78.8, 78.5, 77.9, 77.6, 77.0];
  const draw = interpolate(frame, [20, 70], [0, 1], clamp);
  const path = pts.map((v, i) => `${i ? 'L' : 'M'} ${i * 44} ${(80.5 - v) * 50}`).join(' ');
  const glasses = Math.floor(interpolate(frame, [30, 90], [0, 6], clamp));
  return (
    <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', fontFamily: FONT, color: '#fff' }}>
      <div style={{ display: 'grid', gridTemplateColumns: square ? 'repeat(2, auto)' : 'repeat(4, auto)', gap: 26, marginTop: square ? 60 : 120 }}>
        {tile(
          0,
          <svg width="310" height="170" viewBox="-10 -10 330 190">
            <path d={path} stroke={b.colors.accent} strokeWidth="7" fill="none" strokeLinecap="round" strokeDasharray="600" strokeDashoffset={600 * (1 - draw)} />
            <text x="200" y="20" fill="#fff" fontSize="30" fontWeight="800" fontFamily={FONT} opacity={draw}>
              −3.0 kg
            </text>
          </svg>,
          'Progress',
        )}
        {tile(
          1,
          <div style={{ display: 'flex', gap: 8 }}>
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} style={{ width: 30, height: 60, borderRadius: '4px 4px 10px 10px', border: `3px solid ${alpha('#fff', 0.5)}`, position: 'relative', overflow: 'hidden' }}>
                <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height: i < glasses ? '100%' : '0%', background: '#4FB3E8' }} />
              </div>
            ))}
          </div>,
          'Water',
        )}
        {tile(
          2,
          <div style={{ fontSize: 110 }}>{frame % 60 < 30 ? '📶' : '✈️'}</div>,
          'Works offline',
        )}
        {tile(
          3,
          <div style={{ fontSize: 110 }}>🔒</div>,
          'Private by design',
        )}
      </div>
      <div style={{ position: 'absolute', top: square ? 60 : 110, width: '100%', textAlign: 'center' }}>
        <div style={{ fontSize: square ? 56 : 70, fontWeight: 800, opacity: useIn(0) }}>
          …and <Hi>so much more.</Hi>
        </div>
      </div>
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------- 12. outro
export const Outro: React.FC = () => {
  const b = useBrand();
  const { square } = useLayout();
  const frame = useCurrentFrame();
  const l = useIn(0, 12, 90);
  const t = useIn(18);
  const c = useIn(40);
  const contact = [b.contact?.phone && `📞 ${b.contact.phone}`, b.contact?.website && `🌐 ${b.contact.website}`, b.contact?.instagram && `📷 ${b.contact.instagram}`].filter(Boolean) as string[];
  return (
    <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', fontFamily: FONT, color: '#fff', textAlign: 'center' }}>
      <div style={{ transform: `scale(${l})` }}>
        <Logo size={square ? 170 : 190} glow />
      </div>
      <div style={{ fontSize: square ? 96 : 120, fontWeight: 900, letterSpacing: -2, marginTop: 30, opacity: l }}>{b.gymName}</div>
      <div style={{ fontFamily: SERIF, fontStyle: 'italic', fontSize: square ? 40 : 50, color: b.colors.accent, opacity: t, transform: `translateY(${(1 - t) * 20}px)`, padding: '0 60px' }}>
        {b.tagline}
      </div>
      <div
        style={{
          marginTop: 44,
          padding: '22px 48px',
          borderRadius: 60,
          background: `linear-gradient(90deg, ${b.colors.primary}, ${shade(b.colors.primary, 0.15)})`,
          fontSize: 36,
          fontWeight: 800,
          opacity: c,
          transform: `scale(${(0.8 + 0.2 * c) * (1 + Math.sin(frame / 6) * 0.02)})`,
          boxShadow: `0 20px 60px ${alpha(b.colors.primary, 0.55)}`,
        }}
      >
        {b.cta ?? `Join ${b.gymName}`}
      </div>
      {contact.length > 0 && <div style={{ display: 'flex', gap: 36, marginTop: 34, fontSize: 30, opacity: c, flexWrap: 'wrap', justifyContent: 'center' }}>{contact.map((x) => <span key={x}>{x}</span>)}</div>}
      {b.appName !== 'FitCoach' || b.gymName !== 'FitCoach' ? (
        <div style={{ position: 'absolute', bottom: 50, fontSize: 22, opacity: 0.55 * c, letterSpacing: 2 }}>POWERED BY FITCOACH</div>
      ) : null}
    </AbsoluteFill>
  );
};
