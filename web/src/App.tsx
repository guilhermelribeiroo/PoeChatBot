import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { streamChat } from './api/chat';
import { AbortError, ApiError, NetworkError, StreamError, isAbortError } from './api/errors';
import type { ChatMessage } from './api/types';

function describeError(error: unknown): string {
  if (error instanceof ApiError) {
    const title = error.problem?.title ?? `HTTP ${error.status}`;
    const detail = error.problem?.errors?.message?.join(' ');
    return detail === undefined || detail === '' ? title : `${title}: ${detail}`;
  }
  if (error instanceof NetworkError) {
    return error.message;
  }
  if (error instanceof StreamError) {
    return error.message;
  }
  return 'Erro inesperado.';
}

export default function App() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const nextIdRef = useRef(1);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  function updateAssistant(id: number, update: (message: ChatMessage) => ChatMessage): void {
    setMessages((current) => current.map((message) => (message.id === id ? update(message) : message)));
  }

  async function sendMessage(): Promise<void> {
    const text = input.trim();
    if (text === '' || isStreaming) {
      return;
    }

    const userId = nextIdRef.current;
    const assistantId = nextIdRef.current + 1;
    nextIdRef.current += 2;

    setMessages((current) => [
      ...current,
      { id: userId, role: 'user', content: text, state: 'done' },
      { id: assistantId, role: 'assistant', content: '', state: 'streaming' },
    ]);
    setInput('');
    setIsStreaming(true);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      await streamChat(text, {
        signal: controller.signal,
        onDelta: (chunk) => {
          updateAssistant(assistantId, (message) => ({ ...message, content: message.content + chunk }));
        },
      });
      updateAssistant(assistantId, (message) => ({ ...message, state: 'done' }));
    } catch (error) {
      if (error instanceof AbortError || isAbortError(error, controller.signal)) {
        updateAssistant(assistantId, (message) => ({ ...message, state: 'cancelled' }));
      } else {
        const errorMessage = describeError(error);
        updateAssistant(assistantId, (message) => ({ ...message, state: 'error', error: errorMessage }));
      }
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
      setIsStreaming(false);
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    void sendMessage();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>): void {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      void sendMessage();
    }
  }

  function handleCancel(): void {
    abortRef.current?.abort();
  }

  return (
    <main className="app">
      <h1>PoeChatBot</h1>

      <div className="messages" role="log" aria-live="polite" aria-label="Conversa">
        {messages.length === 0 && <p className="empty">Envie uma mensagem para começar.</p>}
        {messages.map((message) => (
          <article key={message.id} className={`message message--${message.role}`}>
            <header>{message.role === 'user' ? 'Você' : 'Assistente'}</header>
            {message.content !== '' && <p className="message__content">{message.content}</p>}
            {message.state === 'streaming' && <p className="status">Respondendo…</p>}
            {message.state === 'cancelled' && <p className="status">Cancelado</p>}
            {message.state === 'error' && <p className="status status--error">Erro: {message.error}</p>}
          </article>
        ))}
      </div>

      <form className="composer" onSubmit={handleSubmit}>
        <label htmlFor="chat-input">Mensagem</label>
        <textarea
          id="chat-input"
          rows={3}
          value={input}
          onChange={(event) => setInput(event.target.value)}
          onKeyDown={handleKeyDown}
        />
        <div className="actions">
          <button type="submit" disabled={isStreaming}>
            Enviar
          </button>
          {isStreaming && (
            <button type="button" onClick={handleCancel}>
              Cancelar
            </button>
          )}
        </div>
      </form>
    </main>
  );
}
