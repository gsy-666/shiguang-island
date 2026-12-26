"""Rebuild the small, self-hosted letter-only fonts from Google Fonts upstream.

Run from the repository root with a Python containing fontTools and brotli.
The full upstream font is downloaded into a temporary directory, never public/.
"""
from copy import deepcopy
from hashlib import sha256
import json
from pathlib import Path
import re
from tempfile import TemporaryDirectory
from urllib.request import urlretrieve

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

ROOT = Path(__file__).resolve().parents[1]
DEST = ROOT / 'public/manor-v1/fonts'
SOURCE = 'https://raw.githubusercontent.com/google/fonts/main/ofl/notoserifsc/NotoSerifSC%5Bwght%5D.ttf'
LICENSE = 'https://raw.githubusercontent.com/google/fonts/main/ofl/notoserifsc/OFL.txt'
UI_TEXT = '''
拾光岛 · 私人藏信 给我的小太阳 关山月谨赠 读完，再慢慢回到海边 收好这封信
合上信笺 生日书信 留给你的生日祝福 餐厅里的信 派对之后 留在岛上的来信
三封来信 三份生日祝福 留给往后的日子 给未来的你 一份小小的约定 持有人 签发人
生日之后 慢慢翻到下一页 上一页 把今天收进明信片 陪你等一场日出 继续自由散步
先看一会儿海 返回珍藏 快乐兑换券 返回 把信收好，继续散步 第一封 第二封 第三封
一封只给你的邀请 拆开这封信 月亮托住小太阳 你负责发光，月亮负责接住你。
XXX，生日快乐 关山月 生日限定 拾光 私人来信 亲爱的XXX 展信佳 见字如晤
听一听 亲口祝福 暂停播放 继续播放 收起 重新播放 正在准备声音 声音暂时无法播放
今日签发 长期有效 等你来兑现 收藏留念 已收好 尾声 留给小太阳的信 一起慢慢走
—— · 。 ， 、 ； ： ！ ？ “ ” ‘ ’ （ ） 【 】 「 」 … — ～ → ↗
'''


def flatten_strings(value):
    if isinstance(value, str):
        yield value
    elif isinstance(value, list):
        for item in value:
            yield from flatten_strings(item)
    elif isinstance(value, dict):
        for item in value.values():
            yield from flatten_strings(item)


def unicode_range(codepoints):
    ranges = []
    start = end = None
    for point in sorted(codepoints):
        if end is not None and point == end + 1:
            end = point
        else:
            if start is not None:
                ranges.append(f'U+{start:X}' if start == end else f'U+{start:X}-{end:X}')
            start = end = point
    if start is not None:
        ranges.append(f'U+{start:X}' if start == end else f'U+{start:X}-{end:X}')
    return ','.join(ranges)


