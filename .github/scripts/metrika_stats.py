"""Writes assets/stats.json: Yandex Metrica visitors today / last 30 days / last 365 days (counter 114337925).
Run by .github/workflows/metrika-stats.yml; needs the repository secret METRIKA_TOKEN (OAuth token with metrika:read).
Without the token it does nothing (the site keeps showing the last saved numbers).
"""
import datetime
import json
import os
import sys
import urllib.parse
import urllib.request

COUNTER = '114337925'
OUT = os.path.join(os.path.dirname(__file__), '..', '..', 'assets', 'stats.json')


def users(token, date1):
    q = urllib.parse.urlencode({'ids': COUNTER, 'metrics': 'ym:s:users', 'date1': date1, 'date2': 'today',
                                'accuracy': 'full'})
    req = urllib.request.Request('https://api-metrika.yandex.net/stat/v1/data?' + q,
                                 headers={'Authorization': 'OAuth ' + token})
    data = json.load(urllib.request.urlopen(req, timeout=60))
    return int(round(data['totals'][0])) if data.get('totals') else 0


def main():
    token = os.environ.get('METRIKA_TOKEN', '').strip()
    if not token:
        print('METRIKA_TOKEN is not set - skipping')
        return 0
    new = {'day': users(token, 'today'), 'month': users(token, '30daysAgo'), 'year': users(token, '365daysAgo')}
    old = {}
    try:
        old = json.load(open(OUT, encoding='utf-8'))
    except Exception:
        pass
    if all(old.get(k) == v for k, v in new.items()):
        print('unchanged', new)
        return 0
    tz = datetime.timezone(datetime.timedelta(hours=4))
    out = {'updated': datetime.datetime.now(tz).replace(microsecond=0).isoformat(), 'metric': 'visitors', **new}
    json.dump(out, open(OUT, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print('written', out)
    return 0


if __name__ == '__main__':
    sys.exit(main())
