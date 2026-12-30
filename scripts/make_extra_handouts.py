# -*- coding: utf-8 -*-
"""
生成更多可上传试用的课程讲义 PDF（带真实文字层的矢量文本 PDF）。

用法：
    python scripts/make_extra_handouts.py

复用 make_fixtures.py 的渲染与校验工具（Playwright + 本机 Edge + pymupdf）。
输出到桌面资料夹的「08-试传讲义」子目录，每次运行覆盖同名文件：
    讲义-计算机网络-第3章 数据链路层.pdf      9 页（含封面）
    讲义-高等数学-第2章 导数与微分.pdf        8 页（含封面）
    讲义-Python程序设计-第5章 函数与模块.pdf  8 页（含封面）
    讲义-概率论与数理统计-第4章 随机变量的数字特征.pdf  8 页（含封面）
同时复制到仓库的 public/samples/（sample-network.pdf、sample-calculus.pdf、
sample-python.pdf、sample-probability.pdf），供网站“用示例讲义试试”轮换使用。
"""
from __future__ import annotations

import re
import shutil
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import make_fixtures as mf  # noqa: E402
import pymupdf  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402

OUT_DIR = Path(r"C:\Users\21880\Desktop\知图-项目资料-20261230\08-试传讲义")
REPO_SAMPLES_DIR = Path(__file__).resolve().parents[1] / "public" / "samples"
MARGINS = {"top": "15mm", "bottom": "18mm", "left": "19mm", "right": "19mm"}


# ---------------------------------------------------------------------------
# 主题色（覆盖 HANDOUT_CSS 中对应的默认蓝色，后写规则生效）
# ---------------------------------------------------------------------------

COVER_TIGHTEN = """
.cover { padding-top: 0; }
.cover .block { margin-bottom: 4.2mm; }
.cover .goals { padding: 6pt 12pt 4pt; }
.cover .goals li { font-size: 10.1pt; line-height: 1.6; margin-bottom: 1pt; }
.cover .guide { font-size: 9.9pt; line-height: 1.66; }
.cover .guide p { margin-bottom: 3pt; }
.cover .meta { margin-bottom: 4.6mm; }
.cover .footnote { margin-top: 3mm; }
/* 紧凑正文页再收紧一点段间距与内边距，提高单页容量 */
.sheet.compact h2 { margin-bottom: 6.5pt; }
.sheet.compact h3 { margin: 8pt 0 3pt; }
.sheet.compact p { margin-bottom: 5pt; }
.sheet.compact .def, .sheet.compact .ex, .sheet.compact .note, .sheet.compact .keybox {
  margin: 4.5pt 0 6pt; padding: 4.5pt 8pt 4pt;
}
.sheet.compact ul, .sheet.compact ol { margin: 1pt 0 5pt; }
.sheet.compact li { margin-bottom: 1.8pt; }
.sheet.compact pre { padding: 4.5pt 8pt; margin: 3.5pt 0 6pt; }
.sheet.compact table { margin: 4pt 0 6.5pt; }
.sheet.compact th, .sheet.compact td { padding: 3.2pt 5.5pt; }
"""


def theme_css(dark: str, mid: str, light: str, border: str) -> str:
    return COVER_TIGHTEN + f"""
.runhead {{ border-bottom-color: {mid}; }}
h2 {{ color: {dark}; border-bottom-color: {mid}; }}
h2 .num {{ color: {mid}; }}
h3 {{ color: {dark}; }}
.def {{ background: {light}; border-left-color: {mid}; }}
.def .label {{ color: {dark}; }}
.keybox {{ background: {light}; border-color: {border}; border-left-color: {mid}; }}
.keybox .label {{ color: {dark}; }}
th {{ background: {border}; color: {dark}; }}
th, td {{ border-color: {border}; }}
.formula {{ color: {dark}; }}
.tag {{ background: {mid}; }}
.cover .kicker {{ color: {mid}; }}
.cover h1 {{ color: {dark}; }}
.cover .chapter-title {{ color: {dark}; }}
.cover .rule {{ background: {mid}; }}
.cover .meta {{ border-color: {border}; }}
.cover .block h2 {{ border-bottom-color: {mid}; }}
.cover .goals {{ background: {light}; border-color: {border}; }}
.cover .footnote {{ border-top-color: {border}; }}
"""


# ===========================================================================
# A. 《计算机网络》第 3 章 数据链路层（封面 + 7 页 = 8 页）
# ===========================================================================

def network_cover() -> str:
    return """
<div class="kicker">课 程 讲 义</div>
<h1>计 算 机 网 络</h1>
<div class="chapter-title">第 3 章　数据链路层</div>
<div class="rule"></div>
<div class="meta"><span>适用对象：计算机科学与技术、网络工程专业本科生</span><span>建议学时：6 学时</span><span>编写：计算机网络课程组</span></div>

<div class="block">
  <h2>学习目标</h2>
  <div class="goals">
    <ol>
      <li>理解数据链路层的地位与作用，掌握链路与数据链路的区别。</li>
      <li>掌握封装成帧、透明传输和差错检测三个基本问题，能够计算循环冗余检验的冗余码。</li>
      <li>掌握点对点协议 PPP 的帧格式、透明传输方法与工作状态。</li>
      <li>理解 CSMA/CD 协议的要点，能够计算争用期与最短帧长，了解二进制指数退避算法。</li>
      <li>掌握以太网 MAC 帧格式、MAC 地址与交换机自学习算法，理解冲突域与广播域。</li>
      <li>掌握停止-等待、后退 N 帧和选择重传三种可靠传输协议的特点与窗口限制，能够计算信道利用率。</li>
    </ol>
  </div>
</div>

<div class="block guide">
  <h2>本章导学</h2>
  <p>数据链路层位于物理层之上、网络层之下，研究的是分组怎样从一个结点传送到相邻结点。本章按“点对点信道”和“广播信道”两条线索展开：先讨论数据链路层的三个基本问题，再介绍点对点协议 PPP；随后以以太网为例学习广播信道上争用介质的方法与交换机的工作原理；最后讨论可靠传输与滑动窗口协议。</p>
  <p><b>学习建议：</b>学习本章前应复习物理层的码元、带宽、信道等概念；对 CRC 与最短帧长的计算题，要动手写出模 2 除法的每一步；对交换机自学习过程，建议画出拓扑图并逐帧记录转发表的变化；对三种滑动窗口协议，重点比较发送窗口与接收窗口的大小及重传方式。</p>
</div>

<div class="block">
  <h2>重点与难点</h2>
  <p style="margin-bottom:0;"><b>重点：</b>封装成帧与透明传输的方法、CRC 冗余码的计算、PPP 帧格式与零比特填充、CSMA/CD 的四个要点与争用期、以太网 V2 帧格式、交换机自学习算法、停止-等待与后退 N 帧协议的信道利用率。<br>
  <b>难点：</b>CSMA/CD 中“争用期决定最短帧长”的理解、二进制指数退避算法、后退 N 帧与选择重传协议窗口大小的推导与对比。</p>
</div>
<div class="footnote">本讲义配套《计算机网络》课程第 3 章课堂教学使用，建议结合教材与 Packet Tracer 实验同步学习。</div>
"""


