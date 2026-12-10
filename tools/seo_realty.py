"""Страница «3D-презентация новостройки» (realty/ + realty/en/) и живое демо realty/demo/.
Запуск (после seo_build.py — дописывает sitemap):  py -3.12 tools/seo_realty.py [--media]
  --media  заново нарезать медиа из роликов REALTY/Optima-Viewer/Demo — ролик 30 с (RU|EN, 16x9).mp4
           (их пишет REALTY/optima/rec_video.py <ru|en> 30 16x9 anon) и пересобрать демо
           (обезличенное, код зашифрован и работает только на eklirik.com)."""
import html, json, os, subprocess, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
REALTY = os.path.join(os.path.dirname(ROOT), 'REALTY')
MED = os.path.join(ROOT, 'media', 'realty')
SITE = 'https://eklirik.com'
DATE = '2026-12-10'

# кадр-превью каждой сцены 30-секундного ролика (10 сцен по 3 с) — середина сцены
FEATS = {
 'ru': [
  ('Реальный район', 'Дом стоит среди настоящих улиц, соседних домов, моря и гор — по данным OpenStreetMap. Расстояния до моря и аэропорта.'),
  ('Живой город', 'Люди на бульваре, машины с фарами, яхты, чайки и самолёты, заходящие на посадку.'),
  ('Ход стройки', 'Ползунок по месяцам: котлован, каркас, фасад, кран. Покупатель видит, на каком этапе дом и когда сдача.'),
  ('Реальное солнце', 'Точный расчёт солнца для адреса: тени в любой день и час, часы прямого солнца в окнах квартиры летом и зимой.'),
  ('Маршруты по улицам', 'Пешком до пляжа, школы, супермаркета, аптеки, остановки — по настоящим улицам, в метрах и минутах.'),
  ('Шахматка и цены онлайн', 'План каждого этажа: свободные, бронь, проданные, цены. Отдел продаж правит Google-таблицу — модель обновляется сама.'),
  ('Калькулятор рассрочки', 'Первый взнос и срок — платёж в месяц считается сразу, на ваших условиях.'),
  ('3D-квартира', 'Объёмная квартира с мебелью по планировке: вращается мышью или пальцем.'),
  ('Вид из окна', 'Вид с любого этажа и с балкона конкретной квартиры — живая 3D-сцена, а не картинка.'),
  ('Закат, огни, салют', 'День, закат и вечер одним нажатием: огни города, подсветка фасада, салют над морем.')],
 'en': [
  ('The real neighbourhood', 'The building stands among real streets, neighbouring buildings, the sea and mountains — from OpenStreetMap data. Distances to the sea and the airport.'),
  ('A living city', 'People on the boulevard, cars with headlights, yachts, gulls and planes coming in to land.'),
  ('Construction progress', 'A month-by-month slider: foundation, frame, facade, crane. Buyers see what stage the building is at and when it will be handed over.'),
  ('The real sun', 'Exact sun position for the address: shadows for any day and hour, hours of direct sun in each apartment in summer and winter.'),
  ('Walking routes', 'On foot to the beach, school, supermarket, pharmacy, bus stop — along real streets, in metres and minutes.'),
  ('Live availability and prices', 'A plan of every floor: available, reserved, sold, prices. The sales team edits a Google Sheet — the model updates itself.'),
  ('Instalment calculator', 'Down payment and term — the monthly payment is calculated instantly, on your terms.'),
  ('3D apartment', 'A 3D apartment with furniture built from the layout: rotate it with a mouse or finger.'),
  ('The view from the window', 'The view from any floor and from the balcony of a specific apartment — a live 3D scene, not a picture.'),
  ('Sunset, lights, fireworks', 'Day, sunset and evening in one tap: city lights, facade lighting, fireworks over the sea.')]}

