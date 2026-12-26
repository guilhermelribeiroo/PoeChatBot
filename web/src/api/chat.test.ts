// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { streamChat } from './chat';
import { AbortError, ApiError, NetworkError, StreamError } from './errors';

type FetchMock = ReturnType<typeof vi.fn<typeof fetch>>;

interface FetchCall {
  url: string;
  init: RequestInit | undefined;
}

function installFetch(handler: (call: FetchCall) => Promise<Response>): FetchMock {
  const fetchMock = vi.fn<typeof fetch>((input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    return handler({ url, init });
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function sseResponse(chunks: readonly Uint8Array[] | readonly string[]): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(typeof chunk === 'string' ? encoder.encode(chunk) : chunk);
      }
      controller.close();
    },
  });
  return new Response(stream, {
    status: 200,
    headers: { 'Content-Type': 'text/event-stream' },
  });
}

async function captureError(promise: Promise<void>): Promise<unknown> {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error('Expected the promise to reject.');
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('streamChat', () => {
  it('sends a POST and delivers delta events across partial chunks', async () => {
    const calls: FetchCall[] = [];
    installFetch((call) => {
      calls.push(call);
      return Promise.resolve(
        sseResponse([
          'event: delta\ndata: Ol',
          'á\n\n: keep-alive\n\nevent: outro\ndata: ignorado\n\nevent: delta\r',
          '\ndata: mundo\r\n\r',
          '\n',
        ]),
      );
    });
    const deltas: string[] = [];

    await streamChat('Oi', {
      onDelta: (text) => deltas.push(text),
      baseUrl: 'http://api.test/',
    });

    expect(deltas).toEqual(['Olá', 'mundo']);
    expect(calls).toHaveLength(1);
    const call = calls[0];
    expect(call?.url).toBe('http://api.test/api/chat/stream');
    expect(call?.init?.method).toBe('POST');
    expect(call?.init?.headers).toEqual({
      'Content-Type': 'application/json',
      Accept: 'text/event-stream',
    });
    expect(call?.init?.body).toBe(JSON.stringify({ message: 'Oi' }));
    expect(call?.init?.signal).toBeUndefined();
  });

  it('decodes multibyte characters split across byte chunks', async () => {
    installFetch(() => {
      const bytes = new TextEncoder().encode('event: delta\ndata: olá\n\n');
      const singleBytes = Array.from(bytes, (byte) => Uint8Array.of(byte));
      return Promise.resolve(sseResponse(singleBytes));
    });
    const deltas: string[] = [];

    await streamChat('Oi', { onDelta: (text) => deltas.push(text), baseUrl: 'http://api.test' });

    expect(deltas).toEqual(['olá']);
  });

  it('uses VITE_API_BASE_URL when baseUrl is omitted and falls back to localhost:5080', async () => {
    const urls: string[] = [];
    installFetch((call) => {
      urls.push(call.url);
      return Promise.resolve(sseResponse([]));
    });

    vi.stubEnv('VITE_API_BASE_URL', 'http://env.test');
    await streamChat('Oi', { onDelta: () => {} });

    vi.stubEnv('VITE_API_BASE_URL', '');
    await streamChat('Oi', { onDelta: () => {} });

    expect(urls).toEqual(['http://env.test/api/chat/stream', 'http://localhost:5080/api/chat/stream']);
  });

  it('throws ApiError with parsed ProblemDetails on non-ok responses', async () => {
    installFetch(() =>
      Promise.resolve(
        new Response(
          JSON.stringify({
            title: 'One or more validation errors occurred.',
            status: 400,
            errors: { message: ['Message is required.'] },
          }),
          { status: 400, headers: { 'Content-Type': 'application/problem+json' } },
        ),
      ),
    );
    const deltas: string[] = [];

    const error = await captureError(
      streamChat(' ', { onDelta: (text) => deltas.push(text), baseUrl: 'http://api.test' }),
    );

    expect(error).toBeInstanceOf(ApiError);
    if (error instanceof ApiError) {
      expect(error.status).toBe(400);
      expect(error.message).toBe('One or more validation errors occurred.');
      expect(error.problem).toEqual({
        title: 'One or more validation errors occurred.',
        status: 400,
        errors: { message: ['Message is required.'] },
      });
    }
    expect(deltas).toEqual([]);
  });

  it('throws ApiError without problem details when the error body is not JSON', async () => {
    installFetch(() => Promise.resolve(new Response('<html>Bad Gateway</html>', { status: 502 })));

    const error = await captureError(streamChat('Oi', { onDelta: () => {}, baseUrl: 'http://api.test' }));

    expect(error).toBeInstanceOf(ApiError);
    if (error instanceof ApiError) {
      expect(error.status).toBe(502);
      expect(error.problem).toBeUndefined();
      expect(error.message).toBe('HTTP 502');
    }
  });

  it('throws NetworkError when a successful response is not text/event-stream', async () => {
    installFetch(() =>
      Promise.resolve(
        new Response('<html>não é SSE</html>', {
          status: 200,
          headers: { 'Content-Type': 'text/html; charset=utf-8' },
        }),
      ),
    );
    const deltas: string[] = [];

    const error = await captureError(
      streamChat('Oi', { onDelta: (text) => deltas.push(text), baseUrl: 'http://api.test' }),
    );

    expect(error).toBeInstanceOf(NetworkError);
    expect((error as NetworkError).message).toBe(
      'Resposta inesperada do servidor (esperado text/event-stream).',
    );
    expect(deltas).toEqual([]);
  });

  it('throws NetworkError when a successful response has no Content-Type', async () => {
    installFetch(() => Promise.resolve(new Response('sem tipo', { status: 200 })));

    const error = await captureError(streamChat('Oi', { onDelta: () => {}, baseUrl: 'http://api.test' }));

    expect(error).toBeInstanceOf(NetworkError);
  });

  it('throws NetworkError when fetch rejects', async () => {
    installFetch(() => Promise.reject(new TypeError('Failed to fetch')));

    const error = await captureError(streamChat('Oi', { onDelta: () => {}, baseUrl: 'http://api.test' }));

    expect(error).toBeInstanceOf(NetworkError);
    expect((error as NetworkError).message).toBe('Não foi possível conectar ao servidor.');
  });

  it('throws NetworkError when the response has no body', async () => {
    installFetch(() =>
      Promise.resolve(
        new Response(null, { status: 200, headers: { 'Content-Type': 'text/event-stream' } }),
      ),
    );

    const error = await captureError(streamChat('Oi', { onDelta: () => {}, baseUrl: 'http://api.test' }));

    expect(error).toBeInstanceOf(NetworkError);
  });

  it('throws NetworkError when the body stream fails mid-response', async () => {
    installFetch(() => {
      const encoder = new TextEncoder();
      let pulled = false;
      const stream = new ReadableStream<Uint8Array>({
        pull(controller) {
          if (!pulled) {
            pulled = true;
            controller.enqueue(encoder.encode('event: delta\ndata: parcial\n\n'));
            return;
          }
          controller.error(new TypeError('terminated'));
        },
      });
      return Promise.resolve(
        new Response(stream, {
          status: 200,
          headers: { 'Content-Type': 'text/event-stream' },
        }),
      );
    });
    const deltas: string[] = [];

    const error = await captureError(
      streamChat('Oi', { onDelta: (text) => deltas.push(text), baseUrl: 'http://api.test' }),
    );

    expect(error).toBeInstanceOf(NetworkError);
    expect(deltas).toEqual(['parcial']);
  });

  it('cancels the reader and propagates errors thrown by onDelta', async () => {
    const encoder = new TextEncoder();
    const cancel = vi.fn();
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(encoder.encode('event: delta\ndata: oi\n\n'));
      },
      cancel,
    });
    installFetch(() =>
      Promise.resolve(
        new Response(stream, {
          status: 200,
          headers: { 'Content-Type': 'text/event-stream' },
        }),
      ),
    );
    const boom = new Error('boom no callback');

    const error = await captureError(
      streamChat('Oi', {
        onDelta: () => {
          throw boom;
        },
        baseUrl: 'http://api.test',
      }),
    );

    expect(error).toBe(boom);
    expect(cancel).toHaveBeenCalledTimes(1);
  });

  it('normalizes abort while waiting for the response to AbortError', async () => {
    installFetch(
      ({ init }) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(new DOMException('The operation was aborted.', 'AbortError'));
          });
        }),
    );
    const controller = new AbortController();
    const deltas: string[] = [];

    const promise = streamChat('Oi', {
      onDelta: (text) => deltas.push(text),
      signal: controller.signal,
      baseUrl: 'http://api.test',
    });
    const expectation = expect(promise).rejects.toBeInstanceOf(AbortError);
    controller.abort();
    await expectation;

    expect(deltas).toEqual([]);
  });

  it('normalizes abort during streaming to AbortError and keeps deltas received before it', async () => {
    const encoder = new TextEncoder();
    let streamController!: ReadableStreamDefaultController<Uint8Array>;
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        streamController = controller;
        controller.enqueue(encoder.encode('event: delta\ndata: primeiro\n\n'));
      },
    });
    installFetch(({ init }) => {
      init?.signal?.addEventListener('abort', () => {
        streamController.error(new DOMException('The operation was aborted.', 'AbortError'));
      });
      return Promise.resolve(
        new Response(stream, {
          status: 200,
          headers: { 'Content-Type': 'text/event-stream' },
        }),
      );
    });
    const controller = new AbortController();
    const deltas: string[] = [];

    const promise = streamChat('Oi', {
      onDelta: (text) => deltas.push(text),
      signal: controller.signal,
      baseUrl: 'http://api.test',
    });
    const expectation = expect(promise).rejects.toBeInstanceOf(AbortError);

    await vi.waitFor(() => expect(deltas).toEqual(['primeiro']));
    controller.abort();
    await expectation;

    expect(deltas).toEqual(['primeiro']);
  });

  it('throws StreamError with the server message on an error event and keeps earlier deltas', async () => {
    installFetch(() =>
      Promise.resolve(
        sseResponse([
          'event: delta\ndata: parcial\n\n',
          'event: error\ndata: An error occurred while generating the response.\n\n',
        ]),
      ),
    );
    const deltas: string[] = [];

    const error = await captureError(
      streamChat('Oi', { onDelta: (text) => deltas.push(text), baseUrl: 'http://api.test' }),
    );

    expect(error).toBeInstanceOf(StreamError);
    if (error instanceof StreamError) {
      expect(error.name).toBe('StreamError');
      expect(error.message).toBe('An error occurred while generating the response.');
    }
    expect(deltas).toEqual(['parcial']);
  });

  it('throws StreamError with a generic message when the error event has empty data', async () => {
    installFetch(() => Promise.resolve(sseResponse(['event: error\ndata:\n\n'])));

    const error = await captureError(streamChat('Oi', { onDelta: () => {}, baseUrl: 'http://api.test' }));

    expect(error).toBeInstanceOf(StreamError);
    expect((error as StreamError).message).not.toBe('');
  });

  it('tolerates a trailing done event', async () => {
    installFetch(() =>
      Promise.resolve(sseResponse(['event: delta\ndata: oi\n\nevent: done\ndata:\n\n'])),
    );
    const deltas: string[] = [];

    await streamChat('Oi', { onDelta: (text) => deltas.push(text), baseUrl: 'http://api.test' });

    expect(deltas).toEqual(['oi']);
  });
});
