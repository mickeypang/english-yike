"""Prints how the speech model pronounces the awkward items, and times a few clips.

Usage: uv run --no-project --python 3.12 --with kokoro-onnx==0.6.1 python -I devtest/voiceprobe.py <model.onnx> <voices.bin>
"""
import json
import sys
import time
from pathlib import Path

import numpy as np
from kokoro_onnx import Kokoro

k = Kokoro(sys.argv[1], sys.argv[2])
print('voices available:', [v for v in k.get_voices() if v[0] in 'ab'])
manifest = json.loads((Path(__file__).resolve().parent.parent / 'content' / 'audio-manifest.json').read_text(encoding='utf8'))
by = {c['file']: c for c in manifest}
probe = ['elv-01/01.m4a', 'elv-02/01.m4a', 'elv-03/02.m4a', 'elv-10/04.m4a', 'trd-02/03.m4a', 'trd-05/02.m4a', 'trd-06/02.m4a',
         'terms/poe-switch.m4a', 'terms/rj45-connector.m4a', 'terms/l-c-at-sight.m4a', 'terms/hs-code.m4a', 'terms/t-t.m4a',
         'words/a.m4a', 'words/i.m4a', 'words/uc-ups.m4a', 'words/uc-us.m4a', 'words/the.m4a', 'words/lot.m4a', 'words/uc-t568b.m4a']
for f in probe:
    c = by.get(f)
    if not c:
        print('MISSING IN MANIFEST', f)
        continue
    ph = k.tokenizer.phonemize(c['text'], c['lang'])
    t = time.time()
    s, rate = k.create(c['text'], voice=c['voice'], speed=c['speed'], lang=c['lang'])
    loud = np.flatnonzero(np.abs(s) > 0.004)
    span = (loud[-1] - loud[0]) / rate if loud.size else 0
    print(f"{f:28} {len(s) / rate:5.2f}s (voiced {span:4.2f}s, made in {time.time() - t:4.1f}s) peak {np.abs(s).max():.2f}\n"
          f"    {c['text']}\n    /{ph}/")