T = {
 'ru': dict(
  lang='ru', loc='ru_RU', url=f'{SITE}/realty/', other=f'{SITE}/realty/en/', up='../', demo='demo/#lang=ru',
  title='3D-презентация новостройки — интерактивная модель ЖК для отдела продаж | EKLIRIK',
  desc='Интерактивная 3D-модель жилого комплекса для сайта застройщика: реальный район, солнце и тени, ход стройки, шахматка и цены из Google-таблицы, калькулятор рассрочки, 3D-квартиры, вид из окна. Готово за 3–5 дней.',
  h1='3D-презентация новостройки — интерактивная модель ЖК для отдела продаж',
  lead='Покупатель открывает ссылку на телефоне или компьютере и сам «гуляет» по вашему дому и району: видит море из окна квартиры, солнце в любой день года, путь до пляжа и школы, свободные квартиры, цены и платёж в рассрочку. <strong>Без установки, без съёмок, без макета.</strong>',
  who='Для застройщиков, отделов продаж и агентств недвижимости. Работает на сайте застройщика, в рассылке, в мессенджерах и по QR-коду.',
  b_demo='Открыть живое демо ↗', b_talk='Обсудить проект', home='← На главную', crumbs=('Главная', 'Девелопмент'),
  v_label='3D-презентация новостройки — ролик 30 секунд',
  try_h='Попробуйте сами', try_p='Демо открывается в новой вкладке. Покрутите дом, нажмите на этаж, откройте квартиру, включите вечер или «🎬 Презентацию» — модель покажет всё сама.',
  try_note='Демо построено на реальном районе Батуми. Название, планировки, цены и статусы квартир условные: это пример, а не предложение о продаже.',
  feats_h='Что умеет модель', feats_note='Кадры из ролика выше — каждая функция есть в демо.',
  more_h='А ещё', more=['«🎬 Презентация» на автопилоте: модель сама показывает все функции — удобно на выставке и в офисе продаж',
   'Три языка интерфейса: русский, английский, грузинский — другие по запросу', 'Работает в браузере на телефоне, планшете и компьютере',
   'Ролики для соцсетей прямо из модели: 9:16 для TikTok, Reels, Shorts и 16:9 для сайта и YouTube', 'Ссылка и QR-код для рассылки, буклетов и рекламы'],
  steps_h='Как мы работаем', steps=[
   ('Материалы', 'Вы присылаете адрес, планировки, рендеры или фото, число этажей и квартир.'),
   ('Район и дом', 'Строим реальные улицы, соседние дома, море и ваш фасад.'),
   ('Квартиры и данные', 'Планы этажей, статусы и цены в Google-таблице, калькулятор рассрочки на ваших условиях.'),
   ('Показ и правки', 'Вы смотрите по ссылке, мы вносим правки.'),
   ('Сдача', 'Модель на вашем домене, доступы оформлены на вас, инструкция для отдела продаж, ролики для соцсетей.')],
  time_h='Сроки', time='Обычно <strong>3–5 рабочих дней</strong> от получения материалов. Комплекс из нескольких корпусов — до 7 дней.',
  price_h='Стоимость', price='Зависит от числа корпусов и квартир — напишите нам, и мы посчитаем.',
  get_h='Что вы получаете', get=['Интерактивную 3D-модель на вашем сайте или отдельном домене', 'Google-таблицу: отдел продаж сам меняет статусы, цены, фото и примечания',
   'Модель привязана к вашему домену — на чужом сайте она не запустится', 'Ролики из модели: вертикальный и горизонтальный', 'Ссылку и QR-код для рассылки'],
  faq_h='Частые вопросы', faq=[
   ('Нужно ли что-то устанавливать?', 'Нет. Модель открывается по ссылке в обычном браузере — на телефоне, планшете и компьютере.'),
   ('Кто будет обновлять статусы и цены?', 'Ваш отдел продаж: статусы, цены, фото и примечания к квартирам меняются в Google-таблице, модель подхватывает их при открытии. Программист не нужен.'),
   ('Где будет размещена модель?', 'На вашем сайте или на отдельном домене, оформленном на вас. Доступы передаём вам.'),
   ('Можно ли скопировать модель и поставить на другой сайт?', 'Нет. Код модели зашифрован и привязан к вашему домену: копия на чужом сайте или на диске не запускается.'),
   ('Дом ещё не построен — можно сделать?', 'Да. Нужны планировки и рендеры или эскизы фасада — модель строится по ним, а район вокруг — по реальной карте.'),
   ('Сколько это стоит?', 'Зависит от числа корпусов и квартир. Напишите нам — посчитаем.')],
  cta_h='Обсудим ваш проект?', cta_p='Напишите, что за объект и где он находится, — предложим решение и сроки.', cta_b='Написать в Telegram',
  foot='© 2026 EKLIRIK — Студия цифрового контента EKLIRIK', foot_back='← Все работы студии'),
 'en': dict(
  lang='en', loc='en_US', url=f'{SITE}/realty/en/', other=f'{SITE}/realty/', up='../../', demo='../demo/#lang=en',
  title='3D presentation for new developments — interactive residential complex model for sales teams | EKLIRIK',
  desc='An interactive 3D model of a residential complex for the developer’s website: the real neighbourhood, sun and shadows, construction progress, live availability and prices from a Google Sheet, instalment calculator, 3D apartments, window views. Ready in 3–5 days.',
  h1='3D presentation for new developments — an interactive model for your sales team',
  lead='A buyer opens a link on a phone or computer and explores your building and its neighbourhood: the sea view from an apartment window, the sun on any day of the year, the walk to the beach and school, available apartments, prices and the monthly instalment. <strong>No installation, no film crew, no physical model.</strong>',
  who='For developers, sales teams and real estate agencies. Works on the developer’s website, in newsletters, in messengers and via QR code.',
  b_demo='Open the live demo ↗', b_talk='Discuss your project', home='← Home', crumbs=('Home', 'Real estate'),
  v_label='3D presentation for new developments — 30-second video',
  try_h='Try it yourself', try_p='The demo opens in a new tab. Rotate the building, click a floor, open an apartment, switch to evening or press “🎬 Presentation” — the model will show everything by itself.',
  try_note='The demo is built on a real neighbourhood of Batumi. The name, layouts, prices and availability are sample data: this is an example, not an offer to sell.',
  feats_h='What the model can do', feats_note='Frames from the video above — every feature is in the demo.',
  more_h='Also', more=['“🎬 Presentation” on autopilot: the model shows all its features by itself — handy at exhibitions and in the sales office',
   'Three interface languages: Russian, English, Georgian — others on request', 'Runs in the browser on phones, tablets and computers',
   'Social media videos straight from the model: 9:16 for TikTok, Reels, Shorts and 16:9 for websites and YouTube', 'A link and QR code for newsletters, brochures and ads'],
  steps_h='How we work', steps=[
   ('Materials', 'You send the address, floor plans, renders or photos, the number of floors and apartments.'),
   ('Neighbourhood and building', 'We build the real streets, neighbouring buildings, the sea and your facade.'),
   ('Apartments and data', 'Floor plans, availability and prices in a Google Sheet, an instalment calculator on your terms.'),
   ('Review and edits', 'You review it via a link, we make the changes.'),
   ('Handover', 'The model on your domain, accounts registered to you, a guide for the sales team, videos for social media.')],
  time_h='Timeline', time='Usually <strong>3–5 working days</strong> after we receive the materials. A complex with several towers — up to 7 days.',
  price_h='Price', price='Depends on the number of towers and apartments — write to us and we will give you a quote.',
  get_h='What you get', get=['An interactive 3D model on your website or a separate domain', 'A Google Sheet: the sales team changes availability, prices, photos and notes itself',
   'The model is locked to your domain — it will not run on someone else’s website', 'Videos from the model: vertical and horizontal', 'A link and QR code for newsletters'],
  faq_h='FAQ', faq=[
   ('Does anything need to be installed?', 'No. The model opens via a link in an ordinary browser — on phones, tablets and computers.'),
   ('Who updates availability and prices?', 'Your sales team: availability, prices, photos and notes are edited in a Google Sheet, and the model picks them up when it opens. No programmer needed.'),
   ('Where will the model be hosted?', 'On your website or on a separate domain registered to you. We hand over all access to you.'),
   ('Can the model be copied to another website?', 'No. The model’s code is encrypted and locked to your domain: a copy on another website or on a disk will not run.'),
   ('The building isn’t built yet — can you still do it?', 'Yes. We need floor plans and renders or facade sketches — the building is modelled from them and the neighbourhood from the real map.'),
   ('How much does it cost?', 'It depends on the number of towers and apartments. Write to us for a quote.')],
  cta_h='Shall we discuss your project?', cta_p='Tell us about the development and where it is — we will suggest a solution and a timeline.', cta_b='Message us on Telegram',
  foot='© 2026 EKLIRIK — EKLIRIK digital content studio', foot_back='← All studio work'),
}
TG = 'https://t.me/ekLirik19'

