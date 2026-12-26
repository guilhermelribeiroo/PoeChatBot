import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from './App';

interface FetchCall {
  url: string;
  init: RequestInit | undefined;
  signal: AbortSignal | null | undefined;
}

function mockFetch(handler: (call: FetchCall) => Promise<Response>) {
  const fetchMock = vi.fn<typeof fetch>((input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    return handler({ url, init, signal: init?.signal });
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

interface ControlledStream {
  response: Response;
  push(text: string): void;
  close(): void;
  error(reason: unknown): void;
}

function createControlledStream(): ControlledStream {
  const encoder = new TextEncoder();
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  const stream = new ReadableStream<Uint8Array>({
    start(streamController) {
      controller = streamController;
    },
  });

  return {
    response: new Response(stream, {
      status: 200,
      headers: { 'Content-Type': 'text/event-stream' },
    }),
    push(text) {
      controller.enqueue(encoder.encode(text));
    },
    close() {
      controller.close();
    },
    error(reason) {
      controller.error(reason);
    },
  };
}

function mockStreamingFetch() {
  const stream = createControlledStream();
  const fetchMock = mockFetch(({ signal }) => {
    signal?.addEventListener('abort', () => {
      try {
        stream.error(new DOMException('The operation was aborted.', 'AbortError'));
      } catch {
        // The stream is already closed or errored.
      }
    });
    return Promise.resolve(stream.response);
  });
  return { stream, fetchMock };
}

function submitMessage(text: string): void {
  fireEvent.change(screen.getByLabelText('Mensagem'), { target: { value: text } });
  fireEvent.click(screen.getByRole('button', { name: 'Enviar' }));
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('App', () => {
  it('sends the message, renders the growing reply and re-enables sending when done', async () => {
    const { stream, fetchMock } = mockStreamingFetch();
    render(<App />);

    expect(screen.getByRole('log', { name: 'Conversa' })).toHaveAttribute('aria-live', 'polite');
    submitMessage('Olá, bot!');

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(screen.getByText('Olá, bot!')).toBeInTheDocument();
    expect(screen.getByText('Respondendo…')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Enviar' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Cancelar' })).toBeEnabled();
    expect(screen.getByLabelText('Mensagem')).toHaveValue('');

    const call = fetchMock.mock.calls[0];
    expect(String(call?.[0])).toMatch(/\/api\/chat\/stream$/);
    expect(call?.[1]?.method).toBe('POST');
    expect(call?.[1]?.headers).toEqual({
      'Content-Type': 'application/json',
      Accept: 'text/event-stream',
    });
    expect(call?.[1]?.body).toBe(JSON.stringify({ message: 'Olá, bot!' }));
    expect(call?.[1]?.signal).toBeInstanceOf(AbortSignal);

    act(() => {
      stream.push('event: delta\ndata: Olá\n\n');
    });
    await waitFor(() => expect(screen.getByText('Olá')).toBeInTheDocument());
    expect(screen.getByText('Respondendo…')).toBeInTheDocument();

    act(() => {
      stream.push('event: delta\ndata: , tudo bem?\n\n');
    });
    await waitFor(() => expect(screen.getByText('Olá, tudo bem?')).toBeInTheDocument());

    act(() => {
      stream.close();
    });
    await waitFor(() => expect(screen.queryByText('Respondendo…')).not.toBeInTheDocument());
    expect(screen.getByText('Olá, tudo bem?')).toBeInTheDocument();
    expect(screen.queryByText('Cancelado')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cancelar' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Enviar' })).toBeEnabled();
  });

  it('cancels an in-flight reply, keeps the partial text and marks it as cancelled', async () => {
    const { stream } = mockStreamingFetch();
    render(<App />);

    submitMessage('Conte uma história');
    await waitFor(() => expect(screen.getByText('Respondendo…')).toBeInTheDocument());

    act(() => {
      stream.push('event: delta\ndata: Era uma vez\n\n');
    });
    await waitFor(() => expect(screen.getByText('Era uma vez')).toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));

    await waitFor(() => expect(screen.getByText('Cancelado')).toBeInTheDocument());
    expect(screen.getByText('Era uma vez')).toBeInTheDocument();
    expect(screen.queryByText('Respondendo…')).not.toBeInTheDocument();
    expect(screen.queryByText(/^Erro:/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cancelar' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Enviar' })).toBeEnabled();
  });

  it('shows validation ProblemDetails returned by the server', async () => {
    mockFetch(() =>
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
    render(<App />);

    submitMessage('Oi');

    await waitFor(() =>
      expect(
        screen.getByText('Erro: One or more validation errors occurred.: Message is required.'),
      ).toBeInTheDocument(),
    );
    expect(screen.queryByRole('button', { name: 'Cancelar' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Enviar' })).toBeEnabled();
  });

  it('falls back to the HTTP status when ProblemDetails has no title', async () => {
    mockFetch(() => Promise.resolve(new Response('Bad Gateway', { status: 502 })));
    render(<App />);

    submitMessage('Oi');

    await waitFor(() => expect(screen.getByText('Erro: HTTP 502')).toBeInTheDocument());
  });

  it('shows the backend error event, keeps partial text and re-enables sending', async () => {
    const { stream } = mockStreamingFetch();
    render(<App />);

    submitMessage('Oi');
    await waitFor(() => expect(screen.getByText('Respondendo…')).toBeInTheDocument());

    act(() => {
      stream.push('event: delta\ndata: parcial\n\n');
      stream.push('event: error\ndata: An error occurred while generating the response.\n\n');
      stream.close();
    });

    await waitFor(() =>
      expect(
        screen.getByText('Erro: An error occurred while generating the response.'),
      ).toBeInTheDocument(),
    );
    expect(screen.getByText('parcial')).toBeInTheDocument();
    expect(screen.queryByText('Respondendo…')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cancelar' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Enviar' })).toBeEnabled();
  });

  it('shows a friendly message on network failure and re-enables sending', async () => {
    mockFetch(() => Promise.reject(new TypeError('Failed to fetch')));
    render(<App />);

    submitMessage('Oi');

    await waitFor(() =>
      expect(screen.getByText('Erro: Não foi possível conectar ao servidor.')).toBeInTheDocument(),
    );
    expect(screen.getByRole('button', { name: 'Enviar' })).toBeEnabled();
  });

  it('sends on Enter, ignores Shift+Enter and ignores blank input', async () => {
    const { fetchMock } = mockStreamingFetch();
    render(<App />);

    submitMessage('   ');
    expect(fetchMock).not.toHaveBeenCalled();

    const textarea = screen.getByLabelText('Mensagem');
    fireEvent.change(textarea, { target: { value: 'Oi' } });

    fireEvent.keyDown(textarea, { key: 'Enter', shiftKey: true });
    expect(fetchMock).not.toHaveBeenCalled();

    fireEvent.keyDown(textarea, { key: 'Enter' });
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(screen.getByText('Oi')).toBeInTheDocument();
  });

  it('aborts the pending request on unmount', async () => {
    let capturedSignal: AbortSignal | null | undefined;
    mockFetch(({ signal }) => {
      capturedSignal = signal;
      return new Promise<Response>(() => {});
    });
    const { unmount } = render(<App />);

    submitMessage('Oi');
    await waitFor(() => expect(capturedSignal).toBeDefined());
    expect(capturedSignal?.aborted).toBe(false);

    unmount();
    expect(capturedSignal?.aborted).toBe(true);
  });
});
