const API_BASE = import.meta.env.VITE_API_URL ?? '/api';

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly code?: string,
  ) {
    super(message);
  }
}

export interface ApiRequestOptions extends RequestInit {
  timeoutMs?: number;
}

export function getAuthToken(): string | null {
  return localStorage.getItem('founderreach_token');
}

export function setAuthToken(token: string | null): void {
  if (token) {
    localStorage.setItem('founderreach_token', token);
  } else {
    localStorage.removeItem('founderreach_token');
  }
}

export async function apiRequest<T>(path: string, options: ApiRequestOptions = {}): Promise<T> {
  const { timeoutMs, signal: externalSignal, ...fetchOptions } = options;
  const token = getAuthToken();
  const headers = new Headers(fetchOptions.headers);

  if (!(fetchOptions.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const controller = !externalSignal && timeoutMs ? new AbortController() : null;
  const timeoutId =
    controller && timeoutMs
      ? window.setTimeout(() => controller.abort(), timeoutMs)
      : undefined;

  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      ...fetchOptions,
      headers,
      signal: externalSignal ?? controller?.signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new ApiError(
        'The request timed out before receiving confirmation from the server. Refresh Activity & Test History to confirm status before retrying.',
        504,
        'REQUEST_TIMEOUT',
      );
    }
    throw new ApiError(
      'Unable to reach the API server. Please check your network connection and try again.',
      0,
      'NETWORK_ERROR',
    );
  } finally {
    if (timeoutId !== undefined) {
      window.clearTimeout(timeoutId);
    }
  }

  if (!response.ok) {
    let message =
      response.status === 502 || response.status === 504
        ? 'The server could not complete the email request cleanly (upstream timeout or connection error).'
        : `Request failed (${response.status})`;
    let code: string | undefined;
    try {
      const payload = (await response.json()) as { error?: { message?: string; code?: string } };
      message = payload.error?.message ?? message;
      code = payload.error?.code;
    } catch {
      // Fallback to status message if body is not JSON
    }
    throw new ApiError(message, response.status, code);
  }

  return (await response.json()) as T;
}
