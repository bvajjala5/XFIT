const SIZES = {
  xs: { mark: 'w-7' },
  sm: { mark: 'w-10' },
  md: { mark: 'w-16' },
  lg: { mark: 'w-28' },
}

/**
 * The app's loading mark: the barbell logo drawn straight on the wallpaper,
 * with the U in the middle spinning. No tile or box behind it.
 */
export default function BrandLoader({ size = 'md', className = '', label }) {
  const s = SIZES[size] ?? SIZES.md
  return (
    <div
      className={`flex flex-col items-center gap-3 ${className}`}
      role={label ? 'status' : undefined}
      aria-live={label ? 'polite' : undefined}
      aria-hidden={label ? undefined : 'true'}
    >
      <span className={`brand-loader shrink-0 ${s.mark}`}>
        <span className="brand-loader-frame" />
        <span className="brand-loader-u" />
      </span>
      {label && <p className="text-sm text-muted-foreground">{label}</p>}
    </div>
  )
}
