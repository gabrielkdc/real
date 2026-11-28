// Client-side signal raised when the backend rejects the Central session (REST 401 or WS 4401/4403).
// Only the Central auth gate subscribes; /live/[token] never mounts it.
type Listener = () => void;

const listeners = new Set<Listener>();

export function subscribeUnauthorized(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function notifyUnauthorized(): void {
  for (const listener of listeners) listener();
}
