import '@testing-library/jest-dom/vitest';
import { ReadableStream as NodeReadableStream, TransformStream as NodeTransformStream } from 'node:stream/web';
import { TextDecoder as NodeTextDecoder, TextEncoder as NodeTextEncoder } from 'node:util';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

// jsdom does not load all web streams / encoding globals. Node's implementations are
// compatible with fetch and are only installed when jsdom leaves the global missing.
if (typeof globalThis.TextEncoder === 'undefined') {
  Object.assign(globalThis, { TextEncoder: NodeTextEncoder });
}
if (typeof globalThis.TextDecoder === 'undefined') {
  Object.assign(globalThis, { TextDecoder: NodeTextDecoder });
}
if (typeof globalThis.ReadableStream === 'undefined') {
  Object.assign(globalThis, { ReadableStream: NodeReadableStream });
}
if (typeof globalThis.TransformStream === 'undefined') {
  Object.assign(globalThis, { TransformStream: NodeTransformStream });
}
