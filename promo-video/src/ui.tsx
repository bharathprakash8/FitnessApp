import React, { createContext, useContext } from 'react';
import {
  AbsoluteFill,
  Img,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import type { Brand } from './types';

export const FONT = '"Segoe UI Variable Display", "Segoe UI", system-ui, sans-serif';
export const SERIF = 'Georgia, "Times New Roman", serif';

export const BrandCtx = createContext<Brand>(null as unknown as Brand);
export const useBrand = () => useContext(BrandCtx);

export const useLayout = () => {
  const { width, height } = useVideoConfig();
  return { square: height >= width * 0.9, width, height };
};

/** 0→1 spring that starts `delay` frames into the current sequence. */
export function useIn(delay = 0, damping = 18, stiffness = 120) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return spring({ frame: frame - delay, fps, config: { damping, stiffness, mass: 0.8 } });
}

export const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;

/** Hex colour with alpha. */
export function alpha(hex: string, a: number) {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.replace(/./g, (c) => c + c) : h, 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}

/** Lighter/darker version of a hex colour (amount −1…1). */
export function shade(hex: string, amount: number) {
  const h = hex.replace('#', '');
  const n = parseInt(h, 16);
  const ch = (v: number) =>
    Math.round(amount < 0 ? v * (1 + amount) : v + (255 - v) * amount)
      .toString(16)
      .padStart(2, '0');
  return `#${ch((n >> 16) & 255)}${ch((n >> 8) & 255)}${ch(n & 255)}`;
}

/** Animated dark background with brand-coloured light blobs, grid and particles. */
export const Background: React.FC = () => {
  const b = useBrand();
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const t = frame / 30;
  const blob = (x: number, y: number, r: number, c: string, sp: number, ph: number) => (
    <div
      style={{
        position: 'absolute',
        left: x * width + Math.sin(t * sp + ph) * 120 - r,
        top: y * height + Math.cos(t * sp * 0.8 + ph) * 90 - r,
        width: r * 2,
        height: r * 2,
        borderRadius: '50%',
        background: `radial-gradient(circle, ${alpha(c, 0.55)} 0%, ${alpha(c, 0)} 70%)`,
        filter: 'blur(30px)',
      }}
    />
  );
  return (
    <AbsoluteFill style={{ background: b.colors.dark, overflow: 'hidden' }}>
      {blob(0.15, 0.2, 520, b.colors.primary, 0.35, 0)}
      {blob(0.85, 0.75, 600, b.colors.primary, 0.28, 2)}
      {blob(0.7, 0.15, 380, b.colors.accent, 0.42, 4)}
      {blob(0.3, 0.9, 340, b.colors.accent, 0.3, 1)}
      <AbsoluteFill
        style={{
          backgroundImage: `linear-gradient(${alpha('#ffffff', 0.04)} 1px, transparent 1px), linear-gradient(90deg, ${alpha('#ffffff', 0.04)} 1px, transparent 1px)`,
          backgroundSize: '80px 80px',
          backgroundPosition: `0px ${(frame * 0.6) % 80}px`,
          maskImage: 'radial-gradient(ellipse at center, black 30%, transparent 75%)',
        }}
      />
      {Array.from({ length: 36 }).map((_, i) => {
        const x = ((i * 977) % 1000) / 1000;
        const sp = 0.3 + ((i * 37) % 10) / 12;
        const y = 1 - ((((i * 613) % 1000) / 1000 + (t * sp) / 14) % 1);
        const s = 2 + (i % 4);
        return (
          <div
            key={i}
            style={{
              position: 'absolute',
              left: x * width,
              top: y * height,
              width: s,
              height: s,
              borderRadius: s,
              background: i % 3 ? alpha('#ffffff', 0.35) : alpha(b.colors.accent, 0.8),
              boxShadow: `0 0 ${s * 4}px ${i % 3 ? alpha('#ffffff', 0.4) : b.colors.accent}`,
            }}
          />
        );
      })}
      <AbsoluteFill style={{ background: `radial-gradient(ellipse at center, transparent 50%, ${alpha('#000000', 0.55)} 100%)` }} />
    </AbsoluteFill>
  );
};

