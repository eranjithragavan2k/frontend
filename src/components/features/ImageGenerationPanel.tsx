"use client";

import { useState } from "react";
import type { FormEvent } from "react";

import Icon from "@/components/ui/Icon";
import { generateImage, type GeneratedImageResponse } from "@/lib/api";
import GeneratedImageOutput from "@/components/ui/GeneratedImageOutput";

interface Props {
  connected: boolean;
  geminiConfigured: boolean;
}

export default function ImageGenerationPanel({
  connected,
  geminiConfigured,
}: Props) {
  const [prompt, setPrompt] = useState("");
  const [result, setResult] = useState<GeneratedImageResponse | null>(null);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState("");

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const text = prompt.trim();
    if (!text || generating) return;

    setGenerating(true);
    setError("");
    try {
      setResult(await generateImage(text));
    } catch (generationError) {
      setError(
        generationError instanceof Error
          ? generationError.message
          : "Could not generate an image.",
      );
    } finally {
      setGenerating(false);
    }
  };

  return (
    <section className="feature-page">
      <div className="feature-eyebrow">GEMINI IMAGE GENERATION</div>
      <h1>Image Studio</h1>
      <p className="feature-intro">
        Describe an image and FRIDAY will generate it and save it to your History.
      </p>

      <form className="image-generation-form" onSubmit={(event) => void submit(event)}>
        <label className="field-label" htmlFor="image-generation-prompt">
          Image prompt <span>{prompt.length}/2000</span>
        </label>
        <textarea
          id="image-generation-prompt"
          className="system-prompt-input"
          value={prompt}
          onChange={(event) => setPrompt(event.target.value)}
          maxLength={2000}
          rows={5}
          placeholder="A cinematic view of a quiet futuristic city at sunrise..."
          disabled={generating}
        />
        <button
          className="feature-action"
          type="submit"
          disabled={!connected || !geminiConfigured || !prompt.trim() || generating}
        >
          <Icon name="sparkles" size={15} />
          {generating ? "Generating image…" : "Generate image"}
        </button>
        {!connected && <p className="feature-error">Connect to the FRIDAY backend to generate images.</p>}
        {connected && !geminiConfigured && (
          <p className="feature-error">Set GEMINI_API_KEY in backend/.env to enable image generation.</p>
        )}
        {error && <p className="feature-error" role="alert">{error}</p>}
      </form>

      {result && (
        <article className="image-generation-result">
          <div className="history-entry-meta">
            <time dateTime={result.created_at}>
              {new Date(result.created_at).toLocaleString()}
            </time>
            <span>Saved to History</span>
          </div>
          <h2 className="history-entry-question">{result.prompt}</h2>
          <GeneratedImageOutput
            src={result.image}
            alt={`Generated image: ${result.prompt}`}
            filename={result.filename}
          />
          {result.filename && (
            <p className="feature-footnote">
              Saved as <strong>{result.filename}</strong>
              {result.storage_path && <> in <strong>{result.storage_path}</strong></>}
            </p>
          )}
        </article>
      )}
    </section>
  );
}