def media():
    os.makedirs(MED, exist_ok=True)
    for lg in ('ru', 'en'):
        src = os.path.join(REALTY, 'Optima-Viewer', f'Demo — ролик 30 с ({lg.upper()}, 16x9).mp4')
        ff = lambda *a: subprocess.run(['ffmpeg', '-v', 'error', '-y', *a], check=True)
        ff('-i', src, '-vf', 'scale=1280:720:flags=lanczos', '-c:v', 'libx264', '-preset', 'slow', '-crf', '25', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', os.path.join(MED, f'promo_{lg}.mp4'))
        ff('-ss', '1.5', '-i', src, '-frames:v', '1', '-vf', 'scale=1280:-2', '-q:v', '3', os.path.join(MED, f'promo_{lg}.jpg'))
        ff('-ss', '28.4', '-i', src, '-frames:v', '1', '-vf', 'scale=1200:-2,crop=1200:630', '-q:v', '3', os.path.join(MED, f'og_{lg}.jpg'))
        for k in range(10):
            ff('-ss', f'{k*3 + 1.9:.1f}', '-i', src, '-frames:v', '1', '-vf', 'scale=640:-2', '-q:v', '82', os.path.join(MED, f'f{k+1:02d}_{lg}.webp'))
    subprocess.run([sys.executable, '-I', '-X', 'utf8', os.path.join(REALTY, 'optima', 'build_viewer.py'), '--anon', '--domains=eklirik.com',
                    '--out=' + os.path.join(ROOT, 'realty', 'demo', 'index.html')], check=True)

def page(lg):
    t = T[lg]; e = html.escape; up = t['up']; m = up + 'media/realty/'
    feats = ''.join(f'<article class="feat"><img src="{m}f{i+1:02d}_{lg}.webp" alt="{e(h)}" loading="lazy" width="640" height="360"><div><h3>{e(h)}</h3><p>{e(p)}</p></div></article>' for i, (h, p) in enumerate(FEATS[lg]))
    steps = ''.join(f'<li><b>{e(h)}</b><span>{e(p)}</span></li>' for h, p in t['steps'])
    faq = ''.join(f'<details><summary>{e(q)}</summary><p>{e(a)}</p></details>' for q, a in t['faq'])
    lsw = (f'<div class="lsw" role="group" aria-label="Language"><a href="{SITE}/realty/" hreflang="ru"{" class=on aria-current=page" if lg == "ru" else ""}>RU</a>'
           f'<a href="{SITE}/realty/en/" hreflang="en"{" class=on aria-current=page" if lg == "en" else ""}>EN</a></div>')
    ld = {'@context': 'https://schema.org', '@graph': [
        {'@type': 'Service', 'name': t['h1'], 'description': t['desc'], 'provider': {'@type': 'Organization', 'name': 'EKLIRIK', 'url': SITE + '/'}, 'areaServed': 'Worldwide', 'url': t['url'], 'image': f'{SITE}/media/realty/og_{lg}.jpg'},
        {'@type': 'FAQPage', 'mainEntity': [{'@type': 'Question', 'name': q, 'acceptedAnswer': {'@type': 'Answer', 'text': a}} for q, a in t['faq']]},
        {'@type': 'BreadcrumbList', 'itemListElement': [{'@type': 'ListItem', 'position': 1, 'name': t['crumbs'][0], 'item': SITE + '/'}, {'@type': 'ListItem', 'position': 2, 'name': t['crumbs'][1], 'item': SITE + '/#video'}, {'@type': 'ListItem', 'position': 3, 'name': t['h1'], 'item': t['url']}]},
        {'@type': 'VideoObject', 'name': t['v_label'], 'description': t['desc'], 'thumbnailUrl': f'{SITE}/media/realty/promo_{lg}.jpg', 'contentUrl': f'{SITE}/media/realty/promo_{lg}.mp4', 'uploadDate': DATE + 'T12:00:00+04:00', 'duration': 'PT30S'}]}
    return f'''<!doctype html>
<html lang="{lg}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{e(t['title'])}</title>
<meta name="description" content="{e(t['desc'])}">
<meta name="robots" content="index, follow, max-image-preview:large">
<link rel="canonical" href="{t['url']}">
<link rel="alternate" hreflang="ru" href="{SITE}/realty/">
<link rel="alternate" hreflang="en" href="{SITE}/realty/en/">
<link rel="alternate" hreflang="x-default" href="{SITE}/realty/en/">
<meta property="og:type" content="website">
<meta property="og:site_name" content="EKLIRIK">
<meta property="og:url" content="{t['url']}">
<meta property="og:locale" content="{t['loc']}">
<meta property="og:title" content="{e(t['title'])}">
<meta property="og:description" content="{e(t['desc'])}">
<meta property="og:image" content="{SITE}/media/realty/og_{lg}.jpg">
<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#0f0f11">
<link rel="icon" href="{up}assets/favicon.svg" type="image/svg+xml">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Manrope:wght@400;500;600;700&family=Unbounded:wght@500;600;700&display=swap" rel="stylesheet">
<link rel="stylesheet" href="{up}assets/style.css?v=2026-12-01">
<style>
.ap{{background:var(--dark);color:var(--on-dark);font-family:var(--text);min-height:100vh}}
.ap a{{color:inherit}}
.ap .wrap{{max-width:1160px;margin:0 auto;padding:0 var(--gutter)}}
.ap-top{{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:18px 0}}
.ap-top .brand{{text-decoration:none;font-family:var(--display);font-weight:700;letter-spacing:.04em}}
.ap-top nav{{display:flex;align-items:center;gap:14px;flex-wrap:wrap}}
.ap-top nav a{{color:var(--on-dark-muted);text-decoration:none}}
.ap-top .btn{{padding:9px 16px;font-size:14px}}
.crumbs{{font-size:13px;color:var(--on-dark-muted);margin:8px 0 18px}}
.crumbs a{{color:var(--on-dark-muted)}}
.ap h1{{font-family:var(--display);font-size:clamp(28px,4.4vw,52px);line-height:1.08;margin:0 0 18px}}
.ap h2{{font-family:var(--display);font-size:clamp(22px,3vw,34px);margin:56px 0 18px}}
.ap h3{{font-size:18px;margin:12px 0 6px}}
.lead{{font-size:clamp(16px,1.6vw,19px);line-height:1.55;max-width:860px;color:#dedad3}}
.who1{{color:var(--on-dark-muted);max-width:860px}}
.btns{{display:flex;flex-wrap:wrap;gap:12px;margin:24px 0}}
.btn{{display:inline-flex;align-items:center;padding:13px 20px;border-radius:999px;font-weight:700;text-decoration:none}}
.btn--accent{{background:var(--accent);color:#fff!important}}
.btn--ghost{{border:1px solid var(--dark-line);color:var(--on-dark)}}
.promo{{border-radius:var(--radius);overflow:hidden;background:#000;aspect-ratio:16/9;margin-top:8px}}
.promo video{{width:100%;height:100%;object-fit:cover;display:block}}
.try{{display:grid;grid-template-columns:1.25fr 1fr;gap:28px;align-items:center;background:var(--dark-2);border:1px solid var(--dark-line);border-radius:22px;padding:22px}}
.try a.shot{{display:block;position:relative;border-radius:14px;overflow:hidden}}
.try a.shot img{{width:100%;display:block;transition:transform .5s}}
.try a.shot:hover img{{transform:scale(1.03)}}
.try a.shot span{{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);background:var(--accent);color:#fff;border-radius:999px;padding:13px 22px;font-weight:700;box-shadow:0 8px 30px rgba(0,0,0,.5);white-space:nowrap}}
.try h2{{margin-top:0}}.try p{{color:#cfcac2;line-height:1.55}}.try small{{color:var(--on-dark-muted);display:block;line-height:1.5}}
.feats{{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:22px}}
.feat{{background:var(--dark-2);border:1px solid var(--dark-line);border-radius:18px;overflow:hidden}}
.feat img{{width:100%;height:auto;display:block;aspect-ratio:16/9;object-fit:cover}}
.feat div{{padding:6px 18px 18px}}
.feat p{{color:#cfcac2;line-height:1.5;margin:0}}
.note{{color:var(--on-dark-muted);margin:-6px 0 18px;font-size:14px}}
.more li,.get li{{margin:8px 0;line-height:1.45}}
.steps{{list-style:none;padding:0;margin:0;display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:14px;counter-reset:s}}
.steps li{{border:1px solid var(--dark-line);border-radius:18px;padding:18px 20px;counter-increment:s}}
.steps li::before{{content:"0" counter(s);font-family:var(--display);color:var(--accent);font-size:22px;display:block;margin-bottom:8px}}
.steps b{{display:block;font-size:17px;margin-bottom:6px}}.steps span{{color:#cfcac2;line-height:1.5}}
.eds{{display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:18px;margin-top:22px}}
.ed{{border:1px solid var(--dark-line);border-radius:18px;padding:18px 22px}}
.ed h3{{font-family:var(--display);color:var(--accent-2);margin-top:4px}}.ed p{{color:#cfcac2;line-height:1.55;margin:0}}
details{{border-bottom:1px solid var(--dark-line);padding:14px 0;max-width:900px}}
summary{{cursor:pointer;font-weight:700;font-size:17px}}
details p{{color:#cfcac2;line-height:1.55}}
.cta{{margin-top:56px;background:var(--dark-2);border:1px solid var(--accent);border-radius:22px;padding:28px}}
.cta h2{{margin:0 0 10px}}.cta p{{color:#cfcac2}}
.ap-foot{{border-top:1px solid var(--dark-line);margin-top:40px;padding:24px 0 40px;color:var(--on-dark-muted);font-size:14px;display:flex;gap:18px;flex-wrap:wrap}}
.lsw{{display:inline-flex;border:1px solid var(--accent);border-radius:999px;overflow:hidden}}
.lsw a{{padding:8px 15px;font-weight:700;color:var(--on-dark)!important;text-decoration:none;font-size:14px}}
.lsw a.on{{background:var(--accent);color:#fff!important}}
@media(max-width:760px){{.try{{grid-template-columns:1fr}}.ap-top nav>a:not(.btn){{display:none}}}}
</style>
<script type="application/ld+json">{json.dumps(ld, ensure_ascii=False)}</script>
</head>
<body class="ap">
<div class="wrap">
<header class="ap-top">
  <a class="brand" href="{up}">EKLIRIK</a>
  <nav><a class="btn btn--ghost" href="{up}#video">{e(t['home'])}</a>{lsw}</nav>
</header>
<nav class="crumbs" aria-label="breadcrumbs"><a href="{up}">{e(t['crumbs'][0])}</a> › <a href="{up}#video">{e(t['crumbs'][1])}</a> › {e(t['h1'].split(' — ')[0])}</nav>
<main>
<h1>{e(t['h1'])}</h1>
<p class="lead">{t['lead']}</p>
<p class="who1">{e(t['who'])}</p>
<div class="btns"><a class="btn btn--accent" href="{t['demo']}" target="_blank" rel="noopener">{e(t['b_demo'])}</a><a class="btn btn--ghost" href="#contact">{e(t['b_talk'])}</a></div>
<div class="promo"><video autoplay muted loop playsinline controls controlslist="nodownload" disablepictureinpicture preload="metadata" poster="{m}promo_{lg}.jpg" aria-label="{e(t['v_label'])}"><source src="{m}promo_{lg}.mp4" type="video/mp4"></video></div>
<h2 id="demo">{e(t['try_h'])}</h2>
<div class="try"><a class="shot" href="{t['demo']}" target="_blank" rel="noopener"><img src="{m}demo_{lg}.webp" alt="{e(t['b_demo'])}" loading="lazy" width="960" height="600"><span>{e(t['b_demo'])}</span></a>
<div><p>{e(t['try_p'])}</p><small>{e(t['try_note'])}</small></div></div>
<h2>{e(t['feats_h'])}</h2>
<p class="note">{e(t['feats_note'])}</p>
<div class="feats">{feats}</div>
<h2>{e(t['more_h'])}</h2>
<ul class="more">{''.join(f'<li>{e(x)}</li>' for x in t['more'])}</ul>
<h2>{e(t['steps_h'])}</h2>
<ol class="steps">{steps}</ol>
<div class="eds"><div class="ed"><h3>{e(t['time_h'])}</h3><p>{t['time']}</p></div><div class="ed"><h3>{e(t['price_h'])}</h3><p>{e(t['price'])}</p></div></div>
<h2>{e(t['get_h'])}</h2>
<ul class="get">{''.join(f'<li>{e(x)}</li>' for x in t['get'])}</ul>
<h2>{e(t['faq_h'])}</h2>
{faq}
<section class="cta" id="contact"><h2>{e(t['cta_h'])}</h2><p>{e(t['cta_p'])}</p><div class="btns"><a class="btn btn--accent" href="{TG}" target="_blank" rel="noopener">{e(t['cta_b'])}</a><a class="btn btn--ghost" href="{t['demo']}" target="_blank" rel="noopener">{e(t['b_demo'])}</a></div></section>
</main>
<footer class="ap-foot"><a href="{up}">{e(t['foot_back'])}</a><span>{e(t['foot'])}</span><a href="{TG}" target="_blank" rel="noopener">Telegram: @ekLirik19</a></footer>
</div>
<script>(function(m,e,t,r,i,k,a){{m[i]=m[i]||function(){{(m[i].a=m[i].a||[]).push(arguments)}};m[i].l=1*new Date();for(var j=0;j<document.scripts.length;j++){{if(document.scripts[j].src===r){{return;}}}}k=e.createElement(t),a=e.getElementsByTagName(t)[0],k.async=1,k.src=r,a.parentNode.insertBefore(k,a)}})(window,document,'script','https://mc.yandex.ru/metrika/tag.js','ym');ym(114337925,'init',{{clickmap:true,trackLinks:true,accurateTrackBounce:true,webvisor:true}});</script><noscript><div><img src="https://mc.yandex.ru/watch/114337925" style="position:absolute;left:-9999px" alt=""></div></noscript>
</body>
</html>
'''

if '--media' in sys.argv: media()
for lg, sub in (('ru', ''), ('en', 'en')):
    d = os.path.join(ROOT, 'realty', sub); os.makedirs(d, exist_ok=True)
    open(os.path.join(d, 'index.html'), 'w', encoding='utf-8').write(page(lg))
sm = os.path.join(ROOT, 'sitemap.xml'); s = open(sm, encoding='utf-8').read()
if '/realty/' not in s:
    alt = f'\n    <xhtml:link rel="alternate" hreflang="ru" href="{SITE}/realty/"/>\n    <xhtml:link rel="alternate" hreflang="en" href="{SITE}/realty/en/"/>\n  </url>'
    add = ''.join(f'  <url><loc>{SITE}/realty/{p}</loc><lastmod>{DATE}</lastmod><priority>0.9</priority>{alt}\n' for p in ('', 'en/'))
    s = s.replace('</urlset>', add + '</urlset>'); open(sm, 'w', encoding='utf-8').write(s)
print('realty/, realty/en/' + (', realty/demo/, media/realty/' if '--media' in sys.argv else ''))
