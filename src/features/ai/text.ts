const EMOJI_SEQUENCE = /(?:[#*0-9]\\uFE0F?\\u20E3|[\\p{Extended_Pictographic}\\p{Regional_Indicator}\\p{Emoji_Modifier}\\uFE0E\\uFE0F\\u200D\\u20E3])+/gu;

export function cleanAssistantText(value: string): string {
  return value
    .replace(EMOJI_SEQUENCE, "")
    .replace(/[ \\t]+([,.;:!?])/g, "$1")
    .replace(/[ \\t]{2,}/g, " ")
    .replace(/[ \\t]*\\n[ \\t]*/g, "\\n")
    .replace(/\\n{3,}/g, "\\n\\n")
    .trim();
}
