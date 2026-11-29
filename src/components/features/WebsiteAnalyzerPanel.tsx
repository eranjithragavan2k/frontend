"use client";

import { useState } from "react";
import type { FormEvent } from "react";

import Icon from "@/components/ui/Icon";

interface WebsiteDetails {
  url: string;
  hostname: string;
  protocol: string;
  path: string;
  queryCount: number;
  secure: boolean;
  local: boolean;
}

export default function WebsiteAnalyzerPanel() {
  const [value, setValue] = useState("");
  const [details, setDetails] = useState<WebsiteDetails | null>(null);
  const [error, setError] = useState("");

  const analyze = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    setDetails(null);

    try {
      const input = value.trim();
      if (!input) throw new Error("Enter a website address first.");
      const normalized = /^[a-z][a-z\d+.-]*:\/\//i.test(input)
        ? input
        : `https://${input}`;
      const parsed = new URL(normalized);
      if (!["http:", "https:"].includes(parsed.protocol)) {
        throw new Error("Only HTTP and HTTPS website addresses are supported.");
      }
      if (!parsed.hostname || parsed.username || parsed.password) {
        throw new Error("Enter a valid website address without login details.");
      }

      setDetails({
        url: parsed.href,
        hostname: parsed.hostname,
        protocol: parsed.protocol.replace(":", "").toUpperCase(),
        path: parsed.pathname || "/",
        queryCount: [...parsed.searchParams.keys()].length,
        secure: parsed.protocol === "https:",
        local: ["localhost", "127.0.0.1", "::1"].includes(
          parsed.hostname.toLowerCase()
        ),
      });
    } catch (analysisError) {
      setError(
        analysisError instanceof Error
          ? analysisError.message
          : "Could not analyze this website address."
      );
    }
  };

  const openSite = () => {
    if (!details) return;
    const newTab = window.open(details.url, "_blank", "noopener,noreferrer");
    if (!newTab) setError("Your browser blocked the new tab. Allow pop-ups and try again.");
  };

  return (
    <section className="feature-page">
      <div className="feature-eyebrow">QUICK URL INSPECTION</div>
      <h1>Website Analyzer</h1>
      <p className="feature-intro">
        Inspect a URL’s connection, host, path, and query details before opening it.
      </p>

      <form className="feature-form" onSubmit={analyze}>
        <Icon name="globe" size={18} />
        <input
          value={value}
          onChange={(event) => setValue(event.target.value)}
          placeholder="https://example.com"
          aria-label="Website address"
        />
        <button className="feature-action" type="submit">
          Analyze <Icon name="arrowRight" size={16} />
        </button>
      </form>

      {error && <p className="feature-error" role="alert">{error}</p>}

      {details && (
        <div className="analysis-card">
          <div className="analysis-title-row">
            <div>
              <p className="feature-eyebrow">ANALYSIS RESULT</p>
              <h2>{details.hostname}</h2>
            </div>
            <span className={details.secure ? "secure-pill" : "warning-pill"}>
              {details.secure ? "HTTPS" : "HTTP"}
            </span>
          </div>
          <dl className="analysis-grid">
            <div><dt>Protocol</dt><dd>{details.protocol}</dd></div>
            <div><dt>Host</dt><dd>{details.hostname}</dd></div>
            <div><dt>Path</dt><dd>{details.path}</dd></div>
            <div><dt>Query values</dt><dd>{details.queryCount}</dd></div>
            <div><dt>Address type</dt><dd>{details.local ? "Local address" : "Public host"}</dd></div>
            <div><dt>Encrypted connection</dt><dd>{details.secure ? "Yes" : "No"}</dd></div>
          </dl>
          <button className="feature-action" onClick={openSite} type="button">
            Open website <Icon name="externalLink" size={16} />
          </button>
        </div>
      )}
      <p className="feature-footnote">
        This checks URL structure only; it does not certify a site as safe.
      </p>
    </section>
  );
}
