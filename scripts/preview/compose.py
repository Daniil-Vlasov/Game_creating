"""Сборка листов превью UI-1 из сырых скриншотов (raw/). python compose.py <previews_dir> <bold.ttf> <regular.ttf>
Нужен Pillow. Увеличение ×3 — ближайший сосед (видно реальные пиксели экрана, без сглаживания)."""
import sys, os
from PIL import Image, ImageDraw, ImageFont
D, BOLD, REG = sys.argv[1], sys.argv[2], sys.argv[3]
RAW = os.path.join(D, 'raw')
V = [('v08', 'v0.8', 'Press Start 2P (как сейчас)'), ('v1', 'В1', 'Alegreya SC + PT Sans'), ('v2', 'В2', 'Kurale везде'), ('v3', 'В3', 'Rubik везде')]
fb, fr = ImageFont.truetype(BOLD, 64), ImageFont.truetype(REG, 30)
SUF = '915x412'
BG, INK, GOLD = (24, 16, 28), (246, 236, 214), (255, 216, 96)

def raw(v, name): return Image.open(os.path.join(RAW, f'{v}-{name}-{SUF}.png')).convert('RGB')

def label(w, h, big, small, note=''):
    im = Image.new('RGB', (w, h), BG); d = ImageDraw.Draw(im)
    d.text((20, 8), big, font=fb, fill=GOLD); d.text((20, 82), small, font=fr, fill=INK)
    if note: d.text((20, 118), note, font=fr, fill=(200, 184, 160))
    return im

def sheet(rows, out, title):
    w = max(r.width for r in rows); h = sum(r.height for r in rows) + 70 + 8 * len(rows)
    im = Image.new('RGB', (w, h), BG); d = ImageDraw.Draw(im)
    d.text((20, 10), title, font=ImageFont.truetype(BOLD, 40), fill=INK)
    y = 70
    for r in rows: im.paste(r, (0, y)); y += r.height + 8
    im.save(os.path.join(D, out)); print(out, im.size)

# 1. Рука: v0.8 / В1 / В2 / В3 (Д7) — полоса стола в пикселях устройства, 1:1
rows = []
for v, lab, note in V:
    crop = raw(v, '1-battle').crop((560, 650, 2060, 935))
    row = Image.new('RGB', (360 + crop.width, crop.height), BG)
    row.paste(label(360, crop.height, lab, note), (0, 0)); row.paste(crop, (360, 0)); rows.append(row)
sheet(rows, 'fonts-0-hand-v08-B1-B2-B3.png', 'Рука в бою: цифры Силы и цены, подписи карт. Телефон 915×412, DPR 2.625, рендер device-res, 1:1')

# 2. ×3 фрагмент самого мелкого текста: описание статуса + подписи одной карты
rows = []
for v, lab, note in V:
    st = raw(v, '2-status').crop((500, 385, 1160, 465)).resize((1980, 240), Image.NEAREST)
    card = raw(v, '1-battle').crop((1600, 700, 1750, 925)).resize((450, 675), Image.NEAREST)
    row = Image.new('RGB', (360 + st.width + 20 + card.width, card.height), BG)
    row.paste(label(360, card.height, lab, note, '×3, без сглаживания'), (0, 0)); row.paste(st, (360, 0)); row.paste(card, (360 + st.width + 20, 0))
    rows.append(row)
sheet(rows, 'fonts-0-x3-smallest-text.png', 'Самый мелкий текст ×3 (пиксели экрана телефона): черта/описание статуса и подписи карты')

# 3. Полные кадры по вариантам: бой / «Статусы» / «Реакции рун» / событие
for v, lab, note in V:
    for k, name in (('1-battle', 'бой'), ('2-status', 'статусы'), ('3-reactions', 'реакции'), ('4-event', 'событие')):
        raw(v, k).save(os.path.join(D, f'fonts-{lab.replace(".", "").replace("В", "B")}-{k}.png'))
print('ok')

# 4. Мастерство: К1/К2 (светлая и тёмная палитра) + ×3 фрагмент первой карточки (рецепт + число)
for k in ('k1', 'k2'):
    for node, pal in (('0', 'light'), ('11', 'dark')):
        Image.open(os.path.join(RAW, f'mastery-{k}-node{node}-{SUF}.png')).save(os.path.join(D, f'mastery-{k.upper()}-{pal}.png'))
rows = []
for k, lab, note in (('k1', 'К1', 'рецепт значками'), ('k2', 'К2', 'пример руки')):
    frag = Image.open(os.path.join(RAW, f'mastery-{k}-node0-{SUF}.png')).convert('RGB').crop((415, 210, 915, 820)).resize((1500, 1830), Image.NEAREST)
    rows.append((label(360, 200, lab, note, '×3, без сглаживания'), frag))
w = sum(360 + f.width + 20 for _, f in rows); h = 1830 + 70
im = Image.new('RGB', (w, h), BG); d = ImageDraw.Draw(im)
d.text((20, 10), 'Карточка «Слияние · Атака» ×3 (пиксели экрана телефона 915×412, DPR 2.625)', font=ImageFont.truetype(BOLD, 40), fill=INK)
x = 0
for lab_im, f in rows:
    im.paste(lab_im, (x, 70)); im.paste(f, (x + 360, 70)); x += 360 + f.width + 20
im.save(os.path.join(D, 'mastery-0-x3-card.png')); print('mastery x3', im.size)
