import { useEffect, useMemo } from 'react'
import { useApp, type AnswerState, type DrawerState } from '../lib/store'
import type { PointFull, Question, QuestionType } from '../lib/types'
import { IconArrowRight, IconBook, IconCheck, IconPen, IconRefresh, IconX } from './Icons'
import './quiz.css'

const TYPE_LABEL: Record<QuestionType, string> = { single: '单选', multiple: '多选', judge: '判断', fill: '填空' }
const TYPE_ORDER: QuestionType[] = ['single', 'multiple', 'judge', 'fill']
const DIFF_CLASS: Record<string, string> = { 基础: 'qz-diff--base', 进阶: 'qz-diff--mid', 挑战: 'qz-diff--hard' }

const letterOf = (i: number) => String.fromCharCode(65 + i)

/** 标准答案的展示文本 */
function formatAnswer(q: Question): string {
  if (q.type === 'fill') return q.accepted?.[0] || ''
  if (q.type === 'judge') return q.answer?.[0] === 0 ? '正确' : '错误'
  return (q.answer || []).map(letterOf).join('、')
}

/** 作答内容的展示文本 */
function formatPicked(q: Question, value: number[] | string | undefined): string {
  if (value === undefined) return ''
  if (q.type === 'fill') return String(value).trim()
  return (value as number[]).map(letterOf).join('、')
}

function valueOf(q: Question, ans: AnswerState | undefined): number[] | string {
  if (ans) return ans.value
  return q.type === 'fill' ? '' : []
}

function verdictOf(pct: number): { pre: string; mark: string; post: string } {
  if (pct >= 90) return { pre: '掌握得', mark: '很扎实', post: '，可以放心进考场了。' }
  if (pct >= 70) return { pre: '整体不错，把', mark: '错题再过一遍', post: '就更稳了。' }
  if (pct >= 50) return { pre: '基础还在，', mark: '错题对应的知识点', post: '值得重点回看。' }
  return { pre: '这部分还比较生疏，建议先回到', mark: '导图和清单', post: '里过一遍。' }
}

function RegenToast() {
  return (
    <div className="qz-toast" role="status" aria-live="polite">
      <span className="qz-toast-dots" aria-hidden="true">
        <i />
        <i />
        <i />
      </span>
      出题智能体正在换一套新题…
    </div>
  )
}

