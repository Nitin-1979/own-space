// Clickable star rating (out of `max`). Click the current value again to clear.
export function StarRating({
  value,
  max = 5,
  onChange,
}: {
  value: number
  max?: number
  onChange: (v: number) => void
}) {
  return (
    <div className="stars" role="radiogroup" aria-label="rating">
      {Array.from({ length: max }, (_, i) => i + 1).map((n) => (
        <button
          type="button"
          key={n}
          className={`star ${n <= value ? 'on' : ''}`}
          aria-label={`${n} star${n > 1 ? 's' : ''}`}
          onClick={() => onChange(n === value ? 0 : n)}
        >
          ★
        </button>
      ))}
      {value > 0 && <span className="stars-val">{value}/{max}</span>}
    </div>
  )
}
