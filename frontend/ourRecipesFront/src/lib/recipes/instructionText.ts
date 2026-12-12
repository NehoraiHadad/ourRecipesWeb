// Strip list numbering consistently on screen, in the action model and in narration.
// Keep ranges and decimals intact, including "1.5" and "2-3".
export function instructionText(line: string) {
  return line.trim().replace(/^(?:\d+[.)\-:](?!\d)|[-*•])\s*/, '');
}