/** The gym's logo, or a ring monogram in the brand colours when there is none. */
export const Logo: React.FC<{ size: number; glow?: boolean }> = ({ size, glow }) => {
  const b = useBrand();
  const frame = useCurrentFrame();
  if (b.logoFile)
    return (
      <Img
        src={staticFile(b.logoFile)}
        style={{ width: size, height: size, objectFit: 'contain', filter: glow ? `drop-shadow(0 0 30px ${alpha(b.colors.accent, 0.6)})` : undefined }}
      />
    );
  // Ascent ring: ring open at the top, accent chevron rising into the gap.
  return (
    <div
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.24,
        background: `linear-gradient(145deg, ${shade(b.colors.primary, 0.08)}, ${shade(b.colors.primary, -0.25)})`,
        boxShadow: glow ? `0 0 ${size * 0.5}px ${alpha(b.colors.primary, 0.7)}` : `0 ${size * 0.06}px ${size * 0.2}px ${alpha('#000', 0.35)}`,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <svg width={size * 0.72} height={size * 0.72} viewBox="0 0 100 100">
        <path
          d="M 62 14 A 38 38 0 1 1 38 14"
          fill="none"
          stroke={b.colors.light}
          strokeWidth="9"
          strokeLinecap="round"
          strokeDasharray="220"
          strokeDashoffset={interpolate(frame, [0, 40], [220, 0], clamp)}
        />
        <path d="M 30 62 L 50 40 L 70 62" fill="none" stroke={b.colors.light} strokeWidth="9" strokeLinecap="round" strokeLinejoin="round" opacity={0.85} />
        <path d="M 30 44 L 50 20 L 70 44" fill="none" stroke={b.colors.accent} strokeWidth="10" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </div>
  );
};

/** A modern phone with the app inside. */
export const Phone: React.FC<{
  children: React.ReactNode;
  scale?: number;
  tilt?: number;
  title?: string;
}> = ({ children, scale = 1, tilt = 0, title }) => {
  const b = useBrand();
  const W = 400;
  const H = 820;
  return (
    <div
      style={{
        width: W,
        height: H,
        transform: `scale(${scale}) perspective(1600px) rotateY(${tilt}deg)`,
        borderRadius: 64,
        padding: 14,
        background: 'linear-gradient(145deg, #3a3a3e, #0d0d0f)',
        boxShadow: `0 60px 120px ${alpha('#000', 0.6)}, 0 0 0 2px ${alpha('#ffffff', 0.08)}, 0 0 90px ${alpha(b.colors.primary, 0.35)}`,
        flexShrink: 0,
      }}
    >
      <div
        style={{
          width: '100%',
          height: '100%',
          borderRadius: 52,
          overflow: 'hidden',
          background: b.colors.light,
          position: 'relative',
          fontFamily: FONT,
          color: '#2B1A12',
        }}
      >
        <div style={{ height: 44, display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 30px', fontSize: 15, fontWeight: 600 }}>
          <span>9:41</span>
          <div style={{ width: 110, height: 30, borderRadius: 20, background: '#000', marginTop: 4 }} />
          <span>●●● ▮</span>
        </div>
        {title && (
          <div style={{ padding: '6px 22px 10px', display: 'flex', alignItems: 'center', gap: 10 }}>
            <Logo size={30} />
            <div style={{ fontFamily: SERIF, fontSize: 26, fontWeight: 700 }}>{title}</div>
          </div>
        )}
        <div style={{ padding: '0 18px' }}>{children}</div>
      </div>
    </div>
  );
};

/** White card inside the phone. */
export const Card: React.FC<{ children: React.ReactNode; style?: React.CSSProperties; delay?: number }> = ({ children, style, delay = 0 }) => {
  const p = useIn(delay);
  return (
    <div
      style={{
        background: '#fff',
        borderRadius: 20,
        padding: 16,
        marginBottom: 12,
        boxShadow: `0 6px 18px ${alpha('#2B1A12', 0.08)}`,
        opacity: p,
        transform: `translateY(${(1 - p) * 40}px) scale(${0.96 + 0.04 * p})`,
        ...style,
      }}
    >
      {children}
    </div>
  );
};

/** A number that counts up. */
export const Count: React.FC<{ to: number; from?: number; start?: number; dur?: number; suffix?: string; dec?: number }> = ({
  to,
  from = 0,
  start = 0,
  dur = 30,
  suffix = '',
  dec = 0,
}) => {
  const frame = useCurrentFrame();
  const v = interpolate(frame, [start, start + dur], [from, to], { ...clamp, easing: (x) => 1 - Math.pow(1 - x, 3) });
  return (
    <>
      {v.toLocaleString('en-IN', { minimumFractionDigits: dec, maximumFractionDigits: dec })}
      {suffix}
    </>
  );
};

/** Left/right text block: small label, big headline, feature chips. */
export const Pitch: React.FC<{ kicker: string; title: React.ReactNode; chips?: string[]; align?: 'left' | 'center' }> = ({
  kicker,
  title,
  chips = [],
  align = 'left',
}) => {
  const b = useBrand();
  const { square } = useLayout();
  const k = useIn(2);
  const h = useIn(6, 16, 90);
  return (
    <div style={{ fontFamily: FONT, color: '#fff', textAlign: align, maxWidth: align === 'center' ? 1500 : square ? 960 : 760, margin: align === 'center' ? '0 auto' : undefined }}>
      <div
        style={{
          display: 'inline-block',
          fontSize: square ? 24 : 26,
          fontWeight: 700,
          letterSpacing: 4,
          textTransform: 'uppercase',
          color: b.colors.accent,
          opacity: k,
          transform: `translateX(${(1 - k) * -40}px)`,
          marginBottom: 14,
        }}
      >
        {kicker}
      </div>
      <div
        style={{
          fontSize: square ? 64 : 76,
          fontWeight: 800,
          lineHeight: 1.04,
          letterSpacing: -1.5,
          opacity: h,
          transform: `translateY(${(1 - h) * 60}px)`,
          textShadow: `0 8px 40px ${alpha('#000', 0.4)}`,
        }}
      >
        {title}
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, marginTop: 28, justifyContent: align === 'center' ? 'center' : 'flex-start' }}>
        {chips.map((c, i) => (
          <Chip key={c} delay={18 + i * 7}>
            {c}
          </Chip>
        ))}
      </div>
    </div>
  );
};

