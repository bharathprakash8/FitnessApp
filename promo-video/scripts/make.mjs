// Makes one branded video:  npm run make -- brands/<gym>.json  [--no-voice] [--no-render]
//   1. fills the voiceover script with the brand's names
//   2. records the voice + makes the music (scripts/audio.py, offline)
//   3. renders out/<id>.mp4 (1920×1080) and out/<id>-square.mp4 (1080×1080, for Instagram)
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const brandPath = args.find((a) => !a.startsWith('--')) ?? 'brands/fitcoach.json';
const brand = JSON.parse(readFileSync(resolve(root, brandPath), 'utf8'));
const id = brand.id ?? basename(brandPath, '.json');
const outDir = join(root, 'public', 'brands', id);
mkdirSync(outDir, { recursive: true });
mkdirSync(join(root, 'out'), { recursive: true });

// Logo: copied next to the audio so the video can load it.
if (brand.logo) {
  const src = resolve(dirname(resolve(root, brandPath)), brand.logo);
  if (!existsSync(src)) throw new Error(`Logo not found: ${src}`);
  const name = `logo${extname(src)}`;
  copyFileSync(src, join(outDir, name));
  brand.logoFile = `brands/${id}/${name}`;
}

const fill = (s) =>
  s
    .replaceAll('{byGym}', brand.gymName === brand.appName ? '' : `, by ${brand.gymName}`)
    .replaceAll('{gym}', brand.gymName)
    .replaceAll('{app}', brand.appName)
    .replaceAll('{trainer}', brand.trainerName ?? 'your trainer')
    .replaceAll('{member}', brand.memberName ?? 'your member')
    .replaceAll('{tagline}', brand.tagline ?? '');

const script = JSON.parse(readFileSync(join(root, 'src', 'script.json'), 'utf8'));
const lines = script.scenes.map((s) => ({ id: s.id, text: fill(brand.lines?.[s.id] ?? s.text), min: s.min ?? 0 }));

if (!args.includes('--no-voice')) {
  const job = join(outDir, 'job.json');
  writeFileSync(job, JSON.stringify({ out: outDir, voice: brand.voice ?? 'af_heart', speed: brand.voiceSpeed ?? 1.05, lines }));
  execFileSync('python', [join(root, 'scripts', 'audio.py'), job], { stdio: 'inherit' });
}

const timings = JSON.parse(readFileSync(join(outDir, 'timings.json'), 'utf8'));
const props = join(outDir, 'props.json');
writeFileSync(props, JSON.stringify({ brand: { ...brand, id }, timings }, null, 1));
console.log(`props → ${props}`);

if (!args.includes('--no-render')) {
  const npx = process.platform === 'win32' ? 'npx.cmd' : 'npx';
  for (const [comp, file] of [
    ['Promo', `${id}.mp4`],
    ['PromoSquare', `${id}-square.mp4`],
  ]) {
    execFileSync(
      npx,
      ['remotion', 'render', 'src/index.ts', comp, join('out', file), `--props=${props}`, '--concurrency=50%'],
      { cwd: root, stdio: 'inherit', shell: true },
    );
  }
  console.log(`Done: out/${id}.mp4 and out/${id}-square.mp4`);
}
