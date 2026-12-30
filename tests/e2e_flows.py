"""端到端测试（同时生成 README 用的截图）：

1. 上传非讲义 PDF（个人简历）→ 必须提示“暂不支持此功能”，不生成任何内容；
2. 上传《操作系统》讲义 → 七个智能体跑完 → 导图 / 清单 / 原文抽屉 / 审校报告 / 答题 / 成绩；
3. 移动端视口检查落地页是否横向溢出。

用法：先启动 `npm run dev`（127.0.0.1:5173），再运行 `python tests/e2e_flows.py`
依赖：Python Playwright + 本机 Edge（channel="msedge"）。
"""
import os
import sys
import time

from playwright.sync_api import sync_playwright

BASE = os.environ.get("ZHITU_BASE", "http://127.0.0.1:5173")
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = os.path.join(ROOT, "tests", "shots")
os.makedirs(SHOTS, exist_ok=True)

errors: list[str] = []


def attach(page):
    page.on("pageerror", lambda e: errors.append(f"pageerror: {e}"))
    page.on("console", lambda m: errors.append(f"console.{m.type}: {m.text}") if m.type == "error" else None)


def shot(page, name):
    page.screenshot(path=os.path.join(SHOTS, name), full_page=False)
    print("  shot:", name)


def main():
    ok = True
    with sync_playwright() as p:
        browser = p.chromium.launch(channel="msedge", headless=True)
        ctx = browser.new_context(viewport={"width": 1440, "height": 900}, device_scale_factor=1)
        page = ctx.new_page()
        attach(page)

        print("[1] 落地页")
        page.goto(BASE, wait_until="networkidle")
        page.wait_for_selector(".hero-title")
        assert "把讲义拆成" in page.inner_text(".hero-title")
        time.sleep(1.6)  # 等荧光笔划线与样张入场动画结束
        shot(page, "01-landing.png")

        print("[2] 上传非讲义（个人简历）→ 应提示 暂不支持此功能")
        page.set_input_files("input[type=file]", os.path.join(ROOT, "tests", "fixtures", "not-handout-resume.pdf"))
        page.wait_for_selector(".uns-title", timeout=60000)
        title = page.inner_text(".uns-title").strip()
        lead = page.inner_text(".uns-lead")
        print("  uns-title:", title, "|", lead[:40])
        assert title == "暂不支持此功能", title
        assert "个人简历" in lead
        assert page.locator(".kp").count() == 0
        assert page.locator(".strip-item.is-rejected").count() == 1
        assert page.locator(".strip-item.is-done").count() == 0
        time.sleep(0.4)
        shot(page, "02-unsupported.png")

        print("[3] 回到首页并上传《操作系统》讲义 → 生成复习包")
        page.click(".uns-actions .btn-primary")
        page.wait_for_selector(".hero-title")
        page.set_input_files("input[type=file]", os.path.join(ROOT, "tests", "fixtures", "handout-os.pdf"))
        page.wait_for_selector(".strip-item.is-running", timeout=30000)
        time.sleep(1.4)
        shot(page, "03-running.png")
        page.wait_for_selector(".result-head", timeout=180000)
        rh = page.inner_text(".rh-title")
        print("  result title:", rh, "|", page.inner_text(".ws-doc-meta"))
        assert "进程" in rh
        time.sleep(1.2)
        shot(page, "04-result-map.png")

        print("[3a] 审校报告抽屉")
        page.click(".rh-link")
        page.wait_for_selector(".drawer-review")
        time.sleep(0.4)
        shot(page, "05-review-drawer.png")
        page.click(".drawer-close")
        page.wait_for_selector(".drawer", state="detached")

        print("[3b] 知识点清单 + 原文抽屉")
        tabs = {t.inner_text().split("\n")[0]: t for t in page.locator(".tab").all()}
        print("  tabs:", list(tabs.keys()))
        tabs["知识点清单"].click()
        page.wait_for_selector(".kp")
        kp = page.locator(".kp").count()
        print("  knowledge points:", kp)
        assert kp >= 8
        time.sleep(0.3)
        shot(page, "06-result-list.png")
        page.locator(".kp-quote-link").first.click()
        page.wait_for_selector(".drawer-page")
        page.wait_for_function("() => { const c = document.querySelector('.pg-canvas'); return c && c.width > 100 }", timeout=15000)
        time.sleep(0.6)
        shot(page, "07-page-drawer.png")
        page.click(".drawer-close")
        page.wait_for_selector(".drawer", state="detached")

        print("[3c] 自测题：作答一题看反馈，再答完整套看成绩")
        tabs["自测题"].click()
        page.wait_for_selector(".tab-body")
        body = page.inner_text(".tab-body")
        assert "第 1 题" in body, body[:60]
        time.sleep(0.3)
        shot(page, "08-result-quiz.png")

        page.evaluate(
            """(async () => {
              const root = document.querySelector('.tab-body');
              const opt = [...root.querySelectorAll('button')].find(b => /opt/.test(b.className));
              if (opt) opt.click();
              await new Promise(r => setTimeout(r, 150));
              const confirm = [...document.querySelectorAll('.tab-body button')].find(b => b.innerText.trim() === '确认答案');
              if (confirm) confirm.click();
            })()"""
        )
        time.sleep(0.5)
        assert page.inner_text(".tab-body").count("解析") >= 1
        page.evaluate("window.scrollTo(0, document.querySelector('.tab-body').getBoundingClientRect().top + window.scrollY - 140)")
        time.sleep(0.3)
        shot(page, "09-quiz-feedback.png")
        page.evaluate("window.scrollTo(0, 0)")

        page.evaluate(
            """(async () => {
              for (let step = 0; step < 30; step++) {
                await new Promise(r => setTimeout(r, 180));
                const root = document.querySelector('.tab-body');
                if (root.innerText.includes('再做一次')) break;
                const input = root.querySelector('input');
                const opts = [...root.querySelectorAll('button')].filter(b => /opt/.test(b.className) && !b.disabled);
                if (input && !input.disabled) {
                  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
                  setter.call(input, '2');
                  input.dispatchEvent(new Event('input', { bubbles: true }));
                  await new Promise(r => setTimeout(r, 100));
                } else if (opts.length) {
                  opts[0].click();
                  await new Promise(r => setTimeout(r, 100));
                }
                const confirm = [...document.querySelectorAll('.tab-body button')].find(b => b.innerText.trim() === '确认答案' && !b.disabled);
                if (confirm) { confirm.click(); await new Promise(r => setTimeout(r, 220)); }
                const next = [...document.querySelectorAll('.tab-body button')].find(b => /下一题|查看成绩/.test(b.innerText));
                if (next) { next.click(); await new Promise(r => setTimeout(r, 220)); }
              }
            })()"""
        )
        time.sleep(0.5)
        report = page.inner_text(".tab-body")
        print("  report head:", report[:48].replace("\n", " "))
        assert "再做一次" in report and "错题回顾" in report
        page.evaluate("window.scrollTo(0, document.querySelector('.tab-body').getBoundingClientRect().top + window.scrollY - 120)")
        time.sleep(0.3)
        shot(page, "10-quiz-report.png")
        page.evaluate("window.scrollTo(0, 0)")

        print("[3d] 导出复习包（可离线打开/打印的 HTML，内嵌可再导入的数据）")
        with page.expect_download() as dl:
            page.get_by_role("button", name="导出复习包").click()
        d = dl.value
        export_path = os.path.join(SHOTS, "..", "_export_test.html")
        d.save_as(export_path)
        size = os.path.getsize(export_path)
        print("  export:", d.suggested_filename, size, "bytes")
        assert d.suggested_filename.startswith("知图复习包-") and d.suggested_filename.endswith(".html")
        assert size > 5000
        with open(export_path, encoding="utf-8") as f:
            exported = f.read()
        assert 'id="zhitu-pack-data"' in exported and "参考答案" in exported
        os.remove(export_path)

        print("[3e] 同一份讲义再跑一次 → 应命中服务端缓存（秒回、不花额度）")
        t0 = time.time()
        page.click(".ws-head .btn-ghost")
        page.wait_for_selector(".hero-title")
        page.set_input_files("input[type=file]", os.path.join(ROOT, "tests", "fixtures", "handout-os.pdf"))
        page.wait_for_selector(".result-head", timeout=60000)
        rerun_s = round(time.time() - t0, 1)
        cached_text = page.inner_text(".rh-cached") if page.locator(".rh-cached").count() else ""
        print("  rerun:", rerun_s, "s |", cached_text)
        assert "复用缓存" in cached_text, "第二次运行没有命中缓存"
        assert "7 处" in cached_text, f"应当 7 个环节都命中缓存：{cached_text}"
        assert rerun_s < 20, f"缓存命中后仍耗时 {rerun_s}s"

        print("[4] 移动端视口检查落地页")
        m = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2)
        mp = m.new_page()
        attach(mp)
        mp.goto(BASE, wait_until="networkidle")
        mp.wait_for_selector(".hero-title")
        overflow = mp.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
        print("  mobile horizontal overflow:", overflow, "px")
        assert overflow <= 1, f"mobile overflow {overflow}px"
        time.sleep(1.4)
        shot(mp, "11-mobile-landing.png")

        browser.close()

    if errors:
        print("\nBROWSER ERRORS:")
        for e in errors:
            print("  ", e)
        ok = False
    print("\nE2E", "PASS" if ok else "FAIL")
    sys.exit(0 if ok else 1)


if __name__ == "__main__":
    main()
