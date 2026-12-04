"""Compare registered browser frames and lay out the photographs without grading them."""
import json
import math
import hashlib
import os
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

study = Path(__file__).resolve().parents[1] / 'captures' / 'optics-performance'
before, after = study / 'before', study / 'after'
places = after / 'places'

def read(folder, name):
    return json.loads((folder / name).read_text(encoding='utf-8'))

def distance(a, b):
    return max(abs(x-y) for x, y in zip(a,b,strict=True))

original, release = (read(folder,'frame-cost.json') for folder in [before, after])
assert original['viewport'] == release['viewport'] and original['gpu'] == release['gpu']
labels = {'town':'傍晚的全镇','noon':'晴日的全镇','night':'深夜的全镇','dawn':'晨雾中的全镇','train':'雨中车站',
          'bindery':'装订书铺','landing':'渡口晨雾','bridge':'雨中石桥','grove':'山坡与版画艺廊',
          'quay':'沿河商街','tea':'东端铁路河桥','snow':'河街降雪','square':'市集广场','boatshop':'修船铺'}
digits = []
for name in labels:
    old, new = original['cases'][name], release['cases'][name]
    a, b = old['registration'], new['registration']
    assert old['stage'] == new['stage'] and a['size'] == b['size'] and a['quality'] == b['quality'], name
    assert distance(a['target'],b['target'])<1e-6 and abs(a['span']-b['span'])<1e-6, name
    metres = max(math.dist(p,q) for p,q in zip(a['train'],b['train'],strict=True))
    assert metres < 1e-5, name
    digits.append(dict(name=name, stage=new['stage'], buffer=b['size'], target=b['target'], viewHeight=b['span'], largestCarDeltaMetres=metres))
(after/'registration.json').write_text(json.dumps(digits,ensure_ascii=False,indent=2),encoding='utf-8')
paths=[os.environ.get('TOWN_FONT'),'C:/Windows/Fonts/msyh.ttc','/System/Library/Fonts/PingFang.ttc','/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc']
font=next(Path(p) for p in paths if p and Path(p).is_file())
label=ImageFont.truetype(str(font),21)

