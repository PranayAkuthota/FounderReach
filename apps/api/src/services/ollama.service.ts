import { env } from '../config/env.js';
import { logger } from '../config/logger.js';

export async function generateWithOllama(prompt: string, timeoutMs = 4500): Promise<string | null> {
  if (!env.OLLAMA_BASE_URL) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(`${env.OLLAMA_BASE_URL.replace(/\/$/, '')}/api/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: env.OLLAMA_MODEL,
        prompt,
        stream: false,
        options: { temperature: 0.1 },
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      return null;
    }

    const data = (await response.json()) as { response?: string };
    return data.response?.trim() ?? null;
  } catch (err) {
    logger.info('Ollama unavailable, continuing with deterministic pipeline', {
      reason: err instanceof Error ? err.message : 'unknown',
    });
    return null;
  } finally {
    clearTimeout(timer);
  }
}