def network_pages() -> list[str]:
    p: list[str] = []

    # ---- 第 2 页：3.1 基本概念、封装成帧、透明传输 ----
    p.append(r'''
<h2><span class="num">3.1</span>数据链路层的基本概念</h2>
<h3>3.1.1 数据链路层所处的地位</h3>
<p>数据链路层属于计算机网络体系结构的第二层，向上为网络层提供“相邻结点之间的数据传输”服务。网络层分组从源主机到目的主机要经过若干段链路，每一段都依靠数据链路层的帧传输来完成。数据链路层使用的信道主要有两类：<b>点对点信道</b>（一对主机之间的通信）和<b>广播信道</b>（一对多，多个主机共享同一传输介质）。</p>
<h3>3.1.2 链路与数据链路</h3>
<div class="def"><span class="label">定义 3.1（链路与数据链路）</span>　<b>链路（Link）</b>是指从一个结点到相邻结点的一段物理线路，中间没有任何其他的交换结点。在链路的基础上加上实现通信协议所需的硬件（如网络适配器）和软件，就构成<b>数据链路（Data Link）</b>。</div>
<p>数据链路层的主要功能可以概括为五个方面：向网络层提供帧传输服务；封装成帧并实现透明传输；进行差错检测；必要时实现流量控制与可靠传输；对广播信道进行介质访问控制。</p>
<h3>3.1.3 三个基本问题之一：封装成帧</h3>
<p><b>封装成帧</b>就是在一段数据的前后分别添加首部和尾部，构成一个完整的帧。首部和尾部的一个重要作用是进行<b>帧定界</b>——接收端从收到的比特流中识别出一个帧的开始与结束。为了提高传输效率，帧的数据部分长度通常有一个上限，称为<b>最大传送单元（MTU）</b>。</p>
<p>常用的帧定界方法是使用控制字符：在帧的首部前添加 SOH（Start of Header，编码为 0x01），在帧的尾部后添加 EOT（End of Transmission，编码为 0x04）。接收端每收到 SOH 就认为一个新帧开始，收到 EOT 就认为当前帧结束。为了避免帧尚未发送完毕就出现 EOT 导致帧被提前截断，还必须处理透明传输问题。</p>
<h3>3.1.4 三个基本问题之二：透明传输</h3>
<p>“透明”是指某一个实际存在的事物看起来却好像不存在一样。<b>透明传输</b>要求数据链路层不限制数据部分出现任何比特组合：无论数据部分出现什么样的字节序列，都能按原样通过数据链路层，不会与帧定界符发生冲突。如果数据本身恰好出现了与 SOH、EOT 相同的编码，就必须采取转义措施，使接收端不把它当作帧定界符。</p>
''')

    # ---- 第 3 页：透明传输（续）、差错检测与 CRC ----
    p.append(r'''
<h2><span class="num">3.1</span>透明传输与差错检测</h2>
<h3>3.1.4 透明传输（续）：字符填充</h3>
<p>当数据部分出现 SOH 或 EOT 等控制字符时，发送端在它们前面插入一个<b>转义字符 ESC</b>（编码 0x1B），接收端再把转义字符连同其后的字符一起处理：先删除插入的 ESC，再把后面的字符作为数据处理。若数据中原本就出现 ESC，同样在其前面插入一个 ESC，接收端连续收到两个 ESC 时删除前一个。这种方法称为<b>字符填充</b>（字节填充）。</p>
<h3>3.1.5 三个基本问题之三：差错检测</h3>
<p>数据在传输过程中可能因为噪声干扰而发生<b>比特差错</b>：1 变成 0 或 0 变成 1。一段时间内传输错误的比特占所传比特总数的比率称为<b>误码率（BER）</b>。数据链路层广泛采用<b>循环冗余检验（CRC）</b>来检测比特差错。</p>
<p><b>CRC 的基本做法：</b>把数据（长度为 k 位）划分为若干组，每组后面添加 n 位<b>冗余码</b>（又称帧检验序列 FCS），构成一个长度为 k + n 位的帧。冗余码由下面的模 2 运算得到：先把待发送数据左移 n 位（相当于乘以 2<sup>n</sup>），再除以一个收发双方事先约定好的 n + 1 位除数 G，所得余数（n 位）即为冗余码。</p>
<div class="def"><span class="label">注意</span>　模 2 运算在加法和减法中都不进位、不借位，实际就是按位异或（XOR）；当被除数位数不够时在商中补 0，直到余数的位数小于除数。若余数不足 n 位，应在高位补 0 凑足 n 位。</div>
<div class="ex"><span class="label">例 3.1</span>　要发送的数据 M = 101001（k = 6），生成多项式为 G(x) = x<sup>3</sup> + x<sup>2</sup> + 1，对应的除数 G = 1101（n = 3）。求冗余码和实际发送的帧。</div>
<p><b>解：</b>被除数为 2<sup>n</sup>M = 101001000。按模 2 除法计算：</p>
<pre>
       1 1 0 1 0 1   ← 商（仅作参考）
   ┌────────────────
1101│1 0 1 0 0 1 0 0 0
       1 1 0 1
       ───────
           1 1 1 0
           1 1 0 1
           ───────
               0 1 1 1 0
                   1 1 0 1
                   ───────
                       0 1 1 0 0
                           1 1 0 1
                           ───────
                               0 0 1   ← 余数
</pre>
<p>余数为 001，即冗余码 FCS = 001，实际发送的帧为 <b>101001 001</b>。</p>
''')

    # ---- 第 4 页：3.1.6 帧检验过程与 3.2 PPP 特点 ----
    p.append(r'''
<h2><span class="num">3.1</span>帧检验过程与 CRC 的特点</h2>
<p>接收端把收到的帧除以同一个生成多项式 G，进行模 2 除法，若余数为 0 则认为该帧没有比特差错，予以接受；若余数不为 0 则判定有差错，直接丢弃。CRC 检验只能做到“凡是接收端数据链路层接受的帧均无比特差错”，但并不能发现帧丢失、帧重复或帧失序等问题，因此仅靠 CRC 还不能提供可靠传输。</p>
<div class="note"><span class="label">说明</span>　仅用循环冗余检验实现差错检测时，数据链路层只负责“检错”，不负责“纠错”；出现差错的帧一律丢弃，由高层协议决定是否重传。生成多项式 G(x) 的选取十分关键：位数越多检错能力通常越强，计算机中 G(x) 常由国际标准规定。</div>
<h2><span class="num">3.2</span>点对点协议 PPP</h2>
<h3>3.2.1 PPP 的特点</h3>
<p>点对点协议（Point-to-Point Protocol，PPP）是目前使用最广泛的数据链路层协议，用户计算机与 ISP 进行通信时通常使用 PPP。其主要特点包括：</p>
<ul>
<li><b>简单：</b>这是 PPP 的首要要求，接收端每收到一个帧就进行 CRC 检验，正确就收下，错误就丢弃，不提供可靠传输，不进行纠错，不使用序号。</li>
<li><b>封装成帧：</b>帧的首部和尾部各有一个标志字段 F（0x7E）作为帧定界符。</li>
<li><b>透明性：</b>数据中出现的标志字段或转义字符通过字节填充处理，也可采用零比特填充实现透明传输。</li>
<li><b>支持多种网络层协议：</b>同一个链路上可以同时运行 IP、IPX 等协议，由帧中的协议字段加以区分。</li>
<li><b>支持多种类型链路以及差错检测、连接状态检测：</b>利用 FCS 字段进行 CRC 检验；链路空闲时定期发送 LCP 链路探测帧。</li>
<li><b>最大传送单元：</b>PPP 帧的数据部分最大长度为 1500 字节，即默认 MTU 为 1500 字节。</li>
<li><b>双向同时通信。</b></li>
</ul>
''')

    # ---- 第 5 页：3.2 PPP 帧格式与工作状态 ----
    p.append(r'''
<h2><span class="num">3.2</span>PPP 帧格式与工作状态</h2>
<h3>3.2.2 PPP 帧的格式</h3>
<table class="center">
<tr><th>F</th><th>A</th><th>C</th><th>协议</th><th>信息</th><th>FCS</th><th>F</th></tr>
<tr><td>1 字节<br>0x7E</td><td>1 字节<br>0xFF</td><td>1 字节<br>0x03</td><td>2 字节</td><td>不超过<br>1500 字节</td><td>2 字节</td><td>1 字节<br>0x7E</td></tr>
</table>
<p>各字段含义如下：<b>标志字段 F</b> 为 0x7E，表示一帧的开始或结束；<b>地址字段 A</b> 固定为 0xFF，<b>控制字段 C</b> 固定为 0x03；<b>协议字段</b> 为 2 字节，指明信息字段的内容属于哪一种协议，例如 0x0021 表示 IP 数据报，0xC021 表示链路控制协议 LCP，0x8021 表示网络控制协议 NCP；<b>FCS</b> 为 2 字节的 CRC 检验序列；首部共 5 字节，尾部共 3 字节。若信息字段不足 1500 字节，帧的总长度随之减少。</p>
<h3>3.2.3 PPP 的透明传输</h3>
<p><b>字节填充：</b>PPP 是面向字节的，当信息字段中出现 0x7E 时，把它变换成 2 字节序列（0x7D，0x5E）；出现 0x7D 时，变换成（0x7D，0x5D）；出现 ASCII 控制字符（小于 0x20 的字符）时，在该字符前插入 0x7D，并将该字符的编码加上 0x20。接收端收到 0x7D 时把其后的字节异或 0x20 并删除 0x7D，即还原出原数据。</p>
<p><b>零比特填充：</b>当 PPP 用在同步链路（面向比特）时，发送端每发现 5 个连续的 1，就在其后立即插入一个 0；接收端每收到 5 个连续的 1，就把其后的一个 0 删除。这样数据中永远不会出现与标志字段 01111110 相同的 8 位比特组合，从而实现透明传输。</p>
<h3>3.2.4 PPP 的工作状态</h3>
<p>PPP 链路的建立和释放经历以下阶段：<b>链路静止</b>（物理层未连接）→ <b>链路建立</b>（LCP 协商，建立数据链路层连接）→ <b>鉴别</b>（可选，使用口令鉴别协议 PAP 或挑战握手协议 CHAP）→ <b>网络层协议</b>（NCP 协商，为网络层配置 IP 地址等参数）→ <b>链路打开</b>（两端进行数据通信）→ <b>链路终止</b>（释放连接后回到链路静止）。</p>
''')

    # ---- 第 5 页：3.3 广播信道与 CSMA/CD ----
    p.append(r'''
<h2><span class="num">3.3</span>广播信道与 CSMA/CD 协议</h2>
<h3>3.3.1 介质访问控制的分类</h3>
<p>广播信道上多个主机共享传输介质，任一主机发送的数据都会被其他主机收到，因此必须进行介质访问控制。常用方法分为三类：<b>信道划分</b>（频分、时分、波分复用及码分多址 CDMA）把信道资源静态划分给各用户；<b>随机接入</b>（ALOHA、CSMA、CSMA/CD、CSMA/CA）允许用户随机发送，碰撞后采取退避；<b>受控接入</b>（轮询、令牌传递）由控制机制统一分配发送权。</p>
<h3>3.3.2 CSMA/CD 协议的要点</h3>
<p>早期的以太网使用总线拓扑和 CSMA/CD（载波监听多点接入／碰撞检测）协议，其四个要点是：</p>
<ul>
<li><b>先听后发：</b>发送前先监听信道，若信道空闲则立即发送；若信道忙则继续监听，一旦变为空闲就迅速发送。</li>
<li><b>边听边发：</b>在发送过程中继续监听信道，判断是否出现了碰撞。</li>
<li><b>冲突停发：</b>一旦检测到碰撞，立即停止发送，并发送人为干扰信号告知总线上其他站。</li>
<li><b>随机重发：</b>停止发送后等待一段随机时间，再重新尝试发送，采用二进制指数退避算法确定等待时间。</li>
</ul>
<h3>3.3.3 争用期与最短帧长</h3>
<p>因为信号在信道上传播需要时间，最先发出信号的主机在感觉到碰撞之前可能已经发送了若干数据。以太网规定端到端往返时延 2τ 为<b>争用期</b>：主机在发送完一帧之前若一直未检测到碰撞，就可以肯定之后也不会再发生碰撞。以太网把 10 Mb/s 下的争用期规定为 51.2 μs。</p>
<div class="def"><span class="label">结论（最短帧长）</span>　以太网规定最短有效帧长为 <span class="formula">64 字节（512 bit）</span>。凡长度小于 64 字节的帧都是由于碰撞而异常中止的无效帧，接收端收到后直接丢弃。在 10 Mb/s 以太网中：512 bit ÷ 10 Mb/s = 51.2 μs，正好等于争用期。</div>
<div class="ex"><span class="label">例 3.2</span>　某 10 Mb/s 以太网的争用期取 51.2 μs。若信号在电缆中的传播速率为 2×10<sup>5</sup> km/s，求该以太网允许的最大端到端距离。</div>
<p><b>解：</b>争用期等于端到端往返时延 2τ，因此单程传播时延 τ = 51.2 μs ÷ 2 = 25.6 μs。最大端到端距离 D = v × τ = 2×10<sup>5</sup> km/s × 25.6×10<sup>−6</sup> s = <b>5.12 km</b>（实际标准还要考虑转发器时延，取 2500 m）。</p>
<h3>3.3.4 二进制指数退避算法</h3>
<p>发生碰撞后，站点按以下规则确定重传时机：令基本退避时间为争用期 2τ（51.2 μs）；第 i 次重传时，从整数集合 {0, 1, …, 2<sup>k</sup> − 1} 中随机取出一个数 r，其中 k = min(i, 10)，退避时间为 r 倍基本退避时间；若重传 16 次仍不成功，则丢弃该帧并向高层报告。随着重传次数增加，退避时间范围按指数扩大，再次碰撞的概率随之降低。</p>
''')

    # ---- 第 6 页：3.4 以太网与交换机 ----
    p.append(r'''
<h2><span class="num">3.4</span>以太网与数据链路层交换机</h2>
<h3>3.4.1 MAC 地址</h3>
<p>在局域网中，硬件地址又称为物理地址或 <b>MAC 地址</b>，长度为 48 位（6 字节），一般用 12 个十六进制数表示，如 00-1A-2B-3C-4D-5E。前 3 个字节由 IEEE 的注册管理机构 RA 分配给厂家（组织唯一标识符 OUI），后 3 个字节由厂家自行编址。全 1 地址 FF-FF-FF-FF-FF-FF 为广播地址。MAC 地址有时也称链路层地址，它只用于数据链路层寻址，不能用来定位主机的地理位置。</p>
<h3>3.4.2 以太网 V2 的 MAC 帧格式</h3>
<table class="center">
<tr><th>目的地址</th><th>源地址</th><th>类型</th><th>数据</th><th>FCS</th></tr>
<tr><td>6 字节</td><td>6 字节</td><td>2 字节</td><td>46～1500 字节</td><td>4 字节</td></tr>
</table>
<p>类型字段指明数据部分所使用的协议，例如 0x0800 表示 IP 数据报，0x0806 表示 ARP 分组。以太网规定数据字段的最小长度为 46 字节：当数据不足 46 字节时应在后面填充至 46 字节；加上目的地址、源地址、类型和 FCS 共 18 字节，帧的最小长度为 64 字节，最大长度为 1518 字节。数据字段的最大长度 1500 字节就是以太网的 MTU。</p>
<h3>3.4.3 交换机的自学习算法</h3>
<p>以太网交换机工作在数据链路层，它根据帧的目的 MAC 地址转发帧，并能够自动学习各主机所在的端口。自学习过程如下：交换机收到一帧后，先把帧的<b>源 MAC 地址</b>与<b>进入端口</b>的对应关系写入转发表（记录时间戳），然后查找<b>目的 MAC 地址</b>：若表中存在对应项，就从该项指明的端口转发出去（若与进入端口相同则丢弃该帧，称为过滤）；若表中没有对应项，就向除进入端口以外的所有端口广播（泛洪）。转发表中的每一项都有老化时间（以太网交换机通常为 300 s），超时后自动删除。</p>
<div class="ex"><span class="label">例 3.3</span>　交换机初始转发表为空，连接主机 A、B、C、D 的端口依次为 1、2、3、4。依次发生：① A 向 B 发送帧；② B 向 A 回复帧；③ C 向 D 发送帧。写出每次操作后转发表的变化及转发方式。</div>
<table>
<tr><th style="width:10%">步骤</th><th style="width:34%">学习到的表项</th><th>转发方式</th></tr>
<tr><td>① A→B</td><td>A → 端口 1</td><td>目的 B 未知，向端口 2、3、4 泛洪</td></tr>
<tr><td>② B→A</td><td>B → 端口 2</td><td>目的 A 已知，只从端口 1 转发</td></tr>
<tr><td>③ C→D</td><td>C → 端口 3</td><td>目的 D 未知，向端口 1、2、4 泛洪</td></tr>
</table>
<h3>3.4.4 冲突域与广播域</h3>
<p>集线器工作在物理层，把收到的信号向所有端口转发，所有端口同属一个冲突域，使用 CSMA/CD 竞争信道；以太网交换机工作在数据链路层，每个端口独占一个冲突域，全双工工作时不再需要使用 CSMA/CD。交换机能够隔离冲突域，但不能隔离广播域；要把一个较大的广播域划分为多个较小的广播域，需要使用虚拟局域网 VLAN（IEEE 802.1Q 标准在以太网帧中插入 4 字节 VLAN 标签）。</p>
''')

    # ---- 第 7 页：3.5 可靠传输与滑动窗口 ----
    p.append(r'''
<h2><span class="num">3.5</span>可靠传输与滑动窗口协议</h2>
<h3>3.5.1 停止-等待协议</h3>
<p>停止-等待协议是最简单的可靠传输协议：发送端每发送一帧就停下来等待确认，收到确认后再发送下一帧；接收端收到帧后返回确认，收到差错帧则丢弃并重传。其信道利用率 U 定义为有效发送时间占整个周期的比例：</p>
<p style="text-align:center;"><span class="formula">U = T<sub>D</sub> / (T<sub>D</sub> + RTT + T<sub>A</sub>)</span></p>
<p>其中 T<sub>D</sub> 为发送一帧的时间，RTT 为往返时延，T<sub>A</sub> 为发送确认帧的时间。当往返时延远大于发送时间时，停止-等待协议的信道利用率极低。</p>
<h3>3.5.2 后退 N 帧协议（GBN）</h3>
<p>后退 N 帧协议允许发送端在未收到确认的情况下连续发送多个帧：发送窗口 W<sub>T</sub> &gt; 1，接收窗口 W<sub>R</sub> = 1。接收端只按序号顺序接收帧，并对最后一个按序到达的帧发出**累计确认**；发送端超时后要重传从该帧起所有已发送但未确认的帧。若帧序号用 n 位表示，发送窗口必须满足 <span class="formula">1 &lt; W<sub>T</sub> ≤ 2<sup>n</sup> − 1</span>，否则接收端无法区分新帧与重传帧。连续发送时信道利用率为：</p>
<p style="text-align:center;"><span class="formula">U = W<sub>T</sub> × T<sub>D</sub> / (T<sub>D</sub> + RTT + T<sub>A</sub>)</span>（且 U ≤ 1）</p>
<h3>3.5.3 选择重传协议（SR）</h3>
<p>选择重传协议同样采用连续发送，但接收窗口 W<sub>R</sub> &gt; 1：接收端可以接收落在窗口内的失序帧并暂存，只对出错的那一帧要求重传，发送端也只需要重传出错的帧。为避免新旧帧序号混淆，窗口大小须满足 <span class="formula">W<sub>T</sub> + W<sub>R</sub> ≤ 2<sup>n</sup></span>，通常取 W<sub>T</sub> = W<sub>R</sub> = 2<sup>n−1</sup>。</p>
<h3>3.5.4 三种协议的比较</h3>
<table>
<tr><th style="width:14%">协议</th><th style="width:13%">发送窗口</th><th style="width:12%">接收窗口</th><th style="width:20%">确认方式</th><th>重传方式</th></tr>
<tr><td>停止-等待</td><td>1</td><td>1</td><td>逐帧确认</td><td>超时重传出错帧</td></tr>
<tr><td>后退 N 帧</td><td>1 &lt; W<sub>T</sub> ≤ 2<sup>n</sup>−1</td><td>1</td><td>累计确认</td><td>回退重传该帧及之后所有帧</td></tr>
<tr><td>选择重传</td><td>W<sub>T</sub> = 2<sup>n−1</sup></td><td>W<sub>R</sub> = 2<sup>n−1</sup></td><td>逐帧确认</td><td>只重传出错的帧</td></tr>
</table>
<div class="ex"><span class="label">例 3.4</span>　主机甲向主机乙发送数据，数据率 1 Mb/s，帧长 1000 bit，单程传播时延 10 ms，确认帧发送时间忽略不计，帧序号用 3 位表示。分别求停止-等待协议和后退 N 帧协议下的信道利用率。</div>
<p><b>解：</b>T<sub>D</sub> = 1000 bit ÷ 1 Mb/s = 1 ms，RTT = 2 × 10 ms = 20 ms。停止-等待协议：U = 1 ms ÷ (1 + 20) ms = 1/21 ≈ <b>4.76%</b>。后退 N 帧协议：n = 3 时 W<sub>T</sub> 最大为 2<sup>3</sup> − 1 = 7，U = 7 ms ÷ 21 ms = 1/3 ≈ <b>33.3%</b>。可见连续发送协议能显著提高信道利用率。</p>
''')

    # ---- 第 8 页：本章小结与习题 ----
    p.append(r'''
<h2><span class="num">3.6</span>本章小结与课后习题</h2>
<h3>本章小结</h3>
<ul>
<li>数据链路层解决相邻结点之间的数据传输问题，其三个基本问题是封装成帧、透明传输和差错检测。</li>
<li>封装成帧用 SOH、EOT 或标志字段 0x7E 实现帧定界；透明传输通过字符填充或零比特填充实现。</li>
<li>CRC 用模 2 除法求冗余码 FCS，接收端余数为 0 即认为无比特差错；CRC 只检错、不纠错。</li>
<li>PPP 面向点对点链路，简单、无序号、不提供可靠传输，帧首部 5 字节、尾部 3 字节，MTU 默认 1500 字节。</li>
<li>CSMA/CD 的要点是先听后发、边听边发、冲突停发、随机重发；争用期 2τ 决定最短帧长为 64 字节，10 Mb/s 以太网争用期为 51.2 μs。</li>
<li>以太网交换机通过自学习建立“MAC 地址—端口”转发表；交换机隔离冲突域，VLAN 用于划分广播域。</li>
<li>停止-等待、后退 N 帧、选择重传分别通过增大发送窗口或接收窗口来提高信道利用率，窗口大小受序号的位数约束。</li>
</ul>
<h3>课后习题</h3>
<ol>
<li>数据链路层的三个基本问题是什么？各用什么方法解决？</li>
<li>要发送的数据为 1101011011，生成多项式 G(x) = x<sup>4</sup> + x + 1，求冗余码及发送的帧。</li>
<li>10 Mb/s 以太网的争用期为 51.2 μs，其最短有效帧长是多少字节？</li>
<li>某以太网链路长 1 km，信号传播速度为 2×10<sup>5</sup> km/s，数据率为 10 Mb/s，求争用期和最短帧长。</li>
<li>帧序号用 4 位表示时，后退 N 帧协议和选择重传协议的发送窗口最大各为多少？</li>
<li>某 100 Mb/s 以太网的数据字段最小仍需填充到 46 字节吗？为什么？</li>
</ol>
<h3>参考答案</h3>
<table>
<tr><th style="width:8%">题号</th><th>答案要点</th></tr>
<tr><td>1</td><td>封装成帧（添加首部和尾部、帧定界符）；透明传输（字符填充／零比特填充）；差错检测（CRC 循环冗余检验）。</td></tr>
<tr><td>2</td><td>G = 10011，n = 4，被除数 11010110110000 模 2 除以 10011，余数为 1110，发送的帧为 1101011011 1110。</td></tr>
<tr><td>3</td><td>10 Mb/s × 51.2 μs = 512 bit = 64 字节。</td></tr>
<tr><td>4</td><td>τ = 1 km ÷ (2×10<sup>5</sup> km/s) = 5 μs，争用期 2τ = 10 μs；最短帧长 = 10 Mb/s × 10 μs = 100 bit（12.5 字节）；实际需补足到以太网规定的 64 字节。</td></tr>
<tr><td>5</td><td>后退 N 帧：2<sup>4</sup> − 1 = 15；选择重传：W<sub>T</sub> + W<sub>R</sub> ≤ 2<sup>4</sup> = 16，通常取 W<sub>T</sub> = W<sub>R</sub> = 8。</td></tr>
<tr><td>6</td><td>需要。100 Mb/s 以太网的争用期缩短为 5.12 μs，最短帧长仍为 64 字节，最短帧长与数据率无关，取决于争用期与帧长的对应关系。</td></tr>
</table>
''')

    return p


