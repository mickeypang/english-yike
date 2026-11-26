#!/usr/bin/env python3
"""Generates site/audio/**/*.m4a from content/audio-manifest.json with the open Kokoro speech model.

Only clips whose text, voice or speed changed are regenerated.

Usage (from anywhere):
  uv run --no-project --python 3.12 --with kokoro-onnx==0.6.1 python -I tools/build-audio.py \
      <kokoro-v1.0.onnx> <voices-v1.0.bin> [--force] [--only N]

The model files come from https://github.com/thewh1teagle/kokoro-onnx/releases (model-files-v1.0).
Encoding to AAC uses macOS's afconvert.
"""
import hashlib
import json
import subprocess
import sys
import tempfile
import wave
from pathlib import Path

import numpy as np
from kokoro_onnx import Kokoro

root = Path(__file__).resolve().parent.parent
args = [a for a in sys.argv[1:] if not a.startswith('--')]
if len(args) != 2:
    sys.exit(__doc__)
force = '--force' in sys.argv
only = int(sys.argv[sys.argv.index('--only') + 1]) if '--only' in sys.argv else None

manifest = json.loads((root / 'content' / 'audio-manifest.json').read_text(encoding='utf8'))
audio_dir = root / 'site' / 'audio'
cache_file = root / 'content' / 'audio-cache.json'
cache = {} if force or not cache_file.exists() else json.loads(cache_file.read_text(encoding='utf8'))


def key_of(clip):
    return hashlib.sha1(f"{clip['voice']}|{clip['speed']}|{clip['text']}".encode()).hexdigest()


def trim(samples, rate, pad=0.12, floor=0.004):
    """Cuts leading and trailing silence, leaving a short pad so words are not clipped."""
    loud = np.flatnonzero(np.abs(samples) > floor)
    if loud.size == 0:
        return samples
    keep = int(pad * rate)
    return samples[max(0, loud[0] - keep):loud[-1] + keep]


todo = [c for c in manifest if cache.get(c['file']) != key_of(c) or not (audio_dir / c['file']).exists()]
if only is not None:
    todo = todo[:only]
print(f'{len(manifest)} clips in manifest, {len(todo)} to generate', flush=True)

failed = []
if todo:
    kokoro = Kokoro(args[0], args[1])
    with tempfile.TemporaryDirectory(prefix='english-audio-') as tmp:
        wav_path = str(Path(tmp) / 'clip.wav')
        for n, clip in enumerate(todo, 1):
            out = audio_dir / clip['file']
            out.parent.mkdir(parents=True, exist_ok=True)
            try:
                samples, rate = kokoro.create(clip['text'], voice=clip['voice'], speed=clip['speed'], lang=clip['lang'])
                samples = trim(np.asarray(samples, dtype=np.float32), rate)
                if samples.size < rate * 0.15:
                    raise RuntimeError('came out empty')
                # The voices differ a lot in loudness; bring every clip to the same peak.
                samples = samples * (0.89 / float(np.abs(samples).max()))
                pcm = (np.clip(samples, -1, 1) * 32767).astype('<i2')
                with wave.open(wav_path, 'wb') as w:
                    w.setnchannels(1)
                    w.setsampwidth(2)
                    w.setframerate(rate)
                    w.writeframes(pcm.tobytes())
                subprocess.run(['afconvert', wav_path, str(out), '-f', 'm4af', '-d', 'aac', '-b', '48000'],
                               check=True, capture_output=True)
                cache[clip['file']] = key_of(clip)
            except Exception as err:  # keep going; report every failure at the end
                failed.append(f"{clip['file']}: {str(err).splitlines()[0][:120]}")
            if n % 50 == 0:
                print(f'  {n}/{len(todo)}', flush=True)
                cache_file.write_text(json.dumps(cache), encoding='utf8')

# Drop clips that are no longer in the manifest.
wanted = {c['file'] for c in manifest}
removed = 0
if only is None and audio_dir.exists():
    for f in audio_dir.rglob('*.m4a'):
        if f.relative_to(audio_dir).as_posix() not in wanted:
            f.unlink()
            removed += 1
    for k in [k for k in cache if k not in wanted]:
        del cache[k]

cache_file.write_text(json.dumps(cache), encoding='utf8')
total = sum((audio_dir / c['file']).stat().st_size for c in manifest if (audio_dir / c['file']).exists())
print(f'generated {len(todo) - len(failed)}, removed {removed} stale, total {total / 1048576:.1f} MB')
if failed:
    print(f'{len(failed)} failed:', file=sys.stderr)
    for f in failed:
        print('  ' + f, file=sys.stderr)
    sys.exit(1)
