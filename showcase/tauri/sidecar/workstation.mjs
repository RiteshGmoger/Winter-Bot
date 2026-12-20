import { redactKeys } from './diagnostics.mjs';
import { TRIMMED_CONTEXT } from './store.mjs';

// Omit an entire sensitive record instead of leaving pieces of an unrecognised credential on screen.
export function displayText(value) {
  const text = String(value ?? '');
  if (
    /\b(?:password|passphrase|private key|api[_ -]?key|access[_ -]?token|refresh[_ -]?token|client[_ -]?secret)\b\s*(?:is\b|[:=])/i.test(
      text,
    ) ||
    /-----BEGIN [\w ]*PRIVATE KEY-----|https?:\/\/[^/\s]+:[^/\s]+@/i.test(text)
  )
    return '[Sensitive content hidden]';
  return redactKeys(text);
}

// Appended context in older sessions shares a text block with the user's own words.
const appNote =
  /(?:^|\n)\((?:Attached:|System, not |Meanwhile, from your agents \(|They answered the quiz|They changed the list |They asked for an agent:|This looks like work for the |Handoff, not from |Heads up, not from )/;
const stampedTurn = /^\[[^\]\n]{4,140}\d:\d\d[^\]\n]*\] /;

export function transcript(session) {
  if (!session || session.kind === 'intro' || !Array.isArray(session.messages)) return [];
  const result = [];
  for (const message of session.messages.slice(-200)) {
    if (!['user', 'assistant'].includes(message?.role)) continue;
    const parts = Array.isArray(message.content)
      ? message.content.filter((p) => p?.type === 'text').map((p) => p.text)
      : [message.content];
    let text = parts
      .filter((p) => typeof p === 'string' && !p.startsWith('[A screenshot was here'))
      .join('\n')
      .trim();
    if (message.role === 'user') {
      if (text.startsWith(TRIMMED_CONTEXT)) text = text.slice(TRIMMED_CONTEXT.length);
      if (text.startsWith('[Summary of the earlier conversation') || text.startsWith('<live-state>'))
        continue;
      if (stampedTurn.test(text)) text = text.replace(stampedTurn, '').split(appNote, 1)[0];
      else if (text.startsWith('(System, not ')) continue;
    }
    if (text) result.push({ role: message.role, text: displayText(text.slice(0, 32000)) });
  }
  return result;
}