# ===========================================================================
# B. 《高等数学》第 2 章 导数与微分（封面 + 7 页 = 8 页）
# ===========================================================================

def calculus_cover() -> str:
    return """
<div class="kicker">课 程 讲 义</div>
<h1>高 等 数 学</h1>
<div class="chapter-title">第 2 章　导数与微分</div>
<div class="rule"></div>
<div class="meta"><span>适用对象：理工科各专业本科生</span><span>建议学时：8 学时</span><span>编写：高等数学课程组</span></div>

<div class="block">
  <h2>学习目标</h2>
  <div class="goals">
    <ol>
      <li>理解导数的概念及其几何意义，会用导数定义求简单函数的导数，掌握可导与连续的关系。</li>
      <li>熟练掌握导数的四则运算法则、复合函数求导法则和基本求导公式。</li>
      <li>掌握隐函数求导法、参数方程求导法、对数求导法以及高阶导数的计算。</li>
      <li>理解微分的概念及其与可导的关系，会用微分进行近似计算。</li>
      <li>掌握罗尔定理、拉格朗日中值定理和柯西中值定理的条件与结论，并能用于证明简单的不等式和方程根的问题。</li>
    </ol>
  </div>
</div>

<div class="block guide">
  <h2>本章导学</h2>
  <p>导数与微分是一元函数微分学的核心内容。本章从变速直线运动的速度和曲线切线的斜率两个实际问题出发，抽象出导数的概念，然后建立一套系统的求导法则，最后介绍微分中值定理，为导数在研究函数性态中的应用（单调性、极值、凹凸性等）打下基础。</p>
  <p><b>学习建议：</b>学习本章前应复习极限的运算法则与两个重要极限；对基本求导公式要熟记到“见式即答”的程度，并通过足够的练习巩固复合函数求导的链式法则；中值定理的证明题要善于构造辅助函数，遇到“证明不等式”时常考虑对差函数或比函数应用拉格朗日中值定理。</p>
</div>

<div class="block">
  <h2>重点与难点</h2>
  <p style="margin-bottom:0;"><b>重点：</b>导数的定义与几何意义、基本求导公式、复合函数求导法则、隐函数与参数方程求导、高阶导数、微分的计算、三大微分中值定理的条件与结论。<br>
  <b>难点：</b>用定义求分段函数在分段点处的导数、复合函数求导中“由外向内、逐层求导”的准确运用、隐函数二阶导数的计算、拉格朗日中值定理证明不等式时辅助函数的构造。</p>
</div>
<div class="footnote">本讲义配套《高等数学（上册）》课程第 2 章课堂教学使用，建议每节学完后完成课后练习并在习题课上核对。</div>
"""