export const Chip: React.FC<{ children: React.ReactNode; delay?: number }> = ({ children, delay = 0 }) => {
  const b = useBrand();
  const p = useIn(delay, 14, 140);
  const { square } = useLayout();
  return (
    <div
      style={{
        padding: square ? '10px 20px' : '12px 22px',
        borderRadius: 40,
        background: alpha('#ffffff', 0.08),
        border: `1.5px solid ${alpha(b.colors.accent, 0.55)}`,
        color: '#fff',
        fontSize: square ? 24 : 26,
        fontWeight: 600,
        backdropFilter: 'blur(8px)',
        opacity: p,
        transform: `scale(${0.6 + 0.4 * p})`,
      }}
    >
      {children}
    </div>
  );
};

/** Highlight word inside a headline. */
export const Hi: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const b = useBrand();
  return (
    <span
      style={{
        background: `linear-gradient(90deg, ${b.colors.accent}, ${shade(b.colors.primary, 0.25)})`,
        WebkitBackgroundClip: 'text',
        color: 'transparent',
      }}
    >
      {children}
    </span>
  );
};

/** Standard scene: pitch on one side, phone on the other (stacked in square). */
export const Split: React.FC<{ left: React.ReactNode; right: React.ReactNode; flip?: boolean }> = ({ left, right, flip }) => {
  const { square } = useLayout();
  const enter = useIn(0, 20, 80);
  const frame = useCurrentFrame();
  const float = Math.sin(frame / 22) * 8;
  if (square)
    return (
      <AbsoluteFill style={{ alignItems: 'center', paddingTop: 100 }}>
        <div style={{ padding: '0 60px', alignSelf: 'stretch', transform: 'scale(0.86)', transformOrigin: 'top left' }}>{left}</div>
        <div style={{ position: 'absolute', top: 330, transformOrigin: 'top center', transform: `translateY(${(1 - enter) * 400 + float}px) scale(0.68)` }}>{right}</div>
      </AbsoluteFill>
    );
  return (
    <AbsoluteFill style={{ flexDirection: flip ? 'row-reverse' : 'row', alignItems: 'center', justifyContent: 'space-between', padding: '0 150px 60px' }}>
      <div style={{ flex: 1, display: 'flex', justifyContent: flip ? 'flex-end' : 'flex-start' }}>{left}</div>
      <div style={{ transform: `translateY(${(1 - enter) * 500 + float}px) rotate(${(1 - enter) * (flip ? -8 : 8)}deg)` }}>{right}</div>
    </AbsoluteFill>
  );
};
