import type { SseEvent } from './types';

export interface SseParser {
  push(chunk: string): void;
  end(): void;
}

// Incremental SSE parser (text/event-stream): lines are \r\n, \n or \r, a blank line
// dispatches the pending event, `data:` lines are joined with \n. Comments and unknown
// fields (including `retry:`) are ignored.
//
// Pragmatic deviation from the spec: `end()` dispatches a pending event even without a
// trailing blank line, and `id` is scoped to the event instead of persisting for reconnects.
export function createSseParser(onEvent: (event: SseEvent) => void): SseParser {
  let buffer = '';
  let started = false;
  let pendingEvent: string | null = null;
  let pendingData: string[] = [];
  let pendingId: string | null = null;

  function flush(): void {
    if (pendingData.length === 0) {
      pendingEvent = null;
      pendingId = null;
      return;
    }

    const event: SseEvent = {
      event: pendingEvent || 'message',
      data: pendingData.join('\n'),
    };
    if (pendingId !== null) {
      event.id = pendingId;
    }

    pendingEvent = null;
    pendingData = [];
    pendingId = null;
    onEvent(event);
  }

  function processLine(line: string): void {
    if (line === '') {
      flush();
      return;
    }

    if (line.startsWith(':')) {
      return;
    }

    const colon = line.indexOf(':');
    const field = colon === -1 ? line : line.slice(0, colon);
    let value = colon === -1 ? '' : line.slice(colon + 1);
    if (value.startsWith(' ')) {
      value = value.slice(1);
    }

    switch (field) {
      case 'event':
        pendingEvent = value;
        break;
      case 'data':
        pendingData.push(value);
        break;
      case 'id':
        if (!value.includes('\0')) {
          pendingId = value;
        }
        break;
      default:
        break;
    }
  }

  function push(chunk: string): void {
    if (!started) {
      if (chunk.length === 0) {
        return;
      }
      started = true;
      // A single leading U+FEFF is a UTF-8 BOM, not event data (WHATWG EventSource).
      buffer += chunk.startsWith('\ufeff') ? chunk.slice(1) : chunk;
    } else {
      buffer += chunk;
    }

    let lineStart = 0;
    let index = 0;
    while (index < buffer.length) {
      const char = buffer[index];
      if (char === '\n') {
        processLine(buffer.slice(lineStart, index));
        index += 1;
        lineStart = index;
      } else if (char === '\r') {
        if (index + 1 === buffer.length) {
          // Hold a trailing CR: the next chunk may start with LF (CRLF split across chunks).
          break;
        }
        processLine(buffer.slice(lineStart, index));
        index += buffer[index + 1] === '\n' ? 2 : 1;
        lineStart = index;
      } else {
        index += 1;
      }
    }

    buffer = buffer.slice(lineStart);
  }

  function end(): void {
    if (buffer.length > 0) {
      for (const line of buffer.split(/\r\n|\n|\r/)) {
        processLine(line);
      }
      buffer = '';
    }

    flush();
  }

  return { push, end };
}
