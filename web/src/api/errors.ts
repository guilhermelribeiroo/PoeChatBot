import type { ProblemDetails } from './types';

export class ApiError extends Error {
  readonly status: number;
  readonly problem: ProblemDetails | undefined;

  constructor(status: number, problem?: ProblemDetails) {
    super(problem?.title ?? `HTTP ${status}`);
    this.name = 'ApiError';
    this.status = status;
    this.problem = problem;
  }
}

export class NetworkError extends Error {
  constructor(options?: ErrorOptions) {
    super('Não foi possível conectar ao servidor.', options);
    this.name = 'NetworkError';
  }
}

export class AbortError extends Error {
  constructor(options?: ErrorOptions) {
    super('Requisição cancelada.', options);
    this.name = 'AbortError';
  }
}

export class StreamError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = 'StreamError';
  }
}

export function isAbortError(error: unknown, signal?: AbortSignal): boolean {
  if (signal?.aborted === true) {
    return true;
  }

  return typeof error === 'object' && error !== null && 'name' in error && error.name === 'AbortError';
}
