"""Arrange ungraded browser captures and check the six historical camera matches."""
import json
import math
import os
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

root = Path(__file__).resolve().parents[1]
current = root / 'captures' / 'expansion'
baseline = root / 'captures' / 'before-expansion'

def read_samples(folder):
    return json.loads((folder / 'inspection.json').read_text(encoding='utf-8'))['samples']

before = read_samples(baseline)
after = read_samples(current)
fonts = [os.environ.get('TOWN_FONT'), 'C:/Windows/Fonts/msyh.ttc',
         '/System/Library/Fonts/PingFang.ttc', '/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc']
font = next((p for p in fonts if p and Path(p).is_file()), None)
if not font:
    raise SystemExit('Set TOWN_FONT to a Chinese typeface for the contact sheet captions.')
heading, note = (ImageFont.truetype(font, size) for size in (21, 18))

def sheet(filename, items, width):
    margin, gap, label = 21, 16, 57
    w, h = after['town']['size']
    height = round(width * h / w)
    rows = math.ceil(len(items) / 2)
    canvas = Image.new('RGB', (2 * (margin + width) + gap,
                       2 * margin + rows * (height + label) + (rows - 1) * gap), '#edefeb')
    draw = ImageDraw.Draw(canvas)
    for i, (path, title, description) in enumerate(items):
        x = margin + i % 2 * (width + gap)
        y = margin + i // 2 * (height + label + gap)
        with Image.open(path) as photo:
            assert photo.size == (w, h), path
            canvas.paste(photo.resize((width, height), Image.Resampling.LANCZOS), (x, y))
        draw.text((x + 1, y + height + 4), title, font=heading, fill='#252f31')
        draw.text((x + 1, y + height + 32), description, font=note, fill='#4f6063')
    canvas.save(current / filename, quality=94, subsampling=0, optimize=True)

def picture(key, title, description):
    return current / f'{key}.jpg', title, description

def clock(hour):
    minutes = round(hour * 60) % 1440
    return f'{minutes // 60:02}:{minutes % 60:02}'

# Both archived renderers report the world and screen coordinates of the three cars.
# Project them through the same fixed camera basis, including after the rails diverge.
def camera_error_px(sample):
    right = (1 / math.hypot(1, .46), 0, -.46 / math.hypot(1, .46))
    dx, dy, dz = (v / math.hypot(.46, .72, 1) for v in (.46, .72, 1))
    up = (dy * right[2], dz * right[0] - dx * right[2], -dy * right[0])
    w, h = sample['size']
    scale = h / sample['cameraHeight']
    error = 0
    for car, screen in zip(sample['train'], sample['trainScreen']):
        delta = [x - y for x, y in zip(car, sample['target'])]
        px = scale * sum(x * y for x, y in zip(delta, right))
        py = scale * sum(x * y for x, y in zip(delta, up))
        error = max(error, math.hypot(px - screen[0] * w / 2, py - screen[1] * h / 2))
    return error

registered, pairs = [], []
for old, new, place, weather in [
    ('town', 'oldtown', '全镇 · 傍晚', '晴'), ('day', 'oldtownDay', '全镇 · 白天', '晴'),
    ('night', 'oldtownNight', '全镇 · 夜里', '晴'), ('twilight', 'twilight', '沿河商街', '晴'),
    ('rain', 'rain', '老石桥', '雨'), ('station', 'station', '山腰车站', '阴'),
]:
    a, b = before[old], after[new]
    assert a['size'] == b['size'] and a['moment'] == b['moment'], (old, new)
    for av, bv in zip([*a['target'], a['cameraHeight'], a['hour']], [*b['target'], b['cameraHeight'], b['hour']]):
        assert abs(av - bv) < 1e-6, (old, new)
    assert all(abs(a['weather'][k] - b['weather'][k]) < 1e-6 for k in ('rain','snow','cloud','mist'))
    reprojection = max(camera_error_px(a), camera_error_px(b))
    assert reprojection < .01, (old, new, reprojection)
    registered.append(dict(before=f'../before-expansion/{old}.jpg', after=f'{new}.jpg', target=b['target'],
                           verticalMetres=b['cameraHeight'], pixels=b['size'], hour=b['hour'], moment=b['moment'],
                           weather={k: b['weather'][k] for k in ('rain','snow','cloud','mist')}, reprojectionErrorPixels=reprojection, cameraMatch=True))
    description = f"{clock(b['hour'])}　{weather}　相同镜头、缩放与列车时刻"
    pairs.extend([(baseline / f'{old}.jpg', f'扩建前 · {place}', description),
                  picture(new, f'扩建后 · {place}', description)])
(current / 'registration.json').write_text(json.dumps(registered, indent=2), encoding='utf-8')
sheet('town-comparison.jpg', pairs[:2], 1010)
sheet('six-comparisons.jpg', pairs, 740)
sheet('carriage-windows.jpg', [
    picture('saloonDay','晴昼 · 12:11','天光照进车厢'), picture('saloonBlue','入暮 · 19:29','顶灯点亮座位与帘褶'),
    picture('saloonRain','暮雨 · 19:29','水汽积在密封条边'), picture('saloonNight','雾夜 · 23:13','相同停车位置与观察距离')], 820)
sheet('weather-sheet.jpg', [
    picture('dawn','清晨 · 河谷有雾','全镇　06:08'), picture('day','白昼 · 云影过坡','全镇　11:24'),
    picture('town','傍晚 · 晴','全镇　17:53'), picture('night','深夜 · 远山与亮窗','全镇　23:06'),
    picture('morningRain','早雨 · 石岸','河街　07:22'), picture('winterCrossing','午雪 · 东渡口','铁路河桥　12:09')], 740)
sheet('places.jpg', [
    picture('square','市集广场','老石桥 · 书铺 · 廊下的摊位'), picture('springwalk','坡上的泉庭','石槽 · 曲梯 · 藤棚'),
    picture('teaAtDusk','东渡口','木兰 · 茶屋 · 钢桥'), picture('dyers','磨坊染院','染缸 · 采光顶 · 晾布架'),
    picture('readinggarden','南岸阅读花园','梨树 · 书廊 · 果园巷'), picture('stationBlue','山腰车站','月台 · 候车厅 · 换乘连桥')], 740)
sheet('interiors.jpg', [
    picture('bindery','装订书铺','河街 · 下午'), picture('bakery','面包房','河街 · 入夜'),
    picture('boatshop','修船铺','船坞 · 上午'), picture('hillgalleryNight','版画艺廊','北坡 · 入夜')], 740)
print(f'Checked {len(registered)} camera pairs and assembled six contact sheets.')
