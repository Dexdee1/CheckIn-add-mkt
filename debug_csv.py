import urllib.request
urls = [
    'https://docs.google.com/spreadsheets/d/1AZpO9_zIn_L__rP0AcYHemx0xlkoHgcLsf0d4lu76HI/export?format=csv&sheet=%E0%B8%9E%E0%B8%B1%E0%B8%99%E0%B8%81%E0%B8%B2%E0%B8%99',
    'https://docs.google.com/spreadsheets/d/1AZpO9_zIn_L__rP0AcYHemx0xlkoHgcLsf0d4lu76HI/export?format=csv&sheet=%E0%B8%97%E0%B8%B5%E0%B9%88%E0%B8%97%E0%B8%B3%E0%B8%87%E0%B8%B2%E0%B8%99'
]
for u in urls:
    print('URL:', u)
    try:
        with urllib.request.urlopen(u, timeout=20) as r:
            print('STATUS', r.status)
            text = r.read(1000).decode('utf-8', errors='replace')
            print(text)
    except Exception as e:
        print('ERROR', e)
