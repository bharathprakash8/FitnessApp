"""Voiceover (Kokoro, offline) and an original backing track (made from code, no samples).

python scripts/audio.py <job.json>
job.json: {"out": "public/brands/<id>", "voice": "af_heart", "speed": 1.05,
           "lines": [{"id": "...", "text": "..."}], "gap": 0.55, "lead": 0.6, "tail": 2.8}
Writes <out>/vo_<id>.wav for every line, <out>/music.wav and <out>/timings.json.
"""
import json
import math
import os
import sys

import numpy as np
import soundfile as sf
from kokoro_onnx import Kokoro

HERE = os.path.dirname(os.path.abspath(__file__))
VOICE_DIR = os.path.join(HERE, '..', '.voice')
SR = 48000


def say(k: Kokoro, text: str, voice: str, speed: float):
    samples, sr = k.create(text, voice=voice, speed=speed, lang='en-us')
    samples = np.asarray(samples, dtype=np.float32)
    # trim silence at both ends
    idx = np.where(np.abs(samples) > 0.01)[0]
    if len(idx):
        samples = samples[max(0, idx[0] - int(0.03 * sr)) : idx[-1] + int(0.08 * sr)]
    if sr != SR:  # simple linear resample to 48 kHz
        t_old = np.arange(len(samples)) / sr
        t_new = np.arange(int(len(samples) * SR / sr)) / SR
        samples = np.interp(t_new, t_old, samples).astype(np.float32)
    peak = float(np.max(np.abs(samples))) or 1.0
    return samples * (0.89 / peak)


# ---------------------------------------------------------------- music
def env_exp(n, decay):
    return np.exp(-np.arange(n) / (decay * SR))


def note_hz(semis_from_a4: float):
    return 440.0 * 2 ** (semis_from_a4 / 12)