def sheet(name, pictures, columns, width):
    rows=math.ceil(len(pictures)/columns); margin, gap, footer=15,12,41
    with Image.open(pictures[0][0]) as image: height=round(width*image.height/image.width)
    out=Image.new('RGB',(margin*2+columns*width+(columns-1)*gap,margin*2+rows*(height+footer)+(rows-1)*gap),'#eef0eb')
    draw=ImageDraw.Draw(out)
    for i,(path,title) in enumerate(pictures):
        x=margin+(i%columns)*(width+gap);y=margin+(i//columns)*(height+footer+gap)
        with Image.open(path) as im:
            assert abs(im.width/im.height-width/height)<.01, path
            out.paste(im.resize((width,height),Image.Resampling.LANCZOS),(x,y))
        draw.text((x+3,y+height+6),title,font=label,fill='#263432')
    out.save(after/(name+'.jpg'),quality=94,subsampling=0,optimize=True)

def pics(folder,items):
    return [(folder/(name+'.jpg'),title) for name,title in items]

for key,names in [('town-before-after',['town','noon','dawn','night']),('street-before-after',['train','bindery','landing','bridge','grove','quay','tea','snow','square','boatshop'])]:
    pairs=[]
    for n in names:
        pairs.extend(pics(before,[(n,'修改前　'+labels[n])])+pics(after,[(n,'修改后　'+labels[n])]))
    sheet(key,pairs,2,690)

sheet('four-train-windows',pics(places,[('saloonDay','晴昼　12:11'),('saloonBlue','暮色　19:29'),('saloonRain','落雨　19:29'),('saloonNight','雾夜　23:13')]),2,760)
sheet('valley-album',pics(places,[('wheelsAtBlue','夜色初至，石拱下的修车铺'),('riversteps','从市集沿石阶下到水边'),('saloonRain','雨点与车窗之间'),('chartRoom','水文室的河图与走纸记录仪'),('springwalk','北坡的泉庭'),('crossingBlue','列车经过东渡口')]),2,720)
sheet('five-rooms',pics(places,[('bindery','沿河书铺　装订台'),('bakery','面包房　揉面台与炉火'),('boatshop','船坞　合拢前的船肋'),('hillgalleryNight','艺廊　压印机与校样'),('chartRoom','水文室　白天'),('gaugeNight','水文室　夜雨')]),2,690)
sheet('all-weather',pics(after,[('dawn','晨雾'),('noon','晴昼'),('town','傍晚'),('night','深夜')])+pics(places,[('morningRain','清晨小雨'),('winterCrossing','午后落雪'),('afterRain','雨后的商街'),('thaw','融雪的山坡')]),2,680)
sheet('square-optics',pics(places,[('square','傍晚广场'),('bareSquare','同机位，关闭接触阴影、湿路反射与空气后期')]),2,730)
study_views=study/'quay-and-crest-study'
sheet('garden-revisions',[(study_views/'crest-before.jpg','北坡　修整前'),(places/'crest.jpg','北坡　修整后'),
      (study_views/'fountain-before.jpg','广场岸树　修整前'),(places/'fountain.jpg','广场岸树　修整后'),
      (places/'crestStreet.jpg','版画艺廊与坡街'),(places/'dryingCourt.jpg','两条路之间的晒纸坪')],2,680)
entries=study/'hillside-entry-study'/'before'
sheet('hillside-entrances',[(entries/'crestStreet.jpg','同一条坡街　门阶改造前'),(places/'crestStreet.jpg','门阶改造后：平台、石梯和巷口'),
      (places/'pigmentWindow.jpg','颜料作坊的样品窗'),(places/'pearStair.jpg','画室门前的架式梨树'),
      (places/'studioSash.jpg','天窗下的绘图桌'),(places/'studioSashBlue.jpg','同一扇窗　晚间工作灯')],2,690)
plate_samples = read(places,'inspection.json')['samples']
def same_view(a, b):
    assert a['size'] == b['size'] and a['moment'] == b['moment']
    assert distance([*a['target'],a['cameraHeight'],a['hour']], [*b['target'],b['cameraHeight'],b['hour']]) < 1e-6
    assert all(abs(a['weather'][k]-b['weather'][k])<1e-6 for k in ('rain','snow','cloud','mist'))

station_lane = study/'station-lane-study'
station_views = read(station_lane,'inspection.json')['samples']
for name, sample in station_views.items():
    same_view(sample,plate_samples[name])
sheet('station-lane',pics(station_lane,[('stationBlue','月台后方　原先的住宅门阶')])+pics(places,[('stationBlue','同机位　沿山墙下到巷道的两段石梯')])+
      pics(station_lane,[('orchard','果园巷旧貌')])+pics(places,[('orchard','同机位　从果树到两户人家的门前'),
      ('stationPorch','校表匠的工作窗与新门阶'),('orchardPorch','果园人家的通风晾架')]),2,725)

rail_study = study/'station-metalwork-study'/'before'
rail_samples = read(rail_study,'inspection.json')['samples']
for name,sample in rail_samples.items():
    same_view(sample,plate_samples[name])
sheet('station-and-river', pics(rail_study,[('saloonDay','月台采光顶改造前')])+pics(places,[('saloonDay','同机位　两段天窗下的月台')])+
      pics(rail_study,[('saloonRain','雨夜车窗改造前')])+pics(places,[('saloonRain','同机位　擦拭处与雾膜深处'),
      ('willowbank','水文室旁的砾石浅滩'),('willowRain','同一处河岸　早雨')]),2,725)

first_bank = study/'station-metalwork-study'/'first'
first_samples = read(first_bank,'inspection.json')['samples']
for name in ('willowbank','willowRain'):
    same_view(first_samples[name],plate_samples[name])
sheet('inside-bend',pics(first_bank,[('willowbank','晴昼　第一轮浅滩')])+pics(places,[('willowbank','同机位　砾石舌、岸柳和泉池')])+
      pics(first_bank,[('willowRain','晨雨　第一轮浅滩')])+pics(places,[('willowRain','同机位　沿岸晨雾')]),2,725)

original_town = study.parent/'before-expansion'
historic = read(original_town,'inspection.json')['samples']
expansion_views=[('town','oldtown','傍晚全镇'),('day','oldtownDay','晴日全镇'),('night','oldtownNight','灯火初歇'),
    ('twilight','twilight','沿河商街'),('rain','rain','雨中的桥'),('station','station','山腰车站')]
expanded=[]
for key, now, name in expansion_views:
    a,b=historic[key],plate_samples[now]
    same_view(a,b)
    # The rails have been extended east. Verify the shared fixed camera independently of the train's path.
    for frame in (a,b):
        right=(1/math.hypot(1,.46),0,-.46/math.hypot(1,.46))
        dx,dy,dz=(v/math.hypot(.46,.72,1) for v in (.46,.72,1))
        up=(dy*right[2],dz*right[0]-dx*right[2],-dy*right[0])
        w,h=frame['size']
        for car,screen in zip(frame['train'],frame['trainScreen'],strict=True):
            delta=[u-v for u,v in zip(car,frame['target'],strict=True)]
            for axis,basis,length in [(0,right,w),(1,up,h)]:
                assert abs(sum(u*v for u,v in zip(delta,basis))*h/frame['cameraHeight']-screen[axis]*length/2)<.01
    expanded.extend(pics(original_town,[(key,'扩建前　'+name)])+pics(places,[(now,'现版　'+name)]))
sheet('town-expansion',expanded,2,720)
# Bind the photos, browser checks, videos, and both measurements to this release on disk.
html=study.parents[1]/'dist'/'index.html'
sha=hashlib.sha256(html.read_bytes()).hexdigest()
assert sha==release['sha256']==read(after/'live','frame-cost.json')['sha256']
# Re-time the unchanged baseline using the same browser patch as the release.
recheck=read(before/'recheck','frame-cost.json'); live_old=read(before/'recheck'/'live','frame-cost.json'); live=read(after/'live','frame-cost.json')
for base, now in [(recheck,release),(live_old,live)]:
    assert base['sha256']==original['sha256'] and now['sha256']==sha
    assert all(base[key]==now[key] for key in ('browser','gpu','viewport','quality','duration'))
    assert not (base['errors'] or now['errors'] or base['remote'] or now['remote'])
    for key, sample in base['cases'].items():
        other=now['cases'][key]
        assert sample['stage']==other['stage']
        for prop in ('span','target','size','quality','train'):
            assert sample['registration'][prop]==other['registration'][prop], (key,prop)
        if 'gpuMs' in sample:
            assert sample['timer'] and other['timer'] and min(sample['gpuMs']['n'],other['gpuMs']['n'])>50
startup=read(study/'startup-final-study','final-dist.json')
assert startup['inputs'][0]['sha256']==sha and len(startup['runs'])>=3
assert all(run['click']['trusted'] and run['open']['cut'] >= .999 for run in startup['runs'])
plates=read(places,'inspection.json'); runtime=read(after,'runtime-check.json'); clips=read(after,'motion.json'); shadows=read(after/'shadows','shadow-check.json')
assert all(record['sha256'] == sha for record in (plates, runtime, shadows))
assert not (plates['errors'] or runtime['errors'] or runtime['remote'] or shadows['errors'] or release['errors'])
files=[places/(key+'.jpg') for key in plates['samples']]+[after/c['image'] for c in runtime['mixedConditions']]
files.extend(after/(clip['name']+'.webm') for clip in clips)
files.extend(after/(name+'.jpg') for name in release['cases'])
files.extend(after/'live'/(name+'.jpg') for name in live['cases'])
files.extend((after/'shadows').glob('*.png'))
files.extend([places/'inspection.json', after/'runtime-check.json', after/'motion.json', after/'shadows'/'shadow-check.json',
              after/'opening.jpg', after/'portrait.jpg', after/'frame-cost.json', after/'live'/'frame-cost.json',study/'startup-final-study'/'final-dist.json'])
assert all(f.is_file() and f.stat().st_mtime_ns>=html.stat().st_mtime_ns for f in files)
for c in clips:
    media = after/(c['name']+'.webm')
    assert c['decode']['ended'] and c['releaseSha256']==sha and media.stat().st_size==c['bytes']
    assert hashlib.sha256(media.read_bytes()).hexdigest()==c['mediaSha256']
(after/'release-check.json').write_text(json.dumps(dict(sha256=sha,registeredPairs=len(digits),expansionPairs=len(expansion_views),recentArtPairs=len(rail_samples),riverbankPairs=2,stationLanePairs=len(station_views),cameraCases=len(plates['samples']),mixedCases=len(runtime['mixedConditions']),shadowPairs=len(shadows['samples']),coldStarts=len(startup['runs']),benchmarkBrowser=release['browser'],filesChecked=len(files),sourceFiles={str(f.relative_to(study).as_posix()):hashlib.sha256(f.read_bytes()).hexdigest() for f in files},clips=[c['name'] for c in clips]),indent=2),encoding='utf-8')
print(f'{len(digits)} registered pairs, six expansion pairs, thirteen contact sheets and {len(files)} verified release files')
