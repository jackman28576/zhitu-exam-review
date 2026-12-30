import type { ReactNode, SVGProps } from 'react'
import type { AgentId } from '../lib/types'

type P = SVGProps<SVGSVGElement> & { size?: number }

function Svg({ size = 20, children, ...rest }: P) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...rest}
    >
      {children}
    </svg>
  )
}

export function LogoMark({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <rect width="64" height="64" rx="14" fill="#1d3fbf" />
      <path d="M16 32h13M29 32c8 0 8-12 16-12M29 32c8 0 8 12 16 12" fill="none" stroke="#fbfbf8" strokeWidth="4" strokeLinecap="round" />
      <circle cx="16" cy="32" r="5" fill="#f4e43a" />
      <circle cx="47" cy="20" r="4.5" fill="#fbfbf8" />
      <circle cx="47" cy="44" r="4.5" fill="#fbfbf8" />
    </svg>
  )
}

export const IconUpload = (p: P) => (
  <Svg {...p}>
    <path d="M12 16V4" />
    <path d="m7 9 5-5 5 5" />
    <path d="M4 16v2.5A1.5 1.5 0 0 0 5.5 20h13a1.5 1.5 0 0 0 1.5-1.5V16" />
  </Svg>
)

export const IconLink = (p: P) => (
  <Svg {...p}>
    <path d="M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1.2 1.2" />
    <path d="M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1.2-1.2" />
  </Svg>
)

export const IconArrowRight = (p: P) => (
  <Svg {...p}>
    <path d="M4 12h15" />
    <path d="m13 6 6 6-6 6" />
  </Svg>
)

export const IconArrowLeft = (p: P) => (
  <Svg {...p}>
    <path d="M20 12H5" />
    <path d="m11 6-6 6 6 6" />
  </Svg>
)

export const IconCheck = (p: P) => (
  <Svg {...p}>
    <path d="m5 12.5 4.5 4.5L19 7.5" />
  </Svg>
)

export const IconX = (p: P) => (
  <Svg {...p}>
    <path d="M6 6l12 12M18 6 6 18" />
  </Svg>
)

export const IconPlus = (p: P) => (
  <Svg {...p}>
    <path d="M12 5v14M5 12h14" />
  </Svg>
)

export const IconMinus = (p: P) => (
  <Svg {...p}>
    <path d="M5 12h14" />
  </Svg>
)

export const IconFit = (p: P) => (
  <Svg {...p}>
    <path d="M4 9V5.5A1.5 1.5 0 0 1 5.5 4H9" />
    <path d="M15 4h3.5A1.5 1.5 0 0 1 20 5.5V9" />
    <path d="M20 15v3.5a1.5 1.5 0 0 1-1.5 1.5H15" />
    <path d="M9 20H5.5A1.5 1.5 0 0 1 4 18.5V15" />
    <circle cx="12" cy="12" r="2.2" />
  </Svg>
)

export const IconDownload = (p: P) => (
  <Svg {...p}>
    <path d="M12 4v12" />
    <path d="m7 11 5 5 5-5" />
    <path d="M4 20h16" />
  </Svg>
)

export const IconRefresh = (p: P) => (
  <Svg {...p}>
    <path d="M20 11a8 8 0 0 0-14.6-4.4L4 8" />
    <path d="M4 4v4h4" />
    <path d="M4 13a8 8 0 0 0 14.6 4.4L20 16" />
    <path d="M20 20v-4h-4" />
  </Svg>
)

export const IconChevronRight = (p: P) => (
  <Svg {...p}>
    <path d="m9 6 6 6-6 6" />
  </Svg>
)

export const IconChevronLeft = (p: P) => (
  <Svg {...p}>
    <path d="m15 6-6 6 6 6" />
  </Svg>
)

export const IconChevronDown = (p: P) => (
  <Svg {...p}>
    <path d="m6 9 6 6 6-6" />
  </Svg>
)

export const IconEye = (p: P) => (
  <Svg {...p}>
    <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" />
    <circle cx="12" cy="12" r="2.8" />
  </Svg>
)

export const IconFileText = (p: P) => (
  <Svg {...p}>
    <path d="M7 3.5h7l4 4V19a1.5 1.5 0 0 1-1.5 1.5h-9.5A1.5 1.5 0 0 1 5.5 19V5A1.5 1.5 0 0 1 7 3.5Z" />
    <path d="M14 3.5v4h4" />
    <path d="M8.5 12h7M8.5 15.5h5" />
  </Svg>
)

