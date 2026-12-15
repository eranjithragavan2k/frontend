"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import Image from "next/image";

import Icon from "@/components/ui/Icon";
import { generateImage } from "@/lib/api";

interface Props {
  connected: boolean;
  geminiConfigured: boolean;
}

export default function ImageGenerationPanel({ connected, geminiConfigured }: Props) {
  const [prompt, setPrompt] = useState("");
  const [imageDataUrl, setImageDataUrl] = useState("");
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState("");

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const description = prompt.trim();
    if (!description || generating) return;
    setGenerating(true);
    setError("");
    setImageDataUrl("");
    try {
      const result = await generateImage(description);
      setImageDataUrl(result.image_data_url);
    } catch (generationError) {
      setError(
        generationError instanceof Error
          ? generationError.message
          : "Could not generate this image.",
      );
    } finally {
      setGenerating(false);
    }
  };

  return (
    <section className="feature-page">
      <div className="feature-eyebrow">MULTIMODAL CREATION</div>
      <h1>Image Generation</h1>
      <p className="feature-intro">
        Describe an image to generate it. You can also ask FRIDAY, “create a new image” followed by your description in chat or live voice.
      </p>

      <form className="image-generation-form" onSubmit={(event) => void submit(event)}>
        <label className="field-label" htmlFor="image-generation-prompt">
          What should the image show?
          <textarea
            id="image-generation-prompt"
            className="image-generation-prompt"
            value={prompt}
            onChange={(event) => setPrompt(event.target.value)}
            maxLength={4_000}
            rows={4}
            placeholder="A cinematic view of a quiet coastal town at sunrise…"
            disabled={generating}
          />
        </label>
        <button
          type="submit"
          className="feature-action"
          disabled={!connected || !geminiConfigured || !prompt.trim() || generating}
        >
          <Icon name="image" size={16} />
          {generating ? "Generating image…" : "Generate image"}
        </button>
      </form>

      {!connected && <p className="feature-error">Connect to the FRIDAY backend to generate images.</p>}
      {connected && !geminiConfigured && <p className="feature-error">Configure GEMINI_API_KEY to enable image generation.</p>}
      {error && <p className="feature-error" role="alert">{error}</p>}
      {generating && <div className="empty-state" role="status">Creating your image…</div>}
      {imageDataUrl && (
        <figure className="generated-image-result">
          <Image
            src={imageDataUrl}
            alt={prompt.trim()}
            width={1024}
            height={1024}
            unoptimized
          />
          <figcaption>{prompt.trim()}</figcaption>
        </figure>
      )}
    </section>
  );
}
