"""Build the small, letter-only calligraphy font from a pinned official source.

Run from any directory with Python, fontTools and brotli installed. The original
font stays in a temporary directory. Existing book-serif assets are untouched.
"""
from hashlib import sha256
import json
from pathlib import Path
import re
from tempfile import TemporaryDirectory
from urllib.request import urlretrieve

from fontTools import subset
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parents[1]
DEST = ROOT / 'public/manor-v1/fonts'
COMMIT = '6bfdbe288f5935c6e9072cdd6ab1aa102a006aab'
UPSTREAM = f'https://raw.githubusercontent.com/googlefonts/mashanzheng/{COMMIT}'
SOURCE = UPSTREAM + '/fonts/ttf/MaShanZheng-Regular.ttf'
LICENSE = UPSTREAM + '/OFL.txt'
FAMILY = 'Island Letter Calligraphy'
FIXED_TEXT = '''给我的小太阳 关山月谨赠 亲爱的XXX 展信佳 见字如晤
留给你的生日祝福 派对之后 三份生日祝福 给未来的你 一份小小的约定
拾光岛 私人藏信 餐厅里的信 留在岛上的来信 留给往后的日子 生日之后
—— —－- · 。 ， 、 ； ： ！ ？ “ ” ‘ ’ （ ） 【 】 「 」 …
'''


def unicode_range(points):
    ranges = []
    start = end = None
    for point in sorted(points):
        if end is not None and point == end + 1:
            end = point
        else:
            if start is not None:
                ranges.append(f'U+{start:X}' if start == end else f'U+{start:X}-{end:X}')
            start = end = point
    if start is not None:
        ranges.append(f'U+{start:X}' if start == end else f'U+{start:X}-{end:X}')
    return ','.join(ranges)


def collect_text():
    config = json.loads((ROOT / 'src/manor-v1/author-content.json').read_text(encoding='utf-8-sig'))
    headings = [FIXED_TEXT]
    headings.extend(str(config.get(key, '')) for key in ['recipient', 'sender', 'giftTitle', 'theme'])
    headings.extend(str(message.get('from', '')) for message in config.get('messages', []))
    # Read the actual static epilogue headings instead of duplicating them here.
    epilogue = (ROOT / 'src/manor-v1/BirthdayEpilogue.js').read_text(encoding='utf-8-sig')
    headings.extend(re.findall(r"title:'([^']*)'", epilogue))
    # Preserve any author-provided sign-off, including future replacement text.
    letters = [config.get(key, '') for key in ['letter', 'futureNote', 'epilogueLetter', 'secretLetter']]
    letters.extend(message.get('text', '') for message in config.get('messages', []))
    for letter in letters:
        headings.extend(paragraph for paragraph in re.split(r'\n\s*\n', str(letter))
                        if re.match(r'^\s*[—－-]{2}', paragraph))
    return headings


def main():
    DEST.mkdir(parents=True, exist_ok=True)
    texts = collect_text()
    requested = {ord(char) for char in '\n'.join(texts) if ord(char) >= 0x20}
    requested |= set(range(0x20, 0x7F))
    with TemporaryDirectory(prefix='island-letter-calligraphy-') as temporary:
        original = Path(temporary) / 'MaShanZheng-Regular.ttf'
        license_file = Path(temporary) / 'OFL.txt'
        urlretrieve(SOURCE, original)
        urlretrieve(LICENSE, license_file)
        source_bytes = original.read_bytes()
        license_bytes = license_file.read_bytes()
        font = TTFont(original)
        available = set(font.getBestCmap())
        included = requested & available
        missing_han = [point for point in requested - available if 0x3400 <= point <= 0x9FFF]
        if missing_han:
            raise ValueError(f'Missing requested Chinese glyphs: {missing_han}')
        options = subset.Options()
        options.hinting = False
        options.recalc_bounds = True
        options.name_IDs = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 11, 12, 13, 14, 16, 17]
        options.name_legacy = True
        options.name_languages = ['*']
        sub = subset.Subsetter(options=options)
        sub.populate(unicodes=included)
        sub.subset(font)
        # Give this derived subset a distinct family; retain upstream copyright
        # and full OFL terms both in the font and as an accompanying text file.
        for name_id, value in {
            1: FAMILY, 2: 'Regular', 3: 'IslandLetterCalligraphy-Regular-20261019',
            4: FAMILY + ' Regular', 6: 'IslandLetterCalligraphy-Regular',
            16: FAMILY, 17: 'Regular',
        }.items():
            font['name'].removeNames(nameID=name_id)
            font['name'].setName(value, name_id, 3, 1, 0x409)
        font.flavor = 'woff2'
        font.recalcTimestamp = False
        output = DEST / 'island-letter-calligraphy.woff2'
        font.save(output)
        actual = TTFont(output)
        points = set(actual.getBestCmap())
        assert points == included
        assert actual['OS/2'].usWeightClass == 400
        assert actual['name'].getDebugName(1) == FAMILY
        font_bytes = output.read_bytes()
        (DEST / 'OFL-MaShanZheng.txt').write_bytes(license_bytes)
        css = ('/* Letter-only Ma Shan Zheng subset. See OFL-MaShanZheng.txt. */\n'
               '@font-face {\n'
               f'  font-family: "{FAMILY}";\n'
               '  font-style: normal;\n'
               '  font-weight: 400;\n'
               '  font-display: swap;\n'
               '  src: url("/manor-v1/fonts/island-letter-calligraphy.woff2") format("woff2");\n'
               f'  unicode-range: {unicode_range(points)};\n'
               '}\n')
        (DEST / 'letter-calligraphy.css').write_text(css, encoding='utf-8')
        (ROOT / 'src/manor-v1/letter-calligraphy.css').write_text(css, encoding='utf-8')
        metadata = {
            'family': FAMILY, 'upstream': 'Ma Shan Zheng', 'weight': 400,
            'source': SOURCE, 'sourceCommit': COMMIT,
            'sourceSha256': sha256(source_bytes).hexdigest(),
            'license': LICENSE, 'licenseFile': 'OFL-MaShanZheng.txt',
            'licenseSha256': sha256(license_bytes).hexdigest(),
            'file': output.name, 'bytes': len(font_bytes),
            'sha256': sha256(font_bytes).hexdigest(),
            'unicodeCount': len(points), 'unicodeRange': unicode_range(points),
            'characters': ''.join(chr(point) for point in sorted(points)),
            'missingRequested': [f'U+{point:X}' for point in sorted(requested - available)],
            'coveredText': texts,
        }
        (DEST / 'letter-calligraphy.json').write_text(json.dumps(metadata, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
        print(json.dumps({key: metadata[key] for key in ['family', 'file', 'bytes', 'sha256', 'unicodeCount', 'missingRequested']}, ensure_ascii=False, indent=2))


if __name__ == '__main__':
    main()
