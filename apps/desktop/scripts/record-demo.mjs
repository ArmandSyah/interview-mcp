import { spawnSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { installDemoCursor } from './demo-input.ts';

const framesPerSecond = 8;

export async function recordDemo({ page, name, note, temporary, output, ffmpeg }, actions) {
  const directory = join(temporary, name);
  await mkdir(directory);
  let running = true;
  const frames = [];
  let failure;
  const steps = [];
  await page.evaluate((note) => {
    const caption = document.createElement('div');
    caption.dataset.demoCaption = '';
    caption.style.cssText =
      'position:fixed;bottom:42px;left:50%;transform:translateX(-50%);z-index:2147483647;max-width:700px;padding:13px 24px;border:1px solid #bea4ef;border-radius:10px;background:#121419f2;color:#f6f2ff;font:600 19px/1.5 system-ui,sans-serif;text-align:center;pointer-events:none;box-shadow:0 4px 18px #0008';
    const title = document.createElement('div');
    title.dataset.demoStep = '';
    caption.append(title);
    const detail = document.createElement('div');
    detail.textContent = note;
    detail.style.cssText = 'font-size:13px;font-weight:400;color:#bea4ef';
    caption.append(detail);
    document.body.append(caption);
  }, note);
  await page.evaluate(installDemoCursor);

  const caption = async (text) => {
    steps.push({ caption: text, start_frame: frames.length });
    await page.evaluate((text) => {
      document.querySelector('[data-demo-step]').textContent = text;
    }, text);
  };
  const recording = (async () => {
    try {
      while (running) {
        const started = performance.now();
        await page.screenshot({
          path: join(directory, `frame-${frames.length}.png`),
        });
        frames.push(started);
        await delay(Math.max(0, 1000 / framesPerSecond - (performance.now() - started)));
      }
    } catch (error) {
      failure = error;
    }
  })();
  let ended;
  try {
    await actions(caption);
  } finally {
    ended = performance.now();
    running = false;
    await recording;
    await page.evaluate(() => {
      document
        .querySelector('[data-evidence-cursor]')
        ?.dispatchEvent(new Event('evidence-cleanup'));
      document.querySelector('[data-demo-caption]')?.remove();
    });
  }
  if (failure) throw failure;
  const playlist = frames.map((start, index) => {
    const seconds = ((frames[index + 1] ?? ended) - start) / 1000;
    return `file 'frame-${index}.png'\nduration ${seconds}\n`;
  });
  playlist.push(`file 'frame-${frames.length - 1}.png'\n`);
  await writeFile(join(directory, 'frames.txt'), playlist.join(''));
  const result = spawnSync(
    ffmpeg,
    [
      '-nostdin',
      '-hide_banner',
      '-loglevel',
      'error',
      '-y',
      '-f',
      'concat',
      '-i',
      join(directory, 'frames.txt'),
      '-filter_complex',
      '[0:v]fps=8,scale=1280:-1:flags=lanczos,split[a][b];[a]palettegen=stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=3[gif]',
      '-map',
      '[gif]',
      '-loop',
      '0',
      join(output, name + '.gif'),
      '-map',
      '0:v',
      '-vf',
      'fps=8,pad=ceil(iw/2)*2:ceil(ih/2)*2',
      '-c:v',
      'libx264',
      '-pix_fmt',
      'yuv420p',
      '-movflags',
      '+faststart',
      join(output, name + '.mp4'),
    ],
    { encoding: 'utf8', timeout: 90_000 },
  );
  if (result.error || result.status !== 0)
    throw new Error(result.error?.message || result.stderr || 'Demo encoding failed');
  return {
    file: name + '.gif',
    video: name + '.mp4',
    frames: frames.length,
    frames_per_second: framesPerSecond,
    duration_seconds: Number(((ended - frames[0]) / 1000).toFixed(1)),
    steps,
  };
}
