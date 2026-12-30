import { spokenText } from '#shared/utils/languages'

/** Puts spoken words in a rich-text box after `at` (else at its end) and returns the spot right after them. */
export function insertSpokenText(box: HTMLElement, at: Range | undefined, heard: string): Range {
  const spot = document.createRange()
  spot.selectNodeContents(box)
  if (at && box.contains(at.endContainer)) spot.setEnd(at.endContainer, at.endOffset)
  const node = document.createTextNode(spokenText(spot.toString(), heard))
  spot.collapse(false)
  spot.insertNode(node)
  spot.setStartAfter(node)
  spot.collapse(true)
  // Move the visible cursor along, but do not take the focus: on a phone that opens the keyboard.
  if (document.activeElement === box) {
    const sel = document.getSelection()
    sel?.removeAllRanges()
    sel?.addRange(spot)
  }
  return spot.cloneRange()
}
