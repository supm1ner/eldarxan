"""Pack the exact shipped offline HTML with provenance, usage and the asset authors."""
from pathlib import Path
import hashlib, json, subprocess, sys, zipfile
base=Path(__file__).resolve().parents[1]
html=(base/'dist/ELDARHANKA.html').read_bytes()
version=json.loads((base/'package.json').read_text())['version']
commit=subprocess.check_output(['git','-C',str(base),'rev-parse','HEAD'],text=True).strip()
if f'V{version}</small>'.encode() not in html: raise SystemExit('Rebuild offline HTML before packaging.')
digest=hashlib.sha256(html).hexdigest()
start=f'''ELDARHANKA • Winter Drive {version}

1. Распакуй архив. Открой ELDARHANKA.html в браузере с WebGL 2.
2. Чтобы сохранить прогресс надёжнее, запусти из этой папки:
   python3 -m http.server 8765 --bind 127.0.0.1
   Открой http://127.0.0.1:8765/ELDARHANKA.html (адрес доступен только на этом компьютере).
3. В гараже выбери «Город» → «У универмага» → «Выехать в город», чтобы оказаться за рулём у входа. Для обычной поездки оставь «МКАД». N открывает карту и маршрут к универмагу.
   WASD — управление, пробел — ручник, C — вид, U — Minifuse, P — фоторежим.
4. В меню с ползунками выбери Авто, Эконом или Чётко. Игра автономна; внешний сервис Minifuse открывается только по нажатию и для него нужен интернет.

Коммит: {commit}
SHA-256 HTML: {digest}
'''
out=Path(sys.argv[1]) if len(sys.argv)>1 else base/'dist'/f'ELDARHANKA-{version}-{commit[:7]}.zip'
with zipfile.ZipFile(out,'w') as archive:
 for name,data in [('ELDARHANKA.html',html),('START.txt',start.encode()),('CREDITS.txt',(base/'public/GAME-CREDITS.txt').read_bytes())]:
  entry=zipfile.ZipInfo(name,(2026,1,1,0,0,0));entry.compress_type=zipfile.ZIP_DEFLATED;entry.external_attr=0o100644<<16
  archive.writestr(entry,data,compresslevel=7)
with zipfile.ZipFile(out) as archive:
 assert archive.testzip() is None and hashlib.sha256(archive.read('ELDARHANKA.html')).hexdigest()==digest
print('SHA256 HTML:',digest,'\nSHA256 ZIP:',hashlib.sha256(out.read_bytes()).hexdigest(),'\n'+str(out))