export default function Quiz() {
  const quiz = useApp((s) => s.quiz)
  const pack = useApp((s) => s.pack)
  const quizSet = useApp((s) => s.quizSet)
  const quizCheck = useApp((s) => s.quizCheck)
  const quizNext = useApp((s) => s.quizNext)
  const quizRestart = useApp((s) => s.quizRestart)
  const quizRegenerate = useApp((s) => s.quizRegenerate)
  const quizJump = useApp((s) => s.quizJump)
  const openDrawer = useApp((s) => s.openDrawer)

  const pointById = useMemo(() => new Map<string, PointFull>((pack?.points || []).map((p) => [p.id, p])), [pack])

  const questions = quiz.questions
  const n = questions.length
  const index = n ? Math.max(0, Math.min(quiz.index, n - 1)) : 0
  const q = n ? questions[index] : null

  // 键盘操作：A–F / 1–6 选择，Enter 提交或进入下一题（焦点在输入框时交给输入框自己处理）
  useEffect(() => {
    if (!q || quiz.phase === 'done') return
    const ans = quiz.answers[q.id]
    const checked = Boolean(ans?.checked)
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return
      const target = e.target as HTMLElement | null
      const tag = target?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || target?.isContentEditable) return
      const value = ans?.value
      if (e.key === 'Enter') {
        if (checked) {
          e.preventDefault()
          quizNext()
          return
        }
        const can = q.type === 'fill' ? String(value ?? '').trim().length > 0 : Array.isArray(value) && value.length > 0
        if (can) {
          e.preventDefault()
          quizCheck(q.id)
        }
        return
      }
      if (checked || q.type === 'fill') return
      const k = e.key.toUpperCase()
      let idx = -1
      if (/^[A-F]$/.test(k)) idx = k.charCodeAt(0) - 65
      else if (/^[1-6]$/.test(k)) idx = Number(k) - 1
      if (idx < 0 || idx >= q.options.length) return
      e.preventDefault()
      if (q.type === 'multiple') {
        const cur = Array.isArray(value) ? value : []
        const next = cur.includes(idx) ? cur.filter((x) => x !== idx) : [...cur, idx].sort((a, b) => a - b)
        quizSet(q.id, next)
      } else {
        quizSet(q.id, [idx])
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [q, quiz.answers, quiz.phase, quizSet, quizCheck, quizNext])

  if (!n || !q) {
    return (
      <div className="qz-root">
        <div className="qz-empty panel">
          <span className="qz-empty-icon">
            <IconPen size={22} />
          </span>
          <h3>这套讲义的自测题还没有准备好。</h3>
          <p>{quiz.error ? `出题没有成功：${quiz.error}` : '出题智能体可能没有拿到可考查的知识点，重新出题试试，或换一份讲义。'}</p>
          <button
            type="button"
            className="btn btn-primary btn-lg"
            onClick={() => void quizRegenerate()}
            disabled={quiz.regenerating}
          >
            <IconRefresh size={17} />
            {quiz.regenerating ? '正在出题…' : '重新出题'}
          </button>
        </div>
      </div>
    )
  }

  if (quiz.phase === 'done') {
    return (
      <>
        <ReportView
          questions={questions}
          answers={quiz.answers}
          pointById={pointById}
          openDrawer={openDrawer}
          onRestart={quizRestart}
          onRegenerate={() => void quizRegenerate()}
          regenerating={quiz.regenerating}
          error={quiz.error}
        />
        {quiz.regenerating && <RegenToast />}
      </>
    )
  }

  const ans = quiz.answers[q.id]
  const value = valueOf(q, ans)
  const checked = Boolean(ans?.checked)
  const correct = Boolean(ans?.correct)
  const picked = Array.isArray(value) ? value : []
  const canSubmit = q.type === 'fill' ? String(value).trim().length > 0 : picked.length > 0
  const point = pointById.get(q.pointId)
  const isLast = index === n - 1
  const isMultiple = q.type === 'multiple'
  const missed = checked && !correct && isMultiple ? (q.answer || []).filter((x) => !picked.includes(x)) : []
  const extra = checked && !correct && isMultiple ? picked.filter((x) => !(q.answer || []).includes(x)) : []
  const fillAlts = q.type === 'fill' && q.accepted && q.accepted.length > 1 ? q.accepted.slice(1) : []

  const submit = () => {
    if (!checked && canSubmit) quizCheck(q.id)
  }
  const advance = () => quizNext()
  const select = (i: number) => {
    if (checked) return
    if (isMultiple) {
      const next = picked.includes(i) ? picked.filter((x) => x !== i) : [...picked, i].sort((a, b) => a - b)
      quizSet(q.id, next)
    } else {
      quizSet(q.id, [i])
    }
  }

  return (
    <div className="qz-root">
      <div className="qz-top">
        <div className="qz-top-left">
          <span className="qz-counter">
            第 <strong className="num">{index + 1}</strong> 题{' '}
            <span className="qz-counter-total">
              / 共 <span className="num">{n}</span> 题
            </span>
          </span>
          <span className="tag qz-type-tag">{TYPE_LABEL[q.type]}</span>
          <span className={`tag qz-diff ${DIFF_CLASS[q.difficulty] || 'qz-diff--base'}`}>{q.difficulty}</span>
        </div>
        {point && (
          <button
            type="button"
            className="btn btn-quiet btn-sm qz-point-link"
            onClick={() => openDrawer({ kind: 'point', pointId: q.pointId })}
            title="查看这个知识点的讲解"
          >
            <IconBook size={15} />
            <span className="qz-point-link-text">对应知识点：{point.title}</span>
          </button>
        )}
      </div>

      <div className="qz-progress" role="group" aria-label="答题进度">
        {questions.map((qq, i) => {
          const a = quiz.answers[qq.id]
          const state = a?.checked ? (a.correct ? 'ok' : 'bad') : i === index ? 'current' : 'todo'
          return (
            <button
              key={qq.id}
              type="button"
              className={`qz-seg qz-seg--${state}`}
              onClick={() => quizJump(i)}
              aria-label={`第 ${i + 1} 题${a?.checked ? (a.correct ? '，已答对' : '，已答错') : ''}`}
              aria-current={i === index ? 'step' : undefined}
              title={`第 ${i + 1} 题`}
            />
          )
        })}
      </div>

      <div className="qz-card" key={q.id}>
        <div className="qz-stem">
          <span className="qz-stem-no num">{String(index + 1).padStart(2, '0')}</span>
          <h2 className="qz-stem-text">{q.stem}</h2>
        </div>

        {isMultiple && !checked && <p className="qz-hint">多选题 · 选出所有正确选项</p>}

        {q.type === 'fill' ? (
          <div className={`qz-fill${checked ? (correct ? ' is-ok' : ' is-bad') : ''}`}>
            <label className="qz-fill-label" htmlFor={`qz-fill-${q.id}`}>
              在横线处填写答案
            </label>
            <input
              id={`qz-fill-${q.id}`}
              className="qz-fill-input"
              type="text"
              value={String(value)}
              onChange={(e) => quizSet(q.id, e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  if (checked) advance()
                  else submit()
                }
              }}
              disabled={checked}
              placeholder="在这里填写答案"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
            />
            {checked && fillAlts.length > 0 && <p className="qz-fill-alt">也可写作：{fillAlts.join(' / ')}</p>}
          </div>
        ) : (
          <div className={`qz-options${isMultiple ? ' is-multi' : ''}`} role="group" aria-label={isMultiple ? '多选题选项，可多选' : '选项'}>
            {q.options.map((opt, i) => {
              const selected = picked.includes(i)
              const isCorrectOpt = checked && (q.answer || []).includes(i)
              const isWrongPick = checked && selected && !isCorrectOpt
              const dim = checked && !isCorrectOpt && !selected
              const cls = [
                'qz-option',
                selected ? 'is-selected' : '',
                isCorrectOpt ? 'is-correct' : '',
                isWrongPick ? 'is-wrong' : '',
                dim ? 'is-dim' : '',
              ]
                .filter(Boolean)
                .join(' ')
              return (
                <button key={i} type="button" className={cls} disabled={checked} aria-pressed={selected} onClick={() => select(i)}>
                  <span className="qz-letter">{q.type === 'judge' ? (i === 0 ? '对' : '错') : letterOf(i)}</span>
                  <span className="qz-option-text">{opt}</span>
                  {isCorrectOpt && (
                    <span className="qz-opt-mark">
                      <IconCheck size={17} />
                    </span>
                  )}
                  {isWrongPick && (
                    <span className="qz-opt-mark is-bad">
                      <IconX size={17} />
                    </span>
                  )}
                </button>
              )
            })}
          </div>
        )}
      </div>

      {checked && (
        <div className={`qz-result ${correct ? 'is-ok' : 'is-bad'}`} role="status" aria-live="polite">
          <div className="qz-result-head">
            <span className="qz-result-icon">{correct ? <IconCheck size={15} /> : <IconX size={15} />}</span>
            <span className="qz-result-title">{correct ? '回答正确' : `回答错误，正确答案：${formatAnswer(q)}`}</span>
          </div>
          {!correct && (
            <p className="qz-result-sub">
              你的答案：{formatPicked(q, value) || '未作答'}
              {isMultiple && missed.length > 0 && <> · 漏选了 {missed.map(letterOf).join('、')}</>}
              {isMultiple && extra.length > 0 && <> · 多选了 {extra.map(letterOf).join('、')}</>}
            </p>
          )}
          {q.type === 'fill' && correct && q.accepted && q.accepted.length > 0 && (
            <p className="qz-result-sub">参考答案：{q.accepted[0]}</p>
          )}
          <div className="qz-explain">
            <span className="qz-explain-label">解析</span>
            <p className="qz-explain-text">{q.explanation}</p>
          </div>
          {point && (
            <div className="qz-result-actions">
              <button
                type="button"
                className="page-chip"
                onClick={() => openDrawer({ kind: 'page', page: point.page, quote: point.quote })}
              >
                翻回原文 P.{point.page}
              </button>
              <button type="button" className="btn btn-quiet btn-sm" onClick={() => openDrawer({ kind: 'point', pointId: q.pointId })}>
                <IconBook size={15} />
                看知识点讲解
              </button>
            </div>
          )}
        </div>
      )}

      <div className="qz-actions">
        {!checked ? (
          <>
            <button type="button" className="btn btn-primary btn-lg" disabled={!canSubmit} onClick={submit}>
              确认答案
            </button>
            <span className="qz-kbd-hint">
              按 <kbd>Enter</kbd> 提交
              {q.type !== 'fill' && (
                <>
                  {' '}
                  · 按 <kbd>A</kbd>–<kbd>{letterOf(q.options.length - 1)}</kbd> 选择
                </>
              )}
            </span>
          </>
        ) : (
          <>
            <button type="button" className="btn btn-primary btn-lg" onClick={advance}>
              {isLast ? '查看成绩' : '下一题'}
              <IconArrowRight size={17} />
            </button>
            <span className="qz-kbd-hint">
              按 <kbd>Enter</kbd> 继续
            </span>
          </>
        )}
      </div>

      {quiz.regenerating && <RegenToast />}
    </div>
  )
}

