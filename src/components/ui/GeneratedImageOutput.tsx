import Image from "next/image";

interface Props {
  src: string;
  alt: string;
  filename?: string;
}

export default function GeneratedImageOutput({ src, alt, filename }: Props) {
  const downloadName = filename || "friday-generated-image.png";

  const download = async () => {
    try {
      const response = await fetch(src);
      const blob = await response.blob();
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = objectUrl;
      link.download = downloadName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(objectUrl);
    } catch {
      const link = document.createElement("a");
      link.href = src;
      link.download = downloadName;
      document.body.appendChild(link);
      link.click();
      link.remove();
    }
  };

  const share = async () => {
    try {
      const response = await fetch(src);
      const blob = await response.blob();
      const file = new File([blob], downloadName, { type: blob.type || "image/png" });
      if (navigator.share && (!navigator.canShare || navigator.canShare({ files: [file] }))) {
        await navigator.share({
          title: "FRIDAY generated image",
          text: alt,
          files: [file],
        });
      } else if (navigator.share) {
        await navigator.share({ title: "FRIDAY generated image", text: alt });
      }
    } catch {
      // Sharing is optional and can be canceled by the user.
    }
  };

  return (
    <div className="generated-image-output">
      <Image
        className="generated-image-output-preview"
        src={src}
        alt={alt}
        width={1024}
        height={1024}
        unoptimized
      />
      <div className="generated-image-actions">
        <button type="button" onClick={() => void download()}>Download</button>
        <button type="button" onClick={() => void share()}>Share</button>
        <a href={src} target="_blank" rel="noreferrer">View full image</a>
      </div>
    </div>
  );
}