def calculus_pages() -> list[str]:
    p: list[str] = []

    # ---- 第 2 页：2.1 导数概念 ----
    p.append(r'''
<h2><span class="num">2.1</span>导数的概念</h2>
<h3>2.1.1 引例</h3>
<p><b>引例 1（变速直线运动的瞬时速度）：</b>物体做变速直线运动，位移 s 与时间 t 满足 s = s(t)。求 t<sub>0</sub> 时刻的瞬时速度。先考察从 t<sub>0</sub> 到 t<sub>0</sub> + Δt 这段时间内的平均速度 v̄ = [s(t<sub>0</sub> + Δt) − s(t<sub>0</sub>)] / Δt；当 Δt 无限趋近于 0 时，平均速度的极限就是瞬时速度：v(t<sub>0</sub>) = lim<sub>Δt→0</sub> [s(t<sub>0</sub> + Δt) − s(t<sub>0</sub>)] / Δt。</p>
<p><b>引例 2（平面曲线的切线斜率）：</b>曲线 y = f(x) 上点 M(x<sub>0</sub>, y<sub>0</sub>) 与点 N(x<sub>0</sub> + Δx, y<sub>0</sub> + Δy) 的割线斜率为 k<sub>MN</sub> = Δy / Δx。当点 N 沿曲线无限趋近于点 M（即 Δx → 0）时，割线的极限位置就是曲线在点 M 处的切线，切线斜率为 k = lim<sub>Δx→0</sub> [f(x<sub>0</sub> + Δx) − f(x<sub>0</sub>)] / Δx。</p>
<h3>2.1.2 导数的定义</h3>
<div class="def"><span class="label">定义 2.1（导数）</span>　设函数 y = f(x) 在点 x<sub>0</sub> 的某邻域内有定义。若极限 <span class="formula">lim<sub>Δx→0</sub> [f(x<sub>0</sub> + Δx) − f(x<sub>0</sub>)] / Δx</span> 存在，则称函数 f(x) 在点 x<sub>0</sub> 处<b>可导</b>，该极限值称为 f(x) 在点 x<sub>0</sub> 处的<b>导数</b>，记作 f′(x<sub>0</sub>)、y′|<sub>x=x<sub>0</sub></sub> 或 dy/dx|<sub>x=x<sub>0</sub></sub>，即 f′(x<sub>0</sub>) = lim<sub>x→x<sub>0</sub></sub> [f(x) − f(x<sub>0</sub>)] / (x − x<sub>0</sub>)。</div>
<p>如果函数 f(x) 在区间 (a, b) 内的每一点处都可导，就称 f(x) 在 (a, b) 内可导，此时每个 x ∈ (a, b) 对应一个导数值 f′(x)，于是 f′(x) 也是 x 的函数，称为 f(x) 的<b>导函数</b>，习惯上也简称为导数。</p>
<h3>2.1.3 单侧导数与可导的条件</h3>
<p>若左极限 lim<sub>Δx→0<sup>−</sup></sub> [f(x<sub>0</sub> + Δx) − f(x<sub>0</sub>)] / Δx 存在，称为 f(x) 在 x<sub>0</sub> 处的<b>左导数</b> f′<sub>−</sub>(x<sub>0</sub>)；右极限存在则称为<b>右导数</b> f′<sub>+</sub>(x<sub>0</sub>)。函数在点 x<sub>0</sub> 处可导的充分必要条件是：左导数和右导数都存在且相等，即 f′<sub>−</sub>(x<sub>0</sub>) = f′<sub>+</sub>(x<sub>0</sub>)。</p>
<h3>2.1.4 几何意义与可导与连续的关系</h3>
<p>函数 y = f(x) 在点 x<sub>0</sub> 处的导数 f′(x<sub>0</sub>) 就是曲线 y = f(x) 在点 (x<sub>0</sub>, f(x<sub>0</sub>)) 处的切线斜率。切线方程为 y − f(x<sub>0</sub>) = f′(x<sub>0</sub>)(x − x<sub>0</sub>)；当 f′(x<sub>0</sub>) ≠ 0 时，法线方程为 y − f(x<sub>0</sub>) = −[1/f′(x<sub>0</sub>)](x − x<sub>0</sub>)。</p>
<div class="keybox"><span class="label">定理 2.1</span>　若函数 f(x) 在点 x<sub>0</sub> 处可导，则 f(x) 在点 x<sub>0</sub> 处必连续；反之，连续的函数不一定可导（例如 y = |x| 在 x = 0 处连续但不可导）。</div>
''')

    # ---- 第 3 页：2.2 求导法则与基本公式 ----
    p.append(r'''
<h2><span class="num">2.2</span>求导法则与基本求导公式</h2>
<h3>2.2.1 导数的四则运算法则</h3>
<p>设 u = u(x)，v = v(x) 均可导，则：(u ± v)′ = u′ ± v′；(uv)′ = u′v + uv′；(Cu)′ = Cu′（C 为常数）；当 v ≠ 0 时，(u/v)′ = (u′v − uv′) / v²。</p>
<h3>2.2.2 反函数与复合函数的求导法则</h3>
<p><b>反函数求导法则：</b>若 x = f(y) 在区间内单调、可导且 f′(y) ≠ 0，则其反函数 y = f<sup>−1</sup>(x) 也可导，且 [f<sup>−1</sup>(x)]′ = 1 / f′(y)。</p>
<p><b>复合函数求导法则（链式法则）：</b>若 y = f(u) 在点 u 处可导，u = φ(x) 在点 x 处可导，则复合函数 y = f[φ(x)] 在点 x 处可导，且 dy/dx = (dy/du)·(du/dx) = f′(u)·φ′(x)。复合函数求导的关键是分清中间变量，由外向内逐层求导，再把中间变量回代为自变量的函数。</p>
<h3>2.2.3 基本求导公式</h3>
<table>
<tr><th style="width:50%">函数</th><th>导数</th></tr>
<tr><td>(C)′（C 为常数）</td><td>0</td></tr>
<tr><td>(x<sup>μ</sup>)′</td><td>μ x<sup>μ−1</sup></td></tr>
<tr><td>(sin x)′；(cos x)′</td><td>cos x；−sin x</td></tr>
<tr><td>(tan x)′；(cot x)′</td><td>sec²x；−csc²x</td></tr>
<tr><td>(sec x)′；(csc x)′</td><td>sec x·tan x；−csc x·cot x</td></tr>
<tr><td>(a<sup>x</sup>)′；(e<sup>x</sup>)′</td><td>a<sup>x</sup> ln a；e<sup>x</sup></td></tr>
<tr><td>(log<sub>a</sub>x)′；(ln x)′</td><td>1/(x ln a)；1/x</td></tr>
<tr><td>(arcsin x)′；(arccos x)′</td><td>1/√(1−x²)；−1/√(1−x²)</td></tr>
<tr><td>(arctan x)′；(arccot x)′</td><td>1/(1+x²)；−1/(1+x²)</td></tr>
</table>
<div class="ex"><span class="label">例 2.1</span>　求下列函数的导数：<br>（1）y = x³ + 2sin x − ln x；（2）y = x / (1 + x²)；（3）y = ln(1 + x²)；（4）y = e<sup>sin x</sup>；（5）y = (2x + 1)<sup>5</sup>。</div>
<p><b>解：</b>（1）y′ = 3x² + 2cos x − 1/x。<br>（2）由商的求导法则，y′ = [(1 + x²) − x·2x] / (1 + x²)² = (1 − x²) / (1 + x²)²。<br>（3）令 u = 1 + x²，则 y′ = (1/u)·u′ = 2x / (1 + x²)。<br>（4）y′ = e<sup>sin x</sup>·(sin x)′ = e<sup>sin x</sup> cos x。<br>（5）y′ = 5(2x + 1)<sup>4</sup>·(2x + 1)′ = 10(2x + 1)<sup>4</sup>。</p>
''')

    # ---- 第 4 页：隐函数、参数方程、对数求导 ----
    p.append(r'''
<h2><span class="num">2.2</span>隐函数、参数方程与对数求导法</h2>
<h3>2.2.4 隐函数的导数</h3>
<p>如果变量 x 与 y 之间的函数关系由方程 F(x, y) = 0 所确定，则称这种函数为<b>隐函数</b>。求隐函数的导数时，把方程两边同时对 x 求导，并把 y 看作 x 的函数（对含 y 的项按复合函数求导法则处理），然后从所得等式中解出 y′。</p>
<div class="ex"><span class="label">例 2.2</span>　已知圆方程 x² + y² = 25 确定 y 是 x 的隐函数，求 y′，并求该圆在点 (3, 4) 处的切线方程。</div>
<p><b>解：</b>两边对 x 求导：2x + 2y·y′ = 0，解得 y′ = −x / y（y ≠ 0）。在点 (3, 4) 处，切线斜率 k = −3/4，切线方程为 y − 4 = −(3/4)(x − 3)，即 3x + 4y − 25 = 0。</p>
<h3>2.2.5 对数求导法</h3>
<p>对于幂指函数 y = u(x)<sup>v(x)</sup> 或由多个因子相乘、相除、乘方、开方构成的函数，可以先在等式两边取自然对数，把幂运算化为乘法运算，再按隐函数求导的方法求出 y′，这种方法称为<b>对数求导法</b>。</p>
<div class="ex"><span class="label">例 2.3</span>　求幂指函数 y = x<sup>x</sup>（x &gt; 0）的导数。</div>
<p><b>解：</b>两边取自然对数：ln y = x ln x。两边对 x 求导（把 y 看成 x 的函数）：(1/y)·y′ = ln x + x·(1/x) = ln x + 1，所以 y′ = y(ln x + 1) = x<sup>x</sup>(ln x + 1)。</p>
<h3>2.2.6 参数方程所确定的函数的导数</h3>
<p>若曲线由参数方程 x = φ(t)，y = ψ(t) 给出，且 φ(t)、ψ(t) 均可导，φ′(t) ≠ 0，则 y 对 x 的导数为：</p>
<p style="text-align:center;"><span class="formula">dy/dx = (dy/dt) / (dx/dt) = ψ′(t) / φ′(t)</span></p>
<div class="ex"><span class="label">例 2.4</span>　求椭圆 x = a cos t，y = b sin t（a, b &gt; 0）所确定的函数在 t = π/4 处的导数 dy/dx。</div>
<p><b>解：</b>dx/dt = −a sin t，dy/dt = b cos t，故 dy/dx = (b cos t) / (−a sin t) = −(b/a) cot t。当 t = π/4 时，dy/dx = −b/a。</p>
<h3>2.2.7 相关变化率</h3>
<p>设变量 x 与 y 都是时间 t 的函数，且存在关系 y = f(x)，则它们对时间的变化率 dy/dt 与 dx/dt 之间的关系为 dy/dt = f′(x)·(dx/dt)，这类问题称为相关变化率问题。</p>
<div class="ex"><span class="label">例 2.5</span>　一个圆形的气球正在充气，其半径 r 以 2 cm/s 的速率增大。求当半径 r = 5 cm 时，气球面积 A 的增大速率。</div>
<p><b>解：</b>面积 A = πr²，两边对时间 t 求导：dA/dt = 2πr·(dr/dt)。将 r = 5 cm，dr/dt = 2 cm/s 代入，得 dA/dt = 2π × 5 × 2 = 20π ≈ 62.8 cm²/s。</p>
''')

    # ---- 第 5 页：2.3 高阶导数 ----
    p.append(r'''
<h2><span class="num">2.3</span>高阶导数</h2>
<h3>2.3.1 高阶导数的概念</h3>
<p>一般地，函数 y = f(x) 的导数 f′(x) 仍然是 x 的函数，如果 f′(x) 可导，就把 f′(x) 的导数称为 f(x) 的<b>二阶导数</b>，记作 f″(x)、y″ 或 d²y/dx²。类似地，二阶导数的导数称为三阶导数，依次类推。函数 f(x) 的 n 阶导数记作 f<sup>(n)</sup>(x)、y<sup>(n)</sup> 或 d<sup>n</sup>y/dx<sup>n</sup>。二阶及二阶以上的导数统称为<b>高阶导数</b>。</p>
<div class="ex"><span class="label">例 2.6</span>　求函数 y = x<sup>5</sup> + 3e<sup>x</sup> 的二阶导数和三阶导数。</div>
<p><b>解：</b>y′ = 5x<sup>4</sup> + 3e<sup>x</sup>；y″ = 20x³ + 3e<sup>x</sup>；y‴ = 60x² + 3e<sup>x</sup>。</p>
<h3>2.3.2 常用函数的 n 阶导数公式</h3>
<table>
<tr><th style="width:40%">函数</th><th>n 阶导数</th></tr>
<tr><td>y = e<sup>x</sup></td><td>y<sup>(n)</sup> = e<sup>x</sup></td></tr>
<tr><td>y = a<sup>x</sup>（a &gt; 0，a ≠ 1）</td><td>y<sup>(n)</sup> = a<sup>x</sup>(ln a)<sup>n</sup></td></tr>
<tr><td>y = sin x</td><td>y<sup>(n)</sup> = sin(x + nπ/2)</td></tr>
<tr><td>y = cos x</td><td>y<sup>(n)</sup> = cos(x + nπ/2)</td></tr>
<tr><td>y = ln x（x &gt; 0）</td><td>y<sup>(n)</sup> = (−1)<sup>n−1</sup> (n − 1)! / x<sup>n</sup></td></tr>
<tr><td>y = 1/(1 + x)</td><td>y<sup>(n)</sup> = (−1)<sup>n</sup> n! / (1 + x)<sup>n+1</sup></td></tr>
</table>
<p>例如对 y = sin x，y′ = cos x = sin(x + π/2)，y″ = −sin x = sin(x + 2·π/2)，按归纳法可得 y<sup>(n)</sup> = sin(x + nπ/2)。</p>
<h3>2.3.3 莱布尼茨公式</h3>
<p>设 u = u(x)，v = v(x) 都具有 n 阶导数，则乘积 uv 的 n 阶导数为：</p>
<p style="text-align:center;"><span class="formula">(uv)<sup>(n)</sup> = Σ<sub>k=0</sub><sup>n</sup> C<sub>n</sub><sup>k</sup> u<sup>(n−k)</sup> v<sup>(k)</sup></span></p>
<p>其中 C<sub>n</sub><sup>k</sup> = n! / [k!(n − k)!]。该公式在形式上与二项式定理相似。</p>
<div class="ex"><span class="label">例 2.7</span>　设 y = x²e<sup>x</sup>，求 y<sup>(n)</sup>。　<b>解：</b>取 u = e<sup>x</sup>，v = x²，则 u<sup>(k)</sup> = e<sup>x</sup>，且 v′ = 2x，v″ = 2，v<sup>(k)</sup> = 0（k ≥ 3）。由莱布尼茨公式：y<sup>(n)</sup> = C<sub>n</sub><sup>0</sup>·e<sup>x</sup>·x² + C<sub>n</sub><sup>1</sup>·e<sup>x</sup>·2x + C<sub>n</sub><sup>2</sup>·e<sup>x</sup>·2 = e<sup>x</sup>[x² + 2nx + n(n − 1)]。</div>
<div class="ex"><span class="label">例 2.8</span>　设 y = x² ln x，求 y″。　<b>解：</b>y′ = 2x ln x + x²·(1/x) = 2x ln x + x；y″ = 2ln x + 2x·(1/x) + 1 = 2ln x + 3。</div>
<div class="note"><span class="label">提示</span>　求高阶导数时，应先化简函数表达式（如约分、拆项、三角恒等变形），再逐阶求导，往往能发现规律并减少计算量。抽象函数的高阶导数要注意使用链式法则，例如 [f(x²)]′ = 2x f′(x²)，[f(x²)]″ = 2f′(x²) + 4x² f″(x²)。</div>
''')

    # ---- 第 6 页：2.4 微分 ----
    p.append(r'''
<h2><span class="num">2.4</span>微分</h2>
<h3>2.4.1 微分的概念</h3>
<p>先看一个例子：设正方形金属薄片的边长由 x<sub>0</sub> 变为 x<sub>0</sub> + Δx，则面积 A = x² 的增量为 ΔA = (x<sub>0</sub> + Δx)² − x<sub>0</sub>² = 2x<sub>0</sub>Δx + (Δx)²。它由两部分组成：第一部分 2x<sub>0</sub>Δx 是 Δx 的线性函数，第二部分 (Δx)² 是当 Δx → 0 时比 Δx 高阶的无穷小。当 Δx 很小时，可以用第一部分近似代替 ΔA。</p>
<div class="def"><span class="label">定义 2.2（微分）</span>　设函数 y = f(x) 在点 x<sub>0</sub> 的某邻域内有定义。若函数的增量 Δy = f(x<sub>0</sub> + Δx) − f(x<sub>0</sub>) 可以表示为 <span class="formula">Δy = AΔx + o(Δx)</span>，其中 A 是与 Δx 无关的常数，o(Δx) 是当 Δx → 0 时比 Δx 高阶的无穷小，则称函数 f(x) 在点 x<sub>0</sub> 处<b>可微</b>，称 AΔx 为 f(x) 在点 x<sub>0</sub> 处的<b>微分</b>，记作 dy，即 dy = AΔx。</div>
<h3>2.4.2 可微与可导的关系</h3>
<div class="keybox"><span class="label">定理 2.2</span>　函数 y = f(x) 在点 x<sub>0</sub> 处可微的充分必要条件是 f(x) 在点 x<sub>0</sub> 处可导，且此时 A = f′(x<sub>0</sub>)。因此 <span class="formula">dy = f′(x<sub>0</sub>)Δx</span>。通常把自变量的增量 Δx 称为自变量的微分，记作 dx，即 dx = Δx，于是函数的微分可写成 <span class="formula">dy = f′(x)dx</span>，从而 dy/dx = f′(x)，即函数的导数等于函数的微分与自变量的微分之商。</div>
<h3>2.4.3 微分的几何意义</h3>
<p>在曲线 y = f(x) 上取点 M(x<sub>0</sub>, f(x<sub>0</sub>))，过 M 作切线，当自变量有增量 Δx 时，曲线上的点变为 M′(x<sub>0</sub> + Δx, f(x<sub>0</sub> + Δx))，Δy 就是曲线纵坐标的增量 MM′；而 dy = f′(x<sub>0</sub>)Δx 是切线纵坐标的增量。当 Δx 很小时，|Δy − dy| 比 |Δx| 高阶地小，因此可以用切线上的增量近似代替曲线上的增量——“以直代曲”。</p>
<div class="ex"><span class="label">例 2.9</span>　函数 y = x² 在 x = 1 处，当 Δx = 0.01 时，求 Δy 与 dy。　<b>解：</b>dy = f′(1)Δx = 2 × 1 × 0.01 = 0.02；Δy = (1.01)² − 1² = 0.0201。两者之差为 0.0001，是 |Δx| 的高阶无穷小。</div>
<h3>2.4.4 微分公式与运算法则</h3>
<p>由 dy = f′(x)dx 可得基本初等函数的微分公式，例如：d(x<sup>μ</sup>) = μx<sup>μ−1</sup>dx；d(sin x) = cos x dx；d(e<sup>x</sup>) = e<sup>x</sup>dx；d(ln x) = dx / x。微分的四则运算法则为：d(u ± v) = du ± dv；d(uv) = v du + u dv；d(u/v) = (v du − u dv) / v²（v ≠ 0）。</p>
<h3>2.4.5 微分在近似计算中的应用</h3>
<p>当 |Δx| 很小时，Δy ≈ dy，即 f(x<sub>0</sub> + Δx) − f(x<sub>0</sub>) ≈ f′(x<sub>0</sub>)Δx，由此得到近似公式 f(x<sub>0</sub> + Δx) ≈ f(x<sub>0</sub>) + f′(x<sub>0</sub>)Δx。例如：√1.02 = √(1 + 0.02) ≈ 1 + (1/2) × 0.02 = 1.01；ln 1.01 = ln(1 + 0.01) ≈ 0.01；e<sup>0.01</sup> ≈ 1 + 0.01 = 1.01。</p>
''')

    # ---- 第 7 页：2.5 微分中值定理 ----
    p.append(r'''
<h2><span class="num">2.5</span>微分中值定理</h2>
<h3>2.5.1 罗尔定理</h3>
<div class="def"><span class="label">定理 2.3（罗尔定理）</span>　如果函数 f(x) 满足：（1）在闭区间 [a, b] 上连续；（2）在开区间 (a, b) 内可导；（3）在区间端点处的函数值相等，即 f(a) = f(b)，那么在 (a, b) 内至少存在一点 ξ，使得 <span class="formula">f′(ξ) = 0</span>。</div>
<p>罗尔定理的几何意义是：如果连续曲线弧 AB 除端点外处处具有不垂直于 x 轴的切线，并且两端点纵坐标相等，那么弧上至少有一点 C，曲线在该点处的切线平行于 x 轴。</p>
<h3>2.5.2 拉格朗日中值定理</h3>
<div class="def"><span class="label">定理 2.4（拉格朗日中值定理）</span>　如果函数 f(x) 满足：（1）在闭区间 [a, b] 上连续；（2）在开区间 (a, b) 内可导，那么在 (a, b) 内至少存在一点 ξ，使得 <span class="formula">f(b) − f(a) = f′(ξ)(b − a)</span>。</div>
<p>该公式也可以写成 f′(ξ) = [f(b) − f(a)] / (b − a)。其几何意义是：曲线上至少有一点的切线平行于连接两端点的弦 AB。拉格朗日中值定理又称微分中值定理，是罗尔定理的推广（当 f(a) = f(b) 时即退化为罗尔定理）。</p>
<p><b>推论：</b>如果函数 f(x) 在区间 I 上的导数恒为零，那么 f(x) 在区间 I 上是一个常数。</p>
<div class="ex"><span class="label">例 2.10</span>　证明：当 x &gt; 0 时，x / (1 + x) &lt; ln(1 + x) &lt; x。</div>
<p><b>证明：</b>设 f(t) = ln(1 + t)，则 f(t) 在 [0, x] 上连续，在 (0, x) 内可导，且 f′(t) = 1 / (1 + t)。由拉格朗日中值定理，存在 ξ ∈ (0, x)，使 ln(1 + x) − ln 1 = f′(ξ)·x = x / (1 + ξ)。因为 0 &lt; ξ &lt; x，所以 1 &lt; 1 + ξ &lt; 1 + x，从而 1/(1 + x) &lt; 1/(1 + ξ) &lt; 1，两边同乘 x &gt; 0 得 x/(1 + x) &lt; x/(1 + ξ) &lt; x，即所证不等式成立。</p>
<h3>2.5.3 柯西中值定理</h3>
<div class="def"><span class="label">定理 2.5（柯西中值定理）</span>　如果函数 f(x) 和 g(x) 满足：（1）在闭区间 [a, b] 上连续；（2）在开区间 (a, b) 内可导；（3）对任一 x ∈ (a, b)，g′(x) ≠ 0，那么在 (a, b) 内至少存在一点 ξ，使得 <span class="formula">[f(b) − f(a)] / [g(b) − g(a)] = f′(ξ) / g′(ξ)</span>。</div>
<p>当 g(x) = x 时，柯西中值定理就化为拉格朗日中值定理。柯西中值定理是证明洛必达法则的理论基础。</p>
<h3>2.5.4 洛必达法则（简介）</h3>
<p>当 x → a 时，若 f(x) → 0 且 g(x) → 0（或同时趋于 ∞），且 g′(x) ≠ 0，lim f′(x)/g′(x) 存在，则 lim f(x)/g(x) = lim f′(x)/g′(x)。例如：lim<sub>x→0</sub> (sin x)/x = lim<sub>x→0</sub> (cos x)/1 = 1；lim<sub>x→0</sub> (e<sup>x</sup> − 1)/x = lim<sub>x→0</sub> e<sup>x</sup>/1 = 1；lim<sub>x→0</sub> (1 − cos x)/x² = lim<sub>x→0</sub> (sin x)/(2x) = 1/2。</p>
''')

    # ---- 第 8 页：本章小结与习题 ----
    p.append(r'''
<h2><span class="num">2.6</span>本章小结与课后习题</h2>
<h3>本章小结</h3>
<ul>
<li>导数 f′(x<sub>0</sub>) = lim<sub>Δx→0</sub> [f(x<sub>0</sub> + Δx) − f(x<sub>0</sub>)] / Δx 是函数在一点处的变化率，几何上表示曲线在该点处切线的斜率；可导必连续，连续不一定可导。</li>
<li>求导运算以基本求导公式和四则运算法则为基础，复合函数求导使用链式法则，隐函数、参数方程与幂指函数分别用方程两边求导、参数式求导和对数求导法处理。</li>
<li>高阶导数是导数概念的推广，莱布尼茨公式用于求乘积的 n 阶导数。</li>
<li>微分 dy = f′(x)dx 是函数增量的线性主部，可微与可导等价；当 |Δx| 很小时可用 dy 近似代替 Δy。</li>
<li>罗尔定理、拉格朗日中值定理、柯西中值定理依次推广，拉格朗日中值定理是联系函数与其导数的桥梁，常用于证明不等式和方程根的问题。</li>
</ul>
<h3>课后习题</h3>
<ol>
<li>用导数定义求函数 y = √x（x &gt; 0）的导数。</li>
<li>求函数 y = ln(cos x) 的导数。</li>
<li>求函数 y = x²e<sup>2x</sup> 的一阶导数。</li>
<li>设 e<sup>y</sup> + xy − e = 0 确定 y 是 x 的隐函数，求 y′(0)。</li>
<li>证明：当 x &gt; 0 时，e<sup>x</sup> &gt; 1 + x。</li>
<li>求极限 lim<sub>x→0</sub> (tan x − sin x) / x³。</li>
</ol>
<h3>参考答案</h3>
<table>
<tr><th style="width:8%">题号</th><th>答案要点</th></tr>
<tr><td>1</td><td>[√(x + Δx) − √x] / Δx = 1 / [√(x + Δx) + √x]，令 Δx → 0 得 y′ = 1 / (2√x)。</td></tr>
<tr><td>2</td><td>y′ = (1/cos x)·(−sin x) = −tan x。</td></tr>
<tr><td>3</td><td>y′ = 2x·e<sup>2x</sup> + x²·2e<sup>2x</sup> = 2x(1 + x)e<sup>2x</sup>。</td></tr>
<tr><td>4</td><td>令 x = 0 得 e<sup>y</sup> = e，故 y = 1。两边求导得 e<sup>y</sup>y′ + y + xy′ = 0，代入 x = 0、y = 1 得 y′(0) = −1/e。</td></tr>
<tr><td>5</td><td>对 f(t) = e<sup>t</sup> 在 [0, x] 上应用拉格朗日中值定理：e<sup>x</sup> − 1 = e<sup>ξ</sup>·x（0 &lt; ξ &lt; x），因 e<sup>ξ</sup> &gt; 1、x &gt; 0，所以 e<sup>x</sup> − 1 &gt; x，即 e<sup>x</sup> &gt; 1 + x。</td></tr>
<tr><td>6</td><td>原式 = lim<sub>x→0</sub> tan x(1 − cos x)/x³，等价无穷小替换 tan x ~ x，1 − cos x ~ x²/2，得极限为 1/2。</td></tr>
</table>
''')

    return p


