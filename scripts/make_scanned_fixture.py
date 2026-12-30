"""生成一份“扫描件”测试素材（纯图片 PDF，没有文字层），用于验证扫描件拦截与 OCR。
用法：python scripts/make_scanned_fixture.py [输出.pdf]
依赖：Pillow + Windows 自带中文字体（微软雅黑 / 黑体）。
"""
import os
import sys

from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, "tests", "fixtures", "scanned-handout.pdf")
W, H = 1240, 1754

PAGES = [
    [
        ("title", "课程讲义"),
        ("title", "数据结构与算法"),
        ("h1", "第 1 章 绪论"),
        ("h2", "学习目标"),
        ("p", "1. 理解数据结构的基本概念与算法的五个特性。"),
        ("p", "2. 掌握时间复杂度的分析方法。"),
        ("h2", "本章导学"),
        ("p", "数据结构是计算机存储、组织数据的方式，研究数据之间的逻辑关系、存储结构以及相应的运算。算法是对特定问题求解步骤的描述，具有有穷性、确定性、可行性、输入和输出五个特性。"),
    ],
    [
        ("h1", "1.1 基本概念"),
        ("p", "定义：数据是信息的载体，是描述客观事物的符号，是计算机中可以操作的对象。"),
        ("p", "性质：数据的逻辑结构分为线性结构和非线性结构；存储结构分为顺序存储和链式存储。"),
        ("p", "例题：分析下列程序段的时间复杂度：for (i = 0; i < n; i++) sum += a[i]; 该程序段的执行次数为 n，时间复杂度为 O(n)。"),
        ("h2", "课后习题"),
        ("p", "1. 简述逻辑结构与存储结构的区别。"),
    ],
]


def load_font(size: int, bold: bool = False):
    names = ["msyhbd.ttc", "msyh.ttc", "simhei.ttf"] if bold else ["msyh.ttc", "simhei.ttf"]
    for name in names:
        p = os.path.join("C:/Windows/Fonts", name)
        if os.path.exists(p):
            return ImageFont.truetype(p, size)
    raise SystemExit("找不到中文字体（微软雅黑 / 黑体）")


def wrap(draw, text, fnt, max_w):
    lines, cur = [], ""
    for ch in text:
        if draw.textlength(cur + ch, font=fnt) > max_w and cur:
            lines.append(cur)
            cur = ch
        else:
            cur += ch
    if cur:
        lines.append(cur)
    return lines


def main():
    imgs = []
    for blocks in PAGES:
        img = Image.new("RGB", (W, H), "white")
        d = ImageDraw.Draw(img)
        y = 130
        for kind, text in blocks:
            if kind == "title":
                f = load_font(52, bold=True)
                lines, lh, gap = [text], 76, 18
            elif kind == "h1":
                f = load_font(42, bold=True)
                lines, lh, gap = [text], 62, 20
            elif kind == "h2":
                f = load_font(34, bold=True)
                lines, lh, gap = [text], 54, 10
            else:
                f = load_font(30)
                lines, lh, gap = wrap(d, text, f, W - 220), 52, 22
            for ln in lines:
                d.text((110, y), ln, font=f, fill=(20, 20, 20))
                y += lh
            y += gap
        imgs.append(img)
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    imgs[0].save(OUT, "PDF", resolution=150.0, save_all=True, append_images=imgs[1:])
    print("已生成扫描件素材：", OUT, os.path.getsize(OUT), "bytes")


if __name__ == "__main__":
    main()
