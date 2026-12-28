"""Cắt hình riêng của từng câu từ ảnh gốc: python tools/crop_figures.py --boxes hinh.json --images <anh goc> --out <anh goi>

hinh.json: {"TOAN-CD08-Q020": [{"part": "stem", "box": [x, y, rộng, cao]}, ...]}, tọa độ theo khung rộng 542 của câu.
Ghi ảnh gốc, hình đã cắt và hinh-da-cat.json (kích thước ảnh, cho build-math-package.mjs). Không gọi mạng.
"""
import argparse
import json
import shutil
from pathlib import Path

from PIL import Image

FRAME = 542
MARGIN_X = 5
MARGIN_Y = 1  # dòng chữ thường nằm sát trên và dưới hình


def folder_of(question_id):
    return f'toan/{question_id.rsplit("-Q", 1)[0]}'


def crop(image, box):
    scale = image.width / FRAME
    x, y, width, height = box
    edges = (x - MARGIN_X, y - MARGIN_Y, x + width + MARGIN_X, y + height + MARGIN_Y)
    left, top, right, bottom = (round(edge * scale) for edge in edges)
    return image.crop((max(left, 0), max(top, 0), min(right, image.width), min(bottom, image.height)))


def main():
    parser = argparse.ArgumentParser()
    for name in ('boxes', 'images', 'out'):
        parser.add_argument(f'--{name}', type=Path, required=True)
    parser.add_argument('--questions', type=Path, required=True, help='JSON: danh sách mã câu cần ảnh gốc')
    args = parser.parse_args()
    boxes = json.loads(args.boxes.read_text('utf8'))
    result = {}
    for question_id in json.loads(args.questions.read_text('utf8')):
        folder = folder_of(question_id)
        source = args.images / folder / f'{question_id}.webp'
        (args.out / folder).mkdir(parents=True, exist_ok=True)
        shutil.copyfile(source, args.out / folder / source.name)
        with Image.open(source) as opened:
            image = opened.convert('RGB')
        figures = []
        for index, item in enumerate(boxes.get(question_id, []), 1):
            figure = crop(image, item['box'])
            path = f'{folder}/{question_id}.h{index}.webp'
            figure.save(args.out / path, 'WEBP', quality=90)
            figures.append({'part': item['part'], 'path': path, 'width': figure.width, 'height': figure.height})
        result[question_id] = {'width': image.width, 'height': image.height, 'figures': figures}
    (args.out / 'hinh-da-cat.json').write_text(json.dumps(result, ensure_ascii=False), 'utf8')
    print(f'{len(result)} câu, {sum(len(item["figures"]) for item in result.values())} hình')


if __name__ == '__main__':
    main()
