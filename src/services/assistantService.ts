import { auth } from '../lib/firebase';
import type { ConversationMessage } from '../types';

function getApiUrl(endpoint: string): string {
  const base = (import.meta.env?.BASE_URL ?? '/').replace(/\/$/, '');
  const cleanEndpoint = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
  return `${base}${cleanEndpoint}`;
}

export async function askAssistantServer(
  message: string,
  history: ConversationMessage[],
  sceneSummary: string,
  signal?: AbortSignal,
): Promise<{ reply: string | null; error: string | null }> {
  const activeUser = auth.currentUser;
  if (!activeUser) {
    return { reply: null, error: null };
  }

  try {
    const idToken = await activeUser.getIdToken();
    const response = await fetch(getApiUrl('/api/assistant/chat'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({
        message: message.trim().slice(0, 320),
        history: history.slice(-8).map((m) => ({
          role: m.role,
          text: m.text.trim().slice(0, 360),
        })),
        sceneSummary: sceneSummary.slice(0, 1200),
      }),
      signal,
    });

    const data = (await response.json().catch(() => ({}))) as { reply?: string; error?: string };
    if (!response.ok || typeof data.reply !== 'string' || !data.reply.trim()) {
      return {
        reply: null,
        error: data.error || 'Voice companion is unavailable right now.',
      };
    }

    return { reply: data.reply.trim(), error: null };
  } catch {
    if (signal?.aborted) {
      return { reply: null, error: null };
    }
    return {
      reply: null,
      error: 'Unable to reach the voice companion right now.',
    };
  }
}