# ===========================================================================
# C. 《Python 程序设计》第 5 章 函数与模块（封面 + 7 页 = 8 页）
# ===========================================================================

def python_cover() -> str:
    return """
<div class="kicker">课 程 讲 义</div>
<h1>Python 程序设计</h1>
<div class="chapter-title">第 5 章　函数与模块</div>
<div class="rule"></div>
<div class="meta"><span>适用对象：计算机类各专业本科生</span><span>建议学时：6 学时</span><span>编写：Python 程序设计课程组</span></div>

<div class="block">
  <h2>学习目标</h2>
  <div class="goals">
    <ol>
      <li>掌握函数的定义与调用方法，理解返回值、文档字符串与函数对象的概念。</li>
      <li>掌握位置参数、默认参数、关键字参数、可变参数及参数解包的使用，理解参数传递机制。</li>
      <li>理解 LEGB 作用域规则，能够正确使用 global 与 nonlocal 关键字。</li>
      <li>掌握递归函数的编写方法，了解 lambda 表达式与常用高阶函数。</li>
      <li>掌握模块与包的导入方式，理解 <code>if __name__ == "__main__"</code> 的作用，熟悉常用标准库。</li>
    </ol>
  </div>
</div>

<div class="block guide">
  <h2>本章导学</h2>
  <p>函数是组织程序的基本单位。随着程序规模增大，把所有代码堆在一个脚本里会变得难以维护，函数把完成特定任务的代码封装起来，使程序可以复用、可以分解、也更容易测试。模块则把相关的函数、类和变量组织到独立的文件中，实现跨文件的复用。</p>
  <p><b>学习建议：</b>学习本章前应复习基本数据类型、列表与字典、if/for/while 语句；阅读本章时务必动手敲一遍示例代码，并尝试修改参数观察输出变化；建议在 IDLE 或 VS Code 中启用调试，单步跟踪函数调用与作用域的变化。</p>
</div>

<div class="block">
  <h2>重点与难点</h2>
  <p style="margin-bottom:0;"><b>重点：</b>def 定义函数与 return 返回值、默认参数与关键字参数、*args 与 **kwargs、作用域 LEGB、递归的基例与递推、模块导入、常用标准库（math、random、json、os/pathlib）。<br>
  <b>难点：</b>默认参数使用可变对象时的陷阱、可变对象与不可变对象在函数调用中的不同表现、闭包与 nonlocal、递归思想向递推关系与终止条件的转化。</p>
</div>
<div class="footnote">本讲义配套《Python 程序设计》课程第 5 章课堂教学使用，示例代码在 Python 3.10 及以上版本验证。</div>
"""


def python_pages() -> list[str]:
    p: list[str] = []

    # ---- 第 2 页：5.1 函数的定义与调用 ----
    p.append(r'''
<h2><span class="num">5.1</span>函数的定义与调用</h2>
<h3>5.1.1 为什么要使用函数</h3>
<p>函数是一段可以重复使用、具有特定功能的代码块。使用函数有三点好处：<b>复用</b>——同一段逻辑只需写一次，多处调用；<b>抽象</b>——调用者只需关心函数做什么，不必关心内部如何实现；<b>分解</b>——把复杂问题拆成若干小问题分别解决，程序结构更清晰，也便于测试和调试。</p>
<h3>5.1.2 函数的定义与调用</h3>
<p>Python 使用关键字 <code>def</code> 定义函数，语法如下：</p>
<pre>
def 函数名(参数列表):
    """文档字符串（可选）"""
    函数体
    return 返回值（可选）
</pre>
<p>函数名应遵循标识符命名规则，通常使用小写字母和下划线的组合，例如 <code>calc_area</code>。定义函数时括号内的参数称为<b>形式参数</b>（形参），调用函数时传入的值称为<b>实际参数</b>（实参）。函数体第一行的字符串称为<b>文档字符串</b>，可通过 <code>函数名.__doc__</code> 或 <code>help()</code> 查看。定义函数并不会执行函数体，只有调用时才会执行。</p>
<div class="ex"><span class="label">例 5.1</span>　编写函数计算圆的面积与周长，并调用输出结果。</div>
<pre>
import math

def circle(r):
    """返回半径为 r 的圆的（面积, 周长）。"""
    if r &lt; 0:
        raise ValueError("半径不能为负数")
    area = math.pi * r ** 2
    circumference = 2 * math.pi * r
    return area, circumference

a, c = circle(3)
print(f"面积={a:.2f}, 周长={c:.2f}")
# 输出：面积=28.27, 周长=18.85
</pre>
<h3>5.1.3 返回值与函数对象</h3>
<p><code>return</code> 语句把函数执行的结果返回给调用者，并立即结束函数的执行。函数可以没有 <code>return</code> 语句，也可以只写 <code>return</code>，此时函数返回 <code>None</code>。当 <code>return a, b</code> 返回多个值时，实际返回的是一个元组，调用处可以用序列解包接收：<code>a, c = circle(3)</code>。</p>
<p>在 Python 中，函数也是对象：可以把函数赋值给变量，可以作为参数传递给另一个函数，也可以作为返回值返回。例如 <code>f = circle</code> 之后，<code>f(3)</code> 与 <code>circle(3)</code> 等价。</p>
''')

    # ---- 第 3 页：5.2 函数参数 ----
    p.append(r'''
<h2><span class="num">5.2</span>函数参数</h2>
<h3>5.2.1 位置参数与默认参数</h3>
<p><b>位置参数</b>是最常用的参数形式，调用时按定义顺序依次传入。若为参数指定了默认值，则该参数称为<b>默认参数</b>，调用时可以省略它。例如：</p>
<pre>
def power(x, n=2):
    """计算 x 的 n 次方。"""
    return x ** n

print(power(5))      # 25，n 取默认值 2
print(power(2, 10))  # 1024，按位置传入 n
</pre>
<div class="note"><span class="label">注意（默认参数陷阱）</span>　默认值只在函数<b>定义时求值一次</b>。如果默认值是列表、字典等可变对象，多次调用会共享同一个对象，产生意想不到的结果。正确做法是把默认值设为 <code>None</code>，在函数体内再创建新对象。</div>
<pre>
def add_item(item, bucket=None):   # 正确写法
    if bucket is None:
        bucket = []
    bucket.append(item)
    return bucket

print(add_item(1))   # [1]
print(add_item(2))   # [2]（若写成 bucket=[] 则输出 [1, 2]）
</pre>
<h3>5.2.2 关键字参数</h3>
<p>调用函数时，可以用“形参名=值”的形式指定实参，称为<b>关键字参数</b>。关键字参数不必按照定义顺序书写，使调用语句更易读；但位置参数必须写在关键字参数之前。</p>
<h3>5.2.3 可变参数 *args 与 **kwargs</h3>
<p>在形参前加一个星号 <code>*</code>，可接收任意多个位置参数并把它们封装成<b>元组</b>；加两个星号 <code>**</code>，可接收任意多个关键字参数并把它们封装成<b>字典</b>。形参的标准排列顺序为：位置参数 → 默认参数 → <code>*args</code> → 仅限关键字参数 → <code>**kwargs</code>。位于 <code>*args</code> 之后的普通参数称为<b>仅限关键字参数</b>，必须用关键字形式传入，例如 <code>def point(x, y, *, color="red")</code>，调用 <code>point(1, 2, "blue")</code> 会报错。</p>
<pre>
def log(level, *messages, sep=" ", **extra):
    text = sep.join(str(m) for m in messages)
    print(f"[{level}] {text}", extra)

log("INFO", "user", "login", sep="-", ip="10.0.0.5")
# 输出：[INFO] user-login {'ip': '10.0.0.5'}
</pre>
<h3>5.2.4 参数解包与类型注解</h3>
<p>调用函数时，可以在列表或元组前加 <code>*</code> 把元素拆成位置参数，在字典前加 <code>**</code> 把键值对拆成关键字参数：<code>args = [2, 10]; power(*args)</code>。Python 3.5 起支持类型注解，如 <code>def add(a: int, b: int) -&gt; int:</code>，注解只起提示作用，不影响运行时行为。</p>
''')

    # ---- 第 4 页：参数传递机制与作用域 ----
    p.append(r'''
<h2><span class="num">5.2</span>参数传递机制与 5.3 变量作用域</h2>
<h3>5.2.5 参数传递机制</h3>
<p>Python 的参数传递既不是单纯的“值传递”，也不是“引用传递”，而是<b>传对象的引用</b>：调用函数时，实参对象的引用被赋给形参，形参与实参指向同一个对象。因此需要区分两种情况：</p>
<ul>
<li>若对象是<b>不可变对象</b>（如 int、float、str、tuple），在函数内对形参重新赋值不会影响外部实参，因为赋值会让形参指向新的对象。</li>
<li>若对象是<b>可变对象</b>（如 list、dict、set），在函数内对形参进行原地修改（如 append、字典赋值），外部实参也会随之改变。</li>
</ul>
<pre>
def modify(lst, s):
    lst.append(1)    # 原地修改，外部可见
    s += "!"         # 相当于 s = s + "!"，重新绑定，外部不可见
    print("函数内：", lst, s)

nums = [0]
text = "hi"
modify(nums, text)        # 函数内： [0, 1] hi!
print("函数外：", nums, text)   # 函数外： [0, 1] hi
</pre>
<h3>5.3.1 变量的作用域与 LEGB 规则</h3>
<p>变量的<b>作用域</b>是指变量可以被访问的代码范围。Python 查找变量名时按照 <b>LEGB</b> 顺序由内向外搜索：<b>L</b>ocal（当前函数内的局部变量）→ <b>E</b>nclosing（外层嵌套函数的局部变量）→ <b>G</b>lobal（模块级的全局变量）→ <b>B</b>uilt-in（Python 内置名称，如 <code>len</code>、<code>print</code>）。函数内部定义的变量默认为局部变量，函数执行结束后即被销毁；在函数内给变量赋值会使它成为局部变量，除非用 <code>global</code> 或 <code>nonlocal</code> 声明。</p>
<pre>
count = 0

def bump():
    global count       # 声明使用全局变量 count
    count += 1
    return count

def make_counter():
    n = 0
    def step():
        nonlocal n     # 声明使用外层函数的局部变量 n
        n += 1
        return n
    return step

c = make_counter()
print(bump(), bump(), c(), c())   # 2 1 2
</pre>
<div class="note"><span class="label">常见错误</span>　若在函数内引用某个变量之后又对它赋值，Python 会把它当作局部变量，从而在引用处报错 <code>UnboundLocalError</code>。解决办法是使用不同的变量名，或用 <code>global</code>／<code>nonlocal</code> 显式声明。</div>
''')

    # ---- 第 5 页：5.4 递归 ----
    p.append(r'''
<h2><span class="num">5.4</span>递归函数</h2>
<h3>5.4.1 递归的基本思想</h3>
<p>函数在其定义中直接或间接地调用自身，称为<b>递归</b>。递归必须同时具备两个要素：<b>基例</b>（终止条件）——可以直接给出答案的最小规模情形；<b>递归步骤</b>——把原问题转化为规模更小但形式相同的子问题，且每次调用都向基例推进。若缺少基例或推进方向错误，程序会无限递归并抛出 <code>RecursionError</code>；Python 默认的递归深度上限约为 1000 层。</p>
<h3>5.4.2 阶乘与斐波那契数列</h3>
<div class="ex"><span class="label">例 5.2</span>　用递归函数计算 n 的阶乘 n! = n × (n − 1) × … × 1，规定 0! = 1。</div>
<pre>
def fact(n):
    if n &lt; 0:
        raise ValueError("n 必须为非负整数")
    if n &lt;= 1:               # 基例
        return 1
    return n * fact(n - 1)   # 递归步骤

print(fact(5), fact(0))   # 120 1
</pre>
<div class="ex"><span class="label">例 5.3</span>　斐波那契数列满足 F(0) = 0，F(1) = 1，F(n) = F(n − 1) + F(n − 2)（n ≥ 2）。直接递归会重复计算大量子问题（O(2<sup>n</sup>)），可用 <code>lru_cache</code> 缓存已计算的结果，或用迭代法达到 O(n)。</div>
<pre>
from functools import lru_cache
@lru_cache(maxsize=None)
def fib(n):
    if n &lt; 2:
        return n
    return fib(n - 1) + fib(n - 2)
print(fib(50))   # 12586269025，瞬间完成
</pre>
<h3>5.4.3 递归应用：汉诺塔</h3>
<p>汉诺塔问题：A 柱上有 n 个大小不等的圆盘，要求每次移动一个圆盘且大盘不能压在小盘上，把全部圆盘移到 C 柱。递归思路：先将上面 n − 1 个圆盘从 A 借助 C 移到 B，再将最大圆盘移到 C，最后将 n − 1 个圆盘从 B 借助 A 移到 C，移动次数为 2<sup>n</sup> − 1。</p>
<pre>
def hanoi(n, src, aux, dst):
    if n == 1:                       # 基例
        print(f"{src} -&gt; {dst}")
        return
    hanoi(n - 1, src, dst, aux)
    print(f"{src} -&gt; {dst}")
    hanoi(n - 1, aux, src, dst)

hanoi(3, "A", "B", "C")   # 输出 7 行移动步骤
</pre>
<p>适合递归的问题通常具有“自相似”结构，如树的遍历与分治算法；递归代码简洁，但要注意递归深度与重复计算的开销。</p>
''')

    # ---- 第 6 页：lambda、高阶函数、模块与包 ----
    p.append(r'''
<h2><span class="num">5.5</span>lambda 表达式与 5.6 模块、包</h2>
<h3>5.5.1 lambda 表达式与常用高阶函数</h3>
<p><code>lambda</code> 表达式用于创建匿名函数，语法为 <code>lambda 参数列表: 表达式</code>。它只能包含一个表达式，表达式的值就是函数的返回值。lambda 常作为 <code>sorted</code>、<code>max</code>、<code>min</code>、<code>map</code>、<code>filter</code> 等函数的参数，用来指定排序依据或转换规则。</p>
<pre>
students = [("林知远", 88), ("周明", 95), ("陈思", 79)]
students.sort(key=lambda s: s[1], reverse=True)
print(students)   # [('周明', 95), ('林知远', 88), ('陈思', 79)]

grades = [58, 73, 91, 45, 66]
passed = list(filter(lambda g: g &gt;= 60, grades))
bonus = list(map(lambda g: g + 5, grades))
print(passed, bonus)   # [73, 91, 66] [63, 78, 96, 50, 71]
</pre>
<h3>5.6.1 模块的导入</h3>
<p>一个以 <code>.py</code> 结尾的 Python 源文件就是一个<b>模块</b>。导入模块主要有下列几种方式：</p>
<table>
<tr><th style="width:38%">写法</th><th>说明</th></tr>
<tr><td><code>import math</code></td><td>导入整个模块，用 <code>math.sqrt(9)</code> 访问其中的函数</td></tr>
<tr><td><code>import numpy as np</code></td><td>导入模块并起别名，用 <code>np.array()</code> 访问</td></tr>
<tr><td><code>from math import sqrt, pi</code></td><td>只导入指定的名称，可直接使用 <code>sqrt(9)</code></td></tr>
<tr><td><code>from math import *</code></td><td>导入全部公开名称，容易造成命名冲突，不推荐</td></tr>
</table>
<h3>5.6.2 模块的私有名称与 __name__</h3>
<p>模块中以单下划线开头的名称（如 <code>_helper</code>）约定为私有名称，不应被其他模块直接引用。每个模块都有一个内置变量 <code>__name__</code>：当模块被<b>直接运行</b>时，其值为 <code>"__main__"</code>；当模块被<b>导入</b>时，其值为模块名。因此常把测试代码放在下面的结构里，使模块既能独立运行又能被安全导入：</p>
<pre>
def main():
    print("程序入口")

if __name__ == "__main__":
    main()
</pre>
<h3>5.6.3 包与第三方库</h3>
<p><b>包</b>是分层次组织模块的方式：包含 <code>__init__.py</code> 文件的目录构成一个包，包内可以有多层子包。导入包内模块的写法如 <code>from mypkg.utils import clean</code>。Python 查找模块时依次搜索内置模块、当前目录（脚本所在目录）、环境变量 <code>PYTHONPATH</code> 指定的目录以及 <code>site-packages</code> 安装目录。第三方库使用 pip 安装，例如 <code>pip install requests</code>；建议在项目中使用虚拟环境：<code>python -m venv .venv</code>。</p>
''')

    # ---- 第 7 页：5.7 常用标准库 ----
    p.append(r'''
<h2><span class="num">5.7</span>常用标准库</h2>
<p>Python 自带的标准库称为“内置电池”，无需安装即可导入使用。下表列出本章需要掌握的几个常用模块及其典型用途。</p>
<table>
<tr><th style="width:20%">模块</th><th>常用函数／类</th><th>用途</th></tr>
<tr><td><code>math</code></td><td>sqrt, ceil, floor, gcd, factorial, pi</td><td>数学运算</td></tr>
<tr><td><code>random</code></td><td>random, randint, choice, shuffle, seed</td><td>随机数与随机抽取</td></tr>
<tr><td><code>os</code></td><td>getcwd, listdir, environ</td><td>操作系统相关功能</td></tr>
<tr><td><code>pathlib</code></td><td>Path, Path.cwd, Path.home</td><td>面向对象的路径与文件操作</td></tr>
<tr><td><code>json</code></td><td>dumps, loads, dump, load</td><td>JSON 数据的序列化与反序列化</td></tr>
<tr><td><code>datetime</code></td><td>date, datetime, timedelta</td><td>日期与时间计算</td></tr>
<tr><td><code>collections</code></td><td>Counter, defaultdict, deque</td><td>计数、默认字典、双端队列</td></tr>
</table>
<div class="ex"><span class="label">例 5.4</span>　统计一段英文文本中每个单词出现的次数，找出出现次数最多的两个单词，并以 JSON 格式输出统计结果。</div>
<pre>
import json
from collections import Counter

text = "the cat sat on the mat the cat"
words = text.split()
freq = Counter(words)
print(freq.most_common(2))   # [('the', 2), ('cat', 2)]
print(json.dumps(dict(freq), ensure_ascii=False))
# {"the": 2, "cat": 2, "sat": 1, "on": 1, "mat": 1}
</pre>
<div class="ex"><span class="label">例 5.5</span>　使用 pathlib 读取文件并按行处理：统计文件的有效记录数与平均分；若文件不存在则给出提示。</div>
<pre>
from pathlib import Path

p = Path("data") / "scores.txt"
if p.exists():
    lines = p.read_text(encoding="utf-8").splitlines()
    nums = [float(x) for x in lines if x.strip()]
    print(f"共 {len(nums)} 条记录，平均分 {sum(nums) / len(nums):.1f}")
else:
    print(f"文件不存在：{p}")
</pre>
<div class="note"><span class="label">提示</span>　<code>json.dumps</code> 默认使用 ASCII 转义中文，指定 <code>ensure_ascii=False</code> 才能直接输出可读的中文；读写文件时建议显式指定 <code>encoding="utf-8"</code>，避免在 Windows 下出现编码错误。使用 <code>random</code> 时可用 <code>random.seed(42)</code> 固定随机种子，使结果可复现。</div>
''')

    # ---- 第 8 页：本章小结与习题 ----
    p.append(r'''
<h2><span class="num">5.8</span>本章小结与课后习题</h2>
<h3>本章小结</h3>
<ul>
<li>函数用 <code>def</code> 定义、<code>return</code> 返回（无 return 时返回 <code>None</code>）；函数是对象，可赋值、传参和返回。</li>
<li>参数顺序：位置参数 → 默认参数 → <code>*args</code> → 仅限关键字参数 → <code>**kwargs</code>；默认参数应避免使用可变对象。</li>
<li>传参传的是对象引用：重新绑定不可变对象不影响实参，原地修改可变对象会影响实参。变量查找遵循 LEGB 规则，<code>global</code>／<code>nonlocal</code> 用于声明全局变量或外层局部变量。</li>
<li>递归要有基例和向基例推进的递归步骤；重复子问题可用缓存或迭代优化。</li>
<li>模块用 <code>import</code> 导入，包以 <code>__init__.py</code> 标识；<code>if __name__ == "__main__":</code> 使模块既可独立运行又可被导入。</li>
</ul>
<h3>课后习题</h3>
<ol>
<li>编写函数 <code>is_prime(n)</code>，判断正整数 n 是否为素数，并输出 1～50 之间的所有素数。</li>
<li>函数 <code>def add(item, bucket=[]): bucket.append(item); return bucket</code> 连续调用 <code>add(1)</code>、<code>add(2)</code> 的输出是什么？说明原因并改正。</li>
<li>写出下列程序的输出：<br><code>x = 10</code><br><code>def f(): x = 20; return x</code><br><code>def g(): global x; x += 5; return x</code><br><code>print(f(), x, g(), x)</code></li>
<li>已知列表 <code>stu = [{"name": "张三", "score": 82}, {"name": "李四", "score": 91}, {"name": "王五", "score": 76}]</code>，用 lambda 与 sorted 按成绩从高到低排序。</li>
<li><code>*args</code> 与 <code>**kwargs</code> 分别接收什么类型的数据？各举一例说明。</li>
<li>用递归函数求列表 <code>[3, 8, 2, 9, 5]</code> 中的最大值；汉诺塔问题中 n = 4 时共需移动多少次？</li>
</ol>
<h3>参考答案</h3>
<table>
<tr><th style="width:8%">题号</th><th>答案要点</th></tr>
<tr><td>1</td><td>n &lt; 2 返回 False；若 2～√n 中存在能整除 n 的数则返回 False，否则返回 True。1～50 的素数：2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37, 41, 43, 47。</td></tr>
<tr><td>2</td><td>两次都输出 <code>[1, 2]</code>：默认列表只在定义时创建一次，被所有调用共享。改为 <code>bucket=None</code>，在函数体内为 None 时再创建新列表。</td></tr>
<tr><td>3</td><td>输出 <code>20 10 15 15</code>。f 中的 x 是局部变量，不影响全局 x；g 通过 global 修改了全局 x。</td></tr>
<tr><td>4</td><td><code>sorted(stu, key=lambda s: s["score"], reverse=True)</code>，结果为李四 91、张三 82、王五 76。</td></tr>
<tr><td>5</td><td><code>*args</code> 为位置参数元组，<code>**kwargs</code> 为关键字参数字典，示例见 5.2.3 节的 <code>log</code> 函数。</td></tr>
<tr><td>6</td><td>递归最大值：<code>def mx(a): return a[0] if len(a) == 1 else max(a[0], mx(a[1:]))</code>，结果 9；汉诺塔移动次数 2<sup>4</sup> − 1 = 15 次。</td></tr>
</table>
''')

    return p


