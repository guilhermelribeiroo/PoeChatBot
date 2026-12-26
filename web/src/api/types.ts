export type ChatRole = 'user' | 'assistant';

export type ChatMessageState = 'streaming' | 'done' | 'cancelled' | 'error';

export interface ChatMessage {
  id: number;
  role: ChatRole;
  content: string;
  state: ChatMessageState;
  error?: string;
}

export interface ProblemDetails {
  type?: string;
  title?: string;
  status?: number;
  detail?: string;
  instance?: string;
  errors?: Readonly<Record<string, readonly string[]>>;
}

export interface SseEvent {
  event: string;
  data: string;
  id?: string;
}

export interface ChatStreamOptions {
  onDelta: (text: string) => void;
  signal?: AbortSignal;
  baseUrl?: string;
}
