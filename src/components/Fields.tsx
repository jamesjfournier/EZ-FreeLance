import { useEffect, useRef, useState, type ChangeEvent, type KeyboardEvent } from 'react'
import { formatPlainNumber } from '../format'

export function useDraftText(value: string, commit: (next: string) => void) {
  const [text, setText] = useState(value)
  const focused = useRef(false)

  useEffect(() => {
    if (!focused.current) setText(value)
  }, [value])

  return {
    value: text,
    onFocus: () => {
      focused.current = true
    },
    onChange: (event: ChangeEvent<HTMLInputElement>) => {
      const next = event.target.value
      setText(next)
      if (next.trim()) commit(next)
    },
    onBlur: () => {
      focused.current = false
      const next = text.trim()
      if (!next) {
        setText(value)
        return
      }
      commit(next)
      setText(next)
    },
  }
}

export function DraftText({
  value,
  onCommit,
  className,
  ariaLabel,
  placeholder,
  autoFocus = false,
  onFocused,
}: {
  value: string
  onCommit: (next: string) => void
  className?: string
  ariaLabel: string
  placeholder?: string
  autoFocus?: boolean
  onFocused?: () => void
}) {
  const draft = useDraftText(value, onCommit)
  const ref = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!autoFocus || !ref.current) return
    ref.current.focus()
    ref.current.select()
    onFocused?.()
  }, [autoFocus])

  return (
    <input
      ref={ref}
      className={className}
      aria-label={ariaLabel}
      placeholder={placeholder}
      spellCheck={false}
      {...draft}
    />
  )
}

export function DecimalInput({
  value,
  onCommit,
  min = 0,
  max = 100000,
  emptyBlur = 'zero',
  ariaLabel,
  className,
  onEnter,
}: {
  value: number
  onCommit: (value: number) => void
  min?: number
  max?: number
  emptyBlur?: 'zero' | 'revert'
  ariaLabel: string
  className?: string
  onEnter?: () => void
}) {
  const [text, setText] = useState(() => formatPlainNumber(value))
  const [focused, setFocused] = useState(false)

  useEffect(() => {
    if (!focused) setText(formatPlainNumber(value))
  }, [value, focused])

  function commitFrom(raw: string, blur: boolean) {
    const trimmed = raw.trim()
    if (!trimmed || trimmed === '.') {
      if (emptyBlur === 'zero') onCommit(min)
      if (blur && emptyBlur === 'revert') setText(formatPlainNumber(value))
      return
    }
    if (!/^\d*\.?\d*$/.test(trimmed)) return
    const parsed = Number(trimmed.endsWith('.') ? trimmed.slice(0, -1) : trimmed)
    if (!Number.isFinite(parsed)) return
    const rounded = Math.round(parsed * 100) / 100
    if (rounded < min || rounded > max) {
      if (blur) {
        const clamped = Math.min(max, Math.max(min, rounded))
        onCommit(clamped)
        setText(formatPlainNumber(clamped))
      }
      return
    }
    onCommit(rounded)
    if (blur) setText(formatPlainNumber(rounded))
  }

  return (
    <input
      className={className}
      inputMode="decimal"
      aria-label={ariaLabel}
      spellCheck={false}
      value={text}
      onFocus={(event) => {
        setFocused(true)
        event.currentTarget.select()
      }}
      onChange={(event) => {
        const next = event.target.value
        if (next && !/^\d*\.?\d*$/.test(next)) return
        setText(next)
        commitFrom(next, false)
      }}
      onBlur={() => {
        setFocused(false)
        commitFrom(text, true)
      }}
      onKeyDown={(event: KeyboardEvent<HTMLInputElement>) => {
        if (event.key === 'Enter') {
          event.preventDefault()
          event.currentTarget.blur()
          onEnter?.()
        }
      }}
    />
  )
}
