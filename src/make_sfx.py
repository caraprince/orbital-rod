"""把 CC0 錄音剪成一個 sfx.mp3,並印出 sound.js 裡 CLIPS 要用的時間表。平常不需要執行,換錄音時才用
用法:python make_sfx.py <錄音資料夾>   (資料夾裡是 THIRD-PARTY.md 列出的 wav;需要 numpy、scipy、ffmpeg)"""
import json
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, sosfilt

SR, GAP, LAP = 44100, .12, .5
# 名稱:(檔名, 開始秒, 結束秒, 高通頻率, 是否循環)
SRC = {
    'bang': ('2-117615-D-48', 1.90, 3.55, 25, 0), 'bang2': ('2-117615-C-48', 3.25, 5.0, 25, 0),
    'thunder': ('3-144891-B-19', .80, 5.0, 22, 0), 'thunder2': ('5-156999-A-19', 1.05, 5.0, 22, 0),
    'glass': ('2-173618-A-39', 0, 2.9, 200, 0), 'glass2': ('2-173559-A-39', .10, 2.9, 200, 0),
    'splash': ('4-174797-A-15', .75, 2.45, 40, 0), 'gravel': ('4-218304-A-25', 0, 5.0, 150, 0),
    'wind': ('5-179496-A-16', 0, 5.0, 40, 1), 'fire': ('4-182368-A-12', 0, 5.0, 120, 1),
    'sea': ('5-208810-A-11', .5, 5.0, 60, 1), 'rain': ('3-157615-A-10', 0, 3.5, 150, 1),
}

folder, here = Path(sys.argv[1]), Path(__file__).resolve().parent
# 開頭放一個短脈衝,讓瀏覽器量出 MP3 解碼多出來的空白
click = np.zeros(int(.3 * SR)); click[int(.1 * SR):int(.1 * SR) + 40] = .9
out, table, at = [click], {}, len(click)
for name, (f, a, b, hp, loop) in SRC.items():
    sr, x = wavfile.read(folder / f'{f}.wav'); assert sr == SR
    x = sosfilt(butter(2, hp, 'high', fs=SR, output='sos'), x / 32768)[int(a * SR):int(b * SR)]
    if loop:  # 尾端疊回開頭,接起來聽不出縫;前後各多留一小段
        n = int(LAP * SR); w = np.linspace(0, np.pi / 2, n); y = x[:-n].copy(); y[:n] = x[:n] * np.sin(w) + x[-n:] * np.cos(w)
        pad = int(.05 * SR); x = np.concatenate([y[-pad:], y, y[:pad]]); s, d = at + pad, len(y)
    else:
        hot = np.nonzero(np.abs(x) > .1 * np.abs(x).max())[0][0] if name != 'gravel' else 0  # 對齊起音
        x = x[max(0, hot - int(.004 * SR)):]; n = int(.25 * SR); x[-n:] *= np.linspace(1, 0, n) ** 2; s, d = at, len(x)
    x = x * .85 / np.abs(x).max(); table[name] = [round(s / SR, 4), round(d / SR, 4)]
    out += [x, np.zeros(int(GAP * SR))]; at += len(x) + int(GAP * SR)
with tempfile.TemporaryDirectory() as tmp:
    wav = Path(tmp) / 'a.wav'; wavfile.write(wav, SR, (np.concatenate(out) * 32767).astype(np.int16))
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', wav, '-b:a', '80k', '-ac', '1', here / 'sfx.mp3'], check=True)
print(json.dumps(table))
