const overlays = '[role="dialog"][data-state="open"], [role="dialog"][aria-modal="true"], [role="alertdialog"], [data-radix-dialog-content], [data-vaul-drawer], dialog[open]'

// A tour can intentionally highlight a control inside a sheet. Let that sheet
// host the step and remain open until navigation unmounts it.
export function tourBlocked(doc, selector, departingHost = null) {
  if (doc.body.dataset.checkinOpen === 'true') return true
  return Array.from(doc.querySelectorAll(overlays)).some(el => {
    if (el === departingHost || el.dataset.state === 'closed' || el.closest('[aria-label^="Tour:"]')) return false
    if (selector && el.querySelector(selector)) return false
    const style = doc.defaultView.getComputedStyle(el)
    if (style.display === 'none' || style.visibility === 'hidden') return false
    const rect = el.getBoundingClientRect()
    return rect.width > 0 && rect.height > 0
  })
}
