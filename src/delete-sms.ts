import { explainCode } from './extract-code';

export interface BubbleChoice {
  outgoing: boolean;
  text: string;
}

/** The message text contains this code as its own number, not inside a longer one. */
export function textHasCode(text: string, code: string): boolean {
  const explained = explainCode(text);
  return explained.code === code || explained.candidates.includes(code);
}

/**
 * Last incoming bubble that contains the code. Outgoing texts are skipped.
 * Prefers bubbles where `code` is the keyword-extracted OTP (`explained.code`)
 * over bubbles where `code` merely appears as an incidental number candidate.
 */
export function pickCodeBubble(
  bubbles: readonly BubbleChoice[],
  code: string,
): number | null {
  let exactMatch: number | null = null;
  let candidateMatch: number | null = null;
  for (let index = 0; index < bubbles.length; index += 1) {
    const bubble = bubbles[index];
    if (!bubble || bubble.outgoing) continue;
    const explained = explainCode(bubble.text);
    if (explained.code === code) {
      exactMatch = index;
    } else if (explained.candidates.includes(code)) {
      candidateMatch = index;
    }
  }
  return exactMatch ?? candidateMatch;
}

/**
 * A confirm control may be clicked only when it deletes one single message.
 * Plural, bulk, conversation, chat, and thread dialogs stay closed.
 */
export function confirmsSingleMessageDelete(
  dialogText: string,
  buttonText: string,
): boolean {
  const button = buttonText.replace(/\s+/g, ' ').trim();
  if (!/^delete$/i.test(button)) return false;
  const dialog = dialogText.replace(/\s+/g, ' ').trim();
  if (!/\bmessage\b/i.test(dialog)) return false;
  if (
    /\b(?:messages|conversations?|chats?|threads?|all|selected)\b/i.test(dialog)
  ) {
    return false;
  }
  if (/\b[2-9]\d*\b/.test(dialog)) return false;
  return true;
}
