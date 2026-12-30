import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import { useApp } from '../lib/store'
import type { MapNode, MapNodeKind, Mastery, StudyPack } from '../lib/types'
import { IconDownload, IconFit, IconMinus, IconPlus, IconRefresh } from './Icons'
import './mindmap.css'

/* ------------------------------------------------------------------ */
/* 常量：与 tokens.css 保持一致（导出 SVG 时需要字面量颜色）            */
/* ------------------------------------------------------------------ */

const BRANCH = ['#1d3fbf', '#0c8578', '#d2631c', '#7738a6', '#987800', '#bf2a62'] as const
const BRANCH_SOFT = ['#e2e8fb', '#d9f1ee', '#fbe8da', '#efe3f8', '#f3eecb', '#f8e0ea'] as const
const C_INK = '#15181d'
const C_PAPER = '#fbfbf8'
const C_SURFACE = '#fcfcfa'
const C_LINE = '#d8dbd3'
const C_LINE_2 = '#c1c5bb'
const C_INK_3 = '#69717f'
const C_OK = '#0c8168'
const C_WARN = '#c9561a'
const C_BAD = '#bf332a'
const FONT_STACK = "'Archivo Variable', 'Noto Sans SC Variable', 'PingFang SC', 'Microsoft YaHei', sans-serif"

const ROOT_FS = 18
const GROUP_FS = 15
const BRANCH_FS = 13.5
const LEAF_FS = 13.5
const PAGE_FS = 11.5
const ROOT_H = 54
const GROUP_H = 40
const BRANCH_H = 34
const LEAF_H = 38
const LEAF_GAP = 10
const BRANCH_GAP = 12
const GROUP_GAP = 30
/** 列间距：[0] 占位，[1] 根→分组，[2] 分组→分支，[3] 分支→叶子 */
const HGAP = [0, 62, 44, 34, 0]
const MIN_K = 0.35
const MAX_K = 2.2
const FIT_PAD = 24

/* ------------------------------------------------------------------ */
/* 尺寸估算：不依赖 DOM 测量，导出 SVG 时同样准确                       */
/* ------------------------------------------------------------------ */

function charWidth(ch: string, fs: number): number {
  const code = ch.codePointAt(0) ?? 0
  if (ch === ' ') return fs * 0.3
  if (code >= 0x2e80) return fs
  if (ch >= 'A' && ch <= 'Z') return fs * 0.68
  if ((ch >= 'a' && ch <= 'z') || (ch >= '0' && ch <= '9')) return fs * 0.6
  return fs * 0.5
}

function textWidth(text: string, fs: number): number {
  let w = 0
  for (const ch of text) w += charWidth(ch, fs)
  return w * 1.03
}

function fitText(label: string, fs: number, maxW: number): string {
  const text = String(label ?? '').trim()
  if (textWidth(text, fs) <= maxW) return text
  const ell = fs // “…” 的估算宽度
  let out = ''
  let w = 0
  for (const ch of text) {
    const cw = charWidth(ch, fs) * 1.03
    if (w + cw + ell > maxW) break
    out += ch
    w += cw
  }
  return out.length ? out + '…' : text.slice(0, 1) + '…'
}

/* ------------------------------------------------------------------ */
/* 布局计算                                                            */
/* ------------------------------------------------------------------ */

interface LaidNode {
  key: string
  node: MapNode
  kind: MapNodeKind
  depth: number
  side: -1 | 0 | 1
  color: number
  w: number
  h: number
  x: number
  cy: number
  label: string
  page: number | null
  badgeW: number
  hiddenLeaves: number
  collapsed: boolean
  textW: number
  padX: number
}

interface LaidEdge {
  key: string
  d: string
  color: number
  width: number
  depth: number
  opacity: number
}

interface Layout {
  nodes: LaidNode[]
  edges: LaidEdge[]
  bbox: { x: number; y: number; w: number; h: number }
}

