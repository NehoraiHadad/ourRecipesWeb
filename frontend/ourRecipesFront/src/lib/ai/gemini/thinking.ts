// Both direct (3.8) and KIE (3-8) Gemini IDs use the same generation
// number. Omit thinkingLevel for older or unversioned models.
export function supportsThinkingLevel(model: string) {
  return Number(/^gemini-(\d+)(?:[.-]|$)/.exec(model)?.[1]) >= 3;
}