export const IconShield = (p: P) => (
  <Svg {...p}>
    <path d="M12 3.5 5 6v5.2c0 4.3 2.8 7.6 7 9.3 4.2-1.7 7-5 7-9.3V6l-7-2.5Z" />
    <path d="m8.8 12 2.2 2.2 4.2-4.4" />
  </Svg>
)

export const IconExternal = (p: P) => (
  <Svg {...p}>
    <path d="M13 5h6v6" />
    <path d="M19 5 10 14" />
    <path d="M18 14v4.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 4 18.5v-11A1.5 1.5 0 0 1 5.5 6H10" />
  </Svg>
)

export const IconSearch = (p: P) => (
  <Svg {...p}>
    <circle cx="11" cy="11" r="6.5" />
    <path d="m16 16 4.5 4.5" />
  </Svg>
)

export const IconPen = (p: P) => (
  <Svg {...p}>
    <path d="M4 20l1-4.5L16.5 4a2.1 2.1 0 0 1 3 0l.5.5a2.1 2.1 0 0 1 0 3L8.5 19 4 20Z" />
    <path d="m14.5 6 3.5 3.5" />
  </Svg>
)

export const IconBook = (p: P) => (
  <Svg {...p}>
    <path d="M4 5.5A1.5 1.5 0 0 1 5.5 4H10a2 2 0 0 1 2 2v14a2 2 0 0 0-2-2H4V5.5Z" />
    <path d="M20 5.5A1.5 1.5 0 0 0 18.5 4H14a2 2 0 0 0-2 2v14a2 2 0 0 1 2-2h6V5.5Z" />
  </Svg>
)

/* ---------- 七个智能体的专属图标 ---------- */

const AGENT_PATHS: Record<AgentId, ReactNode> = {
  // 识卷：印章与核对
  gate: (
    <>
      <circle cx="11" cy="11" r="6.5" />
      <path d="m8.3 11.2 2 2 3.5-3.8" />
      <path d="m19.5 19.5-2.2-2.2" />
    </>
  ),
  // 拆章：带编号的分节
  outline: (
    <>
      <path d="M4 6.5h3M4 12h3M4 17.5h3" />
      <path d="M10.5 6.5H20M10.5 12H20M10.5 17.5H16" />
    </>
  ),
  // 提炼：漏斗筛选
  extract: (
    <>
      <path d="M4 5h16l-6 7.2v5.3l-4 2v-7.3L4 5Z" />
    </>
  ),
  // 归图：节点与分支
  map: (
    <>
      <circle cx="5.5" cy="12" r="2.2" />
      <circle cx="18.5" cy="6" r="2.2" />
      <circle cx="18.5" cy="18" r="2.2" />
      <path d="M7.7 12h2.3c3 0 3-6 6-6h.3M10 12c3 0 3 6 6 6h.3" />
    </>
  ),
  // 开讲：对话气泡与文字
  explain: (
    <>
      <path d="M4 6.5A2.5 2.5 0 0 1 6.5 4h11A2.5 2.5 0 0 1 20 6.5v7a2.5 2.5 0 0 1-2.5 2.5H11l-4.5 3.5V16H6.5A2.5 2.5 0 0 1 4 13.5v-7Z" />
      <path d="M8 8.5h8M8 11.5h5" />
    </>
  ),
  // 出题：写字板与勾选
  quiz: (
    <>
      <rect x="5" y="4.5" width="14" height="16" rx="2" />
      <path d="M9 4.5v2h6v-2" />
      <path d="m8.5 13 2 2 4.5-4.5" />
    </>
  ),
  // 审校：盾牌与勾选
  review: (
    <>
      <path d="M12 3.5 5 6v5.2c0 4.3 2.8 7.6 7 9.3 4.2-1.7 7-5 7-9.3V6l-7-2.5Z" />
      <path d="m8.8 12 2.2 2.2 4.2-4.4" />
    </>
  ),
}

export function AgentGlyph({ id, size = 20, ...rest }: P & { id: AgentId }) {
  return <Svg size={size} {...rest}>{AGENT_PATHS[id]}</Svg>
}
