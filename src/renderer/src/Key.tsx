export const icons = {
  previous: 'M6 5h2v14H6zM19 5v14L9 12z',
  next: 'M16 5h2v14h-2zM5 5v14l10-7z',
  play: 'M7 4.5v15l12-7.5z',
  pause: 'M7 5h3.5v14H7zM13.5 5H17v14h-3.5z',
  stop: 'M6 6h12v12H6z',
  earlier: 'M15 5l1.6 1.6L11.2 12l5.4 5.4L15 19l-7-7z',
  later: 'M9 5L7.4 6.6l5.4 5.4-5.4 5.4L9 19l7-7z',
  shrink: 'M3 5h18v14H3zm2 2v10h14V7zm6 4h7v5h-7z',
  expand: 'M4 4h7v2H7.4l4.3 4.3-1.4 1.4L6 7.4V11H4zm16 16h-7v-2h3.6l-4.3-4.3 1.4-1.4 4.3 4.3V13h2z',
  turn: 'M4 7h9v10H4zm2 2v6h5V9zM15 5a6 6 0 0 1 5 6h2l-3 4-3-4h2a4 4 0 0 0-3-4z'
}

export function Key(props: { label: string; icon: keyof typeof icons; onPress: () => void; disabled?: boolean; main?: boolean }) {
  return (
    <button
      className={props.main ? 'key key-main' : 'key'}
      aria-label={props.label}
      title={props.label}
      disabled={props.disabled}
      onClick={props.onPress}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d={icons[props.icon]} fillRule="evenodd" />
      </svg>
    </button>
  )
}