function computeLayout(pack: StudyPack, collapsed: Set<string>): Layout {
  const root = pack.map.root
  const pointById = new Map(pack.points.map((p) => [p.id, p]))

  const fullLeaves = new Map<string, number>()
  const countLeaves = (n: MapNode): number => {
    const c = n.kind === 'leaf' ? 1 : n.children.reduce((s, k) => s + countLeaves(k), 0)
    fullLeaves.set(n.id, c)
    return c
  }
  countLeaves(root)

  const measure = (node: MapNode, isCollapsed: boolean) => {
    if (node.kind === 'root') {
      const label = fitText(node.label, ROOT_FS, 240)
      const tw = textWidth(label, ROOT_FS)
      return { label, textW: tw, w: tw + 44, h: ROOT_H, padX: 22, badgeW: 0 }
    }
    if (node.kind === 'group' || node.kind === 'branch') {
      const isGroup = node.kind === 'group'
      const fs = isGroup ? GROUP_FS : BRANCH_FS
      const padX = isGroup ? 15 : 12
      const label = fitText(node.label, fs, isGroup ? 150 : 140)
      const tw = textWidth(label, fs)
      const badgeW = isCollapsed ? textWidth(`+${fullLeaves.get(node.id) ?? 0}`, 11) + 14 : 0
      const w = padX + tw + 8 + 8 + (isCollapsed ? 6 + badgeW : 0) + padX
      return { label, textW: tw, w, h: isGroup ? GROUP_H : BRANCH_H, padX, badgeW }
    }
    // leaf
    const label = fitText(node.label, LEAF_FS, 182)
    const tw = textWidth(label, LEAF_FS)
    const pt = node.pointId ? pointById.get(node.pointId) : undefined
    const pageW = pt ? textWidth(`P.${pt.page}`, PAGE_FS) : 0
    const w = 12 + 10 + 8 + tw + 8 + pageW + 10
    return { label, textW: tw, w, h: LEAF_H, padX: 12, badgeW: 0 }
  }

  const groups = root.children

  // 按“可见叶子数”均衡分配到左右两侧
  const visibleLeaves = (g: MapNode): number => {
    if (collapsed.has(g.id)) return 0
    return g.children.reduce((s, b) => s + (collapsed.has(b.id) ? 0 : (fullLeaves.get(b.id) ?? 0)), 0)
  }
  const info = groups.map((g, i) => ({ g, i, color: ((g.colorIndex ?? i) % 6 + 6) % 6, vis: visibleLeaves(g) }))
  const order = [...info].sort((a, b) => b.vis - a.vis || a.i - b.i)
  const sideOf = new Map<number, 1 | -1>()
  let sumR = 0
  let sumL = 0
  for (const it of order) {
    const s: 1 | -1 = sumR <= sumL ? 1 : -1
    sideOf.set(it.i, s)
    if (s === 1) sumR += it.vis
    else sumL += it.vis
  }

  const bySide: Record<number, LaidNode[]> = { 1: [], [-1]: [] }
  const kidsOf = new Map<string, MapNode[]>()
  const laid: LaidNode[] = []

  const place = (node: MapNode, depth: number, side: 1 | -1, color: number, top: number): { h: number; cy: number } => {
    const isCollapsed = collapsed.has(node.id)
    const kids = isCollapsed ? [] : node.children
    kidsOf.set(node.id, kids)
    const m = measure(node, isCollapsed)
    let cy: number
    let h: number
    if (!kids.length) {
      cy = top + m.h / 2
      h = m.h
    } else {
      const gap = node.kind === 'group' ? BRANCH_GAP : LEAF_GAP
      let cur = top
      const cys: number[] = []
      kids.forEach((k, i) => {
        const r = place(k, depth + 1, side, color, cur)
        cys.push(r.cy)
        cur += r.h + (i < kids.length - 1 ? gap : 0)
      })
      h = Math.max(cur - top, m.h)
      cy = (cys[0] + cys[cys.length - 1]) / 2
    }
    const item: LaidNode = {
      key: node.id,
      node,
      kind: node.kind,
      depth,
      side,
      color,
      w: m.w,
      h: m.h,
      x: 0,
      cy,
      label: m.label,
      page: node.pointId ? (pointById.get(node.pointId)?.page ?? null) : null,
      badgeW: m.badgeW,
      hiddenLeaves: fullLeaves.get(node.id) ?? 0,
      collapsed: isCollapsed,
      textW: m.textW,
      padX: m.padX,
    }
    laid.push(item)
    bySide[side].push(item)
    return { h, cy }
  }

  // 每一侧从上往下排；排完后整体垂直居中到根节点（y = 0）
  for (const s of [1, -1] as const) {
    const list = info.filter((it) => sideOf.get(it.i) === s)
    let cur = 0
    list.forEach((it, idx) => {
      const r = place(it.g, 1, s, it.color, cur)
      cur += r.h + (idx < list.length - 1 ? GROUP_GAP : 0)
    })
    const shift = -cur / 2
    for (const item of bySide[s]) item.cy += shift
  }

  // 根节点
  const rm = measure(root, false)
  const rootItem: LaidNode = {
    key: root.id,
    node: root,
    kind: 'root',
    depth: 0,
    side: 0,
    color: 0,
    w: rm.w,
    h: rm.h,
    x: -rm.w / 2,
    cy: 0,
    label: rm.label,
    page: null,
    badgeW: 0,
    hiddenLeaves: fullLeaves.get(root.id) ?? 0,
    collapsed: false,
    textW: rm.textW,
    padX: rm.padX,
  }
  laid.push(rootItem)
  kidsOf.set(root.id, collapsed.has(root.id) ? [] : root.children)

  // 分列：右侧左对齐向外展开，左侧右对齐向外展开
  for (const s of [1, -1] as const) {
    const items = bySide[s]
    if (!items.length) continue
    const colW: Record<number, number> = { 1: 0, 2: 0, 3: 0 }
    for (const it of items) colW[it.depth] = Math.max(colW[it.depth], it.w)
    let cursor = s === 1 ? rm.w / 2 + HGAP[1] : -(rm.w / 2 + HGAP[1])
    for (const d of [1, 2, 3]) {
      if (!colW[d]) continue
      for (const it of items) {
        if (it.depth !== d) continue
        it.x = s === 1 ? cursor : cursor - it.w
      }
      cursor += s * (colW[d] + HGAP[d + 1])
    }
  }

  // 连线：三次贝塞尔，从父节点朝向子节点的一侧出发
  const byKey = new Map(laid.map((n) => [n.key, n]))
  const edges: LaidEdge[] = []
  const addEdges = (parent: LaidNode) => {
    const kids = kidsOf.get(parent.key) ?? []
    for (const k of kids) {
      const child = byKey.get(k.id)
      if (!child) continue
      const s = child.side
      const x1 = s === 1 ? parent.x + parent.w : parent.x
      const x2 = s === 1 ? child.x : child.x + child.w
      const y1 = parent.cy
      const y2 = child.cy
      const dx = (x2 - x1) * 0.5
      const d = `M ${x1.toFixed(1)} ${y1.toFixed(1)} C ${(x1 + dx).toFixed(1)} ${y1.toFixed(1)}, ${(x2 - dx).toFixed(1)} ${y2.toFixed(1)}, ${x2.toFixed(1)} ${y2.toFixed(1)}`
      edges.push({
        key: `${parent.key}>${child.key}`,
        d,
        color: child.color,
        width: child.depth === 1 ? 2 : 1.6,
        depth: child.depth,
        opacity: child.kind === 'leaf' ? 0.6 : 0.9,
      })
      addEdges(child)
    }
  }
  addEdges(rootItem)

  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const n of laid) {
    minX = Math.min(minX, n.x)
    maxX = Math.max(maxX, n.x + n.w)
    minY = Math.min(minY, n.cy - n.h / 2)
    maxY = Math.max(maxY, n.cy + n.h / 2)
  }
  return {
    nodes: laid,
    edges,
    bbox: { x: minX, y: minY, w: Math.max(1, maxX - minX), h: Math.max(1, maxY - minY) },
  }
}

