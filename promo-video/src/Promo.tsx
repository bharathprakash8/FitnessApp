import React from 'react';
import { AbsoluteFill, Audio, interpolate, Sequence, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import * as S from './scenes';
import type { PromoProps, SceneTiming } from './types';
import { alpha, Background, BrandCtx, clamp, FONT, Logo, useBrand, useLayout } from './ui';

const SCENE: Record<string, React.FC> = {
  hook: S.Hook,
  intro: S.Intro,
  admin: S.Admin,
  food: S.Food,
  portion: S.Portion,
  workouts: S.Workouts,
  burn: S.Burn,
  coach: S.Coach,
  trainer: S.Trainer,
  sessions: S.Sessions,
  more: S.More,
  outro: S.Outro,
};

/** Each scene zooms in, and blurs out at its end. */
const Shot: React.FC<{ len: number; children: React.ReactNode; last: boolean }> = ({ len, children, last }) => {
  const f = useCurrentFrame();
  const inP = interpolate(f, [0, 12], [0, 1], clamp);
  const outP = last ? 0 : interpolate(f, [len - 10, len], [0, 1], clamp);
  return (
    <AbsoluteFill
      style={{
        opacity: inP * (1 - outP),
        transform: `scale(${1.06 - 0.06 * inP - 0.05 * outP})`,
        filter: outP > 0 ? `blur(${outP * 14}px)` : inP < 1 ? `blur(${(1 - inP) * 10}px)` : undefined,
      }}
    >
      {children}
    </AbsoluteFill>
  );
};

/** Subtitles: the line with words lighting up as they are spoken. */
const Caption: React.FC<{ s: SceneTiming }> = ({ s }) => {
  const b = useBrand();
  const { fps } = useVideoConfig();
  const { square } = useLayout();
  const f = useCurrentFrame();
  const words = s.text.split(' ');
  const spoken = ((f / fps) / s.voLength) * words.length;
  const appear = interpolate(f, [0, 6], [0, 1], clamp);
  const fade = interpolate(f, [s.voLength * fps + 6, s.voLength * fps + 16], [1, 0], clamp);
  return (
    <AbsoluteFill style={{ justifyContent: 'flex-end', alignItems: 'center', paddingBottom: square ? 34 : 44 }}>
      <div
        style={{
          maxWidth: square ? 1000 : 1640,
          textAlign: 'center',
          fontFamily: FONT,
          fontSize: square ? 28 : 32,
          fontWeight: 700,
          lineHeight: 1.35,
          padding: '12px 28px',
          borderRadius: 18,
          background: alpha('#000', 0.45),
          backdropFilter: 'blur(6px)',
          opacity: appear * fade,
        }}
      >
        {words.map((w, i) => (
          <span key={i} style={{ color: i < spoken ? '#fff' : alpha('#ffffff', 0.38), transition: 'none' }}>
            {w}{' '}
          </span>
        ))}
      </div>
      <div style={{ height: 0, borderTop: `0 solid ${b.colors.accent}` }} />
    </AbsoluteFill>
  );
};

const Chrome: React.FC<{ total: number; firstScene: number; lastScene: number }> = ({ total, firstScene, lastScene }) => {
  const b = useBrand();
  const f = useCurrentFrame();
  const { square } = useLayout();
  const show = interpolate(f, [firstScene, firstScene + 15, lastScene - 10, lastScene], [0, 1, 1, 0], clamp);
  return (
    <AbsoluteFill style={{ pointerEvents: 'none' }}>
      <div style={{ position: 'absolute', top: 0, left: 0, height: 6, width: `${(f / total) * 100}%`, background: `linear-gradient(90deg, ${b.colors.primary}, ${b.colors.accent})` }} />
      <div style={{ position: 'absolute', top: square ? 24 : 36, left: square ? 30 : 48, display: 'flex', alignItems: 'center', gap: 14, opacity: show * 0.9 }}>
        <Logo size={square ? 46 : 54} />
        <span style={{ fontFamily: FONT, fontWeight: 800, fontSize: square ? 26 : 30, color: '#fff' }}>{b.appName}</span>
      </div>
    </AbsoluteFill>
  );
};

export const Promo: React.FC<PromoProps> = ({ brand, timings }) => {
  const { fps, durationInFrames } = useVideoConfig();
  const fr = (s: number) => Math.round(s * fps);
  const base = `brands/${brand.id}`;
  // Music is quieter while someone is speaking.
  const musicVolume = (f: number) => {
    const t = f / fps;
    const talking = timings.scenes.some((s) => t >= s.voStart - 0.15 && t <= s.voStart + s.voLength + 0.2);
    const end = interpolate(f, [durationInFrames - fps * 2, durationInFrames], [1, 0], clamp);
    return (talking ? 0.16 : 0.42) * end;
  };
  return (
    <BrandCtx.Provider value={brand}>
      <AbsoluteFill style={{ background: brand.colors.dark }}>
        <Background />
        {timings.scenes.map((s, i) => {
          const C = SCENE[s.id];
          const len = fr(s.length);
          return (
            <Sequence key={s.id} from={fr(s.start)} durationInFrames={len} name={s.id}>
              <Shot len={len} last={i === timings.scenes.length - 1}>
                {C ? <C /> : null}
              </Shot>
            </Sequence>
          );
        })}
        <Chrome total={durationInFrames} firstScene={fr(timings.scenes[2]?.start ?? 0)} lastScene={fr(timings.scenes.at(-1)?.start ?? 0)} />
        {timings.scenes.map((s) => (
          <Sequence key={`c-${s.id}`} from={fr(s.voStart)} durationInFrames={fr(s.voLength + 0.8)} name={`caption ${s.id}`}>
            <Caption s={s} />
          </Sequence>
        ))}
        <Audio src={staticFile(`${base}/music.wav`)} volume={musicVolume} />
        {timings.scenes.map((s) => (
          <Sequence key={`v-${s.id}`} from={fr(s.voStart)} name={`voice ${s.id}`}>
            <Audio src={staticFile(`${base}/vo_${s.id}.wav`)} />
          </Sequence>
        ))}
      </AbsoluteFill>
    </BrandCtx.Provider>
  );
};