def music(total_s: float, drop_s: float, scene_starts: list[float]):
    bpm = 118
    beat = 60 / bpm
    n = int(total_s * SR)
    L = np.zeros(n, dtype=np.float32)
    R = np.zeros(n, dtype=np.float32)
    rng = np.random.default_rng(7)

    def add(sig, start_s, gain=1.0, pan=0.0):
        i = int(start_s * SR)
        if i >= n:
            return
        sig = sig[: n - i] * gain
        L[i : i + len(sig)] += sig * (1 - max(0, pan))
        R[i : i + len(sig)] += sig * (1 + min(0, pan))

    # chords (A minor: Am – F – C – G), semitones from A4
    prog = [[-12, -9, -5], [-16, -12, -9], [-9, -5, -2], [-14, -10, -7]]
    roots = [-24, -28, -33, -26]
    bar = beat * 4

    # kick
    kn = int(0.45 * SR)
    t = np.arange(kn) / SR
    freq = 45 + 95 * np.exp(-t * 28)
    kick = np.sin(2 * np.pi * np.cumsum(freq) / SR) * env_exp(kn, 0.16)
    kick += 0.4 * rng.standard_normal(kn) * env_exp(kn, 0.004)
    # clap
    cn = int(0.3 * SR)
    clap = rng.standard_normal(cn) * env_exp(cn, 0.07)
    clap = np.convolve(clap, np.ones(6) / 6, mode='same') - np.convolve(clap, np.ones(40) / 40, mode='same')
    # hat
    hn = int(0.06 * SR)
    hat = rng.standard_normal(hn) * env_exp(hn, 0.012)
    hat = hat - np.convolve(hat, np.ones(8) / 8, mode='same')

    side = np.ones(n, dtype=np.float32)  # sidechain pump for the pad and bass
    beats = int(total_s / beat) + 1
    for b in range(beats):
        s = b * beat
        if s >= total_s - 1.0:
            break
        dropped = s >= drop_s
        if dropped:
            add(kick, s, 0.95)
            i = int(s * SR)
            pump = 1 - 0.55 * env_exp(int(beat * SR), 0.12)
            seg = side[i : i + len(pump)]
            side[i : i + len(pump)] = np.minimum(seg, pump[: len(seg)])
            if b % 2 == 1:
                add(clap, s, 0.38)
            add(hat, s + beat / 2, 0.22, pan=0.3)
            add(hat, s + beat / 4 * 3, 0.1, pan=-0.3)
        elif b % 4 == 0 and s > drop_s - 4 * bar:
            add(hat, s, 0.12)

    # pad + bass
    pad_l = np.zeros(n, dtype=np.float32)
    pad_r = np.zeros(n, dtype=np.float32)
    bass = np.zeros(n, dtype=np.float32)
    bars = int(total_s / bar) + 1
    for k in range(bars):
        s = k * bar
        ch = prog[k % 4]
        m = int(bar * SR)
        i = int(s * SR)
        tt = np.arange(m) / SR
        a = np.minimum(1, tt / 0.35) * np.minimum(1, (bar - tt) / 0.25)
        for j, semi in enumerate(ch):
            f = note_hz(semi)
            tone = (np.sin(2 * np.pi * f * tt) + 0.35 * np.sin(2 * np.pi * 2 * f * tt + 0.3)) * a
            det = (np.sin(2 * np.pi * f * 1.004 * tt) + 0.3 * np.sin(2 * np.pi * 3 * f * tt)) * a
            seg = slice(i, min(n, i + m))
            ln = seg.stop - seg.start
            pad_l[seg] += tone[:ln] * 0.07
            pad_r[seg] += det[:ln] * 0.07
        if s >= drop_s - 0.01:
            for e in range(8):  # eighth-note bass
                es = s + e * beat / 2
                en = int(beat / 2 * SR * 0.9)
                te = np.arange(en) / SR
                f = note_hz(roots[k % 4] + (12 if e in (3, 7) else 0))
                sig = sum(np.sin(2 * np.pi * f * h * te) / h for h in range(1, 6))
                sig *= np.minimum(1, te / 0.005) * env_exp(en, 0.18)
                ii = int(es * SR)
                if ii < n:
                    w = min(len(sig), n - ii)
                    bass[ii : ii + w] += sig[:w] * 0.2
    L += (pad_l + bass) * side
    R += (pad_r + bass) * side

    # whoosh/riser into every scene change and a big one before the drop
    for st in scene_starts[1:] + [drop_s]:
        big = abs(st - drop_s) < 1e-6
        dur = 2.0 if big else 0.7
        m = int(dur * SR)
        noise = rng.standard_normal(m)
        k = max(2, int(60 * (1 - np.linspace(0, 1, m)).mean()))
        noise = noise - np.convolve(noise, np.ones(k) / k, mode='same')
        shape = np.linspace(0, 1, m) ** (2.5 if big else 1.8)
        add((noise * shape).astype(np.float32), st - dur, 0.16 if big else 0.07)

    # fade in/out, soft clip
    fade_in = np.minimum(1, np.arange(n) / (1.5 * SR))
    fade_out = np.clip((total_s - np.arange(n) / SR) / 3.0, 0, 1)
    f = (fade_in * fade_out).astype(np.float32)
    out = np.stack([L * f, R * f], axis=1)
    out = np.tanh(out * 1.2)
    out *= 0.7 / (np.max(np.abs(out)) or 1)
    return out


def main():
    job = json.load(open(sys.argv[1], encoding='utf-8'))
    out = job['out']
    os.makedirs(out, exist_ok=True)
    k = Kokoro(os.path.join(VOICE_DIR, 'kokoro-v1.0.onnx'), os.path.join(VOICE_DIR, 'voices-v1.0.bin'))
    gap, lead, tail = job.get('gap', 0.55), job.get('lead', 0.6), job.get('tail', 2.8)
    t = 0.0
    scenes = []
    for i, line in enumerate(job['lines']):
        audio = say(k, line['text'], job['voice'], job.get('speed', 1.0))
        sf.write(os.path.join(out, f"vo_{line['id']}.wav"), audio, SR, subtype='PCM_16')
        vo = len(audio) / SR
        min_len = line.get('min', 0)
        extra = tail if i == len(job['lines']) - 1 else gap
        length = max(min_len, lead + vo + extra)
        scenes.append({'id': line['id'], 'start': round(t, 3), 'length': round(length, 3),
                       'voStart': round(t + lead, 3), 'voLength': round(vo, 3), 'text': line['text']})
        t += length
        print(f"{line['id']:10s} voice {vo:5.2f}s  scene {length:5.2f}s")
    drop = scenes[1]['start'] if len(scenes) > 1 else 0
    m = music(t + 0.5, drop, [s['start'] for s in scenes])
    sf.write(os.path.join(out, 'music.wav'), m, SR, subtype='PCM_16')
    json.dump({'total': round(t, 3), 'drop': drop, 'scenes': scenes},
              open(os.path.join(out, 'timings.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print(f'total {t:.1f}s')


if __name__ == '__main__':
    main()
