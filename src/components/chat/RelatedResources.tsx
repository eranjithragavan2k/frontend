"use client";

import Image from "next/image";

import type { RelatedResourcesResponse, ResourceSearchStatus } from "@/lib/api";

interface Props {
  resources?: RelatedResourcesResponse;
  loading?: boolean;
}

function sectionMessage(status: ResourceSearchStatus, message: string | null): string {
  if (message) return message;
  switch (status) {
    case "not_configured":
      return "This search source is not configured.";
    case "quota_exceeded":
      return "This search source has reached its quota.";
    case "access_denied":
      return "This search source is unavailable.";
    case "unavailable":
      return "This search source could not be reached.";
    case "empty":
      return "No matching results were found.";
    default:
      return "";
  }
}

export default function RelatedResources({ resources, loading = false }: Props) {
  if (loading) {
    return <p className="related-resources-status" role="status">Finding related resources…</p>;
  }
  if (!resources?.relevant) return null;

  const sections = [
    { key: "images", title: "Images", section: resources.images },
    { key: "videos", title: "Videos", section: resources.videos },
    { key: "web", title: "Web", section: resources.web },
  ] as const;
  const failed = sections.some(({ section }) =>
    ["quota_exceeded", "access_denied", "unavailable"].includes(section.status),
  );

  return (
    <section className="related-resources" aria-label="Related resources">
      <h4>Related resources</h4>
      {failed && (
        <p className="related-resources-status" role="status">
          Some search sources are unavailable. FRIDAY’s answer is unaffected.
        </p>
      )}
      {sections.map(({ key, title, section }) => (
        <div className="related-resource-section" key={key}>
          <h5>{title}</h5>
          {section.items.length === 0 ? (
            <p className="related-resources-status">
              {sectionMessage(section.status, section.message)}
            </p>
          ) : key === "images" ? (
            <div className="related-image-grid">
              {section.items.map((item) => (
                <a
                  className="related-image-card"
                  href={item.source_url}
                  key={item.image_url}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <Image
                    src={item.image_url}
                    alt={item.title || "Related image"}
                    width={240}
                    height={140}
                    unoptimized
                    loading="lazy"
                  />
                  <span>{item.title || item.source_domain}</span>
                </a>
              ))}
            </div>
          ) : (
            <ul className="related-resource-list">
              {section.items.map((item) => (
                <li key={key === "videos" ? item.video_id : item.url}>
                  <a
                    href={item.url}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {key === "videos" && item.thumbnail_url && (
                      <Image
                        src={item.thumbnail_url}
                        alt=""
                        width={86}
                        height={50}
                        unoptimized
                        loading="lazy"
                      />
                    )}
                    <span>
                      <strong>{item.title}</strong>
                      {key === "videos" ? (
                        <small>{item.channel} · {item.language}</small>
                      ) : (
                        <small>{item.domain}{item.description ? ` · ${item.description}` : ""}</small>
                      )}
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          )}
        </div>
      ))}
    </section>
  );
}
