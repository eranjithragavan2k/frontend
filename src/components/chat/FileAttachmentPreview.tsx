"use client";

import { useEffect, useState } from "react";
import Image from "next/image";

import Icon from "@/components/ui/Icon";

interface Props {
  file: File;
  onRemove: () => void;
}

export default function FileAttachmentPreview({ file, onRemove }: Props) {
  const [preview, setPreview] = useState<{ file: File; url: string } | null>(null);

  useEffect(() => {
    if (!file.type.startsWith("image/")) return;
    const url = URL.createObjectURL(file);
    const frame = window.requestAnimationFrame(() => setPreview({ file, url }));
    return () => {
      window.cancelAnimationFrame(frame);
      URL.revokeObjectURL(url);
    };
  }, [file]);

  const previewUrl = preview?.file === file ? preview.url : null;

  return (
    <div className="file-attachment-preview" role="status">
      {previewUrl ? (
        <Image
          src={previewUrl}
          alt=""
          width={42}
          height={42}
          unoptimized
          className="file-attachment-thumbnail"
        />
      ) : (
        <span className="file-attachment-icon" aria-hidden="true">
          <Icon name="image" size={17} />
        </span>
      )}
      <span className="file-attachment-name" title={file.name}>{file.name}</span>
      <button
        type="button"
        className="file-attachment-remove"
        onClick={onRemove}
        aria-label={`Remove ${file.name}`}
        title="Remove attachment"
      >
        <Icon name="close" size={14} />
      </button>
    </div>
  );
}