# ===========================================================================
# D. 《概率论与数理统计》第 4 章 随机变量的数字特征（封面 + 7 页 = 8 页）
# ===========================================================================

def probability_cover() -> str:
    return """
<div class="kicker">课 程 讲 义</div>
<h1>概率论与数理统计</h1>
<div class="chapter-title">第 4 章　随机变量的数字特征</div>
<div class="rule"></div>
<div class="meta"><span>适用对象：理工科、经管类各专业本科生</span><span>建议学时：6 学时</span><span>编写：概率论与数理统计课程组</span></div>

<div class="block">
  <h2>学习目标</h2>
  <div class="goals">
    <ol>
      <li>理解数学期望与方差的概念，掌握它们的定义、性质与计算方法。</li>
      <li>熟记 0-1 分布、二项分布、泊松分布、均匀分布、指数分布和正态分布的期望与方差。</li>
      <li>理解协方差与相关系数的含义，掌握其计算公式与性质，理解“不相关”与“独立”的区别。</li>
      <li>了解切比雪夫不等式、大数定律的条件与结论，理解频率稳定性的理论依据。</li>
      <li>了解列维-林德伯格中心极限定理与棣莫弗-拉普拉斯定理，并能用正态分布近似计算二项分布等概率问题。</li>
    </ol>
  </div>
</div>

<div class="block guide">
  <h2>本章导学</h2>
  <p>随机变量的分布函数或概率密度完整地描述了随机变量的统计规律，但在实际问题中，人们往往更关心它的某些特征数，例如平均取值、分散程度、两个变量之间的线性关系等。本章介绍数学期望、方差、协方差和相关系数这几个最重要的数字特征，最后讨论大数定律和中心极限定理，它们是数理统计的理论基础。</p>
  <p><b>学习建议：</b>学习本章前应复习随机变量的分布律、概率密度以及常见分布；计算期望与方差时，灵活运用性质往往比直接按定义求和或积分更简便；学习中心极限定理时要抓住“独立同分布、和标准化后趋于标准正态”这一核心，并配合查标准正态分布表完成近似计算。</p>
</div>

<div class="block">
  <h2>重点与难点</h2>
  <p style="margin-bottom:0;"><b>重点：</b>数学期望与方差的定义和性质、六个常见分布的期望与方差、方差的计算公式 D(X) = E(X²) − [E(X)]²、协方差与相关系数的计算、中心极限定理的近似应用。<br>
  <b>难点：</b>连续型随机变量函数期望的积分计算、独立性与不相关的关系（不相关不一定独立）、大数定律与中心极限定理的区别与联系、利用中心极限定理时标准化与连续性修正的处理。</p>
</div>
<div class="footnote">本讲义配套《概率论与数理统计》课程第 4 章课堂教学使用，习题中的正态分布概率可查教材附表。</div>
"""


