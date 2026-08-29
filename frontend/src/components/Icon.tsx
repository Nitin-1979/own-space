// Renders a category "symbol": an Iconify id like "mdi:food" (fetched as SVG
// from the free Iconify API) or a plain emoji/text. Falls back to a default.

const TEXT_COLOR = '#e6e8ee'

export function Icon({
  name,
  size = 20,
  color = TEXT_COLOR,
}: {
  name?: string | null
  size?: number
  color?: string
}) {
  if (!name) return <span style={{ fontSize: size, lineHeight: 1 }}>🏷️</span>
  if (name.includes(':')) {
    // Iconify id -> SVG endpoint (monochrome icons honor ?color=).
    const src = `https://api.iconify.design/${name}.svg?color=${encodeURIComponent(color)}`
    return (
      <img
        src={src}
        width={size}
        height={size}
        alt=""
        style={{ display: 'inline-block', verticalAlign: 'middle' }}
      />
    )
  }
  return <span style={{ fontSize: size, lineHeight: 1 }}>{name}</span>
}
