"use client";

import { useState, type FormEvent } from "react";
import { loginErrorMessage, type SessionNotice } from "../model/session";

const NOTICE_COPY: Record<Exclude<SessionNotice, null>, string> = {
  expired: "Tu sesión venció. Vuelve a entrar.",
  "logged-out": "Sesión cerrada.",
};

interface LoginScreenProps {
  notice: SessionNotice;
  onLogin: (key: string) => Promise<void>;
}

/** Central login. The key lives only in this form's memory and is cleared after each attempt. */
export function LoginScreen({ notice, onLogin }: LoginScreenProps) {
  const [key, setKey] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      await onLogin(key);
    } catch (loginError) {
      setError(loginErrorMessage(loginError));
    } finally {
      setKey("");
      setPending(false);
    }
  };

  return (
    <main className="flex min-h-dvh items-center justify-center bg-bg p-6">
      <form
        onSubmit={submit}
        className="flex w-full max-w-sm flex-col gap-4 rounded-xl border border-line bg-surface p-6"
      >
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-ink">Central Vecinal</h1>
          <p className="text-sm text-muted">Acceso solo para operadores de la Central.</p>
        </div>

        {notice ? (
          <p role="status" className="rounded-lg bg-warning/10 px-3 py-2 text-sm text-warning">
            {NOTICE_COPY[notice]}
          </p>
        ) : null}

        <label htmlFor="central-key" className="flex flex-col gap-1 text-sm font-semibold text-ink">
          Clave de la Central
          <input
            id="central-key"
            type="password"
            autoComplete="off"
            required
            value={key}
            onChange={(event) => setKey(event.target.value)}
            className="rounded-lg border border-line bg-elevated px-3 py-2 font-normal text-ink outline-none focus:border-accent"
          />
        </label>

        {error ? (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        ) : null}

        <button
          type="submit"
          disabled={pending || key.length === 0}
          className="rounded-lg bg-accent px-3 py-2 text-sm font-semibold text-white disabled:opacity-50"
        >
          {pending ? "Entrando…" : "Entrar"}
        </button>
      </form>
    </main>
  );
}