def probability_pages() -> list[str]:
    p: list[str] = []

    # ---- 第 2 页：4.1 数学期望 ----
    p.append(r'''
<h2><span class="num">4.1</span>数学期望</h2>
<h3>4.1.1 数学期望的定义</h3>
<p>先看一个引例：某射手射击，命中 10 环的概率为 0.3，命中 8 环的概率为 0.5，命中 6 环的概率为 0.2。那么他平均每次射击的环数应当是按概率加权的平均值：10 × 0.3 + 8 × 0.5 + 6 × 0.2 = 8.2。这种由概率加权的平均值就是数学期望。</p>
<div class="def"><span class="label">定义 4.1（数学期望）</span>　设离散型随机变量 X 的分布律为 P(X = x<sub>k</sub>) = p<sub>k</sub>（k = 1, 2, …）。若级数 <span class="formula">Σ<sub>k</sub> |x<sub>k</sub>| p<sub>k</sub></span> 收敛，则称该级数的和为 X 的<b>数学期望</b>（简称期望或均值），记作 E(X)，即 E(X) = Σ<sub>k</sub> x<sub>k</sub> p<sub>k</sub>。设连续型随机变量 X 的概率密度为 f(x)，若积分 <span class="formula">∫<sub>−∞</sub><sup>+∞</sup> |x| f(x) dx</span> 收敛，则称 E(X) = ∫<sub>−∞</sub><sup>+∞</sup> x f(x) dx 为 X 的数学期望。</div>
<p>若 X 是随机变量，g(x) 是连续函数，则 Y = g(X) 的数学期望可以由 X 的分布直接计算：离散型 E[g(X)] = Σ g(x<sub>k</sub>)p<sub>k</sub>；连续型 E[g(X)] = ∫ g(x)f(x)dx。这一结论说明求随机变量函数的期望时不必先求出 Y 的分布。</p>
<h3>4.1.2 常见分布的数学期望</h3>
<table class="center">
<tr><th>分布</th><th>0-1 分布</th><th>二项分布 B(n, p)</th><th>泊松分布 P(λ)</th><th>均匀分布 U(a, b)</th><th>指数分布 E(λ)</th><th>正态分布 N(μ, σ²)</th></tr>
<tr><td>E(X)</td><td>p</td><td>np</td><td>λ</td><td>(a + b)/2</td><td>1/λ</td><td>μ</td></tr>
</table>
<h3>4.1.3 数学期望的性质</h3>
<p>设 E(X)、E(Y) 均存在，C 为常数，则：（1）E(C) = C；（2）E(CX) = C·E(X)；（3）E(X + Y) = E(X) + E(Y)，该性质对任意有限个随机变量都成立，不要求相互独立；（4）若 X 与 Y 相互独立，则 E(XY) = E(X)·E(Y)。</p>
<div class="ex"><span class="label">例 4.1</span>　设随机变量 X 的分布律为：P(X = −1) = 0.1，P(X = 0) = 0.2，P(X = 1) = 0.3，P(X = 2) = 0.4。求 E(X)、E(X²) 和 E(2X + 1)。</div>
<p><b>解：</b>E(X) = (−1) × 0.1 + 0 × 0.2 + 1 × 0.3 + 2 × 0.4 = −0.1 + 0 + 0.3 + 0.8 = 1.0。<br>E(X²) = (−1)² × 0.1 + 0² × 0.2 + 1² × 0.3 + 2² × 0.4 = 0.1 + 0 + 0.3 + 1.6 = 2.0。<br>由线性性质，E(2X + 1) = 2E(X) + 1 = 3。</p>
''')

    # ---- 第 3 页：4.2 方差 ----
    p.append(r'''
<h2><span class="num">4.2</span>方差</h2>
<h3>4.2.1 方差的定义</h3>
<p>数学期望反映了随机变量取值的平均水平，但仅有期望还不能说明取值的分散程度。例如甲、乙两名射手射击成绩的均值相同，但甲的成绩波动较小、发挥更稳定。衡量随机变量取值偏离其均值程度的数字特征就是方差。</p>
<div class="def"><span class="label">定义 4.2（方差）</span>　设 X 是一个随机变量，若 E{[X − E(X)]²} 存在，则称它为 X 的<b>方差</b>，记作 D(X) 或 Var(X)，即 <span class="formula">D(X) = E{[X − E(X)]²}</span>。方差的正平方根 √D(X) 称为 X 的<b>标准差</b>（或均方差），记作 σ(X)。方差与标准差越大，说明 X 的取值越分散。</div>
<h3>4.2.2 方差的计算公式</h3>
<div class="keybox"><span class="label">公式</span>　<span class="formula">D(X) = E(X²) − [E(X)]²</span>。这一公式把方差的计算转化为求 E(X²) 与 E(X)，实际计算中最为常用。注意 E(X²) 与 [E(X)]² 一般并不相等，两者之差非负。</div>
<h3>4.2.3 方差的性质</h3>
<p>设 C 为常数，则：（1）D(C) = 0；（2）D(CX) = C²D(X)；（3）若 X 与 Y 相互独立，则 D(X ± Y) = D(X) + D(Y)；（4）一般地，D(X ± Y) = D(X) + D(Y) ± 2Cov(X, Y)。另外，若 E(X) = μ，D(X) = σ²（σ &gt; 0），则标准化随机变量 X* = (X − μ)/σ 满足 E(X*) = 0，D(X*) = 1。</p>
<h3>4.2.4 常见分布的方差</h3>
<table class="center">
<tr><th>分布</th><th>0-1 分布</th><th>二项分布 B(n, p)</th><th>泊松分布 P(λ)</th><th>均匀分布 U(a, b)</th><th>指数分布 E(λ)</th><th>正态分布 N(μ, σ²)</th></tr>
<tr><td>D(X)</td><td>p(1 − p)</td><td>np(1 − p)</td><td>λ</td><td>(b − a)²/12</td><td>1/λ²</td><td>σ²</td></tr>
</table>
<div class="ex"><span class="label">例 4.2</span>　在例 4.1 中已求得 E(X) = 1，E(X²) = 2，求 D(X)。　<b>解：</b>D(X) = E(X²) − [E(X)]² = 2 − 1 = 1，标准差 σ(X) = 1。</div>
<div class="ex"><span class="label">例 4.3</span>　设 X ~ B(10, 0.3)，求 E(X)、D(X) 及 E(X²)。　<b>解：</b>E(X) = np = 10 × 0.3 = 3；D(X) = np(1 − p) = 10 × 0.3 × 0.7 = 2.1；E(X²) = D(X) + [E(X)]² = 2.1 + 9 = 11.1。</div>
<h3>4.2.5 切比雪夫不等式</h3>
<div class="def"><span class="label">定理 4.1（切比雪夫不等式）</span>　设随机变量 X 的数学期望 E(X) = μ 与方差 D(X) = σ² 都存在，则对任意正数 ε，有 <span class="formula">P{|X − μ| ≥ ε} ≤ σ² / ε²</span>，等价地 P{|X − μ| &lt; ε} ≥ 1 − σ² / ε²。</div>
<p>切比雪夫不等式表明：随机变量的方差越小，其取值集中在均值附近的概率就越大。例如设 E(X) = 10，D(X) = 4，取 ε = 5，则 P(5 &lt; X &lt; 15) = P{|X − 10| &lt; 5} ≥ 1 − 4/25 = 0.84。</p>
''')

    # ---- 第 4 页：4.3 协方差与相关系数 ----
    p.append(r'''
<h2><span class="num">4.3</span>协方差与相关系数</h2>
<h3>4.3.1 协方差</h3>
<p>对于二维随机变量 (X, Y)，除了分别研究 X 与 Y 的期望和方差外，还需要一个量来描述 X 与 Y 之间的相互关系。当 X 与 Y 相互独立时，E{[X − E(X)][Y − E(Y)]} = 0；当二者存在联系时，这个量通常不为零，因此用它来衡量两个随机变量的相关性。</p>
<div class="def"><span class="label">定义 4.3（协方差）</span>　称 <span class="formula">Cov(X, Y) = E{[X − E(X)][Y − E(Y)]}</span> 为随机变量 X 与 Y 的<b>协方差</b>，计算公式为 Cov(X, Y) = E(XY) − E(X)E(Y)。</div>
<p><b>协方差的性质：</b>（1）Cov(X, X) = D(X)；（2）Cov(X, Y) = Cov(Y, X)；（3）Cov(aX, bY) = ab·Cov(X, Y)（a, b 为常数）；（4）Cov(X<sub>1</sub> + X<sub>2</sub>, Y) = Cov(X<sub>1</sub>, Y) + Cov(X<sub>2</sub>, Y)；（5）Cov(X, C) = 0（C 为常数）；（6）若 X 与 Y 相互独立，则 Cov(X, Y) = 0。</p>
<h3>4.3.2 相关系数</h3>
<p>协方差的大小与 X、Y 所取的单位有关，不便于比较。为了消除量纲的影响，把协方差除以两个标准差，得到相关系数。</p>
<div class="def"><span class="label">定义 4.4（相关系数）</span>　称 <span class="formula">ρ<sub>XY</sub> = Cov(X, Y) / [√D(X)·√D(Y)]</span> 为 X 与 Y 的<b>相关系数</b>（又称线性相关系数），其中 D(X) &gt; 0，D(Y) &gt; 0。</div>
<p><b>相关系数的性质：</b>（1）|ρ<sub>XY</sub>| ≤ 1；（2）当且仅当存在常数 a、b（a ≠ 0）使 P(Y = aX + b) = 1 时，|ρ<sub>XY</sub>| = 1，此时 X 与 Y 以概率 1 存在线性关系；ρ = 1 时称完全正相关，ρ = −1 时称完全负相关；（3）ρ &gt; 0 时称正相关，ρ &lt; 0 时称负相关，ρ = 0 时称<b>不相关</b>。</p>
<div class="note"><span class="label">独立与不相关</span>　若 X 与 Y 相互独立，则一定不相关；但不相关不一定独立，因为不相关只说明二者没有线性关系，仍可能存在非线性关系。例如设 X 服从 U(−1, 1)，Y = X²，则 Cov(X, Y) = E(X³) − E(X)E(X²) = 0，但 Y 完全由 X 决定，二者并不独立。特别地，当 (X, Y) 服从二维正态分布时，X 与 Y 独立当且仅当 ρ<sub>XY</sub> = 0。</div>
<div class="ex"><span class="label">例 4.4</span>　设 (X, Y) 的分布律为：P(−1, −1) = 0.2，P(−1, 1) = 0.3，P(1, −1) = 0.3，P(1, 1) = 0.2。求 Cov(X, Y) 与 ρ<sub>XY</sub>。</div>
<p><b>解：</b>E(X) = (−1)(0.2 + 0.3) + 1 × (0.3 + 0.2) = 0，同理 E(Y) = 0；E(X²) = 1，E(Y²) = 1，故 D(X) = D(Y) = 1。E(XY) = (1)(0.2) + (−1)(0.3) + (−1)(0.3) + (1)(0.2) = −0.2，所以 Cov(X, Y) = −0.2 − 0 = −0.2，ρ<sub>XY</sub> = −0.2 / (1 × 1) = −0.2。</p>
<div class="ex"><span class="label">例 4.5</span>　设 X ~ N(1, 4)，Y ~ N(2, 9)，ρ<sub>XY</sub> = 0.5，求 Cov(X, Y) 与 D(X + Y)。　<b>解：</b>σ<sub>X</sub> = 2，σ<sub>Y</sub> = 3，Cov(X, Y) = ρσ<sub>X</sub>σ<sub>Y</sub> = 0.5 × 2 × 3 = 3；D(X + Y) = D(X) + D(Y) + 2Cov(X, Y) = 4 + 9 + 6 = 19。</p>
''')

    # ---- 第 5 页：4.4 大数定律 ----
    p.append(r'''
<h2><span class="num">4.4</span>大数定律</h2>
<h3>4.4.1 依概率收敛</h3>
<div class="def"><span class="label">定义 4.5（依概率收敛）</span>　设 X<sub>1</sub>, X<sub>2</sub>, …, X<sub>n</sub>, … 是一个随机变量序列，a 是一个常数。若对于任意正数 ε，都有 <span class="formula">lim<sub>n→∞</sub> P{|X<sub>n</sub> − a| &lt; ε} = 1</span>，则称序列 {X<sub>n</sub>} 依概率收敛于 a，记作 X<sub>n</sub> → a（P）。</div>
<p>依概率收敛的含义是：当 n 充分大时，X<sub>n</sub> 与 a 发生较大偏差的可能性很小。它不同于微积分中的普通极限，描述的是随机变量序列在概率意义下的稳定性。</p>
<h3>4.4.2 切比雪夫大数定律</h3>
<div class="def"><span class="label">定理 4.2（切比雪夫大数定律）</span>　设随机变量 X<sub>1</sub>, X<sub>2</sub>, …, X<sub>n</sub>, … 相互独立，各变量的方差都存在且存在常数 C，使 D(X<sub>k</sub>) ≤ C（k = 1, 2, …），则对任意 ε &gt; 0，有 lim<sub>n→∞</sub> P{ |(1/n)Σ X<sub>k</sub> − (1/n)Σ E(X<sub>k</sub>)| &lt; ε } = 1。</div>
<p>该定律说明：在方差有界的条件下，n 个相互独立随机变量的算术平均，当 n 充分大时依概率收敛于它们数学期望的算术平均。证明时对 (1/n)Σ X<sub>k</sub> 应用切比雪夫不等式即可。</p>
<h3>4.4.3 伯努利大数定律</h3>
<div class="def"><span class="label">定理 4.3（伯努利大数定律）</span>　设 n<sub>A</sub> 是 n 次独立重复试验中事件 A 发生的次数，p 是事件 A 在每次试验中发生的概率（0 &lt; p &lt; 1），则对任意 ε &gt; 0，有 lim<sub>n→∞</sub> P{ |n<sub>A</sub>/n − p| &lt; ε } = 1，即频率 n<sub>A</sub>/n 依概率收敛于概率 p。</div>
<p>伯努利大数定律从理论上说明了在大量重复独立试验中，事件发生的频率具有稳定性，频率稳定于概率。这正是“用频率估计概率”这一统计方法的理论依据，也说明了“概率是频率的稳定值”的直观含义。</p>
<h3>4.4.4 辛钦大数定律</h3>
<div class="def"><span class="label">定理 4.4（辛钦大数定律）</span>　设随机变量 X<sub>1</sub>, X<sub>2</sub>, …, X<sub>n</sub>, … 相互独立，服从同一分布，且具有数学期望 E(X<sub>k</sub>) = μ（k = 1, 2, …），则对任意 ε &gt; 0，有 lim<sub>n→∞</sub> P{ |(1/n)Σ X<sub>k</sub> − μ| &lt; ε } = 1。</div>
<p>与切比雪夫大数定律相比，辛钦大数定律<b>不要求方差存在</b>，但要求独立同分布。它表明：对独立同分布的随机变量，只要期望存在，样本均值在 n 充分大时就稳定于总体均值。这是数理统计中用样本均值估计总体均值的理论基础。</p>
<div class="note"><span class="label">大数定律与中心极限定理的区别</span>　大数定律回答的是“n 很大时，样本均值会稳定在什么值附近”的问题；中心极限定理回答的是“当 n 很大时，样本均值（或随机变量之和）的分布近似服从什么分布”的问题，后者不仅能给出近似值，还能估计误差。</div>
''')

    # ---- 第 6 页：4.5 中心极限定理 ----
    p.append(r'''
<h2><span class="num">4.5</span>中心极限定理</h2>
<h3>4.5.1 列维-林德伯格定理</h3>
<div class="def"><span class="label">定理 4.5（列维-林德伯格定理）</span>　设随机变量 X<sub>1</sub>, X<sub>2</sub>, …, X<sub>n</sub>, … 相互独立，服从同一分布，且 E(X<sub>i</sub>) = μ，D(X<sub>i</sub>) = σ² &gt; 0（i = 1, 2, …），则对于任意实数 x，有 <span class="formula">lim<sub>n→∞</sub> P{ [Σ<sub>i=1</sub><sup>n</sup> X<sub>i</sub> − nμ] / (σ√n) ≤ x } = Φ(x)</span>，其中 Φ(x) 是标准正态分布的分布函数。</div>
<p>该定理的意义是：无论各个 X<sub>i</sub> 服从什么分布，只要它们独立同分布且方差存在，n 个随机变量之和当 n 充分大时，其标准化形式近似服从标准正态分布 N(0, 1)。也即 ΣX<sub>i</sub> 近似服从 N(nμ, nσ²)。中心极限定理从理论上解释了为什么许多实际随机现象近似服从正态分布。</p>
<h3>4.5.2 棣莫弗-拉普拉斯定理</h3>
<div class="def"><span class="label">定理 4.6（棣莫弗-拉普拉斯定理）</span>　设随机变量 X<sub>n</sub> ~ B(n, p)（n = 1, 2, …），则对任意实数 x，有 <span class="formula">lim<sub>n→∞</sub> P{ (X<sub>n</sub> − np) / √[np(1 − p)] ≤ x } = Φ(x)</span>。</div>
<p>它是列维-林德伯格定理在二项分布情形下的特例：n 次独立重复试验中事件发生的次数 X<sub>n</sub> 可以看作 n 个服从 0-1 分布的独立随机变量之和。当 n 较大时，X<sub>n</sub> 近似服从正态分布 N(np, np(1 − p))。</p>
<div class="ex"><span class="label">例 4.6</span>　掷一枚均匀骰子 100 次，求点数之和 S 在 330 到 380 之间的概率的近似值。</div>
<p><b>解：</b>设 X<sub>i</sub> 为第 i 次掷出的点数，则 E(X<sub>i</sub>) = 3.5，D(X<sub>i</sub>) = (6² − 1)/12 = 35/12。于是 E(S) = 350，D(S) = 100 × 35/12 ≈ 291.67，σ(S) ≈ 17.08。由中心极限定理，S 近似服从 N(350, 291.67)。故</p>
<p style="text-align:center;"><span class="formula">P(330 ≤ S ≤ 380) ≈ Φ((380 − 350)/17.08) − Φ((330 − 350)/17.08) ≈ Φ(1.76) − Φ(−1.17) ≈ 0.9608 − 0.1210 = 0.8398</span></p>
<div class="ex"><span class="label">例 4.7</span>　某车间生产的一批零件，次品率为 0.1。任取 400 件，求其中次品数 X 不超过 50 的概率的近似值。</div>
<p><b>解：</b>X ~ B(400, 0.1)，np = 40，np(1 − p) = 36，σ = 6。由棣莫弗-拉普拉斯定理并作连续性修正：P(X ≤ 50) = P(X ≤ 50.5) ≈ Φ((50.5 − 40)/6) = Φ(1.75) ≈ 0.9599。</p>
''')

    # ---- 第 7 页：常见分布汇总与综合例题 ----
    p.append(r'''
<h2><span class="num">4.6</span>常见分布的数字特征汇总</h2>
<table>
<tr><th style="width:16%">分布</th><th style="width:36%">分布律或概率密度</th><th style="width:10%">E(X)</th><th style="width:12%">D(X)</th><th>备注</th></tr>
<tr><td>0-1 分布</td><td>P(X = 1) = p，P(X = 0) = 1 − p</td><td>p</td><td>p(1 − p)</td><td>X ~ B(1, p)</td></tr>
<tr><td>二项分布 B(n, p)</td><td>P(X = k) = C<sub>n</sub><sup>k</sup> p<sup>k</sup>(1 − p)<sup>n−k</sup>，k = 0, 1, …, n</td><td>np</td><td>np(1 − p)</td><td>n 次独立重复试验中成功的次数</td></tr>
<tr><td>泊松分布 P(λ)</td><td>P(X = k) = λ<sup>k</sup>e<sup>−λ</sup> / k!，k = 0, 1, 2, …</td><td>λ</td><td>λ</td><td>期望与方差相等</td></tr>
<tr><td>均匀分布 U(a, b)</td><td>f(x) = 1/(b − a)，a &lt; x &lt; b</td><td>(a + b)/2</td><td>(b − a)²/12</td><td>概率密度在区间上为常数</td></tr>
<tr><td>指数分布 E(λ)</td><td>f(x) = λe<sup>−λx</sup>，x &gt; 0（λ &gt; 0）</td><td>1/λ</td><td>1/λ²</td><td>具有无记忆性</td></tr>
<tr><td>正态分布 N(μ, σ²)</td><td>f(x) = [1/(√(2π)σ)]·e<sup>−(x−μ)²/(2σ²)</sup></td><td>μ</td><td>σ²</td><td>μ 决定位置，σ 决定形状</td></tr>
</table>
<h3>4.6.1 分布之间的关系</h3>
<ul>
<li>0-1 分布是二项分布 B(n, p) 在 n = 1 时的特例；n 个相互独立且都服从 0-1 分布的随机变量之和服从二项分布。</li>
<li>当 n 较大、p 较小时（通常 n ≥ 20，p ≤ 0.05），二项分布 B(n, p) 可用泊松分布 P(λ) 近似，其中 λ = np。</li>
<li>当 n 较大时，二项分布 B(n, p) 可用正态分布 N(np, np(1 − p)) 近似（棣莫弗-拉普拉斯定理）。</li>
<li>指数分布 E(λ) 是伽马分布的特例；n 个相互独立且都服从 E(λ) 的随机变量之和服从参数为 (n, λ) 的伽马分布。</li>
</ul>
<div class="ex"><span class="label">例 4.8</span>　设随机变量 X ~ N(2, 9)，求：（1）E(X)、D(X)；（2）E(2X + 3)、D(2X + 3)；（3）E(X²)。</div>
<p><b>解：</b>（1）μ = 2，σ² = 9，故 E(X) = 2，D(X) = 9。<br>（2）E(2X + 3) = 2E(X) + 3 = 7；D(2X + 3) = 2²D(X) = 36。<br>（3）E(X²) = D(X) + [E(X)]² = 9 + 4 = 13。</p>
<div class="ex"><span class="label">例 4.9</span>　设随机变量 X 的概率密度为 f(x) = 2x（0 &lt; x &lt; 1），求 E(X) 与 D(X)。</div>
<p><b>解：</b>E(X) = ∫<sub>0</sub><sup>1</sup> x·2x dx = 2/3；E(X²) = ∫<sub>0</sub><sup>1</sup> x²·2x dx = 1/2；D(X) = 1/2 − (2/3)² = 1/18。</p>
<div class="note"><span class="label">解题提示</span>　求方差时优先使用 D(X) = E(X²) − [E(X)]²；已知分布求 E(X²) 时，可直接用公式 E[g(X)] = Σg(x<sub>k</sub>)p<sub>k</sub> 或 ∫g(x)f(x)dx，不必先求 X² 的分布；对于正态分布、二项分布等常见分布，直接套用期望与方差公式最为简便。</div>
''')

    # ---- 第 8 页：本章小结与习题 ----
    p.append(r'''
<h2><span class="num">4.7</span>本章小结与课后习题</h2>
<h3>本章小结</h3>
<ul>
<li>数学期望描述随机变量取值的平均水平，E(X) = Σx<sub>k</sub>p<sub>k</sub>（离散型）或 ∫xf(x)dx（连续型）；期望的线性性质不要求独立性。</li>
<li>方差描述随机变量取值偏离均值的分散程度，D(X) = E{[X − E(X)]²} = E(X²) − [E(X)]²；独立随机变量之和的方差等于方差之和。</li>
<li>协方差 Cov(X, Y) = E(XY) − E(X)E(Y) 衡量两个变量的相关性，相关系数 ρ<sub>XY</sub> = Cov(X, Y)/(σ<sub>X</sub>σ<sub>Y</sub>) 满足 |ρ| ≤ 1；独立一定不相关，不相关不一定独立（二维正态分布除外）。</li>
<li>伯努利大数定律说明频率依概率收敛于概率；辛钦大数定律说明独立同分布随机变量的算术平均依概率收敛于数学期望。</li>
<li>列维-林德伯格定理说明独立同分布随机变量之和标准化后近似服从 N(0, 1)；棣莫弗-拉普拉斯定理给出了二项分布的正态近似。</li>
</ul>
<h3>课后习题</h3>
<ol>
<li>设 X 的分布律为 P(X = 0) = 0.3，P(X = 1) = 0.5，P(X = 2) = 0.2，求 E(X)、E(X²) 与 D(X)。</li>
<li>设 X ~ P(3)，求 E(X)、D(X) 与 E(X²)。</li>
<li>设 X ~ B(20, 0.4)，求 E(X) 与 D(X)。</li>
<li>设 X 与 Y 相互独立，E(X) = 2，D(X) = 3，E(Y) = −1，D(Y) = 4，求 E(2X − 3Y) 与 D(2X − 3Y)。</li>
<li>设 ρ<sub>XY</sub> = 0.8，D(X) = 9，D(Y) = 25，求 Cov(X, Y)。</li>
<li>将一枚均匀硬币抛掷 400 次，用中心极限定理求正面出现次数在 180 到 220 之间的概率的近似值。</li>
</ol>
<h3>参考答案</h3>
<table>
<tr><th style="width:8%">题号</th><th>答案要点</th></tr>
<tr><td>1</td><td>E(X) = 0 × 0.3 + 1 × 0.5 + 2 × 0.2 = 0.9；E(X²) = 0 + 0.5 + 0.8 = 1.3；D(X) = 1.3 − 0.81 = 0.49。</td></tr>
<tr><td>2</td><td>E(X) = λ = 3，D(X) = λ = 3，E(X²) = D(X) + [E(X)]² = 3 + 9 = 12。</td></tr>
<tr><td>3</td><td>E(X) = np = 8，D(X) = np(1 − p) = 20 × 0.4 × 0.6 = 4.8。</td></tr>
<tr><td>4</td><td>E(2X − 3Y) = 2 × 2 − 3 × (−1) = 7；由独立性，D(2X − 3Y) = 4D(X) + 9D(Y) = 12 + 36 = 48。</td></tr>
<tr><td>5</td><td>σ<sub>X</sub> = 3，σ<sub>Y</sub> = 5，Cov(X, Y) = ρσ<sub>X</sub>σ<sub>Y</sub> = 0.8 × 3 × 5 = 12。</td></tr>
<tr><td>6</td><td>X ~ B(400, 0.5)，E(X) = 200，D(X) = 100，σ = 10。P(180 ≤ X ≤ 220) ≈ Φ(2) − Φ(−2) = 2Φ(2) − 1 ≈ 0.9544；若作连续性修正，得 2Φ(2.05) − 1 ≈ 0.9596。</td></tr>
</table>
''')

    return p