/* ------------------------------------------------------------------ */
/* 节点渲染                                                            */
/* ------------------------------------------------------------------ */

const MASTERY_LABEL: Record<Mastery, string> = { known: '已掌握', fuzzy: '模糊', unknown: '不会' }

function keyActivate(e: ReactKeyboardEvent<SVGGElement>, fn: () => void) {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault()
    e.stopPropagation()
    fn()
  }
}

interface NodeViewProps {
  n: LaidNode
  mastery?: Mastery
  onOpen: (pointId: string) => void
  onToggle: (id: string) => void
}

function NodeView({ n, mastery, onOpen, onToggle }: NodeViewProps) {
  const x = n.x
  const y = n.cy - n.h / 2
  const c = n.color
  const edgeStyle = { '--mm-c': BRANCH[c], '--mm-d': n.depth } as CSSProperties

  if (n.kind === 'root') {
    return (
      <g className="mm-node mm-root" transform={`translate(${x.toFixed(1)},${y.toFixed(1)})`} style={{ '--mm-d': 0 } as CSSProperties}>
        <rect width={n.w} height={n.h} rx={12} fill={C_INK} />
        <text x={n.w / 2} y={n.h / 2} dy="0.36em" textAnchor="middle" fontSize={ROOT_FS} fontWeight={800} fill={C_PAPER} letterSpacing="0.01em">
          {n.label}
        </text>
      </g>
    )
  }

  if (n.kind === 'leaf') {
    const pointId = n.node.pointId
    if (!pointId) return null
    const dotFill = mastery === 'known' ? C_OK : mastery === 'fuzzy' ? C_WARN : mastery === 'unknown' ? C_BAD : 'none'
    const dotStroke = mastery ? 'none' : C_LINE_2
    const pageLabel = n.page != null ? `P.${n.page}` : ''
    const activate = () => onOpen(pointId)
    const aria = `知识点：${n.node.label}，第 ${n.page ?? '?'} 页，${mastery ? MASTERY_LABEL[mastery] : '未标记'}`
    return (
      <g
        className="mm-node mm-leaf"
        data-interactive="true"
        tabIndex={0}
        role="button"
        aria-label={aria}
        transform={`translate(${x.toFixed(1)},${y.toFixed(1)})`}
        style={edgeStyle}
        onClick={activate}
        onKeyDown={(e) => keyActivate(e, activate)}
      >
        <rect className="mm-leaf-box" width={n.w} height={n.h} rx={8} fill={C_SURFACE} stroke={C_LINE} strokeWidth={1} />
        <circle cx={n.padX + 5} cy={n.h / 2} r={4} fill={dotFill} stroke={dotStroke} strokeWidth={1.5} />
        <text x={n.padX + 18} y={n.h / 2} dy="0.36em" fontSize={LEAF_FS} fontWeight={550} fill={C_INK}>
          {n.label}
        </text>
        {pageLabel && (
          <text x={n.w - 10} y={n.h / 2} dy="0.36em" textAnchor="end" fontSize={PAGE_FS} fontWeight={700} fill={C_INK_3} letterSpacing="0.02em">
            {pageLabel}
          </text>
        )}
      </g>
    )
  }

  // group / branch：可折叠
  const isGroup = n.kind === 'group'
  const fill = isGroup ? BRANCH[c] : BRANCH_SOFT[c]
  const fg = isGroup ? '#ffffff' : BRANCH[c]
  const fs = isGroup ? GROUP_FS : BRANCH_FS
  const chevX = n.padX + n.textW + 8 + 4
  const chevD = n.collapsed ? 'M -1.75 -3.2 L 1.9 0 L -1.75 3.2' : 'M -3.2 -1.75 L 0 1.9 L 3.2 -1.75'
  const badgeX = n.padX + n.textW + 8 + 8 + 6
  const toggle = () => onToggle(n.key)
  const aria = n.collapsed
    ? `${isGroup ? '分组' : '分支'}：${n.node.label}，已收起 ${n.hiddenLeaves} 个知识点，点击展开`
    : `${isGroup ? '分组' : '分支'}：${n.node.label}，点击收起`
  return (
    <g
      className={`mm-node ${isGroup ? 'mm-group' : 'mm-branch'}`}
      data-interactive="true"
      tabIndex={0}
      role="button"
      aria-expanded={!n.collapsed}
      aria-label={aria}
      transform={`translate(${x.toFixed(1)},${y.toFixed(1)})`}
      style={edgeStyle}
      onClick={toggle}
      onKeyDown={(e) => keyActivate(e, toggle)}
    >
      <rect className="mm-box" width={n.w} height={n.h} rx={isGroup ? 10 : 8} fill={fill} />
      <text x={n.padX} y={n.h / 2} dy="0.36em" fontSize={fs} fontWeight={isGroup ? 750 : 700} fill={fg}>
        {n.label}
      </text>
      <path
        d={chevD}
        transform={`translate(${chevX.toFixed(1)},${(n.h / 2).toFixed(1)})`}
        fill="none"
        stroke={fg}
        strokeOpacity={isGroup ? 0.85 : 0.75}
        strokeWidth={1.6}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {n.collapsed && n.hiddenLeaves > 0 && (
        <g>
          <rect x={badgeX} y={n.h / 2 - 9} width={n.badgeW} height={18} rx={9} fill={isGroup ? 'rgba(255,255,255,0.26)' : BRANCH[c]} />
          <text x={badgeX + n.badgeW / 2} y={n.h / 2} dy="0.36em" textAnchor="middle" fontSize={11} fontWeight={700} fill="#ffffff">
            +{n.hiddenLeaves}
          </text>
        </g>
      )}
    </g>
  )
}

