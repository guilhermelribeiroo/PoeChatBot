import { AbortError, ApiError, NetworkError, StreamError, isAbortError } from './errors';
import { createSseParser } from './sse';
import type { ChatStreamOptions, ProblemDetails } from './types';

const DEFAULT_BASE_URL = 'http://localhost:5080';
const GENERIC_STREAM_ERROR = 'Ocorreu um erro ao gerar a resposta.';

function resolveBaseUrl(baseUrl: string | undefined): string {
  const value = baseUrl ?? import.meta.env.VITE_API_BASE_URL ?? '';
  return (value === '' ? DEFAULT_BASE_URL : value).replace(/\/+$/, '');
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseStringFields(source: Record<string, unknown>): Record<string, string> {
  const result: Record<string, string> = {};
  for (const key of ['type', 'title', 'detail', 'instance'] as const) {
    const value = source[key];
    if (typeof value === 'string') {
      result[key] = value;
    }
  }
  return result;
}

function parseErrors(value: unknown): Record<string, readonly string[]> | undefined {
  if (!isRecord(value)) {
    return undefined;
  }

  const result: Record<string, readonly string[]> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (Array.isArray(entry) && entry.every((item): item is string => typeof item === 'string')) {
      result[key] = entry;
    }
  }
  return Object.keys(result).length > 0 ? result : undefined;
}

function parseProblemDetails(value: unknown): ProblemDetails | undefined {
  if (!isRecord(value)) {
    return undefined;
  }

  const problem: ProblemDetails = { ...parseStringFields(value) };

  if (typeof value.status === 'number') {
    problem.status = value.status;
  }

  const errors = parseErrors(value.errors);
  if (errors !== undefined) {
    problem.errors = errors;
  }

  return problem;
}

async function readProblemDetails(response: Response): Promise<ProblemDetails | undefined> {
  try {
    const body: unknown = await response.json();
    return parseProblemDetails(body);
  } catch {
    return undefined;
  }
}

export async function streamChat(message: string, options: ChatStreamOptions): Promise<void> {
  const { onDelta, signal } = options;
  const url = `${resolveBaseUrl(options.baseUrl)}/api/chat/stream`;

  let response: Response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'text/event-stream',
      },
      body: JSON.stringify({ message }),
      ...(signal !== undefined ? { signal } : {}),
    });
  } catch (error) {
    if (isAbortError(error, signal)) {
      throw new AbortError({ cause: error });
    }
    throw new NetworkError({ cause: error });
  }

  if (!response.ok) {
    const problem = await readProblemDetails(response);
    throw new ApiError(response.status, problem);
  }

  const contentType = response.headers.get('Content-Type') ?? '';
  if (!contentType.toLowerCase().includes('text/event-stream')) {
    const error = new NetworkError();
    error.message = 'Resposta inesperada do servidor (esperado text/event-stream).';
    throw error;
  }

  if (response.body === null) {
    throw new NetworkError();
  }

  let streamError: string | undefined;
  const parser = createSseParser((event) => {
    if (event.event === 'delta' || event.event === 'message') {
      onDelta(event.data);
    } else if (event.event === 'error') {
      streamError ??= event.data === '' ? GENERIC_STREAM_ERROR : event.data;
    }
  });

  const reader = response.body.getReader();
  const decoder = new TextDecoder();

  try {
    while (true) {
      let result: ReadableStreamReadResult<Uint8Array>;
      try {
        result = await reader.read();
      } catch (error) {
        if (isAbortError(error, signal)) {
          throw new AbortError({ cause: error });
        }
        throw new NetworkError({ cause: error });
      }
      if (result.done) {
        break;
      }
      parser.push(decoder.decode(result.value, { stream: true }));
    }
    parser.push(decoder.decode());
    parser.end();
    if (streamError !== undefined) {
      throw new StreamError(streamError);
    }
  } finally {
    try {
      await reader.cancel();
    } catch {
      // The stream is already errored or closed; there is nothing left to cancel.
    }
    reader.releaseLock();
  }
}
