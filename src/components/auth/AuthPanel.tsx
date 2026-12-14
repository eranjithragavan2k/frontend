"use client";

import { useState } from "react";
import type { FormEvent } from "react";

import Icon from "@/components/ui/Icon";
import { loginAccount, registerAccount, type AuthUser } from "@/lib/api";

interface Props {
  checking: boolean;
  error?: string;
  onAuthenticated: (user: AuthUser) => void;
}

export default function AuthPanel({ checking, error, onAuthenticated }: Props) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [requestError, setRequestError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setRequestError("");
    if (mode === "register" && password !== confirmPassword) {
      setRequestError("The passwords do not match.");
      return;
    }

    setSubmitting(true);
    try {
      const user = mode === "register"
        ? await registerAccount(email, password)
        : await loginAccount(email, password);
      onAuthenticated(user);
    } catch (requestFailure) {
      setRequestError(
        mode === "login"
          ? "User not found. Create an account."
          : requestFailure instanceof Error
          ? requestFailure.message
          : "Authentication could not be completed."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="auth-page">
      <section className="auth-card" aria-labelledby="auth-title">
        <div className="auth-brand"><Icon name="sparkles" size={22} /><span>FRIDAY</span></div>
        {checking ? (
          <div className="auth-status" role="status">Checking your session…</div>
        ) : (
          <>
            <p className="auth-eyebrow">PERSONAL ASSISTANT</p>
            <h1 id="auth-title">{mode === "login" ? "Welcome back" : "Create your account"}</h1>
            <p className="auth-description">
              {mode === "login"
                ? "Sign in to continue to your private FRIDAY workspace."
                : "Create an account to keep your FRIDAY workspace private."}
            </p>
            {(requestError || error) && (
              <div className="auth-error" role="alert">{requestError || error}</div>
            )}
            <form className="auth-form" onSubmit={(event) => void submit(event)}>
              <label>
                Email
                <input
                  type="email"
                  name="email"
                  autoComplete="email"
                  maxLength={254}
                  required
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                />
              </label>
              <label>
                Password
                <input
                  type="password"
                  name="password"
                  autoComplete={mode === "login" ? "current-password" : "new-password"}
                  minLength={12}
                  maxLength={128}
                  required
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                />
              </label>
              {mode === "register" && (
                <label>
                  Confirm password
                  <input
                    type="password"
                    name="confirm-password"
                    autoComplete="new-password"
                    minLength={12}
                    maxLength={128}
                    required
                    value={confirmPassword}
                    onChange={(event) => setConfirmPassword(event.target.value)}
                  />
                </label>
              )}
              {mode === "register" && (
                <p className="auth-hint">Use at least 12 characters. Passwords are stored as Argon2id hashes.</p>
              )}
              <button className="auth-submit" type="submit" disabled={submitting}>
                {submitting ? "Please wait…" : mode === "login" ? "Sign in" : "Create account"}
              </button>
            </form>
            <button
              className="auth-switch"
              type="button"
              onClick={() => {
                setMode(mode === "login" ? "register" : "login");
                setRequestError("");
              }}
            >
              {mode === "login" ? "New to FRIDAY? Create an account" : "Already have an account? Sign in"}
            </button>
          </>
        )}
      </section>
    </main>
  );
}
