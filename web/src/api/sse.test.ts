// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { createSseParser } from './sse';
import type { SseEvent } from './types';

function parseAll(chunks: readonly string[], end = true): SseEvent[] {
  const events: SseEvent[] = [];
  const parser = createSseParser((event) => events.push(event));
  for (const chunk of chunks) {
    parser.push(chunk);
  }
  if (end) {
    parser.end();
  }
  return events;
}

describe('createSseParser', () => {
  it('parses named and unnamed events (default event is message)', () => {
    const events = parseAll(['event: delta\ndata: Olá\n\ndata: mundo\n\n']);

    expect(events).toEqual([
      { event: 'delta', data: 'Olá' },
      { event: 'message', data: 'mundo' },
    ]);
  });

  it('handles LF, CRLF and CR line endings', () => {
    const events = parseAll([
      'event: delta\ndata: lf\n\n',
      'event: delta\r\ndata: crlf\r\n\r\n',
      'event: delta\rdata: cr\r\r',
    ]);

    expect(events).toEqual([
      { event: 'delta', data: 'lf' },
      { event: 'delta', data: 'crlf' },
      { event: 'delta', data: 'cr' },
    ]);
  });

  it('produces the same events for every possible chunk split (including split CRLF)', () => {
    const stream =
      'data: primeiro\r\n\r\n' +
      'event: delta\ndata: linha 1\ndata: linha 2\n\n' +
      ': comentário\r\n\r\n' +
      'event: delta\rdata: último\r\r';
    const expected: SseEvent[] = [
      { event: 'message', data: 'primeiro' },
      { event: 'delta', data: 'linha 1\nlinha 2' },
      { event: 'delta', data: 'último' },
    ];

    for (let index = 0; index <= stream.length; index += 1) {
      const events = parseAll([stream.slice(0, index), stream.slice(index)]);
      expect(events, `split at ${index}`).toEqual(expected);
    }

    const charByChar = parseAll(Array.from(stream));
    expect(charByChar).toEqual(expected);
  });

  it('joins multiple data lines with newline and strips only one leading space', () => {
    const events = parseAll(['data: a\ndata:  b\ndata:c: d\ndata\n\n']);

    expect(events).toEqual([{ event: 'message', data: 'a\n b\nc: d\n' }]);
  });

  it('ignores comments and unknown fields, and includes id when present', () => {
    const events = parseAll([': keep-alive\nretry: 1000\nfoo: bar\nid: 7\nevent: delta\ndata: ok\n\n']);

    expect(events).toEqual([{ event: 'delta', data: 'ok', id: '7' }]);
  });

  it('does not dispatch events without data and resets event type after dispatch', () => {
    const events = parseAll(['event: ping\n\n', 'event: delta\ndata: a\n\n', 'data: b\n\n']);

    expect(events).toEqual([
      { event: 'delta', data: 'a' },
      { event: 'message', data: 'b' },
    ]);
  });

  it('dispatches an empty data payload when a data line is present', () => {
    const events = parseAll(['data: \n\n']);

    expect(events).toEqual([{ event: 'message', data: '' }]);
  });

  it('ignores extra blank lines and keeps partial lines pending until flushed', () => {
    const events = parseAll(['\n\n: comment\ndata: x\n\n\n', 'data: pri', 'meira\n\n']);

    expect(events).toEqual([
      { event: 'message', data: 'x' },
      { event: 'message', data: 'primeira' },
    ]);
  });

  it('ignores a single leading UTF-8 BOM even across chunks', () => {
    const stream = '\ufeffevent: delta\ndata: Olá\n\n';

    expect(parseAll([stream])).toEqual([{ event: 'delta', data: 'Olá' }]);
    expect(parseAll(['\ufeff', 'event: delta\ndata: Olá\n\n'])).toEqual([
      { event: 'delta', data: 'Olá' },
    ]);
    expect(parseAll(['\ufeffevent: delta\ndata: Ol', 'á\n\n'])).toEqual([
      { event: 'delta', data: 'Olá' },
    ]);
    expect(parseAll(['data: a\ufeffb\n\n'])).toEqual([{ event: 'message', data: 'a\ufeffb' }]);
  });

  it('end() flushes a pending event without trailing blank line and is idempotent', () => {
    const events: SseEvent[] = [];
    const parser = createSseParser((event) => events.push(event));

    parser.push('event: delta\ndata: parcial');
    parser.end();
    parser.end();

    expect(events).toEqual([{ event: 'delta', data: 'parcial' }]);
  });

  it('end() does not dispatch when there is no data', () => {
    const events: SseEvent[] = [];
    const parser = createSseParser((event) => events.push(event));

    parser.push('event: delta\n: comentário');
    parser.end();

    expect(events).toEqual([]);
  });
});
