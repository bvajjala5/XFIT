/**
 * The little "?" bubble: tap it on any tab and Uttar AI shows you around
 * the current page (anchored mini-tour), or explains the screen in chat
 * when the page has no tour stops.
 */
export default function HelpBubble({ onClick, className = '' }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label="Show me around this page"
      title="Show me around"
      className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full glass text-base font-black text-accent-ink shadow-lg transition-transform active:scale-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 ${className}`}
    >
      ?
    </button>
  );
}
