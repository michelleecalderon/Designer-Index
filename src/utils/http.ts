export class HttpError extends Error {
  status: number;
  isTimeout: boolean;

  constructor(message: string, status: number, isTimeout = false) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.isTimeout = isTimeout;
  }
}

export function isAbortError(error: unknown): boolean {
  return (
    error instanceof DOMException && error.name === 'AbortError'
  ) || (error instanceof Error && error.name === 'AbortError');
}

export interface FetchJsonOptions extends RequestInit {
  timeoutMs?: number;
}

/**
 * Performs fetch with an explicit timeout, external AbortSignal forwarding,
 * and safe JSON parsing so HTML gateway/error responses never crash callers.
 */
export async function fetchJsonWithTimeout<T>(
  input: RequestInfo | URL,
  options: FetchJsonOptions = {}
): Promise<T> {
  const { timeoutMs = 12_000, signal: externalSignal, ...fetchInit } = options;
  const controller = new AbortController();
  let timedOut = false;

  const onExternalAbort = () => {
    controller.abort();
  };

  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  const timer = window.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  try {
    const response = await fetch(input, {
      ...fetchInit,
      signal: controller.signal,
    });

    const rawText = await response.text();
    let parsed: unknown = null;
    if (rawText) {
      try {
        parsed = JSON.parse(rawText);
      } catch {
        parsed = null;
      }
    }

    if (!response.ok) {
      const serverMessage =
        parsed &&
        typeof parsed === 'object' &&
        typeof (parsed as { error?: unknown }).error === 'string'
          ? (parsed as { error: string }).error
          : null;

      const fallbackMessage =
        response.status === 401
          ? 'Your session has expired. Please sign in again.'
          : response.status === 403
            ? 'You do not have permission for this action.'
            : response.status === 429
              ? 'Too many requests right now. Please wait a moment and try again.'
              : response.status >= 500
                ? 'The server is temporarily unavailable. Please try again.'
                : `Request failed (${response.status}).`;

      throw new HttpError(serverMessage || fallbackMessage, response.status);
    }

    if (parsed === null) {
      throw new HttpError(
        'Received an unexpected response from the server.',
        response.status || 500
      );
    }

    return parsed as T;
  } catch (error) {
    if (timedOut) {
      throw new HttpError('The request timed out. Please try again.', 504, true);
    }
    throw error;
  } finally {
    window.clearTimeout(timer);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }
}

/**
 * Performs fetch returning a Blob with explicit timeout and safe JSON error parsing.
 */
export async function fetchBlobWithTimeout(
  input: RequestInfo | URL,
  options: FetchJsonOptions = {}
): Promise<{ blob: Blob; filename: string | null }> {
  const { timeoutMs = 15_000, signal: externalSignal, ...fetchInit } = options;
  const controller = new AbortController();
  let timedOut = false;

  const onExternalAbort = () => {
    controller.abort();
  };

  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  const timer = window.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  try {
    const response = await fetch(input, {
      ...fetchInit,
      signal: controller.signal,
    });

    if (!response.ok) {
      const rawText = await response.text();
      let serverMessage: string | null = null;
      if (rawText) {
        try {
          const parsed = JSON.parse(rawText) as { error?: unknown };
          if (typeof parsed?.error === 'string') {
            serverMessage = parsed.error;
          }
        } catch {
          serverMessage = null;
        }
      }
      const fallbackMessage =
        response.status === 401
          ? 'Your session has expired. Please sign in again.'
          : response.status === 403
            ? 'You do not have permission for this action.'
            : response.status >= 500
              ? 'The server is temporarily unavailable. Please try again.'
              : `Request failed (${response.status}).`;

      throw new HttpError(serverMessage || fallbackMessage, response.status);
    }

    const disposition = response.headers.get('content-disposition') ?? '';
    const filenameMatch = disposition.match(/filename="?([^";]+)"?/i);
    const blob = await response.blob();
    return {
      blob,
      filename: filenameMatch?.[1] ?? null,
    };
  } catch (error) {
    if (timedOut) {
      throw new HttpError('The download timed out. Please try again.', 504, true);
    }
    throw error;
  } finally {
    window.clearTimeout(timer);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }
}

