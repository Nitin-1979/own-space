import { useRef } from 'react'
import { numberedTextItems } from '../numberedText'

function editableLines(value: unknown): string[] {
  if (value === null || value === undefined || value === '') return ['']
  return String(value).replace(/\r\n?/g, '\n').split('\n')
}

export function NumberedTextInput({
  value,
  onChange,
  label = 'Numbered text',
  required = false,
}: {
  value: unknown
  onChange: (value: string) => void
  label?: string
  required?: boolean
}) {
  const inputRefs = useRef<Array<HTMLInputElement | null>>([])
  const lines = editableLines(value)
  const hasValue = lines.some((line) => line.trim())

  function emit(next: string[]) {
    onChange(next.join('\n'))
  }

  function focusLine(index: number, position?: number) {
    requestAnimationFrame(() => {
      const input = inputRefs.current[index]
      if (!input) return
      input.focus()
      const cursor = position ?? input.value.length
      input.setSelectionRange(cursor, cursor)
    })
  }

  function addLine(after = lines.length - 1) {
    const next = [...lines]
    next.splice(after + 1, 0, '')
    emit(next)
    focusLine(after + 1, 0)
  }

  function removeLine(index: number) {
    if (lines.length === 1) {
      emit([''])
      focusLine(0, 0)
      return
    }
    const next = [...lines]
    next.splice(index, 1)
    emit(next)
    focusLine(Math.max(0, index - 1))
  }

  return (
    <div className="numbered-text-control">
      <ol className="numbered-text-editor">
        {lines.map((line, index) => (
          <li key={index}>
            <div className="numbered-text-row">
              <input
                ref={(node) => {
                  inputRefs.current[index] = node
                }}
                type="text"
                value={line}
                required={required && !hasValue && index === 0}
                aria-label={`${label}, item ${index + 1}`}
                placeholder={index === 0 ? 'Enter the first item' : 'Enter another item'}
                onChange={(event) => {
                  const next = [...lines]
                  next[index] = event.target.value
                  emit(next)
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault()
                    const input = event.currentTarget
                    const start = input.selectionStart ?? line.length
                    const end = input.selectionEnd ?? start
                    const next = [...lines]
                    next.splice(index, 1, line.slice(0, start), line.slice(end))
                    emit(next)
                    focusLine(index + 1, 0)
                  } else if (event.key === 'Backspace' && line === '' && lines.length > 1) {
                    event.preventDefault()
                    removeLine(index)
                  } else if (event.key === 'ArrowUp' && index > 0) {
                    event.preventDefault()
                    focusLine(index - 1)
                  } else if (event.key === 'ArrowDown' && index < lines.length - 1) {
                    event.preventDefault()
                    focusLine(index + 1)
                  }
                }}
                onPaste={(event) => {
                  const pasted = event.clipboardData.getData('text')
                  if (!/[\r\n]/.test(pasted)) return
                  event.preventDefault()
                  const input = event.currentTarget
                  const start = input.selectionStart ?? line.length
                  const end = input.selectionEnd ?? start
                  const chunks = pasted.replace(/\r\n?/g, '\n').split('\n')
                  const inserted = [
                    line.slice(0, start) + chunks[0],
                    ...chunks.slice(1, -1),
                    chunks[chunks.length - 1] + line.slice(end),
                  ]
                  const next = [...lines]
                  next.splice(index, 1, ...inserted)
                  emit(next)
                  const lastIndex = index + inserted.length - 1
                  focusLine(lastIndex, chunks[chunks.length - 1].length)
                }}
              />
              <button
                type="button"
                className="numbered-text-remove link danger"
                aria-label={`Remove item ${index + 1}`}
                title="Remove item"
                onClick={() => removeLine(index)}
              >
                ×
              </button>
            </div>
          </li>
        ))}
      </ol>
      <button type="button" className="numbered-text-add link" onClick={() => addLine()}>
        + Add item
      </button>
      <small className="numbered-text-help">Numbering is automatic.</small>
    </div>
  )
}

export function NumberedTextDisplay({ value }: { value: unknown }) {
  const items = numberedTextItems(value)
  if (items.length === 0) return <>—</>
  return (
    <span className="numbered-text-list" role="list">
      {items.map((item, index) => (
        <span className="numbered-text-item" role="listitem" key={`${index}-${item}`}>
          <span className="numbered-text-index" aria-hidden="true">{index + 1}.</span>
          <span>{item}</span>
        </span>
      ))}
    </span>
  )
}