interface ReportProps {
  questions: Question[]
  answers: Record<string, AnswerState>
  pointById: Map<string, PointFull>
  openDrawer: (d: DrawerState) => void
  onRestart: () => void
  onRegenerate: () => void
  regenerating: boolean
  error: string | null
}

function ReportView({ questions, answers, pointById, openDrawer, onRestart, onRegenerate, regenerating, error }: ReportProps) {
  const total = questions.length
  const correctCount = questions.filter((qq) => answers[qq.id]?.correct).length
  const answered = questions.filter((qq) => answers[qq.id]?.checked).length
  const pct = total ? Math.round((correctCount / total) * 100) : 0
  const v = verdictOf(pct)
  const wrong = questions.filter((qq) => !answers[qq.id]?.correct)
  const typeStats = TYPE_ORDER.map((t) => {
    const qs = questions.filter((x) => x.type === t)
    return { type: t, total: qs.length, ok: qs.filter((x) => answers[x.id]?.correct).length }
  }).filter((s) => s.total > 0)

  return (
    <div className="qz-root qz-report">
      <section className="qz-report-head panel">
        <div className="qz-score">
          <div className="qz-score-num num">
            {correctCount}
            <span className="qz-score-slash">/</span>
            <span className="qz-score-total">{total}</span>
          </div>
          <div className="qz-score-meta">
            <p className="qz-score-line">
              答对 <strong className="num">{correctCount}</strong> 题 · 正确率 <strong className="num">{pct}%</strong>
            </p>
            <p className="qz-score-note">
              {answered < total ? `共 ${total} 题，有 ${total - answered} 题未作答（按答错计）` : `共 ${total} 题，已全部作答`}
            </p>
          </div>
        </div>
        <p className="qz-verdict">
          {v.pre}
          <span className="hiliter">{v.mark}</span>
          {v.post}
        </p>
        <div className="qz-type-stats">
          {typeStats.map((s) => (
            <span key={s.type} className={`qz-type-stat${s.ok === s.total ? ' is-full' : ''}`}>
              {TYPE_LABEL[s.type]}{' '}
              <span className="num">
                {s.ok}/{s.total}
              </span>
            </span>
          ))}
        </div>
      </section>

      <h3 className="qz-section-title">
        错题回顾 <span className="num qz-section-count">{wrong.length}</span>
      </h3>

      {wrong.length === 0 ? (
        <div className="qz-all-correct">
          <span className="qz-result-icon">
            <IconCheck size={15} />
          </span>
          全部答对，没有错题。可以回到清单里把没把握的知识点再看一眼。
        </div>
      ) : (
        <div className="qz-wrong-list">
          {wrong.map((qq, i) => {
            const a = answers[qq.id]
            const point = pointById.get(qq.pointId)
            const picked = a?.checked ? formatPicked(qq, a.value) : ''
            return (
              <article className="qz-wrong" key={qq.id}>
                <div className="qz-wrong-head">
                  <span className="qz-wrong-no num">{String(i + 1).padStart(2, '0')}</span>
                  <span className="tag">{TYPE_LABEL[qq.type]}</span>
                  <p className="qz-wrong-stem">{qq.stem}</p>
                </div>
                <div className="qz-wrong-answers">
                  <span className="qz-ans-pill is-bad">你的答案：{picked || '未作答'}</span>
                  <span className="qz-ans-pill is-ok">正确答案：{formatAnswer(qq)}</span>
                </div>
                <p className="qz-wrong-explain">{qq.explanation}</p>
                {point && (
                  <div className="qz-wrong-foot">
                    <button
                      type="button"
                      className="page-chip"
                      onClick={() => openDrawer({ kind: 'page', page: point.page, quote: point.quote })}
                    >
                      翻回原文 P.{point.page}
                    </button>
                    <button
                      type="button"
                      className="btn btn-quiet btn-sm"
                      onClick={() => openDrawer({ kind: 'point', pointId: qq.pointId })}
                    >
                      <IconBook size={15} />
                      查看知识点讲解
                    </button>
                  </div>
                )}
              </article>
            )
          })}
        </div>
      )}

      <div className="qz-report-actions">
        <button type="button" className="btn btn-ghost btn-lg" onClick={onRestart}>
          <IconRefresh size={17} />
          再做一次
        </button>
        <button type="button" className="btn btn-primary btn-lg" onClick={onRegenerate} disabled={regenerating}>
          {regenerating ? '正在重新出题…' : '换一套题'}
        </button>
        {error && (
          <span className="qz-error" role="alert">
            {error}
          </span>
        )}
      </div>
    </div>
  )
}