# ---------------------------------------------------------------------------
# 文档清单、渲染与自检
# ---------------------------------------------------------------------------

def build_documents() -> list[dict]:
    def doc(filename, repo_name, title, footer, pages, cover, css_extra, min_cjk, keys):
        return {
            "filename": filename,
            "repo_name": repo_name,
            "title": title,
            "footer": footer,
            "html": mf.handout_document(
                title,
                css_extra,
                pages,
                cover,
                compact_pages=tuple(range(2, len(pages) + 2)),
            ),
            "sheets": len(pages) + 1,
            "min_cjk": min_cjk,
            "keys": keys,
        }

    return [
        doc(
            "讲义-计算机网络-第3章 数据链路层.pdf",
            "sample-network.pdf",
            "计算机网络 第3章 数据链路层 课程讲义",
            "《计算机网络》课程讲义 · 第 3 章 数据链路层",
            network_pages(),
            network_cover(),
            COVER_TIGHTEN,
            min_cjk=5000,
            keys=["计算机网络", "数据链路层", "CSMA/CD", "交换机", "后退 N 帧", "101001001"],
        ),
        doc(
            "讲义-高等数学-第2章 导数与微分.pdf",
            "sample-calculus.pdf",
            "高等数学 第2章 导数与微分 课程讲义",
            "《高等数学》课程讲义 · 第 2 章 导数与微分",
            calculus_pages(),
            calculus_cover(),
            theme_css("#0e4f56", "#1b7a7f", "#eef7f6", "#c9e2df"),
            min_cjk=3000,
            keys=["高等数学", "导数与微分", "链式法则", "拉格朗日中值定理", "莱布尼茨公式"],
        ),
        doc(
            "讲义-Python程序设计-第5章 函数与模块.pdf",
            "sample-python.pdf",
            "Python 程序设计 第5章 函数与模块 课程讲义",
            "《Python 程序设计》课程讲义 · 第 5 章 函数与模块",
            python_pages(),
            python_cover(),
            theme_css("#26336b", "#3d54a3", "#f0f3fb", "#d2daf0"),
            min_cjk=3200,
            keys=["Python 程序设计", "函数与模块", "lambda", "__name__", "汉诺塔", "lru_cache"],
        ),
        doc(
            "讲义-概率论与数理统计-第4章 随机变量的数字特征.pdf",
            "sample-probability.pdf",
            "概率论与数理统计 第4章 随机变量的数字特征 课程讲义",
            "《概率论与数理统计》课程讲义 · 第 4 章 随机变量的数字特征",
            probability_pages(),
            probability_cover(),
            theme_css("#55285f", "#7c4390", "#f7f1fa", "#e3d3eb"),
            min_cjk=3300,
            keys=["概率论与数理统计", "随机变量的数字特征", "数学期望", "方差", "中心极限定理", "相关系数"],
        ),
    ]


def main() -> int:
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8", errors="replace")
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    docs = build_documents()
    for d in docs:
        d["path"] = OUT_DIR / d["filename"]

    with sync_playwright() as p:
        browser = mf.launch_browser(p)
        try:
            for d in docs:
                mf.render_pdf(browser, d["html"], d["path"], d["footer"], MARGINS)
                print(f"[render] {d['path'].name}  ({d['path'].stat().st_size / 1024:.1f} KB)")
        finally:
            browser.close()

    REPO_SAMPLES_DIR.mkdir(parents=True, exist_ok=True)
    for d in docs:
        target = REPO_SAMPLES_DIR / d["repo_name"]
        shutil.copyfile(d["path"], target)
        print(f"[sample] {target.relative_to(REPO_SAMPLES_DIR.parents[1])}  ({target.stat().st_size / 1024:.1f} KB)")

    print("\n================ PDF 自检 ================")
    failures: list[str] = []
    for d in docs:
        path: Path = d["path"]
        res = mf.verify_pdf(path)
        ok = True
        if res["page_count"] != d["sheets"]:
            failures.append(f"{path.name}: 页数 {res['page_count']} ≠ 预期 {d['sheets']}（可能有页面内容溢出）")
            ok = False
        if res["total_cjk"] < d["min_cjk"]:
            failures.append(f"{path.name}: 中文字符数 {res['total_cjk']} < {d['min_cjk']}")
            ok = False
        if any(pg["bad"] for pg in res["pages"]):
            failures.append(f"{path.name}: 检测到替换字符或方框字符")
            ok = False
        if any(pg["cjk"] == 0 for pg in res["pages"]):
            failures.append(f"{path.name}: 存在未提取到中文的页面")
            ok = False
        if res["size_kb"] >= 1500:
            failures.append(f"{path.name}: 文件大小 {res['size_kb']:.1f} KB 超过 1.5 MB")
            ok = False
        n_pages = res["page_count"]
        for idx, text in enumerate(res["page_texts"], 1):
            if not re.search(rf"第\s*{idx}\s*页\s*/\s*共\s*{n_pages}\s*页", text):
                failures.append(f"{path.name}: 第 {idx} 页未找到页脚页码")
                ok = False
        normalized = re.sub(r"\s+", "", res["full_text"])
        for key in d["keys"]:
            if re.sub(r"\s+", "", key) not in normalized:
                failures.append(f"{path.name}: 缺少关键文本 {key!r}")
                ok = False

        print(f"\n[{ 'OK' if ok else 'FAIL' }] {path.name}  |  {res['page_count']} 页  |  {res['size_kb']:.1f} KB  |  提取字符 {res['total_chars']}（其中中文 {res['total_cjk']}）")
        for i, pg in enumerate(res["pages"], 1):
            print(f"   p{i:02d}: 字符 {pg['chars']:4d} / 中文 {pg['cjk']:3d} | {pg['head']}")

    if failures:
        print("\n自检失败：")
        for f in failures:
            print("  -", f)
        return 1
    print("\n全部讲义自检通过。")
    return 0


if __name__ == "__main__":
    sys.exit(main())