/* ------------------------------------------------------------------ */
/* 主组件                                                              */
/* ------------------------------------------------------------------ */

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

interface View {
  x: number
  y: number
  k: number
}

export default function MindMap() {
  const pack = useApp((s) => s.pack)
  const mastery = useApp((s) => s.mastery)
  const openDrawer = useApp((s) => s.openDrawer)

  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set())
  const [view, setView] = useState<View>({ x: 0, y: 0, k: 1 })
  const [dragging, setDragging] = useState(false)

  const wrapRef = useRef<HTMLDivElement>(null)
  const svgRef = useRef<SVGSVGElement>(null)
  const viewRef = useRef(view)
  viewRef.current = view
  const userMovedRef = useRef(false)
  const dragRef = useRef<{ id: number; sx: number; sy: number; vx: number; vy: number } | null>(null)

  const fingerprint = pack?.fingerprint ?? ''
  const layout = useMemo(() => (pack ? computeLayout(pack, collapsed) : null), [pack, collapsed])
  const ready = layout !== null

  const fit = useCallback(() => {
    const wrap = wrapRef.current
    if (!wrap || !layout) return
    const vw = wrap.clientWidth
    const vh = wrap.clientHeight
    if (!vw || !vh) return
    const k = clamp(Math.min(1.05, (vw - FIT_PAD * 2) / layout.bbox.w, (vh - FIT_PAD * 2) / layout.bbox.h), MIN_K, MAX_K)
    const cx = layout.bbox.x + layout.bbox.w / 2
    const cy = layout.bbox.y + layout.bbox.h / 2
    setView({ x: vw / 2 - cx * k, y: vh / 2 - cy * k, k })
  }, [layout])

  // 换了一份讲义：收起状态清零并重新适应画布
  useEffect(() => {
    setCollapsed(new Set())
    userMovedRef.current = false
  }, [fingerprint])

  // 布局变化（首次出现 / 折叠展开 / 换讲义）时，若用户尚未手动移动画布则自动适应
  useEffect(() => {
    if (!ready || userMovedRef.current) return
    const raf = requestAnimationFrame(() => fit())
    return () => cancelAnimationFrame(raf)
  }, [ready, fit])

  // 容器尺寸变化时重新适应（仅限用户未手动操作过）
  useEffect(() => {
    const wrap = wrapRef.current
    if (!wrap || !ready) return
    const ro = new ResizeObserver(() => {
      if (!userMovedRef.current) fit()
    })
    ro.observe(wrap)
    return () => ro.disconnect()
  }, [ready, fit])

  // 滚轮缩放（以光标为中心）
  useEffect(() => {
    const svg = svgRef.current
    if (!svg || !ready) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const rect = svg.getBoundingClientRect()
      const px = e.clientX - rect.left
      const py = e.clientY - rect.top
      const v = viewRef.current
      const factor = Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0014))
      const nk = clamp(v.k * factor, MIN_K, MAX_K)
      if (nk === v.k) return
      const ratio = nk / v.k
      userMovedRef.current = true
      setView({ k: nk, x: px - (px - v.x) * ratio, y: py - (py - v.y) * ratio })
    }
    svg.addEventListener('wheel', onWheel, { passive: false })
    return () => svg.removeEventListener('wheel', onWheel)
  }, [ready])

  const zoomBy = (factor: number) => {
    const wrap = wrapRef.current
    if (!wrap) return
    const vw = wrap.clientWidth
    const vh = wrap.clientHeight
    const v = viewRef.current
    const nk = clamp(v.k * factor, MIN_K, MAX_K)
    if (nk === v.k) return
    const ratio = nk / v.k
    userMovedRef.current = true
    setView({ k: nk, x: vw / 2 - (vw / 2 - v.x) * ratio, y: vh / 2 - (vh / 2 - v.y) * ratio })
  }

  const onPointerDown = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (e.button !== 0) return
    if ((e.target as Element).closest('[data-interactive="true"]')) return
    const svg = svgRef.current
    if (!svg) return
    try {
      svg.setPointerCapture(e.pointerId)
    } catch {
      /* ignore */
    }
    dragRef.current = { id: e.pointerId, sx: e.clientX, sy: e.clientY, vx: viewRef.current.x, vy: viewRef.current.y }
    setDragging(true)
  }

  const onPointerMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    const d = dragRef.current
    if (!d || d.id !== e.pointerId) return
    const dx = e.clientX - d.sx
    const dy = e.clientY - d.sy
    if (Math.abs(dx) + Math.abs(dy) > 2) userMovedRef.current = true
    setView((v) => ({ ...v, x: d.vx + dx, y: d.vy + dy }))
  }

  const endDrag = (e: ReactPointerEvent<SVGSVGElement>) => {
    const d = dragRef.current
    if (d && d.id === e.pointerId) {
      dragRef.current = null
      setDragging(false)
    }
  }

  const toggleCollapse = (id: string) => {
    userMovedRef.current = false
    setCollapsed((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const expandAll = () => {
    userMovedRef.current = false
    setCollapsed(new Set())
  }

  const fitNow = () => {
    userMovedRef.current = false
    fit()
  }

  const downloadSvg = () => {
    const svg = svgRef.current
    if (!svg || !layout) return
    const pad = 40
    const W = Math.ceil(layout.bbox.w + pad * 2)
    const H = Math.ceil(layout.bbox.h + pad * 2)
    const bx = layout.bbox.x - pad
    const by = layout.bbox.y - pad
    const clone = svg.cloneNode(true) as SVGSVGElement
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
    clone.setAttribute('width', String(W))
    clone.setAttribute('height', String(H))
    clone.setAttribute('viewBox', `${bx.toFixed(1)} ${by.toFixed(1)} ${W} ${H}`)
    clone.removeAttribute('class')
    const scene = clone.querySelector('.mm-scene')
    scene?.setAttribute('transform', 'translate(0,0) scale(1)')
    const bg = document.createElementNS('http://www.w3.org/2000/svg', 'rect')
    bg.setAttribute('x', bx.toFixed(1))
    bg.setAttribute('y', by.toFixed(1))
    bg.setAttribute('width', String(W))
    bg.setAttribute('height', String(H))
    bg.setAttribute('fill', C_PAPER)
    clone.insertBefore(bg, clone.firstChild)
    const xml = new XMLSerializer().serializeToString(clone)
    const blob = new Blob([`<?xml version="1.0" encoding="UTF-8"?>\n${xml}`], { type: 'image/svg+xml;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = '知图-思维导图.svg'
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 2000)
  }

  const openPoint = useCallback(
    (pointId: string) => {
      openDrawer({ kind: 'point', pointId })
    },
    [openDrawer],
  )

  if (!pack || !layout) return null

  return (
    <div className="mm-wrap" ref={wrapRef}>
      <svg
        ref={svgRef}
        className={`mm-svg${dragging ? ' is-dragging' : ''}`}
        role="img"
        aria-label={`思维导图：${pack.doc.title}`}
        fontFamily={FONT_STACK}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
      >
        <g className="mm-scene" transform={`translate(${view.x.toFixed(2)},${view.y.toFixed(2)}) scale(${view.k.toFixed(4)})`}>
          <g className="mm-edges">
            {layout.edges.map((e) => (
              <path
                key={e.key}
                className="mm-edge"
                d={e.d}
                fill="none"
                stroke={BRANCH[e.color]}
                strokeWidth={e.width}
                strokeOpacity={e.opacity}
                strokeLinecap="round"
                pathLength={1}
                style={{ '--mm-d': e.depth } as CSSProperties}
              />
            ))}
          </g>
          <g className="mm-nodes">
            {layout.nodes.map((n) => (
              <NodeView key={n.key} n={n} mastery={n.node.pointId ? mastery[n.node.pointId] : undefined} onOpen={openPoint} onToggle={toggleCollapse} />
            ))}
          </g>
        </g>
      </svg>

      <div className="mm-toolbar" role="toolbar" aria-label="画布操作">
        <button type="button" className="mm-tool" title="放大" aria-label="放大" onClick={() => zoomBy(1.2)} disabled={view.k >= MAX_K - 0.001}>
          <IconPlus />
        </button>
        <button type="button" className="mm-tool" title="缩小" aria-label="缩小" onClick={() => zoomBy(1 / 1.2)} disabled={view.k <= MIN_K + 0.001}>
          <IconMinus />
        </button>
        <button type="button" className="mm-tool" title="适应画布" aria-label="适应画布" onClick={fitNow}>
          <IconFit />
        </button>
        <button type="button" className="mm-tool" title="展开全部" aria-label="展开全部" onClick={expandAll} disabled={collapsed.size === 0}>
          <IconRefresh />
        </button>
        <button type="button" className="mm-tool" title="下载 SVG" aria-label="下载 SVG" onClick={downloadSvg}>
          <IconDownload />
        </button>
      </div>

      <div className="mm-hint">拖动画布 · 滚轮缩放 · 点击知识点看讲解 · 点击分组可收起</div>

      <div className="mm-legend" aria-hidden="true">
        <span>
          <i className="lg-known" />
          已掌握
        </span>
        <span>
          <i className="lg-fuzzy" />
          模糊
        </span>
        <span>
          <i className="lg-unknown" />
          不会
        </span>
      </div>
    </div>
  )
}
