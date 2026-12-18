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

/** Last incoming bubble that contains the code. Outgoing texts are skipped. */
export function pickCodeBubble(
  bubbles: readonly BubbleChoice[],
  code: string,
): number | null {
  let found: number | null = null;
  for (let index = 0; index < bubbles.length; index += 1) {
    const bubble = bubbles[index];
    if (!bubble || bubble.outgoing) continue;
    if (!textHasCode(bubble.text, code)) continue;
    found = index;
  }
  return found;
}

/**
 * A confirm control may be clicked only when it deletes one message.
 * Conversation and chat dialogs stay closed.
 */
export function confirmsSingleMessageDelete(
  dialogText: string,
  buttonText: string,
): boolean {
  const button = buttonText.replace(/\s+/g, ' ').trim();
  if (!/^delete$/i.test(button)) return false;
  const dialog = dialogText.replace(/\s+/g, ' ').trim();
  if (!/message/i.test(dialog)) return false;
  if (/conversation|chat/i.test(dialog)) return false;
  return true;
}
