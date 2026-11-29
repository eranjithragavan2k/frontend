"use client";

import { useEffect, useState } from "react";
import type { FormEvent } from "react";

import Icon from "@/components/ui/Icon";

interface Reminder {
  id: string;
  title: string;
  dueAt: string;
  done: boolean;
  notified: boolean;
}

const STORAGE_KEY = "friday-reminders-v1";

function readReminders(): Reminder[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]");
    return Array.isArray(value) ? value as Reminder[] : [];
  } catch {
    return [];
  }
}

function formatDue(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "No valid due date"
    : date.toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
}

export default function RemindersPanel() {
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [storageReady, setStorageReady] = useState(false);
  const [title, setTitle] = useState("");
  const [dueAt, setDueAt] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setReminders(readReminders());
      setStorageReady(true);
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!storageReady) return;
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(reminders)); } catch { /* Keep reminders active for this session. */ }
  }, [reminders, storageReady]);

  useEffect(() => {
    if (!storageReady) return;
    const checkDue = () => {
      const now = Date.now();
      setReminders((current) => {
        let changed = false;
        const next = current.map((reminder) => {
          if (reminder.done || reminder.notified || new Date(reminder.dueAt).getTime() > now) {
            return reminder;
          }
          changed = true;
          if (typeof Notification !== "undefined" && Notification.permission === "granted") {
            new Notification("FRIDAY reminder", { body: reminder.title });
          }
          return { ...reminder, notified: true };
        });
        return changed ? next : current;
      });
    };
    const timer = window.setInterval(checkDue, 15_000);
    checkDue();
    return () => window.clearInterval(timer);
  }, [storageReady]);

  const addReminder = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const cleanTitle = title.trim();
    if (!cleanTitle) return setError("Add a reminder title first.");
    const due = new Date(dueAt);
    if (!dueAt || Number.isNaN(due.getTime()) || due.getTime() <= Date.now()) {
      return setError("Choose a future date and time.");
    }
    setError("");
    if (typeof Notification !== "undefined" && Notification.permission === "default") {
      try { await Notification.requestPermission(); } catch { /* The due reminder remains visible in the list. */ }
    }
    setReminders((current) => [{
      id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
      title: cleanTitle,
      dueAt: due.toISOString(),
      done: false,
      notified: false,
    }, ...current]);
    setTitle("");
    setDueAt("");
  };

  return (
    <section className="feature-page">
      <div className="feature-eyebrow">PERSONAL SCHEDULE</div>
      <h1>Reminders</h1>
      <p className="feature-intro">Set a reminder and FRIDAY will show an alert while this page is open.</p>

      <form className="reminder-form" onSubmit={addReminder}>
        <label className="field-label">What should FRIDAY remind you about?
          <input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={120} placeholder="e.g. Take a break" />
        </label>
        <label className="field-label">When?
          <input type="datetime-local" value={dueAt} onChange={(event) => setDueAt(event.target.value)} />
        </label>
        <button className="feature-action" type="submit"><Icon name="plus" size={16} /> Add reminder</button>
      </form>
      {error && <p className="feature-error" role="alert">{error}</p>}

      <div className="reminder-list">
        {reminders.length === 0 ? <div className="empty-state">Your reminders will appear here.</div> : reminders.map((reminder) => (
          <article className={`reminder-row ${reminder.done ? "is-done" : ""}`} key={reminder.id}>
            <button className="icon-button reminder-check" aria-label={reminder.done ? "Mark reminder active" : "Complete reminder"} onClick={() => setReminders((items) => items.map((item) => item.id === reminder.id ? { ...item, done: !item.done } : item))}>
              <Icon name="check" size={17} />
            </button>
            <div className="reminder-main"><strong>{reminder.title}</strong><span>{formatDue(reminder.dueAt)}{reminder.notified && !reminder.done ? " · Due" : ""}</span></div>
            <button className="icon-button" aria-label={`Delete reminder: ${reminder.title}`} onClick={() => setReminders((items) => items.filter((item) => item.id !== reminder.id))}><Icon name="trash" size={16} /></button>
          </article>
        ))}
      </div>
      <p className="feature-footnote">Reminders are stored in this browser. Alerts appear while FRIDAY is open and notifications are allowed.</p>
    </section>
  );
}