def main():
    DEST.mkdir(parents=True, exist_ok=True)
    content = json.loads((ROOT / 'src/manor-v1/author-content.json').read_text(encoding='utf-8-sig'))
    keys = ['recipient', 'sender', 'theme', 'tagline', 'birthday', 'wish', 'letter',
            'giftTitle', 'giftNote', 'futureNote', 'messages', 'epilogueLetter', 'secretLetter']
    text = UI_TEXT + '\n'.join(flatten_strings({key: content[key] for key in keys if key in content}))
    for name in ['BirthdayEpilogue.js', 'InvitationCopy.js']:
        text += (ROOT / 'src/manor-v1' / name).read_text(encoding='utf-8-sig')
    # Printable Latin is small and useful for dates / page numbers. Do not include
    # invisible source-code controls or arbitrary future player input.
    requested = {ord(char) for char in text if ord(char) >= 0x20} | set(range(0x20, 0x7F))
    with TemporaryDirectory(prefix='island-letter-font-') as temporary:
        upstream = Path(temporary) / 'NotoSerifSC-wght.ttf'
        urlretrieve(SOURCE, upstream)
        urlretrieve(LICENSE, DEST / 'OFL-NotoSerifSC.txt')
        source_bytes = upstream.read_bytes()
        font = TTFont(upstream)
        available = set(font.getBestCmap())
        included = requested & available
        options = subset.Options()
        options.hinting = False
        options.recalc_bounds = True
        options.name_IDs = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 11, 12, 13, 14, 16, 17]
        options.name_legacy = True
        options.name_languages = ['*']
        sub = subset.Subsetter(options=options)
        sub.populate(unicodes=included)
        sub.subset(font)
        heading_text = '''留给你的生日祝福 派对之后 三份生日祝福 给未来的你 一份小小的约定
        热闹之后，海风还在 留给新一岁的你 这一页，属于你 第一封来信 第二封来信 第三封来信
        XXX，生日快乐 XXX，你回来啦'''
        heading_text += ''.join(str(content.get(key, '')) for key in ['recipient', 'sender', 'giftTitle'])
        heading_text += ''.join(str(message.get('from', '')) for message in content.get('messages', []))
        heading_points = ({ord(char) for char in heading_text if ord(char) >= 0x20} | set(range(0x20, 0x7F))) & included
        output = []
        for weight, style in [(400, 'Regular'), (600, 'Semibold')]:
            instance = instantiateVariableFont(deepcopy(font), {'wght': weight}, inplace=True)
            instance_points = included if weight == 400 else heading_points
            if weight == 600:
                heading_sub = subset.Subsetter(options=options)
                heading_sub.populate(unicodes=instance_points)
                heading_sub.subset(instance)
            # Distinguish the derived subset from the complete upstream family.
            for name_id, value in {1:'Island Letter Serif',2:style,3:f'IslandLetterSerif-{style}-20261019',
                                   4:f'Island Letter Serif {style}',6:f'IslandLetterSerif-{style}',
                                   16:'Island Letter Serif',17:style}.items():
                for record in list(instance['name'].names):
                    if record.nameID == name_id:
                        instance['name'].removeNames(nameID=name_id)
                        break
                instance['name'].setName(value, name_id, 3, 1, 0x409)
            instance.flavor = 'woff2'
            instance.recalcTimestamp = False
            path = DEST / f'island-letter-serif-{weight}.woff2'
            instance.save(path)
            data = path.read_bytes()
            output.append({'file':path.name,'weight':weight,'bytes':len(data),'sha256':sha256(data).hexdigest(),
                           'unicodeCount':len(instance_points),'unicodeRange':unicode_range(instance_points)})
        metadata = {'family':'Island Letter Serif','upstream':'Noto Serif SC','source':SOURCE,
                    'sourceSha256':sha256(source_bytes).hexdigest(),'license':LICENSE,
                    'unicodeCount':len(included),'unicodeRange':unicode_range(included),
                    'missingRequested':[f'U+{point:X}' for point in sorted(requested-available)],
                    'characters':''.join(chr(point) for point in sorted(included)),
                    'files':output}
        (DEST / 'letter-fonts.json').write_text(json.dumps(metadata,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
        css = ['/* Self-hosted Noto Serif SC subsets; see OFL-NotoSerifSC.txt. Apply only inside letter panels. */']
        for item in output:
            css.append('@font-face {\n  font-family: "Island Letter Serif";\n  font-style: normal;\n'
                       f'  font-weight: {item["weight"]};\n  font-display: swap;\n'
                       f'  src: url("/manor-v1/fonts/{item["file"]}") format("woff2");\n'
                       f'  unicode-range: {item["unicodeRange"]};\n' + '}')
        (DEST / 'letter-fonts.css').write_text('\n\n'.join(css)+'\n',encoding='utf-8')
        print(json.dumps({'family':metadata['family'],'unicodeCount':metadata['unicodeCount'],
                          'missingRequested':metadata['missingRequested'],
                          'files':[{k:v for k,v in item.items() if k!='unicodeRange'} for item in output]},
                         ensure_ascii=False,indent=2))


if __name__ == '__main__':
    main()
