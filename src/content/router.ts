import type { Request, RequestType } from '../shared/messages';
import type { Engine } from './engine';
import { live } from './engine';

/**
 * Maps panel requests to the content-side action that serves them. Each
 * handler returns the reply type declared for it in shared/messages.ts.
 */
type Handlers = {
  [T in RequestType]?: (req: Omit<Extract<Request, { type: T }>, 'R'>, engine: Engine) => Promise<Extract<Request, { type: T }>['R']>;
};

const handlers: Handlers = {
  hello: async () => ({ ok: true, state: live.get() }),
};

const teardowns: (() => void)[] = [];

/** Register handlers from an action module, plus its cleanup. */
export function register(more: Handlers, teardown?: () => void): void {
  Object.assign(handlers, more);
  if (teardown) teardowns.push(teardown);
}

export function route(msg: unknown, engine: Engine): Promise<unknown> | null {
  if (!msg || typeof msg !== 'object' || !('type' in msg)) return null;
  const handler = handlers[(msg as { type: RequestType }).type] as
    | ((req: unknown, engine: Engine) => Promise<unknown>)
    | undefined;
  return handler ? handler(msg, engine) : null;
}

export function destroyActions(): void {
  teardowns.splice(0).forEach((fn) => {
    try {
      fn();
    } catch {
      /* best effort */
    }
  });
}
