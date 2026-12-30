"""把這個資料夾的檔案合成單一 index.html
用法：python build.py            （寫到上一層的 index.html）
      python build.py 其他路徑.html （寫到別的地方，先試看用）"""
import base64
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
read = lambda name: (HERE / name).read_text(encoding='utf-8')
out = Path(sys.argv[1]) if len(sys.argv) > 1 else HERE.parent / 'index.html'

html = read('index.html')
for name in ['three.min.js', 'i18n.js', 'physics.js', 'coord.js', 'map.js', 'nature.js', 'works.js', 'swell.js', 'weather.js', 'people.js', 'fx.js', 'sky.js', 'earth.js', 'props.js', 'post.js', 'scenes.js', 'sound.js', 'stats.js', 'app.js']:
    tag = f'<script src="{name}"></script>'
    if html.count(tag) != 1:
        raise SystemExit(f'index.html 裡應該剛好有一個 {tag}')
    code = read(name)
    if '</script' in code:
        raise SystemExit(f'{name} 裡不能出現 </script')
    block = f'<script>\n{code}\n</script>'
    if name == 'app.js':  # 資料要排在 app.js 前面
        data = [('world.json', read('world.json').replace('</', '<\\/'))]
        data += [(n, base64.b64encode((HERE / n).read_bytes()).decode()) for n in ('earth.jpg', 'relief.jpg', 'lights.jpg', 'clouds.jpg', 'sfx.mp3')]
        block = ''.join(f'<script type="text/plain" id="data:{n}">{t}</script>\n' for n, t in data) + block
    html = html.replace(tag, block)
out.parent.mkdir(exist_ok=True)
out.write_text(html, encoding='utf-8', newline='\n')
print(f'{len(html.encode("utf-8")) // 1024} KB -> {out}')
