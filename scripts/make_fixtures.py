# -*- coding: utf-8 -*-
"""
生成知途（zhitu）项目的测试用 PDF 样本。

用法：
    python scripts/make_fixtures.py

依赖：playwright（使用本机 Edge 的 channel="msedge"）与 pymupdf（仅用于生成后的自检）。
所有 PDF 均为带真实文字层的矢量文本 PDF，不是扫描图片。
本脚本可重复运行，每次都会覆盖下列输出文件：
    public/samples/sample-handout.pdf          《数据结构与算法》第 4 章课程讲义（15 页）
    tests/fixtures/handout-os.pdf              《操作系统》第 3 章课程讲义（10 页）
    tests/fixtures/not-handout-resume.pdf      个人简历（2 页）
    tests/fixtures/not-handout-contract.pdf    房屋租赁合同（4 页）
    tests/fixtures/not-handout-invoice.pdf     增值税电子普通发票 + 费用报销单（2 页）
    tests/fixtures/not-handout-novel.pdf       小说《长街灯火》第一章（3 页）
"""
from __future__ import annotations

import re
import sys
from pathlib import Path

import pymupdf
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
SAMPLES_DIR = ROOT / "public" / "samples"
FIXTURES_DIR = ROOT / "tests" / "fixtures"

EDGE_CHANNEL = "msedge"
EDGE_EXE = Path(r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe")

CJK_RE = re.compile(r"[\u4e00-\u9fff]")


# ---------------------------------------------------------------------------
# 渲染与通用工具
# ---------------------------------------------------------------------------

def footer_template(left_text: str) -> str:
    """Chromium 页脚模板：左侧文档名，右侧“第 X 页 / 共 Y 页”。"""
    return (
        '<div style="width:100%; box-sizing:border-box; padding:0 2mm; '
        "font-family:'Microsoft YaHei','SimSun',sans-serif; font-size:9.5px; color:#5b6673;\">"
        '<table style="width:100%; border-collapse:collapse;"><tr>'
        f'<td style="text-align:left; padding:0;">{left_text}</td>'
        '<td style="text-align:right; padding:0; white-space:nowrap;">'
        '第 <span class="pageNumber"></span> 页 / 共 <span class="totalPages"></span> 页'
        "</td></tr></table></div>"
    )


def launch_browser(p):
    """优先用 Edge 通道；若不可用则尝试本机 Edge 可执行文件。"""
    try:
        return p.chromium.launch(channel=EDGE_CHANNEL, headless=True)
    except Exception as exc:  # pragma: no cover - 环境兜底
        if EDGE_EXE.exists():
            return p.chromium.launch(executable_path=str(EDGE_EXE), headless=True)
        raise RuntimeError(f"无法启动 Edge 进行 PDF 渲染：{exc}") from exc


def render_pdf(browser, html: str, out_path: Path, footer_left: str, margins: dict, footer_size: str | None = None) -> None:
    """把 HTML 渲染成 A4 PDF。"""
    page = browser.new_page(viewport={"width": 1240, "height": 1754})
    try:
        page.emulate_media(media="print")
        page.set_content(html, wait_until="load")
        page.evaluate("document.fonts.ready")
        page.pdf(
            path=str(out_path),
            format="A4",
            print_background=True,
            display_header_footer=True,
            header_template='<div style="font-size:0;"></div>',
            footer_template=footer_template(footer_left),
            prefer_css_page_size=False,
            margin=margins,
        )
    finally:
        page.close()


# ---------------------------------------------------------------------------
# 通用讲义 CSS
# ---------------------------------------------------------------------------

HANDOUT_CSS = r"""
@page { size: A4; }
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; }
body {
  font-family: "Microsoft YaHei", "SimSun", "PingFang SC", sans-serif;
  font-size: 11.3pt;
  line-height: 1.92;
  color: #1b1f24;
}
.sheet { break-after: page; page-break-after: always; }
.sheet:last-child { break-after: auto; page-break-after: auto; }
.sheet.compact { font-size: 10.6pt; line-height: 1.8; }
.sheet.compact p { margin-bottom: 6pt; }
.sheet.compact pre { font-size: 8.6pt; line-height: 1.45; }
.sheet.compact table { font-size: 9.6pt; }
.runhead {
  display: flex; justify-content: space-between; align-items: flex-end;
  border-bottom: 1.6pt solid #1e4468;
  padding-bottom: 3.5pt; margin-bottom: 11pt;
  font-size: 8.6pt; color: #52657a; letter-spacing: 0.3pt;
}
h2 {
  font-size: 15.5pt; font-weight: 700; color: #12395f;
  margin: 1pt 0 8pt; padding: 0 0 4pt;
  border-bottom: 2pt solid #2b5c88;
  break-after: avoid;
}
h2 .num { color: #2b5c88; margin-right: 6pt; }
h3 {
  font-size: 11.8pt; font-weight: 700; color: #17456e;
  margin: 10pt 0 3.5pt; break-after: avoid;
}
p { margin: 0 0 7pt; text-align: justify; }
.lead { color: #33414f; }
.def, .ex, .note, .keybox {
  margin: 6pt 0 7.5pt; padding: 5.5pt 9pt 5pt;
  break-inside: avoid;
}
.def { background: #f1f6fa; border-left: 3.5pt solid #2b5c88; }
.def .label { font-weight: 700; color: #12395f; }
.ex { background: #fbfaf6; border: 0.8pt solid #d9d3c3; border-left: 3.5pt solid #9a6a2f; }
.ex .label { font-weight: 700; color: #7a4f1c; }
.note { background: #f7f7f5; border-left: 3.5pt solid #8b97a4; font-size: 9.9pt; }
.note .label { font-weight: 700; color: #3e4a57; }
.keybox { background: #f3f7f4; border: 0.8pt solid #c8d8cc; border-left: 3.5pt solid #3f7a55; }
.keybox .label { font-weight: 700; color: #285c3d; }
ul, ol { margin: 2pt 0 6.5pt; padding-left: 19pt; }
li { margin-bottom: 2.4pt; text-align: justify; }
table { width: 100%; border-collapse: collapse; margin: 5pt 0 8pt; font-size: 9.6pt; line-height: 1.55; }
th { background: #e5edf5; color: #12395f; font-weight: 700; }
th, td { border: 0.8pt solid #b7c5d4; padding: 3.8pt 6pt; vertical-align: middle; text-align: left; }
tr { break-inside: avoid; }
table.center th, table.center td { text-align: center; }
table .num-col { text-align: center; white-space: nowrap; }
pre {
  font-family: Consolas, "Cascadia Mono", "Courier New", "Microsoft YaHei", monospace;
  font-size: 8.7pt; line-height: 1.48;
  background: #f6f6f2; border: 0.8pt solid #dadad0; border-left: 3pt solid #8c9caf;
  padding: 5.5pt 9pt; margin: 4.5pt 0 7pt;
  white-space: pre-wrap; color: #20262c;
}
code {
  font-family: Consolas, "Cascadia Mono", "Courier New", monospace;
  font-size: 9.4pt; background: #f0f0ec; padding: 0 2pt; border-radius: 2pt;
}
.formula { font-family: "Cambria Math", Consolas, "Microsoft YaHei", monospace; font-weight: 600; color: #12395f; }
.small { font-size: 9.4pt; color: #4a5663; }
.two-col { display: flex; gap: 13pt; align-items: flex-start; }
.two-col > div { flex: 1; }
.tag { display: inline-block; font-size: 8.6pt; font-weight: 700; color: #fff; background: #2b5c88; padding: 0 5pt; border-radius: 2pt; margin-right: 5pt; }
.tag.orange { background: #9a6a2f; }
.tag.green { background: #3f7a55; }
/* 封面 */
.cover { padding-top: 3mm; }
.cover .kicker { font-size: 11pt; letter-spacing: 5pt; color: #2b5c88; font-weight: 700; }
.cover h1 { font-size: 34pt; line-height: 1.22; color: #0f2f4f; margin: 5.5mm 0 2.5mm; letter-spacing: 2pt; font-weight: 700; }
.cover .chapter-title { font-size: 20.5pt; color: #17456e; font-weight: 700; margin-bottom: 5.5mm; letter-spacing: 1pt; }
.cover .rule { height: 3pt; width: 56mm; background: #2b5c88; margin: 0 0 4.5mm; }
.cover .meta { font-size: 9.8pt; color: #4f5d6c; border-top: 0.8pt solid #c9d5e2; border-bottom: 0.8pt solid #c9d5e2; padding: 4.5pt 0; margin-bottom: 6.5mm; display: flex; gap: 22pt; }
.cover .block { margin-bottom: 5.5mm; }
.cover .block h2 { font-size: 13.5pt; border-bottom: 1.2pt solid #2b5c88; padding-bottom: 3pt; margin-bottom: 4.5pt; }
.cover .goals { background: #f1f6fa; border: 0.8pt solid #d2deea; padding: 7pt 13pt 5pt; }
.cover .goals ol { margin: 0; padding-left: 17pt; }
.cover .goals li { margin-bottom: 1.5pt; font-size: 10.5pt; line-height: 1.72; }
.cover .guide { font-size: 10.2pt; line-height: 1.75; }
.cover .guide p { margin-bottom: 4pt; }
.cover .footnote { margin-top: 4mm; font-size: 9pt; color: #65717f; border-top: 0.8pt dashed #bcc8d5; padding-top: 4.5pt; }
"""


def handout_document(title: str, css_extra: str, pages: list[str], cover_html: str, compact_pages: tuple[int, ...] = ()) -> str:
    """把封面与各页正文拼成完整 HTML。compact_pages 使用文档实际页码（封面为第 1 页）。"""
    sheets = [f'<section class="sheet cover">{cover_html}</section>']
    for page_no, body in enumerate(pages, start=2):
        cls = "sheet compact" if page_no in compact_pages else "sheet"
        sheets.append(f'<section class="{cls}">{body}</section>')
    return f"""<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="utf-8"><title>{title}</title>
<style>{HANDOUT_CSS}{css_extra}</style></head>
<body>{"".join(sheets)}</body></html>"""


# ---------------------------------------------------------------------------
# A. 《数据结构与算法》第 4 章 树与二叉树（15 页）
# ---------------------------------------------------------------------------

def data_structure_pages() -> list[str]:
    p: list[str] = []

    # ---- 第 2 页：4.1 树的基本概念 ----
    p.append("""
<h2><span class="num">4.1</span>树的基本概念</h2>
<h3>4.1.1 树的定义</h3>
<div class="def"><span class="label">定义 4.1（树）</span>　树（Tree）是 n（n ≥ 0）个结点的有限集合。当 n = 0 时称为空树；当 n &gt; 0 时，有且仅有一个特定的结点称为根（Root），其余结点可分为 m（m ≥ 0）个互不相交的有限集合 T<sub>1</sub>, T<sub>2</sub>, …, T<sub>m</sub>，其中每个集合本身又是一棵树，称为根的子树（Subtree）。</div>
<p>树的定义是递归的：一棵树的子树仍然是树。把握定义时应注意三点：第一，树的根结点没有前驱，其余每个结点有且仅有一个前驱；第二，树中每个结点可以有零个或多个后继；第三，含 n 个结点的非空树恰有 n − 1 条边。</p>
<h3>4.1.2 基本术语</h3>
<p><b>结点的度（Degree）：</b>结点拥有的子树个数。度为 0 的结点称为叶子（Leaf）或终端结点；度不为 0 的结点称为分支结点或非终端结点。树中所有结点度的最大值称为该树的度。</p>
<p><b>孩子与双亲：</b>结点的子树的根称为该结点的孩子（Child），该结点称为孩子的双亲（Parent）。同一双亲的孩子互称兄弟（Sibling）；双亲在同一层的结点互称堂兄弟。从根到某结点路径上的所有结点都是该结点的祖先（Ancestor），以某结点为根的子树中的任一结点都是该结点的子孙（Descendant）。</p>
<p><b>层次与深度：</b>根为第 1 层，根的孩子为第 2 层，依次类推。结点的深度是从根到该结点路径上的结点数；树中结点的最大层次称为树的深度或高度。约定不同时，按边数计算深度会相差 1，答题时应先写明约定。</p>
<p><b>有序树与无序树：</b>若树中结点的各子树从左到右有次序、不能互换，称为有序树；否则称为无序树。<b>森林（Forest）</b>是 m（m ≥ 0）棵互不相交的树的集合。把一棵树的根结点删去，其子树构成的集合就是森林；反之，给森林中的各棵树加上一个共同的根，就得到一棵树。</p>
""")

    # ---- 第 3 页：树的性质、存储与例题 ----
    p.append("""
<h2><span class="num">4.1</span>树的性质与存储表示</h2>
<h3>4.1.3 树的基本性质</h3>
<div class="def"><span class="label">性质 4.1</span>　树中的结点数等于所有结点的度数之和加 1，即 <span class="formula">n = Σ（每个结点的度） + 1</span>。</div>
<p><b>证明：</b>树中除根结点外，每个结点都有且仅有一条从双亲指向它的边，每条边恰好对应双亲的一个度，因此总边数等于所有结点度数之和。又因为 n 个结点的树有 n − 1 条边，所以 Σ度 = n − 1，即 n = Σ度 + 1。</p>
<p>由此还可得到两个常用结论：度为 m 的树中，第 i 层至多有 m<sup>i−1</sup> 个结点（i ≥ 1）；高度为 h 的 m 叉树至多有 (m<sup>h</sup> − 1) / (m − 1) 个结点。</p>
<div class="ex"><span class="label">例 4.0</span>　一棵树中有 8 个度为 3 的结点、5 个度为 2 的结点、4 个度为 1 的结点，其余结点均为叶子，求叶子结点的个数。<br>
<b>解：</b>设叶子结点数为 n<sub>0</sub>，则结点总数 n = n<sub>0</sub> + 8 + 5 + 4 = n<sub>0</sub> + 17。由性质 4.1，n − 1 = 8×3 + 5×2 + 4×1 = 38，故 n = 39，n<sub>0</sub> = 39 − 17 = 22。叶子结点共有 22 个。</div>
<h3>4.1.4 树的常用存储结构</h3>
<p><b>（1）双亲表示法：</b>用一组地址连续的存储单元存放结点，每个结点除数据域外，还附设一个指示双亲在数组中下标的域。根结点的双亲下标记为 −1。该结构查找双亲十分方便，但查找孩子需要扫描整个数组。</p>
<p><b>（2）孩子表示法：</b>把每个结点的孩子排列起来，看成一个线性表，且以单链表作为存储结构；n 个结点共有 n 个孩子链表，各链表的头指针与结点数据一起存放在表头数组中。查找孩子方便，查找双亲仍需遍历。</p>
<p><b>（3）孩子兄弟表示法（二叉链表表示法）：</b>每个结点设两个指针，分别指向其第一个孩子和右兄弟。这种表示法把一棵任意树转化为一棵二叉树，从而可以直接复用二叉树的遍历等算法，是树与二叉树之间相互转换的基础。</p>
""")

    # ---- 第 4 页：4.2 二叉树概念与性质 ----
    p.append("""
<h2><span class="num">4.2</span>二叉树的概念与性质</h2>
<h3>4.2.1 二叉树的定义</h3>
<div class="def"><span class="label">定义 4.2（二叉树）</span>　二叉树（Binary Tree）是 n（n ≥ 0）个结点的有限集合，该集合或者为空集，或者由一个根结点和两棵互不相交的、分别称为左子树和右子树的二叉树组成。</div>
<p>二叉树有两个显著特点：其一，每个结点至多有两棵子树，即不存在度大于 2 的结点；其二，二叉树的子树有左右之分，次序不能任意颠倒，即使某结点只有一棵子树，也必须区分它是左子树还是右子树。</p>
<p>注意：二叉树不是“度为 2 的树”。度为 2 的树要求至少有一个结点的度为 2，且不区分孩子的左右次序；而二叉树可以为空，并且严格区分左、右子树，因此它们是两个不同的概念。</p>
<h3>4.2.2 二叉树的重要性质</h3>
<div class="def"><span class="label">性质 1</span>　在二叉树的第 i 层上至多有 2<sup>i−1</sup> 个结点（i ≥ 1）。<br>
<span class="label">性质 2</span>　深度为 k 的二叉树至多有 2<sup>k</sup> − 1 个结点（k ≥ 1）。<br>
<span class="label">性质 3</span>　对任何一棵二叉树，若叶子结点数为 n<sub>0</sub>，度为 2 的结点数为 n<sub>2</sub>，则 <span class="formula">n<sub>0</sub> = n<sub>2</sub> + 1</span>。</div>
<p><b>性质 3 的证明：</b>设度为 1 的结点数为 n<sub>1</sub>，则结点总数 n = n<sub>0</sub> + n<sub>1</sub> + n<sub>2</sub>。再看树中的分支数（边数）：每个度为 1 的结点贡献 1 条分支，每个度为 2 的结点贡献 2 条分支，故边数 n − 1 = n<sub>1</sub> + 2n<sub>2</sub>。将两式联立消去 n<sub>1</sub>，即得 n<sub>0</sub> = n<sub>2</sub> + 1。</p>
<div class="def"><span class="label">性质 4</span>　具有 n 个结点的完全二叉树的深度为 <span class="formula">⌊log<sub>2</sub> n⌋ + 1</span>（⌊⌋ 表示向下取整）。<br>
<span class="label">性质 5</span>　对含 n 个结点的完全二叉树按层序从 1 开始编号：若 i = 1，则结点 i 为根；若 i &gt; 1，则其双亲编号为 ⌊i / 2⌋；若 2i ≤ n，则结点 i 的左孩子编号为 2i；若 2i + 1 ≤ n，则其右孩子编号为 2i + 1。</div>
<p>性质 5 把完全二叉树的逻辑结构与连续数组下标直接对应起来，是顺序存储和堆结构（优先队列）的理论基础。</p>
""")

    # ---- 第 5 页：满二叉树、完全二叉树与例题 ----
    p.append("""
<h2><span class="num">4.2</span>满二叉树与完全二叉树</h2>
<h3>4.2.3 两种特殊的二叉树</h3>
<div class="def"><span class="label">定义 4.3（满二叉树）</span>　深度为 k 且含有 2<sup>k</sup> − 1 个结点的二叉树称为满二叉树（Perfect Binary Tree）。</div>
<p>满二叉树的每一层都排满了结点：第 i 层恰有 2<sup>i−1</sup> 个结点，所有叶子结点都集中在最下一层，树中不存在度为 1 的结点。按层序从 1 开始编号后，编号为 i 的结点的左、右孩子编号分别为 2i 与 2i + 1。</p>
<div class="def"><span class="label">定义 4.4（完全二叉树）</span>　深度为 k、有 n 个结点的二叉树，当且仅当它的每个结点都与深度为 k 的满二叉树中编号为 1 至 n 的结点一一对应时，称为完全二叉树（Complete Binary Tree）。</div>
<p>完全二叉树的特点可概括为：叶子结点只可能出现在最下面两层；最下一层的叶子结点依次靠左排列；若某结点没有左孩子，则它一定没有右孩子；若某结点只有一棵子树，则该子树一定是左子树。显然，满二叉树一定是完全二叉树，但完全二叉树不一定是满二叉树。</p>
<table class="center">
<tr><th style="width:22%">比较项</th><th>满二叉树</th><th>完全二叉树</th></tr>
<tr><td>结点总数</td><td>2<sup>k</sup> − 1（固定）</td><td>1 ~ 2<sup>k</sup> − 1 之间</td></tr>
<tr><td>叶子分布</td><td>全部在最下一层</td><td>最下两层，且最下一层靠左</td></tr>
<tr><td>度为 1 的结点</td><td>不存在</td><td>至多 1 个</td></tr>
<tr><td>相互关系</td><td>一定是完全二叉树</td><td>不一定是满二叉树</td></tr>
</table>
<div class="ex"><span class="label">例 4.1</span>　已知一棵完全二叉树共有 100 个结点，求其高度、叶子结点数和度为 1 的结点数。<br>
<b>解：</b>（1）高度 h = ⌊log<sub>2</sub> 100⌋ + 1 = 6 + 1 = 7。（2）前 6 层共 2<sup>6</sup> − 1 = 63 个结点，第 7 层有 100 − 63 = 37 个叶子结点；第 6 层有 32 个结点，其中 18 个结点各有 2 个孩子、1 个结点只有左孩子，其余 13 个为叶子。故叶子结点总数为 13 + 37 = 50，度为 1 的结点有 1 个。</div>
<p class="small">随堂练习：若一棵完全二叉树共有 768 个结点，则叶子结点数为 384，度为 1 的结点有 1 个，树高为 10。请用性质 3 与性质 4 自行验证。</p>
""")

    # ---- 第 6 页：4.3 存储结构 ----
    p.append("""
<h2><span class="num">4.3</span>二叉树的存储结构</h2>
<h3>4.3.1 顺序存储结构</h3>
<p>顺序存储使用一组地址连续的存储单元，自上而下、自左至右存储完全二叉树上的结点元素，即把编号为 i 的结点存放在数组下标为 i − 1 的位置（若按编号从 1 开始描述，则直接存放在下标 i 处）。完全二叉树的父子关系可由下标直接计算，无需额外指针。</p>
<p>对于一般二叉树，可先将其补成满二叉树，再按层序把结点存入数组，缺失的位置用特殊值（如 <code>#</code> 或 0）占位。其缺点是：最坏情况下，例如深度为 k 的右斜树只有 k 个结点，却需要 2<sup>k</sup> − 1 个存储单元，空间利用率很低。因此顺序存储适合完全二叉树或结点编号已给定的场合。</p>
<h3>4.3.2 链式存储结构</h3>
<p><b>二叉链表：</b>每个结点包含三个域——数据域 <code>data</code>、左孩子指针 <code>lchild</code> 和右孩子指针 <code>rchild</code>。C 语言类型定义如下：</p>
<pre>typedef struct BiTNode {
    ElemType data;
    struct BiTNode *lchild, *rchild;
} BiTNode, *BiTree;</pre>
<p>在含 n 个结点的二叉链表中，共有 2n 个指针域，其中 n − 1 个指针域存放孩子结点的地址，其余 <b>n + 1 个指针域为空（NULL）</b>。这一结论是后面引入线索二叉树的直接依据。</p>
<p><b>三叉链表：</b>在二叉链表的基础上增加一个指向双亲的指针域 <code>parent</code>，便于从任意结点向上访问双亲，但每个结点多占用一个指针的存储空间。<b>静态链表：</b>用数组模拟链式结构，以整型游标代替指针，适合不支持动态内存分配或需要持久化的环境，但容量固定。</p>
<table>
<tr><th style="width:18%">存储方式</th><th style="width:24%">结点结构</th><th>优点</th><th>缺点与适用场合</th></tr>
<tr><td>顺序存储</td><td>连续数组</td><td>下标关系直接，无指针开销，随机访问快</td><td>非完全二叉树会浪费空间；适用于完全二叉树、堆</td></tr>
<tr><td>二叉链表</td><td>data + lchild + rchild</td><td>结构自然，增删结点方便，适合递归遍历</td><td>有 n + 1 个空指针；找双亲需从头遍历</td></tr>
<tr><td>三叉链表</td><td>data + lchild + rchild + parent</td><td>可快速访问双亲，便于自底向上处理</td><td>指针开销更大，维护稍复杂</td></tr>
<tr><td>静态链表</td><td>数组 + 游标</td><td>无需动态分配，便于保存和恢复</td><td>容量固定；适用于嵌入式或文件存储</td></tr>
</table>
""")

    # ---- 第 7 页：4.4 遍历概念与例 4.2 ----
    p.append("""
<h2><span class="num">4.4</span>二叉树的遍历</h2>
<h3>4.4.1 遍历的定义与分类</h3>
<p><b>遍历（Traversal）</b>是指按某种次序访问树中所有结点，使得每个结点恰好被访问一次。二叉树由根、左子树和右子树三部分组成；若限定先左后右，按访问根结点的时机不同，有三种深度优先遍历次序：</p>
<ul>
<li><b>先序遍历（Preorder）：</b>根 → 左子树 → 右子树；</li>
<li><b>中序遍历（Inorder）：</b>左子树 → 根 → 右子树；</li>
<li><b>后序遍历（Postorder）：</b>左子树 → 右子树 → 根。</li>
</ul>
<p><b>层序遍历（Level Order）：</b>从根开始，按层次自上而下、同一层自左至右依次访问每个结点。层序遍历不是递归定义的，通常借助队列实现。</p>
<div class="ex"><span class="label">例 4.2</span>　已知一棵二叉树的根为 A，A 的左孩子为 B、右孩子为 C；B 的左、右孩子分别为 D、E；C 的左、右孩子分别为 F、G；D 的左孩子为 H。请写出该树的先序、中序、后序和层序遍历序列。</div>
<p><b>解：</b>按定义逐步展开：先序访问 A，再遍历左子树 B（访问 B，再访问 D、H、E），最后遍历右子树 C（访问 C、F、G），得到 <b>A B D H E C F G</b>；中序先访问左子树，得到 <b>H D B E A F C G</b>；后序最后访问根，得到 <b>H D E B F G C A</b>；层序逐层从左到右，得到 <b>A B C D E F G H</b>。</p>
<table class="center">
<tr><th style="width:18%">遍历方式</th><th style="width:36%">访问次序</th><th>本例遍历序列</th></tr>
<tr><td>先序遍历</td><td>根 → 左子树 → 右子树</td><td>A B D H E C F G</td></tr>
<tr><td>中序遍历</td><td>左子树 → 根 → 右子树</td><td>H D B E A F C G</td></tr>
<tr><td>后序遍历</td><td>左子树 → 右子树 → 根</td><td>H D E B F G C A</td></tr>
<tr><td>层序遍历</td><td>自上而下、自左至右</td><td>A B C D E F G H</td></tr>
</table>
<div class="note"><span class="label">观察与记忆</span>　先序序列的第一个结点必为根；后序序列的最后一个结点必为根；在中序序列中，根结点把序列分成左、右两部分，分别为左子树和右子树的中序序列。利用这三条规律可以快速检查遍历结果是否正确。</div>
""")

    # ---- 第 8 页：遍历算法 ----
    p.append("""
<h2><span class="num">4.4</span>遍历算法的实现</h2>
<h3>4.4.2 递归遍历算法</h3>
<p>二叉树的结构具有天然的递归性，三种深度优先遍历的递归算法十分简洁。以二叉链表为例，先序遍历的 C 语言描述如下：</p>
<pre>void PreOrder(BiTree T) {
    if (T != NULL) {
        visit(T);              /* 访问根结点 */
        PreOrder(T-&gt;lchild);   /* 递归遍历左子树 */
        PreOrder(T-&gt;rchild);   /* 递归遍历右子树 */
    }
}</pre>
<p>中序遍历只需把 <code>visit(T)</code> 移到两次递归调用<b>之间</b>；后序遍历则把 <code>visit(T)</code> 移到两次递归调用<b>之后</b>。三种算法访问每个结点恰好一次，时间复杂度均为 O(n)；递归工作栈的深度等于树的高度 h，空间复杂度为 O(h)，最坏情况下（单支树）为 O(n)。</p>
<h3>4.4.3 层序遍历算法</h3>
<p>层序遍历借助一个队列实现：先将根结点入队；当队列非空时，队头结点出队并访问；若其左孩子非空，则将左孩子入队；若其右孩子非空，则将右孩子入队；重复上述过程直至队列为空。</p>
<pre>void LevelOrder(BiTree T) {
    InitQueue(Q);
    if (T != NULL) EnQueue(Q, T);
    while (!QueueEmpty(Q)) {
        DeQueue(Q, p);
        visit(p);
        if (p-&gt;lchild != NULL) EnQueue(Q, p-&gt;lchild);
        if (p-&gt;rchild != NULL) EnQueue(Q, p-&gt;rchild);
    }
}</pre>
<p>每个结点入队、出队各一次，因此层序遍历的时间复杂度为 O(n)，空间复杂度为 O(w)，其中 w 为树的最大宽度。层序遍历常用来求树的宽度、按层输出结点或判断一棵树是否为完全二叉树。</p>
<h3>4.4.4 非递归的深度优先遍历</h3>
<p>实际工程中，当树很深时递归可能导致调用栈溢出，此时可用显式栈模拟递归。以中序遍历为例：令指针 p 从根出发，若 p 非空则把 p 入栈并令 p 指向其左孩子；否则弹出栈顶结点并访问，再令 p 指向该结点的右孩子。重复上述过程，直到 p 为空且栈为空。</p>
""")

    # ---- 第 9 页：由遍历序列确定二叉树 ----
    p.append("""
<h2><span class="num">4.4</span>由遍历序列确定二叉树</h2>
<div class="def"><span class="label">定理 4.1</span>　若二叉树中各结点的值互不相同，则由先序序列与中序序列可以唯一确定一棵二叉树；由后序序列与中序序列、层序序列与中序序列也可以唯一确定一棵二叉树。仅由先序序列与后序序列不能唯一确定一棵二叉树。</div>
<p><b>先序 + 中序的构造思路：</b>先序序列的第一个结点是根；在中序序列中找到该根结点，其左侧为左子树的中序序列，右侧为右子树的中序序列；根据左子树的结点个数，在先序序列中划分出左、右子树的先序序列；再对左、右子树递归执行上述步骤。后序 + 中序同理，只是根为后序序列的最后一个结点。</p>
<div class="ex"><span class="label">例 4.3</span>　已知一棵二叉树的先序序列为 A B D E C F G，中序序列为 D B E A F C G，求该二叉树的后序序列和层序序列。</div>
<p><b>解：</b>（1）先序首结点 A 为根；在中序序列中，A 左侧的 D B E 是左子树，右侧的 F C G 是右子树。（2）左子树先序为 B D E、中序为 D B E：B 为根，D、E 分别为 B 的左、右孩子。（3）右子树先序为 C F G、中序为 F C G：C 为根，F、G 分别为 C 的左、右孩子。（4）按后序“左—右—根”写出各子树：左子树 D E B，右子树 F G C，最后访问根 A。故后序序列为 <b>D E B F G C A</b>，层序序列为 <b>A B C D E F G</b>。</p>
<table class="center">
<tr><th style="width:24%">已知序列</th><th style="width:20%">根的位置</th><th>划分方式</th></tr>
<tr><td>先序 + 中序</td><td>先序第一个结点</td><td>中序中根左侧为左子树，右侧为右子树</td></tr>
<tr><td>后序 + 中序</td><td>后序最后一个结点</td><td>中序中根左侧为左子树，右侧为右子树</td></tr>
<tr><td>层序 + 中序</td><td>层序第一个结点</td><td>层序中属于左、右子树的结点各自保持相对次序</td></tr>
</table>
<div class="note"><span class="label">为什么先序 + 后序不唯一？</span>　例如先序为 A B、后序为 B A 的二叉树，B 既可能是 A 的左孩子，也可能是 A 的右孩子，两种结构都符合条件。因此必须先借助中序序列确定左右子树的边界，才能唯一还原。解题时先画根，再逐层划分左右子树，最后检查遍历序列，可有效避免错位。</div>
""")

    # ---- 第 10 页：遍历的典型应用 ----
    p.append("""
<h2><span class="num">4.4</span>遍历算法的典型应用</h2>
<p>递归遍历的框架稍加修改，就可以完成多种统计与变换。设计这类算法时，先写递归出口（空树或叶子），再写递归体。</p>
<ul>
<li><b>求结点总数：</b>空树返回 0，否则返回 <code>Count(T-&gt;lchild) + Count(T-&gt;rchild) + 1</code>。</li>
<li><b>求树的高度：</b>空树返回 0，否则返回 <code>max(Height(T-&gt;lchild), Height(T-&gt;rchild)) + 1</code>。</li>
<li><b>交换所有结点的左右子树：</b>先递归交换左、右子树，再交换根结点的 lchild 与 rchild（后序思想）；先交换再递归（先序思想）同样可行。</li>
<li><b>查找值为 x 的结点：</b>先比较根结点，不相等时依次递归查找左、右子树，找到即返回结点指针。</li>
</ul>
<pre>int CountLeaf(BiTree T) {
    if (T == NULL) return 0;
    if (T-&gt;lchild == NULL &amp;&amp; T-&gt;rchild == NULL) return 1;
    return CountLeaf(T-&gt;lchild) + CountLeaf(T-&gt;rchild);
}</pre>
<div class="ex"><span class="label">例 4.4</span>　若一棵二叉树的中序序列为 B A C，先序序列为 A B C，则该树共有 3 个结点，其中叶子结点有多少个？树的高度是多少？<br>
<b>解：</b>先序首结点 A 为根；中序中 A 左侧只有 B，右侧只有 C，故 B、C 分别是 A 的左、右孩子。该树只有 3 个结点，叶子为 B 和 C，共 2 个；树的高度为 2。</div>
<div class="ex"><span class="label">例 4.5</span>　一棵二叉树有 20 个度为 2 的结点、10 个度为 1 的结点，求叶子结点数和结点总数。<br>
<b>解：</b>由性质 3，n<sub>0</sub> = n<sub>2</sub> + 1 = 20 + 1 = 21；结点总数 n = n<sub>0</sub> + n<sub>1</sub> + n<sub>2</sub> = 21 + 10 + 20 = 51。</div>
<div class="keybox"><span class="label">方法小结</span>　递归算法的时间复杂度通常为 O(n)，空间复杂度为 O(h)。若题目只要求统计某类结点，可在先序、中序或后序的任一框架中进行；若涉及左右子树结果的合并（如高度、路径和），则优先采用后序框架。</div>
""")

    # ---- 第 11 页：4.5 线索二叉树（一） ----
    p.append("""
<h2><span class="num">4.5</span>线索二叉树</h2>
<h3>4.5.1 为什么需要线索二叉树</h3>
<p>在含 n 个结点的二叉链表中，共有 2n 个指针域，其中只有 n − 1 个用于指向孩子，其余 n + 1 个均为空指针。普通二叉树在遍历时，往往需要借助递归或栈才能找到某结点的前驱和后继。如果利用这 n + 1 个空指针域存放遍历序列中的前驱或后继信息，就能在不借助栈的情况下高效地寻找前驱、后继，这种结构称为<b>线索二叉树（Threaded Binary Tree）</b>。</p>
<h3>4.5.2 线索二叉树的结构</h3>
<p>规定：若结点有左子树，则 <code>lchild</code> 指向左孩子；否则 <code>lchild</code> 指向其遍历序列中的前驱。若结点有右子树，则 <code>rchild</code> 指向右孩子；否则 <code>rchild</code> 指向其遍历序列中的后继。指向前驱或后继的指针称为<b>线索（Thread）</b>，加上线索的二叉链表称为线索链表。</p>
<p>为了区分指针指向的是孩子还是线索，每个结点增加两个标志位 <code>ltag</code> 和 <code>rtag</code>：</p>
<ul>
<li><code>ltag = 0</code>：lchild 指向左孩子；<code>ltag = 1</code>：lchild 指向前驱。</li>
<li><code>rtag = 0</code>：rchild 指向右孩子；<code>rtag = 1</code>：rchild 指向后继。</li>
</ul>
<table class="center">
<tr><th>lchild</th><th>ltag</th><th>data</th><th>rtag</th><th>rchild</th></tr>
<tr><td>左孩子 / 前驱指针</td><td>0 / 1</td><td>数据域</td><td>0 / 1</td><td>右孩子 / 后继指针</td></tr>
</table>
<p>按遍历次序的不同，线索二叉树可分为先序线索二叉树、中序线索二叉树和后序线索二叉树，其中<b>中序线索二叉树</b>最为常用。线索化后，空指针域被充分利用，查找前驱或后继的平均代价显著降低。</p>
<h3>4.5.3 中序线索二叉树的构造</h3>
<p>以中序遍历为基础，设置指针 <code>pre</code> 指向刚访问过的结点，初值为 NULL。访问当前结点 p 时：若 <code>p-&gt;lchild</code> 为空，令 <code>p-&gt;lchild = pre</code> 且 <code>p-&gt;ltag = 1</code>；若 <code>pre</code> 非空且 <code>pre-&gt;rchild</code> 为空，令 <code>pre-&gt;rchild = p</code> 且 <code>pre-&gt;rtag = 1</code>；最后令 <code>pre = p</code>，继续中序遍历。整个递归过程结束时，最后一个结点的 rchild 保持为空且 rtag 为 1。</p>
""")

    # ---- 第 12 页：4.5 线索二叉树（二） ----
    p.append("""
<h2><span class="num">4.5</span>中序线索二叉树的遍历</h2>
<h3>4.5.4 在中序线索二叉树中寻找后继</h3>
<p>在中序线索二叉树中寻找结点 p 的中序后继，分两种情况处理：</p>
<ol>
<li>若 <code>p-&gt;rtag == 1</code>，说明 p 没有右子树，<code>p-&gt;rchild</code> 直接指向其后继；</li>
<li>若 <code>p-&gt;rtag == 0</code>，说明 p 有右子树，其后继是右子树中“最左下”的结点，即从 <code>p-&gt;rchild</code> 出发，沿 lchild 指针不断向左走，直到某结点的 <code>ltag == 1</code> 为止。</li>
</ol>
<p>因此，中序线索二叉树的遍历可从根出发，先找到中序序列的第一个结点（最左下的结点），然后反复调用“求后继”操作，直至后继为空。整个过程无需递归，也不需要辅助栈，空间复杂度为 O(1)。</p>
<p>寻找中序前驱的过程与之对称：若 <code>p-&gt;ltag == 1</code>，则 <code>p-&gt;lchild</code> 直接指向前驱；否则前驱为左子树中“最右下”的结点，即从左孩子出发沿 rchild 指针一直向右走。</p>
<div class="ex"><span class="label">例 4.6</span>　某中序线索二叉树的中序序列为 D B E A F C，且结点 B 的 rtag = 1，结点 A 的 rtag = 0。写出 B 的中序后继以及 A 的中序后继。<br>
<b>解：</b>B 的 rtag = 1，故 B 的 rchild 直接指向其后继，即 A；A 的 rtag = 0，说明 A 有右子树，其后继为右子树中最左下的结点，即 F。</div>
<div class="note"><span class="label">易错提醒</span>　线索化之后，原本为空的 lchild、rchild 不再为空。判断孩子是否存在的正确方式是检查对应的标志位（<code>ltag == 0</code> 或 <code>rtag == 0</code>），而不能再使用 <code>p-&gt;lchild == NULL</code> 或 <code>p-&gt;rchild == NULL</code>。先序线索二叉树查找后继时还需防止沿线索“转圈”；后序线索二叉树查找后继通常需要借助双亲指针。</div>
<div class="keybox"><span class="label">小结</span>　线索化的本质是利用二叉链表中的空指针域记录遍历次序中的前驱、后继关系。它没有增加结点的个数，只增加了两个标志位，却使前驱、后继的查询在相应线索直接可用时达到 O(1)，是“利用空间换取时间”的典型例子。</div>
""")

    # ---- 第 13 页：4.6 哈夫曼树（一） ----
    p.append("""
<h2><span class="num">4.6</span>哈夫曼树与哈夫曼编码</h2>
<h3>4.6.1 基本概念</h3>
<p><b>路径：</b>从树中一个结点到另一个结点之间的分支序列。<b>路径长度：</b>路径上的分支（边）数目。<b>结点的权：</b>根据实际问题赋予结点的一个数值。<b>结点的带权路径长度：</b>从根结点到该结点的路径长度与该结点权的乘积。</p>
<div class="def"><span class="label">定义 4.5（树的带权路径长度）</span>　树中所有叶子结点的带权路径长度之和称为树的带权路径长度（Weighted Path Length，WPL），记为 <span class="formula">WPL = Σ w<sub>k</sub> × l<sub>k</sub></span>，其中 w<sub>k</sub> 为第 k 个叶子的权，l<sub>k</sub> 为从根到该叶子的路径长度。</div>
<div class="def"><span class="label">定义 4.6（哈夫曼树）</span>　在含有 n 个带权叶子结点的所有二叉树中，WPL 最小的二叉树称为哈夫曼树（Huffman Tree），又称最优二叉树。</div>
<p>需要注意：哈夫曼树不唯一（例如权值相同的子树可以互换左右位置），但同一组权值所对应的最小 WPL 是唯一的。</p>
<h3>4.6.2 哈夫曼树的构造算法（贪心策略）</h3>
<p>给定 n 个权值 {w<sub>1</sub>, w<sub>2</sub>, …, w<sub>n</sub>}，构造哈夫曼树的步骤如下：</p>
<ol>
<li>将每个权值看作一棵只有根结点的二叉树，构成森林 F = {T<sub>1</sub>, T<sub>2</sub>, …, T<sub>n</sub>}；</li>
<li>在 F 中选取根结点权值最小的两棵二叉树，分别作为左、右子树合并为一棵新的二叉树，新根的权值为两棵子树根权值之和；</li>
<li>从 F 中删除被选中的两棵树，并将新树加入 F；</li>
<li>重复步骤（2）（3），直到 F 中只剩一棵二叉树，该树即为哈夫曼树。</li>
</ol>
<div class="keybox"><span class="label">结构性质</span>　权值越大的叶子越靠近根，权值越小的叶子越远离根。每次合并都会产生一个度为 2 的新结点，共合并 n − 1 次，因此含 n 个叶子的哈夫曼树共有 <b>2n − 1 个结点</b>，且<b>不存在度为 1 的结点</b>。</div>
""")

    # ---- 第 14 页：哈夫曼树例题与哈夫曼编码 ----
    p.append("""
<h2><span class="num">4.6</span>哈夫曼树的构造与哈夫曼编码</h2>
<h3>4.6.3 构造例题</h3>
<div class="ex"><span class="label">例 4.7</span>　已知权值集合 W = {2, 3, 5, 7, 8, 11}，构造哈夫曼树并计算其 WPL。<br>
<b>解：</b>每次选取权值最小的两棵树合并：2 + 3 = 5，森林变为 {5, 5, 7, 8, 11}；5 + 5 = 10，森林变为 {7, 8, 10, 11}；7 + 8 = 15，森林变为 {10, 11, 15}；10 + 11 = 21，森林变为 {15, 21}；15 + 21 = 36。故 WPL = (2 + 3) × 4 + 5 × 3 + 11 × 2 + (7 + 8) × 2 = 20 + 15 + 22 + 30 = <b>87</b>。也可用所有合并所得根权值之和验证：5 + 10 + 15 + 21 + 36 = 87。</div>
<h3>4.6.4 哈夫曼编码</h3>
<p>在数据通信与文件压缩中，常用 0 和 1 对字符进行编码。若所有字符采用等长编码，会浪费存储空间；采用可变长编码时，必须保证任一字符的编码都不是另一个字符编码的前缀，这种编码称为<b>前缀编码（Prefix Code）</b>，可以保证译码时不会产生歧义。</p>
<p><b>构造方法：</b>以每个字符出现的频率（或次数）作为权值构造哈夫曼树；约定每个结点的左分支标记为 0、右分支标记为 1（整棵树须统一，也可左右互换）；从根到每个叶子结点路径上的 0/1 序列，即为该字符的哈夫曼编码。哈夫曼编码是一种最优前缀编码，能使编码的总长度（即 WPL）最小。</p>
<div class="ex"><span class="label">例 4.8</span>　对例 4.7 的权值集合，按“左分支为 0、右分支为 1，权值相同时叶子优先”的约定，写出各权值的哈夫曼编码，并求编码总长度。<br>
<b>解：</b>由例 4.7 的哈夫曼树可得编码如下表。编码总长度 = 2×4 + 3×4 + 5×3 + 7×2 + 8×2 + 11×2 = 87，与 WPL 相等。</div>
<table class="center">
<tr><th>权值（字符）</th><td>2</td><td>3</td><td>5</td><td>7</td><td>8</td><td>11</td></tr>
<tr><th>哈夫曼编码</th><td>1000</td><td>1001</td><td>101</td><td>00</td><td>01</td><td>11</td></tr>
<tr><th>码长</th><td>4</td><td>4</td><td>3</td><td>2</td><td>2</td><td>2</td></tr>
</table>
<p class="small">译码时，从根结点出发，依次读取二进制位：读到 0 走左分支，读到 1 走右分支，到达叶子结点即输出对应字符，然后回到根继续读取下一位。由于哈夫曼编码是前缀编码，译码过程不会产生歧义。</p>
""")

    # ---- 第 15 页：本章小结 + 课后习题 ----
    p.append("""
<h2><span class="num">4.7</span>本章小结</h2>
<p>本章围绕树与二叉树展开。树是 n 个结点的有限集合，具有递归定义和层次结构；二叉树是每个结点至多有两棵有序子树的特殊树。学习时应把握三条主线：<b>一是性质</b>，如第 i 层至多 2<sup>i−1</sup> 个结点、深度为 k 至多 2<sup>k</sup> − 1 个结点以及 n<sub>0</sub> = n<sub>2</sub> + 1；<b>二是存储与遍历</b>，顺序存储适合完全二叉树，二叉链表是最常用的链式存储，先序、中序、后序和层序遍历各有递归或队列实现，由先序（或后序）加中序可唯一还原二叉树；<b>三是应用</b>，线索二叉树利用 n + 1 个空指针域加速前驱、后继查询，哈夫曼树与哈夫曼编码以最小 WPL 为目标实现最优前缀编码。</p>
<h2 style="margin-top:14pt;"><span class="num">4.8</span>课后习题</h2>
<h3>一、选择题</h3>
<p>1. 一棵树中有 10 个度为 3 的结点、5 个度为 2 的结点、2 个度为 1 的结点，其余结点均为叶子，则叶子结点数为（　　）。<br>　A. 24　　B. 25　　C. 26　　D. 27</p>
<p>2. 深度为 5 的二叉树至多有（　　）个结点。<br>　A. 16　　B. 31　　C. 32　　D. 25</p>
<p>3. 已知一棵二叉树的先序序列为 A B D E C F G，中序序列为 D B E A F C G，则其后序序列为（　　）。<br>　A. D E B F G C A　　B. D E B G F C A　　C. D B E F G C A　　D. E D B F G C A</p>
<h3>二、填空题</h3>
<p>4. 在含 n 个结点的二叉链表中，空指针域的个数为 __________。</p>
<p>5. 一棵完全二叉树有 100 个结点，则其叶子结点数为 __________，树的高度为 __________。</p>
<h3>三、综合题</h3>
<p>6. 已知一组权值 {1, 4, 9, 16, 25, 36}，构造哈夫曼树并计算其 WPL，写出对应的一组哈夫曼编码。</p>
<p>7. 写出求二叉树中度为 1 的结点个数的递归算法，并说明其时间复杂度和空间复杂度。</p>
<p>8. 证明：任意一棵非空二叉树中，叶子结点数等于度为 2 的结点数加 1。</p>
""")

    return p


def data_structure_cover() -> str:
    return """
<div class="kicker">课 程 讲 义</div>
<h1>数据结构与算法</h1>
<div class="chapter-title">第 4 章　树与二叉树</div>
<div class="rule"></div>
<div class="meta"><span>适用对象：计算机科学与技术、软件工程专业本科生</span><span>建议学时：8 学时</span><span>编写：数据结构课程组</span></div>

<div class="block">
  <h2>学习目标</h2>
  <div class="goals">
    <ol>
      <li>理解树与二叉树的基本概念，掌握树和二叉树的常用性质及其简单推导。</li>
      <li>掌握二叉树的顺序存储与链式存储结构，能够根据实际问题选择合适的存储方式。</li>
      <li>熟练掌握二叉树的先序、中序、后序和层序遍历，能由遍历序列还原二叉树。</li>
      <li>理解线索二叉树的构造思想，掌握中序线索二叉树的遍历方法。</li>
      <li>掌握哈夫曼树的构造过程与 WPL 的计算，能够设计哈夫曼编码并说明其前缀码特性。</li>
    </ol>
  </div>
</div>

<div class="block guide">
  <h2>本章导学</h2>
  <p>树是一种重要的非线性数据结构，元素之间存在着明显的层次关系，广泛用于文件目录、组织结构、表达式解析、数据压缩与索引等场景，也是后续学习查找树、堆、B 树与图算法的重要基础。本章从树的基本术语出发，重点讨论二叉树的定义、性质、存储结构与四种遍历方式，并介绍线索二叉树、哈夫曼树及哈夫曼编码两类典型应用。</p>
  <p><b>学习建议：</b>先理解概念与性质，再动手画出每一棵例题中的二叉树；对遍历算法，既要会写出给定树的遍历序列，也要能根据序列反推树的结构；对哈夫曼树，务必亲手按步骤完成合并过程并核对 WPL。</p>
</div>

<div class="block">
  <h2>重点与难点</h2>
  <p style="margin-bottom:0;"><b>重点：</b>二叉树的性质（第 i 层至多 2<sup>i−1</sup> 个结点、n<sub>0</sub> = n<sub>2</sub> + 1）、完全二叉树的编号规律、二叉链表存储、四种遍历方式及其应用、哈夫曼树的构造与 WPL 计算。<br>
  <b>难点：</b>由先序（后序）与中序序列唯一确定二叉树、中序线索二叉树中前驱与后继的查找、哈夫曼编码的前缀码性质与译码过程。</p>
</div>
<div class="footnote">本讲义配套《数据结构与算法》课程第 4 章课堂教学使用，建议结合教材与上机实验同步学习。</div>
"""


# ---------------------------------------------------------------------------
# F. 《操作系统》第 3 章 进程管理（10 页）
# ---------------------------------------------------------------------------

def os_pages() -> list[str]:
    p: list[str] = []

    # ---- 第 2 页 ----
    p.append("""
<h2><span class="num">3.1</span>进程的概念与特征</h2>
<h3>3.1.1 进程的引入</h3>
<p>程序是存放在外存上的静态指令集合，本身并不能并发执行。在多道程序环境下，多个程序共享处理机、内存和 I/O 设备，程序的执行呈现出间断性、失去封闭性和不可再现性。为了描述程序的并发执行过程，并对运行中的程序进行有效管理，操作系统引入了<b>进程（Process）</b>的概念。</p>
<h3>3.1.2 进程的定义</h3>
<div class="def"><span class="label">定义 3.1（进程）</span>　进程是程序的一次执行过程，是一个程序及其数据在处理机上顺序执行时所发生的活动，是系统进行资源分配和独立运行的基本单位。</div>
<p>进程实体（又称进程映像）由<b>程序段、相关数据段和进程控制块（PCB）</b>三部分组成。其中，程序段是能被处理机执行的指令代码；数据段是程序运行时所需要的数据和工作区；PCB 则是进程存在的唯一标志。创建进程的本质是创建 PCB，撤销进程的本质是回收 PCB。</p>
<h3>3.1.3 进程的基本特征</h3>
<ul>
<li><b>动态性：</b>进程是程序的一次执行，具有创建、运行、暂停、终止的生命周期，是进程最基本的特征。</li>
<li><b>并发性：</b>多个进程实体可以同时存在于内存中，并在处理机上交替执行、向前推进。</li>
<li><b>独立性：</b>进程是能够独立运行、独立获得资源、独立接受调度的基本单位。</li>
<li><b>异步性：</b>进程按各自独立的、不可预知的速度向前推进，导致执行结果具有不可再现性，需要同步机制加以协调。</li>
<li><b>结构性：</b>每个进程都配置一个 PCB 对其进行描述和控制，系统通过 PCB 感知并管理进程。</li>
</ul>
<h3>3.1.4 进程与程序的区别</h3>
<table>
<tr><th style="width:16%">比较项</th><th style="width:36%">程序</th><th>进程</th></tr>
<tr><td>存在形态</td><td>存放在外存上的静态指令集合</td><td>程序在数据上的一次动态执行过程</td></tr>
<tr><td>生命周期</td><td>可长期保存，多次复用</td><td>暂存，从创建到终止有确定的生命周期</td></tr>
<tr><td>资源占用</td><td>除存储空间外不占用运行资源</td><td>占用处理机、内存、I/O 设备等资源</td></tr>
<tr><td>并发性</td><td>本身不能并发执行</td><td>可与其他进程并发执行</td></tr>
<tr><td>对应关系</td><td>一个程序可对应多个进程</td><td>一个进程也可执行多个程序</td></tr>
</table>
""")

    # ---- 第 3 页：进程状态与转换 ----
    p.append("""
<h2><span class="num">3.1</span>进程的状态与转换</h2>
<h3>3.1.5 进程的三种基本状态</h3>
<p>进程在生命周期中会因资源占有情况和调度结果不断改变状态。最基本的三种状态为就绪态、运行态和阻塞态：</p>
<ul>
<li><b>就绪态（Ready）：</b>进程已获得除处理机以外的全部必要资源，只要获得处理机即可立即执行。</li>
<li><b>运行态（Running）：</b>进程已获得处理机，其程序正在处理机上执行。单处理机系统中，任一时刻至多只有一个进程处于运行态。</li>
<li><b>阻塞态（Blocked，又称等待态）：</b>进程正在等待某一事件发生（如等待 I/O 完成、等待信号量），此时即使把处理机分配给它，也无法继续执行。</li>
</ul>
<h3>3.1.6 五态模型</h3>
<p>若进一步考虑进程的创建与撤销，可将进程状态扩展为五种：<b>新建态（New）</b>——进程刚刚被创建，PCB 已分配，但尚未进入就绪队列，系统正在为其分配内存等资源；<b>就绪态</b>；<b>运行态</b>；<b>阻塞态</b>；<b>终止态（Terminated）</b>——进程已执行完毕或因异常而终止，正在等待系统回收资源并撤销 PCB。</p>
<h3>3.1.7 状态之间的转换条件</h3>
<table>
<tr><th style="width:24%">状态转换</th><th>触发条件</th></tr>
<tr><td>新建 → 就绪</td><td>系统完成资源分配，进程进入就绪队列，等待调度</td></tr>
<tr><td>就绪 → 运行</td><td>进程调度程序按某种策略从就绪队列中选中一个进程，为其分配处理机</td></tr>
<tr><td>运行 → 就绪</td><td>时间片用完；或在抢占式调度下，有更高优先级的进程到达，运行进程被迫让出处理机</td></tr>
<tr><td>运行 → 阻塞</td><td>运行进程请求某资源未得到满足（如发起 I/O 请求、P 操作失败），主动放弃处理机</td></tr>
<tr><td>阻塞 → 就绪</td><td>进程等待的事件已经完成（如 I/O 中断处理结束、所等资源可用），被唤醒后进入就绪队列</td></tr>
<tr><td>运行 → 终止</td><td>进程正常执行结束，或发生越界、非法指令等异常而退出</td></tr>
</table>
<div class="note"><span class="label">注意</span>　阻塞态不能直接转换为运行态，就绪态也不能直接转换为阻塞态。阻塞进程被唤醒后先进入就绪队列，必须等待进程调度程序再次选中它，才能重新占用处理机运行。此外，处于阻塞态的进程也可能因等待的事件永远无法发生而需要被强制终止。</div>
""")

    # ---- 第 4 页：PCB ----
    p.append("""
<h2><span class="num">3.2</span>进程控制块 PCB</h2>
<h3>3.2.1 PCB 的作用</h3>
<p><b>进程控制块（Process Control Block，PCB）</b>是操作系统为了管理进程而设置的一个专门的数据结构，用来记录进程的外部特征、描述进程的运动变化过程。系统通过 PCB 感知进程的存在：创建进程即创建 PCB，撤销进程即回收 PCB，因此 PCB 是进程存在的唯一标志。PCB 常驻内存，通常由操作系统内核维护。</p>
<h3>3.2.2 PCB 的主要内容</h3>
<ul>
<li><b>进程标识符：</b>包括进程号 PID、用户标识 UID、父进程号等，用于唯一标识一个进程及其所属用户。</li>
<li><b>处理机状态：</b>包括程序计数器 PC、程序状态字 PSW、通用寄存器、栈指针等，用于进程切换时保存和恢复 CPU 现场。</li>
<li><b>进程调度信息：</b>进程状态、优先级、调度队列指针、等待时间、已运行时间等，供调度程序使用。</li>
<li><b>进程控制信息：</b>程序段和数据段的地址、同步与通信机制、打开的文件列表、占用的 I/O 设备等。</li>
<li><b>资源清单与记账信息：</b>占用的内存大小、CPU 使用时间、账号等，用于资源管理与计费统计。</li>
</ul>
<h3>3.2.3 PCB 的组织方式</h3>
<p><b>链接方式：</b>把处于同一状态的 PCB 通过队列指针链接成就绪队列、阻塞队列等，队首指针存放在固定的内存单元中。该方式插入和删除方便，但查找指定进程需要遍历队列。</p>
<p><b>索引方式：</b>按进程状态建立若干索引表，每个索引表项指向对应 PCB 的地址。该方式检索速度快，但需要额外的存储空间存放索引表，并且要动态维护索引表与 PCB 的对应关系。</p>
<h3>3.2.4 进程控制与原语</h3>
<p>进程控制一般由操作系统内核中的<b>原语（Primitive）</b>实现。原语是不可分割的基本操作，执行期间不允许中断。常见的进程控制原语包括：<b>创建原语</b>，为进程分配 PCB 和所需资源，初始化后将进程置为就绪态；<b>撤销原语</b>，回收进程占用的资源并释放其 PCB；<b>阻塞原语</b>，由进程自身调用，将运行进程插入等待队列并调度其他进程；<b>唤醒原语</b>，由其他进程或中断处理程序调用，将等待某事件的进程从等待队列移入就绪队列。</p>
""")

    # ---- 第 5 页：进程调度概念与算法 ----
    p.append("""
<h2><span class="num">3.3</span>进程调度</h2>
<h3>3.3.1 调度的基本概念</h3>
<p><b>进程调度（低级调度）</b>是指按照某种算法从就绪队列中选择一个进程，将处理机分配给它运行。调度的主要任务包括：保存处理机现场、按调度算法选择进程、恢复所选进程的现场并使其运行。常用评价指标有 CPU 利用率、系统吞吐量、<b>周转时间</b>（完成时间 − 到达时间）、<b>带权周转时间</b>（周转时间 ÷ 服务时间）、等待时间和响应时间。</p>
<p>调度时机主要有：进程由运行转为阻塞、时间片用完、有更高优先级的进程到达（抢占式）、进程终止等。调度方式分为<b>非抢占式</b>（非剥夺式，进程主动让出处理机）和<b>抢占式</b>（剥夺式，调度程序可暂停当前进程）两种。</p>
<h3>3.3.2 常见调度算法</h3>
<p><b>（1）先来先服务（FCFS）：</b>按进程进入就绪队列的先后次序分配处理机。算法实现简单、表面公平，但短进程可能等待很久；有利于长进程和 CPU 繁忙型进程，不利于短进程和 I/O 繁忙型进程。</p>
<p><b>（2）短作业（进程）优先（SJF/SPF）：</b>从就绪队列中选择估计运行时间最短的进程。在非抢占方式下，其平均等待时间和平均周转时间通常最小，但需要预先估计运行时间，且可能导致长进程长期得不到调度而“饥饿”。</p>
<p><b>（3）时间片轮转（RR）：</b>就绪进程按 FIFO 排成队列，每次调度队首进程运行一个时间片；时间片用完就把它排到队尾重新排队。时间片过大则算法退化为 FCFS，时间片过小则进程切换开销增大。该算法适用于分时系统，能够保证较好的响应时间。</p>
<p><b>（4）优先级调度：</b>为每个进程分配一个优先级，每次选择优先级最高的进程运行。按优先级是否可变分为静态优先级和动态优先级，按是否可剥夺分为抢占式和非抢占式。低优先级进程可能长期得不到调度，可通过“老化”逐步提高其优先级。</p>
<p><b>（5）高响应比优先（HRRN）：</b>响应比 R =（等待时间 + 服务时间）/ 服务时间。该算法兼顾短进程和等待时间较长的进程，是非抢占式算法；每次调度前都需重新计算响应比，开销较大。</p>
""")

    # ---- 第 6 页：调度算法计算例题 ----
    p.append("""
<h2><span class="num">3.3</span>调度算法计算例题</h2>
<div class="ex"><span class="label">例 3.1</span>　设有四个进程 P1、P2、P3、P4 同时于时刻 0 到达，服务时间分别为 5、3、1、2（单位：ms），初始就绪队列顺序为 P1、P2、P3、P4。分别计算 FCFS、非抢占式 SJF 和时间片轮转（时间片 q = 2）三种算法下的完成时间、周转时间、带权周转时间及平均值。</div>
<table class="center">
<tr><th>进程</th><th>P1</th><th>P2</th><th>P3</th><th>P4</th></tr>
<tr><td>到达时间</td><td>0</td><td>0</td><td>0</td><td>0</td></tr>
<tr><td>服务时间</td><td>5</td><td>3</td><td>1</td><td>2</td></tr>
</table>
<p><b>（1）FCFS：</b>执行次序为 P1 → P2 → P3 → P4，各进程开始时刻依次为 0、5、8、9，完成时刻依次为 5、8、9、11。</p>
<table class="center">
<tr><th>进程</th><th>完成时间</th><th>周转时间</th><th>带权周转时间</th></tr>
<tr><td>P1</td><td>5</td><td>5</td><td>5 / 5 = 1.00</td></tr>
<tr><td>P2</td><td>8</td><td>8</td><td>8 / 3 ≈ 2.67</td></tr>
<tr><td>P3</td><td>9</td><td>9</td><td>9 / 1 = 9.00</td></tr>
<tr><td>P4</td><td>11</td><td>11</td><td>11 / 2 = 5.50</td></tr>
<tr><td><b>平均值</b></td><td>—</td><td><b>8.25</b></td><td><b>4.54</b></td></tr>
</table>
<p><b>（2）非抢占式 SJF：</b>执行次序为 P3 → P4 → P2 → P1，完成时刻分别为 P3：1、P4：3、P2：6、P1：11。周转时间为 P1：11、P2：6、P3：1、P4：3，平均周转时间 = (11 + 6 + 1 + 3) / 4 = <b>5.25</b>；带权周转时间分别为 2.20、2.00、1.00、1.50，平均值 = (2.20 + 2.00 + 1.00 + 1.50) / 4 = <b>1.68</b>。</p>
<p><b>（3）时间片轮转（q = 2）：</b>调度过程为 P1(0–2) → P2(2–4) → P3(4–5) → P4(5–7) → P1(7–9) → P2(9–10) → P1(10–11)。各进程完成时刻为 P1：11、P2：10、P3：5、P4：7。平均周转时间 = (11 + 10 + 5 + 7) / 4 = <b>8.25</b>；带权周转时间分别为 2.20、3.33、5.00、3.50，平均值 ≈ <b>3.51</b>。</p>
<div class="keybox"><span class="label">结论</span>　在本例中，非抢占式 SJF 的平均周转时间和平均带权周转时间最短；时间片轮转使短进程 P3、P4 较早完成，但进程切换次数增加。选择调度算法时，应在吞吐量、响应时间、公平性与实现开销之间权衡。</div>
""")

    # ---- 第 7 页：同步互斥与信号量 ----
    p.append("""
<h2><span class="num">3.4</span>进程同步与互斥</h2>
<h3>3.4.1 临界资源与临界区</h3>
<p>一次仅允许一个进程使用的资源称为<b>临界资源</b>（如打印机、共享变量、缓冲区）。进程中访问临界资源的那段代码称为<b>临界区（Critical Section）</b>。为保证互斥访问，进程进入临界区前须执行<b>进入区</b>代码（检查并加锁），离开临界区后执行<b>退出区</b>代码（解锁），其余部分称为剩余区。</p>
<p>同步机制应遵循的四条准则：<b>空闲让进</b>（临界区空闲时允许请求进入的进程立即进入）、<b>忙则等待</b>（已有进程在临界区时其他进程必须等待）、<b>有限等待</b>（等待进入的进程应在有限时间内进入，避免饥饿）、<b>让权等待</b>（不能进入临界区时应释放处理机，避免忙等）。</p>
<p>实现互斥的方法分为软件方法和硬件方法。软件方法如 Peterson 算法，结合 turn 变量与 flag 数组实现互斥，但依赖忙等；硬件方法如关中断、Test-and-Set（TSL）指令和 Swap 指令，实现简单，但可能造成忙等或影响系统对中断的响应。</p>
<h3>3.4.2 信号量机制</h3>
<div class="def"><span class="label">定义 3.2（信号量）</span>　信号量（Semaphore）是 Dijkstra 提出的进程同步工具，其值只能由初始化以及 P、V 两个原语改变。记录型信号量通常包含一个整型值 value 和一个等待队列 L。</div>
<ul>
<li><b>P 操作（wait）：</b>执行 <code>S.value = S.value − 1</code>；若 <code>S.value &lt; 0</code>，则将当前进程插入 <code>S.L</code> 队列并阻塞，主动让出处理机。</li>
<li><b>V 操作（signal）：</b>执行 <code>S.value = S.value + 1</code>；若 <code>S.value ≤ 0</code>，则从 <code>S.L</code> 中唤醒一个等待进程，将其移入就绪队列。</li>
</ul>
<p>P、V 操作必须是<b>原子操作</b>，执行期间不允许中断。互斥信号量的初值一般为 1；同步信号量的初值通常为 0 或所代表资源的数目。使用信号量实现互斥时，P 操作与 V 操作必须成对出现，且在同一进程内 P 在前、V 在后，否则可能造成死锁或互斥失效。</p>
<div class="ex"><span class="label">例 3.2</span>　若某信号量 S 的初值为 3，当前值为 −2，则此时有多少个进程正在等待该资源？若随后又有两个进程先后执行了 P(S)，S 的值变为多少？<br><b>解：</b>记录型信号量的值小于 0 时，其绝对值等于等待队列中的进程数，故当前有 2 个进程等待。此后每执行一次 P 操作，S 的值减 1；两次 P 操作后 S 变为 −4，此时共有 4 个进程在等待。</div>
""")

    # ---- 第 8 页：生产者-消费者 ----
    p.append("""
<h2><span class="num">3.4</span>信号量的典型应用</h2>
<h3>3.4.3 互斥与同步的基本模式</h3>
<p><b>互斥模式：</b>设互斥信号量 <code>mutex</code>，初值为 1。进程在临界区之前执行 <code>P(mutex)</code>，离开临界区后执行 <code>V(mutex)</code>，即可保证任意时刻至多有一个进程访问临界资源。</p>
<p><b>同步模式：</b>若要求操作 A 在操作 B 之前执行，可设同步信号量 S，初值为 0；在 A 执行之后调用 <code>V(S)</code>，在 B 执行之前调用 <code>P(S)</code>。若 B 先执行到 P(S)，就会阻塞等待，直到 A 完成并发出 V(S) 将其唤醒。</p>
<h3>3.4.4 生产者-消费者问题</h3>
<p>假设有 n 个缓冲区的有界缓冲区，生产者进程每次生产一个产品放入缓冲区，消费者进程每次从缓冲区取出一个产品消费。任何时刻只能有一个进程操作缓冲区；生产者不能在缓冲区满时继续放入产品，消费者不能在缓冲区空时取出产品。</p>
<p>设置三个信号量：<code>mutex = 1</code>（互斥访问缓冲区），<code>empty = n</code>（空缓冲区数），<code>full = 0</code>（满缓冲区数，即产品数）。伪代码如下：</p>
<pre>semaphore mutex = 1, empty = n, full = 0;

Producer:                         Consumer:
while (true) {                    while (true) {
    produce(item);                    P(full);     // 申请产品
    P(empty);   // 申请空缓冲区      P(mutex);    // 互斥进入临界区
    P(mutex);   // 互斥进入临界区    item = get();
    put(item);                        V(mutex);    // 退出临界区
    V(mutex);   // 退出临界区        V(empty);    // 空缓冲区加 1
    V(full);    // 产品数加 1        consume(item);
}                                 }</pre>
<div class="keybox"><span class="label">P 操作顺序不能颠倒</span>　生产者必须先执行 <code>P(empty)</code> 再执行 <code>P(mutex)</code>，消费者必须先执行 <code>P(full)</code> 再执行 <code>P(mutex)</code>。若顺序颠倒，当缓冲区已满时，生产者占有 mutex 后阻塞在 empty 上；消费者又因拿不到 mutex 无法进入临界区取走产品，双方相互等待，将导致死锁。V 操作的顺序通常可以交换，但先释放互斥锁再唤醒对方可以缩短临界区的占用时间。</div>
""")

    # ---- 第 9 页：死锁 ----
    p.append("""
<h2><span class="num">3.5</span>死锁</h2>
<h3>3.5.1 死锁的定义</h3>
<p><b>死锁（Deadlock）</b>是指多个进程因竞争资源而陷入一种僵局：若无外力作用，这些进程都将永远无法向前推进。例如，进程 P1 占有资源 A 并请求资源 B，进程 P2 占有资源 B 并请求资源 A，二者互相等待，便形成死锁。</p>
<p>死锁不同于饥饿：死锁中的进程处于阻塞态且相互循环等待，没有外力介入就无法解脱；饥饿是指某进程长期得不到所需资源（例如低优先级进程长期得不到 CPU），但系统仍在运行，得到资源的进程最终会释放资源，饥饿进程仍有可能继续执行。</p>
<h3>3.5.2 死锁产生的四个必要条件</h3>
<div class="def"><span class="label">（1）互斥条件</span>　进程对所分配的资源进行排他性使用，即一段时间内某资源仅为一个进程所占有。</div>
<div class="def"><span class="label">（2）请求和保持条件</span>　进程已经保持了至少一个资源，但又提出了新的资源请求，而该资源已被其他进程占有；此时请求进程阻塞，但对已获得的资源保持不放。</div>
<div class="def"><span class="label">（3）不可剥夺条件</span>　进程已获得的资源在未使用完之前不能被强行夺走，只能由占有者进程自行释放。</div>
<div class="def"><span class="label">（4）循环等待条件</span>　存在一个进程资源的循环等待链，链中每个进程已获得的资源同时被下一个进程所请求。</div>
<p>四个条件必须同时成立才可能发生死锁；只要破坏其中任意一个条件，死锁就可以被预防。</p>
<h3>3.5.3 死锁的处理策略</h3>
<p><b>预防死锁：</b>通过限制资源申请方式破坏四个必要条件之一。例如一次性分配全部资源（破坏请求和保持条件）、允许剥夺资源（破坏不可剥夺条件）、按资源编号有序申请（破坏循环等待条件）。预防策略实现简单，但会降低资源利用率和系统吞吐量。</p>
<p><b>避免死锁：</b>在资源动态分配过程中，用某种方法防止系统进入不安全状态，如银行家算法。若存在一个安全序列使所有进程都能依次完成，则系统处于安全状态；安全状态一定不会发生死锁，不安全状态则可能发生死锁。</p>
<p><b>检测与解除死锁：</b>允许死锁发生，通过资源分配图化简等方法检测；检测到死锁后，可采用资源剥夺、撤销进程或进程回退等方式解除。</p>
""")

    # ---- 第 10 页：小结与习题 ----
    p.append("""
<h2><span class="num">3.6</span>本章小结</h2>
<p>本章围绕进程管理展开：进程是程序的一次执行过程，具有动态性、并发性、独立性、异步性和结构性，PCB 是进程存在的唯一标志；进程在新建、就绪、运行、阻塞、终止等状态之间按一定条件转换；进程调度通过 FCFS、SJF、时间片轮转、优先级等算法把处理机分配给就绪进程；进程同步与互斥借助临界区管理和信号量 P/V 操作解决，生产者-消费者问题是典型范例；死锁的产生必须同时满足互斥、请求和保持、不可剥夺、循环等待四个条件，可通过预防、避免、检测与解除等策略处理。</p>
<h2 style="margin-top:14pt;"><span class="num">3.7</span>课后习题</h2>
<h3>一、选择题</h3>
<p>1. 下列进程状态转换中，不可能直接发生的是（　　）。<br>　A. 就绪 → 运行　　B. 运行 → 就绪　　C. 运行 → 阻塞　　D. 阻塞 → 运行</p>
<p>2. 在非抢占式调度下，通常能使平均周转时间最短的算法是（　　）。<br>　A. FCFS　　B. SJF　　C. 时间片轮转　　D. 优先级调度</p>
<p>3. 死锁的四个必要条件不包括（　　）。<br>　A. 互斥条件　　B. 请求和保持条件　　C. 不可剥夺条件　　D. 优先级反转</p>
<h3>二、填空题</h3>
<p>4. 在单处理机系统中，任一时刻至多有 __________ 个进程处于运行态。</p>
<p>5. 若信号量 S 的初值为 3，当前值为 −2，则表示有 __________ 个进程正在等待该资源。</p>
<p>6. 生产者-消费者问题中，若缓冲区大小为 8，则 empty 的初值为 __________，full 的初值为 __________。</p>
<h3>三、综合题</h3>
<p>7. 有五个进程同时到达，服务时间分别为 6、2、8、3、4，分别按 FCFS 和 SJF 计算平均周转时间与平均带权周转时间。</p>
<p>8. 简述死锁产生的四个必要条件，并各举出一种破坏该条件的方法。</p>
<p>9. 写出利用记录型信号量实现生产者-消费者问题的伪代码，并说明 P 操作顺序不能颠倒的原因。</p>
""")

    return p


def os_cover() -> str:
    return """
<div class="kicker">课 程 讲 义</div>
<h1>操 作 系 统</h1>
<div class="chapter-title">第 3 章　进程管理</div>
<div class="rule"></div>
<div class="meta"><span>适用对象：计算机科学与技术、软件工程专业本科生</span><span>建议学时：6 学时</span><span>编写：操作系统课程组</span></div>

<div class="block">
  <h2>学习目标</h2>
  <div class="goals">
    <ol>
      <li>掌握进程的概念、特征以及进程与程序的区别与联系。</li>
      <li>理解进程在就绪、运行、阻塞等状态之间的转换条件，了解新建态与终止态。</li>
      <li>掌握进程控制块 PCB 的作用、主要内容与组织方式。</li>
      <li>掌握 FCFS、SJF、时间片轮转和优先级调度算法的思想，能够计算周转时间与带权周转时间。</li>
      <li>理解临界区、信号量及 P/V 操作，能够分析生产者-消费者问题；掌握死锁的四个必要条件。</li>
    </ol>
  </div>
</div>

<div class="block guide">
  <h2>本章导学</h2>
  <p>进程是操作系统中最核心的概念之一，是资源分配和独立运行的基本单位。本章围绕“进程是什么、如何描述与控制、如何调度、如何协调、如何避免死锁”这一主线展开：先介绍进程的概念、特征与状态转换，再讨论描述进程的数据结构 PCB 与进程控制原语，随后学习进程调度算法，最后进入进程同步、互斥与死锁问题。</p>
  <p><b>学习建议：</b>学习本章前应复习程序的顺序执行与并发执行特征，以及中断和特权指令的基本概念；对调度算法，应动手列出每个时刻的就绪队列并画出甘特图；对信号量，要牢记 P、V 操作的语义及“先资源信号量、后互斥信号量”的顺序。</p>
</div>

<div class="block">
  <h2>重点与难点</h2>
  <p style="margin-bottom:0;"><b>重点：</b>进程的五个基本特征、三态与五态模型及转换条件、PCB 的内容与组织、FCFS/SJF/RR/优先级调度及周转时间计算、临界区四条准则、记录型信号量与 P/V 操作、生产者-消费者问题、死锁的四个必要条件。<br>
  <b>难点：</b>调度算法中时间片轮转过程的分析、P/V 操作顺序与死锁的关系、死锁必要条件与处理策略的区分。</p>
</div>
<div class="footnote">本讲义配套《操作系统》课程第 3 章课堂教学使用，建议结合教材与实验环节同步学习。</div>
"""


# ---------------------------------------------------------------------------
# B. 个人简历（2 页）
# ---------------------------------------------------------------------------

RESUME_CSS = r"""
@page { size: A4; }
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; }
body { font-family: "Microsoft YaHei", "SimSun", sans-serif; color: #20262c; font-size: 10.2pt; line-height: 1.62; }
.sheet { break-after: page; page-break-after: always; }
.sheet:last-child { break-after: auto; page-break-after: auto; }
.header { border-bottom: 2.2pt solid #1d3f5e; padding-bottom: 7pt; margin-bottom: 10pt; display: flex; justify-content: space-between; align-items: flex-end; }
.header .name { font-size: 27pt; font-weight: 700; color: #122f49; letter-spacing: 3pt; line-height: 1.15; }
.header .role { font-size: 10.5pt; color: #2b5c88; font-weight: 700; margin-top: 3pt; }
.header .contact { text-align: right; font-size: 9pt; color: #3b4855; line-height: 1.75; }
.section { margin-bottom: 10pt; }
h2 { font-size: 12.5pt; color: #122f49; margin: 0 0 5pt; padding-bottom: 2.5pt; border-bottom: 1.2pt solid #9fb3c8; font-weight: 700; letter-spacing: 1pt; }
h2 .en { font-size: 8pt; color: #7b8c9d; font-weight: 400; letter-spacing: 1pt; margin-left: 6pt; }
.item { margin-bottom: 6.5pt; }
.item-head { display: flex; justify-content: space-between; align-items: baseline; margin-bottom: 1.5pt; }
.item-title { font-weight: 700; color: #1c2f42; font-size: 10.5pt; }
.item-title .org { font-weight: 400; color: #4d5b69; font-size: 9.6pt; margin-left: 6pt; }
.item-date { font-size: 8.9pt; color: #5e6c7a; white-space: nowrap; }
.item-sub { font-size: 9.4pt; color: #4d5b69; margin-bottom: 2pt; }
ul { margin: 1pt 0 0; padding-left: 15pt; }
li { margin-bottom: 2pt; text-align: justify; }
p { margin: 0 0 4pt; text-align: justify; }
.skills { width: 100%; border-collapse: collapse; font-size: 9.8pt; }
.skills td { padding: 4pt 6pt; vertical-align: top; border-bottom: 0.7pt solid #dbe2e9; line-height: 1.62; }
.skills td.k { width: 17%; font-weight: 700; color: #1d3f5e; white-space: nowrap; background: #f2f6fa; }
.tags { margin-top: 4pt; }
.tag { display: inline-block; font-size: 8.8pt; color: #1d3f5e; background: #eaf1f7; border: 0.7pt solid #c8d8e6; padding: 1pt 6pt; border-radius: 2pt; margin: 0 4pt 4pt 0; }
.quote { background: #f4f7fa; border-left: 3pt solid #2b5c88; padding: 6pt 10pt; font-size: 10pt; line-height: 1.75; }
"""


def resume_html() -> str:
    return f"""<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="utf-8"><title>林知远 - 个人简历</title>
<style>{RESUME_CSS}</style></head><body>

<section class="sheet">
  <div class="header">
    <div>
      <div class="name">林知远</div>
      <div class="role">求职意向：Java 后端开发工程师（2027 届校园招聘）</div>
    </div>
    <div class="contact">
      电话：138-0000-5201　|　邮箱：linzhiyuan@example.com<br>
      现居：浙江杭州　|　GitHub：github.com/linzhiyuan-dev<br>
      可到岗时间：2027 年 7 月（可提前实习）
    </div>
  </div>

  <div class="section">
    <h2>教育背景 <span class="en">EDUCATION</span></h2>
    <div class="item">
      <div class="item-head">
        <div class="item-title">江南理工大学<span class="org">计算机科学与技术（本科）</span></div>
        <div class="item-date">2023.09 – 2027.06</div>
      </div>
      <div class="item-sub">GPA：3.72 / 4.0（专业前 10%）　|　英语：CET-6 528 分</div>
      <ul>
        <li><b>主修课程：</b>数据结构与算法（92）、操作系统（90）、计算机网络（91）、数据库原理（94）、Java 程序设计（95）、软件工程（89）。</li>
        <li><b>在校荣誉：</b>校一等奖学金（2024、2025 学年）、校“优秀学生干部”、院“学习标兵”。</li>
      </ul>
    </div>
  </div>

  <div class="section">
    <h2>实习经历 <span class="en">INTERNSHIP</span></h2>
    <div class="item">
      <div class="item-head">
        <div class="item-title">杭州云帆软件有限公司<span class="org">Java 开发实习生（订单中心）</span></div>
        <div class="item-date">2026.07 – 2026.09</div>
      </div>
      <ul>
        <li>参与订单中心微服务的日常迭代与缺陷修复，在导师指导下熟悉了 Spring Boot、MyBatis-Plus 与 MySQL 的技术栈。</li>
        <li>独立完成订单备注、退款申请查询等 6 个 RESTful 接口的开发与联调，补充参数校验与统一异常处理，接口一次通过率 100%。</li>
        <li>针对运营后台报表查询缓慢的问题，分析执行计划并新增联合索引、改写分页查询，使查询耗时由约 2.4 秒降至 380 毫秒。</li>
        <li>为所负责模块编写 40 余个单元测试用例，模块行覆盖率由 48% 提升至 72%，并整理成接口文档供前端同事查阅。</li>
      </ul>
    </div>
  </div>

  <div class="section">
    <h2>项目经历 <span class="en">PROJECTS</span></h2>
    <div class="item">
      <div class="item-head">
        <div class="item-title">知行图书管理平台<span class="org">全栈项目 · 后端负责人</span></div>
        <div class="item-date">2025.09 – 2026.01</div>
      </div>
      <div class="item-sub">技术栈：Spring Boot 3、MyBatis-Plus、MySQL 8、Redis、Vue 3、Docker</div>
      <ul>
        <li>面向学院图书角设计并实现图书检索、借阅归还、预约续借与读者管理等功能，支撑约 1200 册图书和 300 名读者的日常使用。</li>
        <li>基于 JWT 与 Spring Security 实现无状态登录认证，设计管理员、馆员、读者三种角色的 RBAC 权限模型，接口按角色细粒度鉴权。</li>
        <li>使用 Redis 缓存热门图书列表与借阅排行榜，并采用缓存空值防止缓存穿透，热点查询 QPS 由约 180 提升至 560。</li>
        <li>使用 Docker Compose 编排应用、数据库与缓存服务，编写一键部署脚本与健康检查，使测试环境搭建时间由 1 小时缩短至 10 分钟。</li>
      </ul>
    </div>
  </div>
</section>

<section class="sheet">
  <div class="section" style="margin-top:2pt;">
    <h2>项目经历（续） <span class="en">PROJECTS</span></h2>
    <div class="item">
      <div class="item-head">
        <div class="item-title">轻量消息队列 MiniMQ<span class="org">个人项目 · 独立开发</span></div>
        <div class="item-date">2026.03 – 2026.06</div>
      </div>
      <div class="item-sub">技术栈：Java 17、Netty、MySQL、文件存储、JMeter</div>
      <ul>
        <li>为深入理解消息中间件原理，使用 Java 与 Netty 实现一个支持 Topic 发布订阅、消费者组和消息持久化的轻量消息队列。</li>
        <li>设计自定义二进制协议，使用 LengthFieldBasedFrameDecoder 解决 TCP 粘包与拆包问题；消息写入日志文件并按偏移量索引，重启后可恢复。</li>
        <li>实现消费确认（ACK）与失败重试机制，设置最大重试次数与死信队列，避免单条消息阻塞整个消费者组。</li>
        <li>使用 JMeter 进行本地压测，单机在 1 KB 消息、三副本确认配置下吞吐量约 1.2 万条/秒，并据此撰写 5 篇源码分析笔记。</li>
      </ul>
    </div>
    <div class="item">
      <div class="item-head">
        <div class="item-title">校园二手交易小程序<span class="org">课程实践 · 后端开发</span></div>
        <div class="item-date">2025.03 – 2025.06</div>
      </div>
      <div class="item-sub">技术栈：Spring Boot、MySQL、微信小程序、WebSocket</div>
      <ul>
        <li>负责商品发布、分类检索、站内聊天与举报审核模块的后端实现，使用 WebSocket 实现买卖双方实时沟通。</li>
        <li>使用唯一索引与乐观锁处理重复下单问题，通过状态机约束订单从“待确认”到“已完成”的流转，撰写接口测试 50 余条。</li>
      </ul>
    </div>
  </div>

  <div class="section">
    <h2>专业技能 <span class="en">SKILLS</span></h2>
    <table class="skills">
      <tr><td class="k">编程语言</td><td>Java（熟悉集合框架、并发编程与 JVM 基础，理解常见垃圾回收算法）、Python、SQL、JavaScript（ES6+）</td></tr>
      <tr><td class="k">后端框架</td><td>Spring Boot、Spring MVC、MyBatis / MyBatis-Plus、Spring Security；了解 Spring Cloud 基础组件</td></tr>
      <tr><td class="k">数据库与中间件</td><td>MySQL（索引、事务隔离级别、执行计划分析）、Redis（常用数据结构、缓存问题与持久化）、RabbitMQ（了解）</td></tr>
      <tr><td class="k">工具与环境</td><td>Git、Maven、Linux 常用命令、Docker / Docker Compose、JMeter、Postman、IDEA、VS Code</td></tr>
    </table>
    <div class="tags">
      <span class="tag">Java</span><span class="tag">Spring Boot</span><span class="tag">MySQL</span><span class="tag">Redis</span><span class="tag">Docker</span><span class="tag">Git</span><span class="tag">Linux</span><span class="tag">Vue 3</span>
    </div>
  </div>

  <div class="section">
    <h2>校园经历与荣誉 <span class="en">CAMPUS &amp; HONORS</span></h2>
    <ul>
      <li><b>计算机学院学生会学习部副部长（2024.09 – 2025.06）：</b>统筹组织“新生编程训练营”8 场，累计参与 200 余人次；负责讲师联络、场地安排与课后反馈整理，活动满意度 95% 以上。</li>
      <li><b>学科竞赛：</b>2025 年蓝桥杯全国软件和信息技术专业人才大赛省赛二等奖（Java B 组）；2025 年中国大学生计算机设计大赛省赛三等奖。</li>
      <li><b>技术分享：</b>在个人博客持续记录 Java 并发、MySQL 索引与消息队列学习笔记 60 余篇，累计阅读量 3 万余次。</li>
    </ul>
  </div>

  <div class="section">
    <h2>自我评价 <span class="en">ABOUT ME</span></h2>
    <div class="quote">
      计算机基础扎实，对后端开发有持续的热情，习惯通过阅读源码、写笔记和做小项目来验证所学。做事细致，有较强的责任心与自驱力，在实习中能够主动沟通需求并按时交付。具备良好的团队协作能力和文档习惯，愿意在真实业务中继续打磨工程能力，长期成长为一名可靠的 Java 后端工程师。
    </div>
  </div>
</section>

</body></html>"""


# ---------------------------------------------------------------------------
# C. 房屋租赁合同（4 页）
# ---------------------------------------------------------------------------

CONTRACT_CSS = r"""
@page { size: A4; }
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; }
body { font-family: "SimSun", "Songti SC", "Microsoft YaHei", serif; color: #111; font-size: 10.4pt; line-height: 1.72; }
.sheet { break-after: page; page-break-after: always; }
.sheet:last-child { break-after: auto; page-break-after: auto; }
h1 { text-align: center; font-family: "Microsoft YaHei", "SimSun", sans-serif; font-size: 20pt; letter-spacing: 7pt; margin: 0 0 4pt; font-weight: 700; }
.subline { text-align: center; font-size: 9.3pt; color: #555; letter-spacing: 1pt; margin-bottom: 10pt; }
.meta { display: flex; justify-content: space-between; font-size: 9.4pt; color: #333; margin-bottom: 7pt; }
.parties { border: 0.9pt solid #333; padding: 6pt 10pt; margin-bottom: 7pt; font-size: 10pt; line-height: 1.7; }
.parties p { margin: 0 0 1.5pt; }
.preamble { text-indent: 2em; margin: 0 0 5pt; text-align: justify; }
h2 { font-family: "Microsoft YaHei", "SimSun", sans-serif; font-size: 11.2pt; font-weight: 700; margin: 7.5pt 0 2pt; }
h2 .sub { font-weight: 400; font-size: 10.4pt; }
p.clause { margin: 0 0 2pt; text-indent: 2em; text-align: justify; }
p.clause.noindent { text-indent: 0; }
table.handover { width: 100%; border-collapse: collapse; margin: 6pt 0; font-size: 10pt; }
table.handover th, table.handover td { border: 0.8pt solid #555; padding: 4pt 6pt; text-align: left; line-height: 1.55; }
table.handover th { background: #f0f0ee; font-weight: 700; text-align: center; }
.sign-grid { display: flex; gap: 24pt; margin-top: 16pt; }
.sign-col { flex: 1; font-size: 10.6pt; line-height: 2.05; }
.sign-col .line { border-bottom: 0.8pt solid #333; display: inline-block; min-width: 100pt; }
.sign-note { margin-top: 8pt; font-size: 9.6pt; color: #444; text-indent: 0; }
.stamp { margin-top: 5pt; color: #9b2c2c; font-size: 9.4pt; font-family: "Microsoft YaHei", sans-serif; }
"""


def contract_html() -> str:
    return f"""<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="utf-8"><title>房屋租赁合同</title>
<style>{CONTRACT_CSS}</style></head><body>

<section class="sheet">
  <h1>房屋租赁合同</h1>
  <div class="subline">（居民住宅租赁 · 示范文本）</div>
  <div class="meta"><span>合同编号：HT-2026-0318</span><span>签订地点：浙江省杭州市西湖区</span><span>签订日期：2026 年 8 月 20 日</span></div>
  <div class="parties">
    <p><b>出租方（甲方）：</b>周明远</p>
    <p>身份证号码：33010619920315****　　联系电话：0571-0000-3108</p>
    <p>通讯地址：杭州市西湖区文三路 88 号 2 幢 502 室</p>
    <p style="margin-top:4pt;"><b>承租方（乙方）：</b>苏晚晴</p>
    <p>身份证号码：33010419990822****　　联系电话：138-0000-7742</p>
    <p>通讯地址：杭州市滨江区江南大道 66 号</p>
  </div>
  <p class="preamble">根据《中华人民共和国民法典》及相关法律、法规的规定，甲、乙双方在平等、自愿、公平和诚实信用的基础上，就乙方承租甲方房屋事宜经协商一致，订立本合同，以资共同遵守。</p>

  <h2>第一条　房屋基本情况</h2>
  <p class="clause">1.1 甲方将坐落于杭州市西湖区文三路 88 号 2 幢 502 室的房屋（以下简称“该房屋”）出租给乙方居住使用。该房屋建筑面积为 68.5 平方米，户型为两室一厅一卫，所在楼层为第 5 层（共 6 层）。</p>
  <p class="clause">1.2 该房屋权属证书号为浙（2021）杭州市不动产权第 0031846 号，权利人为甲方。甲方保证对该房屋拥有合法的所有权或出租权，该房屋不存在权属纠纷，未设定影响乙方正常使用的抵押或其他权利负担。</p>
  <p class="clause">1.3 该房屋交付时已有的家具、家电及附属设施详见附件一《房屋交接清单》。双方应在交房当日共同清点、验收并签字确认。</p>

  <h2>第二条　租赁期限</h2>
  <p class="clause">2.1 租赁期限为 12 个月，自 2026 年 9 月 1 日起至 2027 年 8 月 31 日止。甲方应于 2026 年 8 月 28 日前将该房屋腾空并交付乙方使用。</p>
  <p class="clause">2.2 租赁期满，本合同自然终止。乙方如需续租，应于租赁期满前 30 日书面通知甲方，经甲方同意后另行签订续租合同；在同等条件下，乙方享有优先承租权。</p>

  <h2>第三条　租金及支付方式</h2>
  <p class="clause">3.1 该房屋月租金为人民币 4,200 元（大写：肆仟贰佰元整）。租金已包含物业管理费，不包含水费、电费、燃气费、宽带费及乙方使用期间产生的其他费用。</p>
  <p class="clause">3.2 租金按“押一付三”方式支付，即每三个月支付一次。首期租金人民币 12,600 元于本合同签订之日起 3 日内支付，此后每期租金应于该期开始前 7 日支付。</p>
  <p class="clause">3.3 乙方应将租金支付至甲方指定的以下账户：户名 周明远；开户行 杭州银行文三路支行；账号 6222 **** **** 3916。甲方收到租金后应向乙方出具收款凭证。</p>
</section>

<section class="sheet">
  <h2>第四条　押金</h2>
  <p class="clause">4.1 乙方应于本合同签订之日向甲方支付押金人民币 4,200 元（大写：肆仟贰佰元整），用于担保乙方履行本合同项下的义务。甲方应向乙方出具押金收据。</p>
  <p class="clause">4.2 租赁期满或本合同依法解除后，乙方结清全部租金、水电燃气等费用，将房屋及附属设施按约定交还甲方且无损坏的，甲方应于 7 个工作日内将押金无息全额退还乙方。</p>
  <p class="clause">4.3 乙方拖欠租金、水电燃气等费用，或损坏房屋、家具家电的，甲方有权从押金中直接扣除相应款项；押金不足以抵扣的，乙方应于收到甲方书面通知后 5 日内补足差额。</p>

  <h2>第五条　房屋交付、使用与维修</h2>
  <p class="clause">5.1 甲方保证交付的房屋及附属设施处于安全、可正常使用的状态，房屋结构、给排水、供电、燃气及门窗等符合居住条件。交房时双方应共同抄录水、电、燃气表读数并记入附件一。</p>
  <p class="clause">5.2 租赁期间，因自然损耗或非乙方原因造成的房屋及设施损坏，由甲方负责维修并承担费用。乙方发现损坏应及时通知甲方，甲方应在接到通知后 3 日内安排维修；情况紧急影响人身财产安全的，甲方应立即处理。</p>
  <p class="clause">5.3 因乙方使用不当或人为原因造成房屋及设施损坏的，由乙方负责修复并承担费用；无法修复的，乙方应照价赔偿。乙方不得擅自改变房屋结构、拆改承重墙或改动水电燃气管线。</p>
  <p class="clause">5.4 乙方对房屋进行装饰装修或添置固定设施的，应事先取得甲方书面同意，并遵守物业管理规约；未经同意的，甲方有权要求乙方恢复原状或赔偿损失。</p>
  <p class="clause">5.5 乙方应合理使用房屋及设施，按时缴纳租赁期间产生的水费、电费、燃气费、宽带费及生活垃圾处理费，并遵守小区物业管理规定，不得在公共区域堆放杂物。</p>

  <h2>第六条　转租、转借与用途</h2>
  <p class="clause">6.1 该房屋仅限乙方及其家庭成员居住使用，乙方不得擅自改变房屋用途，不得用于经营性活动、仓储或从事任何违反法律法规的活动。</p>
  <p class="clause">6.2 未经甲方书面同意，乙方不得将该房屋全部或部分转租、转借、转让给第三人，也不得允许第三人以乙方名义长期居住。</p>
  <p class="clause">6.3 经甲方书面同意转租的，转租期限不得超过本合同剩余的租赁期限；乙方对次承租人的行为向甲方承担连带责任，并应于转租合同签订后 7 日内向甲方备案。</p>

  <h2>第七条　甲方的权利与义务</h2>
  <p class="clause">7.1 甲方有权按约定收取租金和押金，有权在提前 24 小时通知乙方并征得乙方同意后，在合理时间内进入房屋检查房屋使用情况；但不得妨碍乙方的正常生活。</p>
  <p class="clause">7.2 租赁期间，甲方不得单方面提高租金。甲方出售该房屋的，应提前 30 日书面通知乙方，乙方在同等条件下享有优先购买权；房屋所有权转移的，不影响本合同的效力，受让人应继续履行本合同。</p>
</section>

<section class="sheet">
  <h2>第八条　乙方的权利与义务</h2>
  <p class="clause">8.1 乙方有权按本合同约定占有、使用该房屋，并要求甲方履行维修义务；甲方逾期交付房屋或房屋存在安全隐患无法正常居住的，乙方有权要求减少租金或解除合同。</p>
  <p class="clause">8.2 乙方应按期足额支付租金、押金及其他应付费用，妥善保管房屋内的家具、家电及附属设施，安全使用水、电、燃气，因乙方过错造成火灾、漏水等事故的，由乙方承担赔偿责任。</p>
  <p class="clause">8.3 乙方应配合甲方及物业服务企业进行必要的安全检查、设备维修和抄表工作；发现房屋存在结构安全隐患、燃气泄漏等紧急情况，应立即通知甲方并采取合理措施防止损失扩大。</p>
  <p class="clause">8.4 乙方不得在房屋内存放易燃、易爆、剧毒等危险物品，不得利用房屋从事赌博、传销等违法活动，不得饲养影响邻居正常生活的动物。</p>

  <h2>第九条　合同的解除与终止</h2>
  <p class="clause">9.1 经甲、乙双方协商一致，可以解除本合同，双方应就租金结算、押金退还及房屋交还等事项签订书面协议。</p>
  <p class="clause">9.2 有下列情形之一的，乙方有权单方解除本合同：（1）甲方逾期交付房屋超过 7 日；（2）房屋存在严重安全隐患或权属纠纷，致使乙方无法正常居住；（3）甲方擅自提高租金或严重干扰乙方正常生活。</p>
  <p class="clause">9.3 有下列情形之一的，甲方有权单方解除本合同：（1）乙方无正当理由拖欠租金超过 15 日；（2）乙方擅自转租、转借房屋或擅自改变房屋用途；（3）乙方利用房屋从事违法活动，或严重损坏房屋且拒不修复、赔偿。</p>
  <p class="clause">9.4 因不可抗力（包括但不限于地震、洪水、战争及政府征收拆迁等）致使本合同目的无法实现的，任何一方均有权解除本合同，双方互不承担违约责任，租金按乙方实际使用天数结算。</p>
  <p class="clause">9.5 本合同解除或终止的，乙方应于解除或终止之日起 3 日内腾空房屋并交还甲方，双方共同验收并签署房屋交接确认书；乙方逾期不腾退的，应按日双倍支付租金，甲方有权依法收回房屋。</p>

  <h2>第十条　违约责任</h2>
  <p class="clause">10.1 甲方逾期交付房屋的，每逾期一日，应按月租金的 0.5% 向乙方支付违约金；逾期超过 7 日的，乙方有权解除合同，甲方还应退还已收取的租金和押金。</p>
  <p class="clause">10.2 乙方逾期支付租金的，每逾期一日，应按应付未付金额的 0.05% 向甲方支付违约金；逾期超过 15 日的，甲方有权解除合同并收回房屋，押金不予退还的部分可优先抵扣欠付租金及违约金。</p>
  <p class="clause">10.3 租赁期内，任何一方无正当理由提前解除合同的，应提前 30 日书面通知对方，并向对方支付相当于一个月租金的违约金；双方另有约定的，从其约定。</p>
  <p class="clause">10.4 乙方损坏房屋或附属设施，未按约定修复或赔偿的，甲方有权从押金中扣除维修、更换费用；押金不足的，乙方应另行赔偿。因一方违约给对方造成其他损失的，违约方应赔偿实际损失。</p>
</section>

<section class="sheet">
  <h2>第十一条　争议解决</h2>
  <p class="clause">11.1 本合同的订立、效力、解释、履行及争议解决均适用中华人民共和国法律。因本合同发生的争议，双方应首先友好协商解决；协商不成的，任何一方均可向该房屋所在地有管辖权的人民法院提起诉讼。</p>

  <h2>第十二条　其他约定</h2>
  <p class="clause">12.1 本合同未尽事宜，经双方协商一致，可订立补充协议。补充协议与本合同具有同等法律效力；补充协议与本合同不一致的，以补充协议为准。</p>
  <p class="clause">12.2 附件一《房屋交接清单》、附件二《双方身份证复印件》为本合同不可分割的组成部分，与本合同具有同等法律效力。</p>
  <p class="clause">12.3 本合同一式两份，甲、乙双方各执一份，具有同等法律效力。本合同自双方签字（盖章）之日起生效。</p>

  <h2>附件一　房屋交接清单</h2>
  <table class="handover">
    <tr><th style="width:18%">类别</th><th>名称及数量</th><th style="width:30%">交接时状态</th></tr>
    <tr><td>家具</td><td>双人床 2 张、床垫 2 张、衣柜 3 组、餐桌 1 张、餐椅 4 把、书桌 1 张、沙发 1 组</td><td>完好，可正常使用</td></tr>
    <tr><td>家电</td><td>空调 3 台、冰箱 1 台、洗衣机 1 台、热水器 1 台、燃气灶 1 台、抽油烟机 1 台</td><td>完好，运行正常</td></tr>
    <tr><td>门窗及钥匙</td><td>入户门钥匙 4 把、单元门禁卡 2 张、卧室门钥匙 2 把</td><td>齐全</td></tr>
    <tr><td>初始读数</td><td>水表 316 吨　电表 5824 度　燃气表 128 立方米</td><td>双方现场确认</td></tr>
    <tr><td>备注</td><td colspan="2">厨房水龙头有轻微渗水，甲方于 2026 年 9 月 10 日前维修完毕；其余设施无异常。</td></tr>
  </table>

  <h2>附件二　双方确认事项</h2>
  <p class="clause">1. 甲方已向乙方出示该房屋的不动产权证书及本人身份证件，乙方已核对并留存复印件；乙方已向甲方出示本人身份证件，甲方已核对并留存复印件。</p>
  <p class="clause">2. 双方确认，本合同首部所列通讯地址及联系电话为有效送达地址和联系方式，一方变更的，应于变更后 3 日内书面通知对方，否则按原地址送达即视为有效送达。</p>
  <p class="clause">3. 乙方已实地查看该房屋，对房屋现状、周边环境及附属设施情况充分了解，自愿按现状承租。</p>

  <div class="sign-grid">
    <div class="sign-col">
      <div><b>出租方（甲方）：</b></div>
      <div>签字：<span class="line" style="width:120pt;">　周明远　</span></div>
      <div>日期：<span class="line" style="width:120pt;">　2026 年 8 月 20 日　</span></div>
      <div class="stamp">（甲方手写签名并按指印）</div>
    </div>
    <div class="sign-col">
      <div><b>承租方（乙方）：</b></div>
      <div>签字：<span class="line" style="width:120pt;">　苏晚晴　</span></div>
      <div>日期：<span class="line" style="width:120pt;">　2026 年 8 月 20 日　</span></div>
      <div class="stamp">（乙方手写签名并按指印）</div>
    </div>
  </div>
  <p class="sign-note">签订地点：杭州市西湖区文三路 88 号 2 幢 502 室　　见证人（如有）：＿＿＿＿＿＿＿＿</p>
</section>

</body></html>"""


# ---------------------------------------------------------------------------
# D. 增值税电子普通发票 + 费用报销单（2 页）
# ---------------------------------------------------------------------------

INVOICE_CSS = r"""
@page { size: A4; }
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; }
body { font-family: "SimSun", "Microsoft YaHei", serif; color: #2a1a1a; font-size: 9.6pt; line-height: 1.5; }
.sheet { break-after: page; page-break-after: always; }
.sheet:last-child { break-after: auto; page-break-after: auto; }
.inv-title { text-align: center; font-family: "SimSun", serif; font-size: 25pt; color: #9a2e2e; letter-spacing: 5pt; margin: 4pt 0 2pt; font-weight: 700; }
.inv-sub { text-align: center; font-size: 9.2pt; color: #8a5a5a; letter-spacing: 2pt; margin-bottom: 10pt; }
.inv-top { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 7pt; font-size: 9.4pt; }
.inv-top .left { line-height: 1.85; }
.inv-top .right { text-align: right; line-height: 1.85; }
.inv-top .right .big { font-size: 12.5pt; font-weight: 700; color: #9a2e2e; letter-spacing: 1pt; }
.inv-top .right .chk { font-size: 8.8pt; color: #6b4b4b; }
.inv-table { width: 100%; border-collapse: collapse; table-layout: fixed; }
.inv-table td, .inv-table th { border: 0.9pt solid #9a3a3a; padding: 5pt 5pt; vertical-align: middle; font-size: 9.4pt; line-height: 1.55; word-break: normal; overflow-wrap: anywhere; }
.inv-table th { background: #fbeeee; color: #7d2222; font-weight: 700; text-align: center; padding: 5pt 2pt; font-size: 9.2pt; }
.inv-table .side { text-align: center; font-weight: 700; color: #7d2222; background: #fdf5f5; letter-spacing: 5pt; writing-mode: vertical-rl; line-height: 1.4; font-size: 10.2pt; }
.inv-table .lbl { font-weight: 700; color: #5e2222; text-align: center; padding: 4pt 2pt; white-space: normal; }
.inv-table .num { text-align: right; white-space: nowrap; word-break: normal; overflow-wrap: normal; }
.inv-table .ctr { text-align: center; }
.inv-table .item-name { line-height: 1.5; }
.inv-table .total td { font-weight: 700; padding: 5.5pt 5pt; }
.inv-table .grand td { font-weight: 700; height: 34pt; }
.inv-table .grand .upper { font-family: "SimSun", serif; letter-spacing: 1.5pt; font-size: 10.4pt; }
.inv-note { margin-top: 5pt; font-size: 8.6pt; line-height: 1.65; color: #4d3333; }
.inv-sign { display: flex; justify-content: space-between; margin-top: 10pt; font-size: 9.6pt; align-items: flex-end; }
.inv-seal { margin-top: 4pt; text-align: right; }
.inv-seal .stamp { display: inline-block; border: 1.6pt solid #b33a3a; color: #b33a3a; border-radius: 50%; width: 104pt; height: 104pt; text-align: center; font-family: "SimSun", serif; font-size: 8.2pt; line-height: 1.5; padding-top: 24pt; opacity: 0.82; transform: rotate(-9deg); }
.inv-foot { margin-top: 8pt; border-top: 0.9pt solid #9a3a3a; padding-top: 4pt; font-size: 8.6pt; color: #6b4b4b; display: flex; justify-content: space-between; }
/* 报销单 */
.rb-title { text-align: center; font-family: "Microsoft YaHei", "SimSun", sans-serif; font-size: 22pt; letter-spacing: 5pt; margin: 10pt 0 2pt; color: #1b2a3a; font-weight: 700; }
.rb-sub { text-align: center; font-size: 9.2pt; color: #666; letter-spacing: 1pt; margin-bottom: 15pt; }
.rb-meta { width: 100%; border-collapse: collapse; margin-bottom: 10pt; font-size: 10.2pt; }
.rb-meta td { padding: 4pt 2pt; border: none; }
.rb-table { width: 100%; border-collapse: collapse; table-layout: fixed; }
.rb-table th, .rb-table td { border: 0.9pt solid #33475c; padding: 8pt 8pt; font-size: 10.4pt; line-height: 1.6; vertical-align: middle; }
.rb-table th { background: #eaf0f6; color: #1b2a3a; font-weight: 700; text-align: center; }
.rb-table .ctr { text-align: center; }
.rb-table .num { text-align: right; white-space: nowrap; }
.rb-table .total { font-weight: 700; font-size: 11pt; }
.rb-table .upper { letter-spacing: 1pt; }
.rb-info { margin-top: 12pt; font-size: 10.1pt; line-height: 1.95; }
.rb-info p { margin: 0 0 3pt; }
.approve { width: 100%; border-collapse: collapse; margin-top: 18pt; table-layout: fixed; }
.approve th, .approve td { border: 0.9pt solid #33475c; padding: 7pt 7pt; font-size: 10.4pt; height: 72pt; vertical-align: top; }
.approve th { background: #eaf0f6; font-weight: 700; text-align: center; height: 24pt; }
.approve .sign { margin-top: 25pt; text-align: right; font-family: "KaiTi", "SimSun", serif; font-size: 13pt; color: #1f3f6b; }
.rb-rules { margin-top: 16pt; border: 0.8pt dashed #8797a8; padding: 9pt 11pt; font-size: 9.1pt; color: #465565; line-height: 1.8; }
.rb-rules b { color: #1b2a3a; }
"""


def invoice_html() -> str:
    return f"""<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="utf-8"><title>增值税电子普通发票及费用报销单</title>
<style>{INVOICE_CSS}</style></head><body>

<section class="sheet">
  <div class="inv-title">浙江增值税电子普通发票</div>
  <div class="inv-sub">ELECTRONIC GENERAL VAT INVOICE OF ZHEJIANG</div>
  <div class="inv-top">
    <div class="left">
      发票代码：031002300111<br>
      发票号码：04872613<br>
      机器编号：661202604831<br>
      校验码：48213 76092 11844 50267
    </div>
    <div class="right">
      <div class="big">开票日期：2026 年 11 月 18 日</div>
      <div class="chk">发票代码 + 发票号码共 20 位：03100230011104872613</div>
      <div class="chk">购买方名称：杭州知途教育科技有限公司</div>
    </div>
  </div>

  <table class="inv-table">
    <colgroup>
      <col style="width:5%"><col style="width:10%"><col style="width:8%"><col style="width:8%"><col style="width:9%">
      <col style="width:7%"><col style="width:6%"><col style="width:9%"><col style="width:10%"><col style="width:10%">
      <col style="width:7%"><col style="width:11%">
    </colgroup>
    <tr>
      <td class="side" rowspan="2">购买方</td>
      <td class="lbl">名　　称</td>
      <td colspan="5">杭州知途教育科技有限公司</td>
      <td class="lbl" colspan="2">纳税人识别号</td>
      <td colspan="3">91330106MA2B7XYU8K</td>
    </tr>
    <tr>
      <td class="lbl">地址、电话</td>
      <td colspan="5">杭州市西湖区学院路 128 号 3 幢 601 室　0571-0000-1123</td>
      <td class="lbl" colspan="2">开户行及账号</td>
      <td colspan="3">中国工商银行杭州学院路支行 1202 0200 0000 1234 567</td>
    </tr>
    <tr>
      <td class="side" rowspan="2">销售方</td>
      <td class="lbl">名　　称</td>
      <td colspan="5">杭州云帆软件有限公司</td>
      <td class="lbl" colspan="2">纳税人识别号</td>
      <td colspan="3">91330108MA2C4RTX6P</td>
    </tr>
    <tr>
      <td class="lbl">地址、电话</td>
      <td colspan="5">杭州市滨江区江陵路 2028 号 A 座 12 层　0571-0000-8896</td>
      <td class="lbl" colspan="2">开户行及账号</td>
      <td colspan="3">中国建设银行杭州滨江支行 3300 1616 0000 7788 901</td>
    </tr>
    <tr>
      <th colspan="4">项目名称</th>
      <th>规格型号</th>
      <th>单位</th>
      <th>数量</th>
      <th>单价</th>
      <th colspan="2">金额</th>
      <th>税率</th>
      <th>税额</th>
    </tr>
    <tr>
      <td colspan="4" class="item-name">*信息技术服务*定制软件开发服务</td>
      <td class="ctr">定制</td>
      <td class="ctr">项</td>
      <td class="ctr">1</td>
      <td class="num">12000.00</td>
      <td colspan="2" class="num">12000.00</td>
      <td class="ctr">6%</td>
      <td class="num">720.00</td>
    </tr>
    <tr>
      <td colspan="4" class="item-name">*信息技术服务*技术咨询服务</td>
      <td class="ctr">标准</td>
      <td class="ctr">项</td>
      <td class="ctr">1</td>
      <td class="num">3000.00</td>
      <td colspan="2" class="num">3000.00</td>
      <td class="ctr">6%</td>
      <td class="num">180.00</td>
    </tr>
    <tr class="total">
      <td colspan="8" class="ctr">合　　计</td>
      <td colspan="2" class="num">¥15000.00</td>
      <td class="ctr">—</td>
      <td class="num">¥900.00</td>
    </tr>
    <tr class="grand">
      <td colspan="2" class="ctr" style="color:#5e2222;">价税合计</td>
      <td colspan="5" class="upper">（大写）壹万伍仟玖佰元整</td>
      <td colspan="2" class="ctr" style="color:#5e2222;">（小写）</td>
      <td colspan="3" class="num" style="font-size:11.4pt;">¥15900.00</td>
    </tr>
    <tr>
      <td colspan="2" class="ctr lbl">备　　注</td>
      <td colspan="10">合同编号：ZT-YF-2026-1107；含税总价人民币壹万伍仟玖佰元整，其中不含税金额 15,000.00 元、税额 900.00 元。付款方式：对公转账。</td>
    </tr>
  </table>

  <div class="inv-sign">
    <div>收款人：沈嘉木　　　复核：陆清和　　　开票人：方晓雯</div>
    <div>销售方：（章）</div>
  </div>
  <div class="inv-seal">
    <div class="stamp">杭州云帆软件有限公司<br>发票专用章<br>（电子）</div>
  </div>
  <div class="inv-foot">
    <span>开票单位：杭州云帆软件有限公司　|　电子发票，与纸质发票具有同等法律效力</span>
    <span>发票联</span>
  </div>
</section>

<section class="sheet">
  <div class="rb-title">费 用 报 销 单</div>
  <div class="rb-sub">杭州知途教育科技有限公司 · 内部财务单据</div>
  <table class="rb-meta">
    <tr>
      <td style="width:24%">报销部门：研发中心</td>
      <td style="width:16%">报销人：林知远</td>
      <td style="width:33%">报销日期：2026 年 11 月 21 日</td>
      <td style="width:27%">单据及附件：共 2 张</td>
    </tr>
    <tr>
      <td colspan="2">费用归属项目：知途题库平台研发项目</td>
      <td colspan="2">支付方式：对公转账（直接支付供应商）</td>
    </tr>
  </table>

  <table class="rb-table">
    <tr>
      <th style="width:16%">费用项目</th>
      <th>摘要及说明</th>
      <th style="width:16%">金额（元）</th>
      <th style="width:14%">备注</th>
    </tr>
    <tr>
      <td class="ctr">软件服务费</td>
      <td>定制软件开发服务（合同编号 ZT-YF-2026-1107，不含税）</td>
      <td class="num">12,000.00</td>
      <td class="ctr">发票 1 张</td>
    </tr>
    <tr>
      <td class="ctr">技术咨询费</td>
      <td>技术咨询服务（合同编号 ZT-YF-2026-1107，不含税）</td>
      <td class="num">3,000.00</td>
      <td class="ctr">发票 1 张</td>
    </tr>
    <tr>
      <td class="ctr">增值税进项</td>
      <td>增值税税额（税率 6%，可按规定抵扣）</td>
      <td class="num">900.00</td>
      <td class="ctr">—</td>
    </tr>
    <tr class="total">
      <td class="ctr">合计</td>
      <td class="upper">人民币（大写）：壹万伍仟玖佰元整</td>
      <td class="num">¥15,900.00</td>
      <td class="ctr">—</td>
    </tr>
  </table>

  <div class="rb-info">
    <p><b>收款单位：</b>杭州云帆软件有限公司　　<b>纳税人识别号：</b>91330108MA2C4RTX6P</p>
    <p><b>开户银行：</b>中国建设银行杭州滨江支行　　<b>银行账号：</b>3300 1616 0000 7788 901</p>
    <p><b>对应发票：</b>浙江增值税电子普通发票，发票代码 031002300111，发票号码 04872613，开票日期 2026 年 11 月 18 日，价税合计 ¥15,900.00。</p>
    <p><b>报销说明：</b>上述费用已按公司采购流程完成验收，现附电子发票打印件 1 份、采购合同首页及验收单复印件各 1 份，申请对公付款。</p>
  </div>

  <table class="approve">
    <tr>
      <th>报销人</th>
      <th>部门负责人</th>
      <th>财务审核</th>
      <th>总经理审批</th>
      <th>出纳付款</th>
    </tr>
    <tr>
      <td><div class="sign">林知远</div></td>
      <td><div class="sign">沈亦舟</div></td>
      <td><div class="sign">顾清宁</div></td>
      <td><div class="sign">周砚秋</div></td>
      <td><div class="sign">许嘉木</div></td>
    </tr>
  </table>

  <div class="rb-rules">
    <b>填写说明：</b>1. 报销单据须真实、合法、完整，发票抬头须与公司名称一致；2. 金额大小写必须相符，不得涂改；3. 单笔金额超过 10,000 元的支出须附采购合同及验收材料；4. 本单据经审批后作为记账凭证附件，由财务部统一归档保管。
  </div>
  <div class="inv-foot">
    <span>杭州知途教育科技有限公司 · 费用报销单　|　单据编号：BX-2026-1121-036</span>
    <span>报销联 · 财务归档</span>
  </div>
</section>

</body></html>"""


# ---------------------------------------------------------------------------
# E. 小说《长街灯火》第一章（3 页）
# ---------------------------------------------------------------------------

NOVEL_CSS = r"""
@page { size: A4; }
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; }
body { font-family: "SimSun", "Songti SC", "Microsoft YaHei", serif; color: #1c1c1c; font-size: 10.5pt; line-height: 1.68; }
.sheet { break-after: page; page-break-after: always; }
.sheet:last-child { break-after: auto; page-break-after: auto; }
.book-title { text-align: center; margin: 1mm 0 2mm; }
.book-title .main { font-size: 26pt; letter-spacing: 9pt; font-weight: 700; color: #1a1a1a; font-family: "SimSun", serif; }
.book-title .sub { font-size: 9.5pt; letter-spacing: 4pt; color: #777; margin-top: 3pt; font-family: "Microsoft YaHei", sans-serif; }
.chapter { text-align: center; font-size: 13.5pt; letter-spacing: 3pt; margin: 4.5mm 0 4.5mm; font-weight: 700; color: #222; }
.chapter .no { font-size: 10.5pt; letter-spacing: 2pt; display: block; margin-bottom: 1pt; font-weight: 400; color: #555; }
p { text-indent: 2em; margin: 0 0 0.22em; text-align: justify; }
p.first { text-indent: 2em; }
.blank { height: 4mm; }
.end { text-align: right; font-size: 10pt; color: #666; margin-top: 10mm; font-family: "Microsoft YaHei", sans-serif; letter-spacing: 1pt; }
"""


def novel_html() -> str:
    return f"""<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="utf-8"><title>长街灯火 · 第一章</title>
<style>{NOVEL_CSS}</style></head><body>

<section class="sheet">
  <div class="book-title">
    <div class="main">长街灯火</div>
    <div class="sub">长 篇 小 说 · 节 选</div>
  </div>
  <div class="chapter"><span class="no">第一章</span>归 人</div>
  <p>腊月的风从江面吹来，带着潮湿的咸气，沿临川城的青石长街一路铺开。沈青禾拖着一只旧藤箱，站在街口的石牌坊下，抬头看见“长街”两个字被雨水洗得发亮。七年了，她离开时也是这样的黄昏，只是那时街两旁的灯笼还没有这样整齐，像一队沉默的哨兵，从牌坊一直排到通济桥。</p>
  <p>她原本没打算回来。省城的出版社年底事多，案头还压着两本没看完的稿子。可母亲在电话里说，外婆留下的灯铺要拆了，街坊们都签了字，只剩他们一家。母亲说这话时声音很轻，像在讲别人家的事。青禾握着听筒，听见那头有竹篾折断的脆响，忽然就订了第二天的车票。</p>
  <p>青石长街比记忆里窄。两侧的铺面大多关了门，木门板上贴着红纸黑字的“喜迁”，被风掀起一角，露出底下发白的旧漆。只有街尾的顾记面馆还亮着灯，锅里腾起的白雾糊住了半扇玻璃。青禾走过去，隔着窗看见顾阿婆弯着腰在擦桌子，头发比从前全白了。</p>
  <p>“阿婆。”她推门叫了一声。</p>
  <p>顾阿婆抬起头，眯着眼看了她好一会儿，才把抹布往围裙上一搭：“是青禾啊。你外婆要是晓得你回来，不晓得要多欢喜。”话说到一半，老人忽然停住，叹了口气，“可惜她等不到这个年了。”</p>
  <p>青禾不知该怎么接，只好低头看桌上的青花醋壶。壶嘴缺了一小块，用铜皮仔细包着，是她小时候打碎的。外婆没舍得扔，说东西和人一样，缺了一角也还是东西。</p>
  <p>面馆墙上的老钟敲了六下。顾阿婆给她下了一碗阳春面，猪油化开，葱花香得人鼻子发酸。青禾问起灯铺的事，老人说，新来的开发商要把整条街改成仿古商业街，以后这里卖咖啡、卖绸伞、卖从义乌运来的小灯笼。“你外婆的手艺，怕是再也见不着喽。”</p>
  <p>青禾把面汤喝尽，起身付钱。顾阿婆不肯收，把她的手推回来：“回去看看你外婆吧。她走的那天还坐在门口扎灯，嘴里念叨着，今年的灯还没扎完呢。”</p>
  <p>沈记灯铺在长街中段，门脸不大，一扇褪了色的朱漆木门，门楣上悬着块黑底金字的旧匾。匾上的金漆剥落了大半，“沈”字还认得清，“记灯铺”三个字却只剩些模糊的笔画。青禾在门前站了很久，才从包里摸出那把生了绿锈的铜钥匙。</p>
  <p>锁芯涩得厉害，她转了两下没转开，身后忽然有人说话：“得往上提一点，再往左拧。这锁认生。”</p>
</section>

<section class="sheet">
  <p>回头一看，是隔壁裁缝铺的陆师傅。他戴着老花镜，脖子上挂着软尺，手里还捏着半截粉笔，像是刚从案板前走出来。青禾小时候最怕他，因为他总板着脸，谁家孩子从他门口跑过，他都要训两句“脚下带风，成何体统”。如今他也老了，背有些驼，声音却还是那样硬邦邦的。</p>
  <p>“陆伯伯。”青禾叫了一声。</p>
  <p>陆师傅“嗯”了一声，接过钥匙，往上轻轻一提，再向左一旋，锁“嗒”地开了。“你外婆走前把这钥匙交给我，说等你回来。我还当你不回来了。”他说着，把钥匙塞回她手里，转身要走，又停下，“铺子里的东西我们都没动。街坊几个轮着来扫灰，怕潮了。”</p>
  <p>门推开的瞬间，一股竹篾和桐油的气味迎面涌来。屋里很暗，青禾摸到墙边的灯绳，拉了一下，一盏白炽灯晃了晃，昏黄的光慢慢铺开。靠墙的架子上码着一摞摞削好的竹篾，长桌上摊着半成品的莲花灯，浆糊碗已经干透，碗底结了一层透明的壳。墙角立着几盏扎好的灯：兔子灯、鲤鱼灯、走马灯，还有一盏她认不得的八角宫灯，绢面上画着山水，笔触细得像发丝。</p>
  <p>她走过去，看见灯座下压着一张裁好的红纸，上面是外婆的字：青禾，灯要亮着。</p>
  <p>五个字，墨色已经淡了，最后那一捺却拖得很长，像舍不得收笔。</p>
  <p>青禾在长桌前坐下，椅子发出吱呀一声。她记得小时候，每到腊月，这间屋子就挤满了来订灯的人。外婆坐在灯下削竹篾，刀锋薄薄的一片，在竹青上一划，篾条便听话地卷起来。她趴在旁边写作业，写累了就看外婆扎灯。外婆说，扎灯没什么巧，不过是把一根根竹篾弯到该弯的地方，再用线绑紧。做人也一样，心里得有一副骨架，弯得下去，也撑得起来。</p>
  <p>那时候通济桥边每年元宵都要办灯会，整条长街的铺子各出一盏灯，挂在桥头的木架上，让过路的人评。外婆的莲花灯得过三回头彩。后来灯会停了，桥也翻修了，外婆却还年年扎灯，扎好了就挂在铺子门口，不卖，只亮着。</p>
  <p>青禾伸手摸了摸那盏八角宫灯的绢面，指尖沾了一点薄灰。灯里的灯泡早就坏了，可她还是把灯举到窗边，借着门外的天光看了看。绢面后头，竹骨一根根立着，匀称、干净，没有一处多余的毛刺。</p>
  <p>她忽然想起顾阿婆的话：今年的灯还没扎完呢。</p>
  <p>窗外又起了风，木门被吹得轻轻响了一下。青禾把红纸折好，放进藤箱最里层，又从架子上抽出一根竹篾，在手里试了试。竹篾还带着干爽的韧性，弯下去，又弹回来，像一个等了很久的答复。</p>
  <p>第二天清早，青禾是被楼下扫地的沙沙声吵醒的。她从小阁楼的窄床上坐起来，推开木窗，看见陆师傅正拿着一把大竹扫帚，把街上的落叶往墙角归拢。对面绸缎庄的卷帘门拉了一半，露出柜台后头空荡荡的货架。更远处的墙上，不知什么时候刷上了一个鲜红的“拆”字，外头还画了个圆圈，像一枚盖错了地方的印章。</p>
  <p>她下楼烧了壶水，把铺子里的长桌擦干净，又把外婆留下的工具一件件摆出来。篾刀、剪子、镊子、浆糊刷、缠线的木轴，每一样都磨得发亮。木轴底下压着一本牛皮纸封面的旧账本，翻开看，里头记着哪一年谁家订了什么灯，收了多少料钱。最后一页只写了半行：腊月十八，莲花灯六盏，还差三盏——</p>
</section>

<section class="sheet">
  <p>字迹到这里断了。</p>
  <p>青禾把账本合上，心里却像被那半行字轻轻钩了一下。她找出外婆用剩的竹篾和绢布，照着架子上那盏莲花灯的样子，试着扎起来。第一片花瓣就扎坏了，竹篾太脆，一弯就裂。她换了一根，又裂。到第三根，她想起外婆从前总是先把竹篾放在水里泡一泡，便端来一盆温水，把篾条浸进去。</p>
  <p>等竹篾泡软的空当，陆师傅端着一碗热豆浆走进来。他站在桌边看她笨手笨脚地绑线，看了半天，才说：“线要从底下走，绕两圈，再从里头穿出来。你外婆扎灯，从不打结，结都在灯肚子里藏着。”</p>
  <p>青禾照着做了一遍，果然稳当了许多。陆师傅又看了一会儿，忽然说：“这条街，过完年就要封了。”</p>
  <p>“我知道。”青禾低着头，把花瓣一片片拢起来。</p>
  <p>“你外婆不走。”陆师傅说，“开发商来谈了三回，她坐在门口扎灯，头也不抬。人家说沈阿婆，给你换间新铺面，临街的，比这儿大两倍。你外婆说，我这灯挂在别处，就不是长街的灯了。”</p>
  <p>青禾手里的动作慢下来。陆师傅把豆浆往她面前推了推，接着说：“后来他们又说，灯会要恢复，到时候请你去扎灯。你外婆问，那桥头的灯架还在不在？人家说桥头要建景观墙，灯架不在了。你外婆就不吭声了。等他们走远了，她才跟我说，长街的灯，是要给过桥的人照路的，不是挂在墙上给人看的。”</p>
  <p>说到这里，陆师傅摘下老花镜，用衣角擦了擦，又戴回去。“你外婆那双手，真是巧。可惜了。”</p>
  <p>青禾没有接话。她把扎好的第一瓣莲花摊在掌心，绢面被温水浸过，颜色像一瓣刚剥好的橘子。门口的石板地上落了一层薄薄的晨光，远处传来通济桥头敲钟的声音，一声一声，不紧不慢。</p>
  <p>她起身走到门口，把“沈记灯铺”的旧匾扶正，又回屋翻出外婆存在抽屉里的红纸和笔墨。砚台里还有半截干墨，她兑了点水，慢慢研开。墨香漫起来的时候，青禾蘸饱了笔，在红纸上写下：长街灯会，沈记灯铺，即日起接灯。</p>
  <p>写完，她把红纸贴在门板上，退后两步看了看。纸很红，字不算好看，却稳稳地立在那里，像真的是一盏灯。</p>
  <p>陆师傅在隔壁门口站了一会儿，冲她点了点头，转身进屋，不一会儿，裁缝铺里传来剪刀裁布的声音。青禾回到长桌前，把剩下的竹篾一根根放进水盆，心里盘算着，账本上还差三盏莲花灯，得赶在腊月二十三之前扎完。</p>
  <p>街上的风照旧吹，只是这间关了许久的铺子，好像先亮起来了。</p>
  <div class="end">（第一章　完）</div>
</section>

</body></html>"""


# ---------------------------------------------------------------------------
# 文档清单与自检
# ---------------------------------------------------------------------------

def build_documents() -> list[dict]:
    ds_meta = {
        "title": "数据结构与算法 第4章 树与二叉树 课程讲义",
        "footer": "《数据结构与算法》课程讲义 · 第 4 章 树与二叉树",
        "html": handout_document(
            "数据结构与算法 第4章 树与二叉树 课程讲义",
            "",
            data_structure_pages(),
            data_structure_cover(),
            compact_pages=(6, 8),
        ),
        "path": SAMPLES_DIR / "sample-handout.pdf",
        "margins": {"top": "15mm", "bottom": "18mm", "left": "19mm", "right": "19mm"},
    }
    os_meta = {
        "title": "操作系统 第3章 进程管理 课程讲义",
        "footer": "《操作系统》课程讲义 · 第 3 章 进程管理",
        "html": handout_document(
            "操作系统 第3章 进程管理 课程讲义",
            "",
            os_pages(),
            os_cover(),
            compact_pages=(9,),
        ),
        "path": FIXTURES_DIR / "handout-os.pdf",
        "margins": {"top": "15mm", "bottom": "18mm", "left": "19mm", "right": "19mm"},
    }
    return [
        ds_meta,
        os_meta,
        {
            "title": "个人简历",
            "footer": "林知远 · 个人简历",
            "html": resume_html(),
            "path": FIXTURES_DIR / "not-handout-resume.pdf",
            "margins": {"top": "13mm", "bottom": "15mm", "left": "15mm", "right": "15mm"},
        },
        {
            "title": "房屋租赁合同",
            "footer": "房屋租赁合同 · 合同编号 HT-2026-0318",
            "html": contract_html(),
            "path": FIXTURES_DIR / "not-handout-contract.pdf",
            "margins": {"top": "15mm", "bottom": "16mm", "left": "20mm", "right": "20mm"},
        },
        {
            "title": "增值税电子普通发票及费用报销单",
            "footer": "增值税电子普通发票及费用报销单 · 2026-11-18",
            "html": invoice_html(),
            "path": FIXTURES_DIR / "not-handout-invoice.pdf",
            "margins": {"top": "11mm", "bottom": "14mm", "left": "13mm", "right": "13mm"},
        },
        {
            "title": "长街灯火 第一章",
            "footer": "长街灯火 · 第一章 归人",
            "html": novel_html(),
            "path": FIXTURES_DIR / "not-handout-novel.pdf",
            "margins": {"top": "16mm", "bottom": "16mm", "left": "20mm", "right": "20mm"},
        },
    ]


EXPECTED = {
    "sample-handout.pdf": {"pages": (13, 16), "min_cjk": 5000, "keys": ["数据结构与算法", "树与二叉树", "哈夫曼编码", "n0 = n2 + 1"]},
    "handout-os.pdf": {"pages": (9, 12), "min_cjk": 3500, "keys": ["操作系统", "进程管理", "生产者-消费者", "死锁"]},
    "not-handout-resume.pdf": {"pages": (2, 2), "min_cjk": 800, "keys": ["林知远", "教育背景", "实习经历", "自我评价"]},
    "not-handout-contract.pdf": {"pages": (4, 4), "min_cjk": 1500, "keys": ["房屋租赁合同", "第一条", "第十条", "违约责任"]},
    "not-handout-invoice.pdf": {"pages": (2, 2), "min_cjk": 300, "keys": ["增值税电子普通发票", "03100230011104872613", "费用报销单", "15900.00"]},
    "not-handout-novel.pdf": {"pages": (3, 3), "min_cjk": 1800, "keys": ["长街灯火", "沈青禾", "通济桥"]},
}


def verify_pdf(path: Path) -> dict:
    doc = pymupdf.open(path)
    pages = []
    total_chars = 0
    total_cjk = 0
    full_text_parts = []
    page_texts = []
    for page in doc:
        text = page.get_text("text")
        flat = re.sub(r"\s+", " ", text).strip()
        cjk = len(CJK_RE.findall(text))
        bad = text.count("\ufffd") + text.count("\u25a1")
        pages.append({"chars": len(flat), "cjk": cjk, "bad": bad, "head": flat[:80]})
        total_chars += len(flat)
        total_cjk += cjk
        full_text_parts.append(text)
        page_texts.append(text)
    doc.close()
    full_text = "\n".join(full_text_parts)
    return {
        "pages": pages,
        "page_texts": page_texts,
        "page_count": len(pages),
        "total_chars": total_chars,
        "total_cjk": total_cjk,
        "size_kb": path.stat().st_size / 1024.0,
        "full_text": full_text,
    }


def main() -> int:
    # Windows 控制台默认可能是 GBK，统一按 UTF-8 输出，避免数学符号（如 U+2212）导致打印报错。
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8", errors="replace")
    SAMPLES_DIR.mkdir(parents=True, exist_ok=True)
    FIXTURES_DIR.mkdir(parents=True, exist_ok=True)
    docs = build_documents()

    with sync_playwright() as p:
        browser = launch_browser(p)
        try:
            for d in docs:
                render_pdf(browser, d["html"], d["path"], d["footer"], d["margins"])
                print(f"[render] {d['path'].relative_to(ROOT)}  ({d['path'].stat().st_size / 1024:.1f} KB)")
        finally:
            browser.close()

    print("\n================ PDF 自检 ================")
    failures: list[str] = []
    for d in docs:
        path: Path = d["path"]
        res = verify_pdf(path)
        exp = EXPECTED[path.name]
        lo, hi = exp["pages"]
        ok = True
        if not (lo <= res["page_count"] <= hi):
            failures.append(f"{path.name}: 页数 {res['page_count']} 不在 [{lo}, {hi}]")
            ok = False
        if res["total_cjk"] < exp["min_cjk"]:
            failures.append(f"{path.name}: 中文字符数 {res['total_cjk']} < {exp['min_cjk']}")
            ok = False
        if any(pg["bad"] for pg in res["pages"]):
            failures.append(f"{path.name}: 检测到替换字符或方框字符")
            ok = False
        if res["size_kb"] >= 1500:
            failures.append(f"{path.name}: 文件大小 {res['size_kb']:.1f} KB 超过 1.5 MB")
            ok = False
        if any(pg["cjk"] == 0 for pg in res["pages"]):
            failures.append(f"{path.name}: 存在未提取到中文的页面")
            ok = False
        n_pages = res["page_count"]
        for idx, text in enumerate(res["page_texts"], 1):
            if not re.search(rf"第\s*{idx}\s*页\s*/\s*共\s*{n_pages}\s*页", text):
                failures.append(f"{path.name}: 第 {idx} 页未找到页脚页码")
                ok = False
        normalized = re.sub(r"\s+", "", res["full_text"])
        for key in exp["keys"]:
            if re.sub(r"\s+", "", key) not in normalized:
                failures.append(f"{path.name}: 缺少关键文本 {key!r}")
                ok = False

        print(f"\n[{ 'OK' if ok else 'FAIL' }] {path}  |  {res['page_count']} 页  |  {res['size_kb']:.1f} KB  |  提取字符 {res['total_chars']}（其中中文 {res['total_cjk']}）")
        for i, pg in enumerate(res["pages"], 1):
            print(f"   p{i:02d}: 字符 {pg['chars']:4d} / 中文 {pg['cjk']:3d} | {pg['head']}")

    if failures:
        print("\n自检失败：")
        for f in failures:
            print("  -", f)
        return 1
    print("\n全部 PDF 自检通过。")
    return 0


if __name__ == "__main__":
    sys.exit(main())
