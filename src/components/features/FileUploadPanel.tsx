"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";

import FormattedResponse from "@/components/ui/FormattedResponse";
import Icon from "@/components/ui/Icon";
import {
  createFileStudy,
  gradeAssessment,
  previewFileContent,
  type ChatResponse,
  type FileStudyResponse,
  type StudyQuestionType,
} from "@/lib/api";

const DEFAULT_SUMMARIZATION_PROMPT =
  "Summarize this document and list its key points.";

function getYouTubeEmbedUrl(value: string): string | null {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:") return null;
    let videoId: string | null = null;
    if (url.hostname === "youtu.be" || url.hostname === "www.youtu.be") {
      videoId = url.pathname.split("/").filter(Boolean)[0] ?? null;
    } else if (["youtube.com", "www.youtube.com", "m.youtube.com"].includes(url.hostname)) {
      videoId = url.searchParams.get("v");
      if (!videoId && url.pathname.startsWith("/embed/")) {
        videoId = url.pathname.split("/")[2] ?? null;
      }
    }
    return videoId && /^[A-Za-z0-9_-]{11}$/.test(videoId)
      ? `https://www.youtube-nocookie.com/embed/${videoId}`
      : null;
  } catch {
    return null;
  }
}

interface Props {
  connected: boolean;
  geminiConfigured: boolean;
  selectedFiles: File[];
  onFilesChange: (files: File[]) => void;
  onSend: (
    message: string,
    previousInteractionId: string | null,
    signal?: AbortSignal,
    file?: File | File[] | null,
  ) => Promise<ChatResponse>;
}

export default function FileUploadPanel({
  connected,
  geminiConfigured,
  selectedFiles,
  onFilesChange,
  onSend,
}: Props) {
  const [analysisPrompt, setAnalysisPrompt] = useState(DEFAULT_SUMMARIZATION_PROMPT);
  const [response, setResponse] = useState<ChatResponse | null>(null);
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const [filePreviewUrls, setFilePreviewUrls] = useState<Map<File, string>>(new Map());
  const [marks, setMarks] = useState(1);
  const [questionTypes, setQuestionTypes] = useState<StudyQuestionType[]>(["mcq"]);
  const [depth, setDepth] = useState("intermediate");
  const [study, setStudy] = useState<FileStudyResponse | null>(null);
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [grades, setGrades] = useState<Array<{ correct: boolean; feedback: string }> | null>(null);
  const [score, setScore] = useState<number | null>(null);
  const [studyError, setStudyError] = useState("");
  const [creatingStudy, setCreatingStudy] = useState(false);
  const [grading, setGrading] = useState(false);
  const [fileViewer, setFileViewer] = useState<{
    file: File;
    content?: string;
    url?: string;
    loading: boolean;
    error?: string;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const urls = new Map<File, string>();
    for (const file of selectedFiles) {
      if (file.type.startsWith("image/")) {
        urls.set(file, URL.createObjectURL(file));
      }
    }
    setFilePreviewUrls(urls);
    return () => {
      for (const url of urls.values()) URL.revokeObjectURL(url);
    };
  }, [selectedFiles]);

  useEffect(() => {
    const url = fileViewer?.url;
    if (!url) return;
    return () => URL.revokeObjectURL(url);
  }, [fileViewer?.url]);

  const updateSelectedFiles = (files: File[]) => {
    onFilesChange(files);
    setFileViewer(null);
    setResponse(null);
    setError("");
    setStudy(null);
    setAnswers({});
    setGrades(null);
    setScore(null);
    setStudyError("");

    if (!files.length) setAnalysisPrompt(DEFAULT_SUMMARIZATION_PROMPT);
  };

  const submit = async () => {
    if (!selectedFiles.length || !analysisPrompt.trim() || sending) return;

    setSending(true);
    setError("");
    setResponse(null);
    try {
      const result = await onSend(analysisPrompt.trim(), null, undefined, selectedFiles);
      setResponse(result);
      onFilesChange([]);
      setAnalysisPrompt(DEFAULT_SUMMARIZATION_PROMPT);
    } catch (sendError) {
      setError(sendError instanceof Error ? sendError.message : "Could not analyze this file.");
    } finally {
      setSending(false);
    }
  };

  const createStudy = async () => {
    if (!selectedFiles.length || (marks !== 1 && !questionTypes.length) || creatingStudy) return;

    setCreatingStudy(true);
    setStudyError("");
    setStudy(null);
    setAnswers({});
    setGrades(null);
    setScore(null);
    try {
      const result = await createFileStudy(
        selectedFiles,
        marks,
        questionTypes,
        depth,
      );
      setStudy(result);
    } catch (studyRequestError) {
      setStudyError(
        studyRequestError instanceof Error
          ? studyRequestError.message
          : "Could not create an assessment from this file.",
      );
    } finally {
      setCreatingStudy(false);
    }
  };

  const submitAssessment = async () => {
    if (!study || grading || Object.keys(answers).length !== study.questions.length) return;
    setGrading(true);
    setStudyError("");
    setGrades(null);
    setScore(null);
    try {
      const result = await gradeAssessment(
        study.questions.map((question, index) => ({
          question: question.question,
          type: question.type,
          expected_answer: question.correct_answer,
          response: answers[index] ?? "",
        })),
      );
      if (
        !Array.isArray(result.results) ||
        result.results.length !== study.questions.length ||
        result.results.some(
          (item) =>
            typeof item?.correct !== "boolean" ||
            typeof item.feedback !== "string" ||
            !item.feedback.trim(),
        )
      ) {
        throw new Error("The grader returned an incomplete result. Please try again.");
      }
      setGrades(result.results);
      const percentage = Math.round(
        (result.results.filter((item) => item.correct).length / study.questions.length) * 100,
      );
      setScore(percentage);
    } catch (gradeError) {
      setStudyError(
        gradeError instanceof Error ? gradeError.message : "Could not grade this assessment.",
      );
    } finally {
      setGrading(false);
    }
  };

  const retryAssessment = () => {
    setAnswers({});
    setGrades(null);
    setScore(null);
    setStudyError("");
  };

  const toggleQuestionType = (type: StudyQuestionType) => {
    setQuestionTypes((current) =>
      current.includes(type)
        ? current.filter((item) => item !== type)
        : [...current, type],
    );
  };

  const addFiles = (newFiles: File[]) => {
    const knownFiles = new Set(
      selectedFiles.map((file) => `${file.name}:${file.size}:${file.lastModified}`),
    );
    updateSelectedFiles([
      ...selectedFiles,
      ...newFiles.filter((file) => {
        const key = `${file.name}:${file.size}:${file.lastModified}`;
        if (knownFiles.has(key)) return false;
        knownFiles.add(key);
        return true;
      }),
    ]);
  };

  const openFilePreview = async (file: File) => {
    setFileViewer({ file, loading: true });
    try {
      if (file.type.startsWith("image/") || file.type === "application/pdf") {
        setFileViewer({ file, url: URL.createObjectURL(file), loading: false });
      } else if ([".docx", ".pptx", ".xlsx"].some((extension) => file.name.toLowerCase().endsWith(extension))) {
        const preview = await previewFileContent(file);
        setFileViewer({ file, content: preview.content, loading: false });
      } else {
        setFileViewer({ file, content: await file.text(), loading: false });
      }
    } catch (previewError) {
      setFileViewer({
        file,
        loading: false,
        error: previewError instanceof Error ? previewError.message : "Could not preview this file.",
      });
    }
  };

  const locked = score === 100;
  const answeredCount = study
    ? Object.values(answers).filter((answer) => answer.trim()).length
    : 0;

  return (
    <section className="feature-page">
      <div className="feature-eyebrow">DOCUMENT ANALYSIS</div>
      <h1>File Upload</h1>
      <p className="feature-intro">
        Ask questions, create summaries, mind maps, or MCQs from PDF, Office, text, and image files.
        Multiple files are supported; file names, sizes, and extracted context are saved with the conversation.
      </p>

      <div className={`file-dropzone ${!connected ? "is-disabled" : ""}`}>
        <input
          ref={fileInputRef}
          type="file"
          className="sr-only"
          multiple
          disabled={!connected || sending}
          accept=".pdf,.docx,.pptx,.xlsx,.txt,.md,.csv,.json,.yaml,.yml,.log,.png,.jpg,.jpeg,.gif,.webp"
          onChange={(event) => {
            addFiles(Array.from(event.currentTarget.files ?? []));
            event.currentTarget.value = "";
          }}
        />
        <button
          type="button"
          className="file-drop-icon-button"
          aria-label="Add files to analyze"
          title="Add files to analyze"
          disabled={!connected || sending}
          onClick={() => fileInputRef.current?.click()}
        >
          <Icon name="upload" size={25} />
        </button>
        <strong>{selectedFiles.length ? `${selectedFiles.length} file${selectedFiles.length === 1 ? "" : "s"} selected` : "Choose files from this device"}</strong>
        <span>PDF, DOCX, PPTX, XLSX, text, or common image · select multiple files</span>
      </div>

      {selectedFiles.length > 0 && (
        <>
          <div className="file-selected-list" aria-live="polite">
            {selectedFiles.map((file, index) => {
              const previewUrl = filePreviewUrls.get(file);
              return (
                <div className="file-selected-item" key={`${file.name}:${file.size}:${file.lastModified}`}>
                  <button
                    type="button"
                    className="file-selected-preview"
                    title={`Open ${file.name}`}
                    aria-label={`Preview ${file.name}`}
                    onClick={() => void openFilePreview(file)}
                  >
                    {previewUrl ? (
                      <Image
                        src={previewUrl}
                        alt={`Preview of ${file.name}`}
                        width={160}
                        height={120}
                        unoptimized
                      />
                    ) : (
                      <span className="file-selected-icon"><Icon name="file" size={24} /></span>
                    )}
                    <span className="file-selected-name" title={file.name}>{file.name}</span>
                  </button>
                  <button
                    type="button"
                    className="file-remove-icon"
                    aria-label={`Remove ${file.name}`}
                    title={`Remove ${file.name}`}
                    onClick={() => updateSelectedFiles(selectedFiles.filter((_, fileIndex) => fileIndex !== index))}
                  >
                    <Icon name="close" size={14} />
                  </button>
                </div>
              );
            })}
          </div>
          <div className="file-analysis-controls">
            <textarea
              value={analysisPrompt}
              onChange={(event) => setAnalysisPrompt(event.target.value)}
              rows={3}
              placeholder="Summarize this document, create MCQs, make a mind map, or ask a question…"
              disabled={sending}
            />
            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                className="primary-button px-3 py-2 text-sm disabled:opacity-40"
                aria-label={sending ? "Analyzing files" : "Send files"}
                title={sending ? "Analyzing files" : "Send files"}
                disabled={!connected || !geminiConfigured || sending || !analysisPrompt.trim()}
                onClick={() => void submit()}
              >
                {sending ? <Icon name="activity" size={17} /> : <Icon name="send" size={17} />}
              </button>
            </div>
          </div>
          <section className="assessment-builder" aria-labelledby="assessment-builder-title">
            <div className="feature-eyebrow">DYNAMIC ASSESSMENT</div>
            <h2 id="assessment-builder-title">Create a study set</h2>
            <p className="assessment-description">
              Generate questions from the uploaded file and discover relevant study videos and images.
            </p>
            <div className="assessment-options">
              <fieldset className="assessment-type-options">
                <legend>Question types</legend>
                {([
                  ["mcq", "Multiple choice"],
                  ["short_text", "Short text"],
                  ["long_text", "Long text"],
                ] as const).map(([type, label]) => (
                  <label key={type}>
                    <input
                      type="checkbox"
                      checked={questionTypes.includes(type)}
                      onChange={() => toggleQuestionType(type)}
                      disabled={creatingStudy || marks === 1}
                    />
                    {label}
                  </label>
                ))}
              </fieldset>
              <label className="field-label" htmlFor="assessment-marks">
                Marks per question
                <select
                  id="assessment-marks"
                  value={marks}
                  onChange={(event) => {
                    const selectedMarks = Number(event.target.value);
                    setMarks(selectedMarks);
                    if (selectedMarks === 1) setQuestionTypes(["mcq"]);
                  }}
                  disabled={creatingStudy}
                >
                  {[1, 2, 3, 5, 8, 12, 16].map((value) => (
                    <option key={value} value={value}>{value} {value === 1 ? "mark" : "marks"}</option>
                  ))}
                </select>
              </label>
              <label className="field-label" htmlFor="assessment-depth">
                Depth
                <select
                  id="assessment-depth"
                  value={depth}
                  onChange={(event) => setDepth(event.target.value)}
                  disabled={creatingStudy}
                >
                  <option value="beginner">Beginner</option>
                  <option value="intermediate">Intermediate</option>
                  <option value="advanced">Advanced</option>
                </select>
              </label>
            </div>
            {marks === 1 && <p className="assessment-description">One-mark assessments automatically use multiple-choice questions and determine the question count from the content.</p>}
            {marks !== 1 && !questionTypes.length && (
              <p className="feature-error">Select at least one question type.</p>
            )}
            <button
              type="button"
              className="feature-action"
              disabled={!connected || !geminiConfigured || creatingStudy || (marks !== 1 && !questionTypes.length)}
              onClick={() => void createStudy()}
            >
              <Icon name="sparkles" size={15} />
              {creatingStudy ? "Preparing study set…" : "Generate assessment"}
            </button>
          </section>
        </>
      )}

      {!connected && <p className="feature-error">The backend is offline. Start it to analyze files.</p>}
      {connected && !geminiConfigured && <p className="feature-error">Add GEMINI_API_KEY to enable file analysis.</p>}
      {error && <p className="feature-error" role="alert">{error}</p>}
      {response && (
        <article className="file-analysis-result">
          <h2>Analysis</h2>
          <FormattedResponse content={response.reply} />
        </article>
      )}
      {studyError && <p className="feature-error" role="alert">{studyError}</p>}
      {creatingStudy && <div className="empty-state" role="status">Extracting topics and preparing your assessment…</div>}
      {study && (
        <section className="assessment-result" aria-labelledby="assessment-title">
          <div className="feature-eyebrow">STUDY SET · {study.filenames.join(", ")}</div>
          <h2 id="assessment-title">Assessment</h2>
          <div className="assessment-topics">
            {study.key_topics.map((topic) => <span key={topic}>{topic}</span>)}
          </div>
          <div className="assessment-progress" aria-live="polite">
            <span>{answeredCount} of {study.questions.length} answered</span>
            <span>{Math.round((answeredCount / study.questions.length) * 100)}% complete</span>
            <progress value={answeredCount} max={study.questions.length} />
          </div>
          {score !== null && (
            <div className={`assessment-score ${score === 100 ? "is-perfect" : ""}`} role="status">
              Overall score: {score}%{locked ? " · Assessment complete and locked." : ""}
            </div>
          )}
          <div className="assessment-question-list">
            {study.questions.map((question, index) => (
              <fieldset className="assessment-question" key={`${index}-${question.question}`} disabled={locked || grading}>
                <legend>
                  <span>Question {index + 1} · {question.type.replace("_", " ")} · {question.marks} mark{question.marks === 1 ? "" : "s"}</span>
                  {question.question}
                </legend>
                {question.type === "mcq" ? (
                  <div className="assessment-answer-options">
                    {question.options.map((option) => (
                      <label key={option}>
                        <input
                          type="radio"
                          name={`assessment-question-${index}`}
                          value={option}
                          checked={answers[index] === option}
                          onChange={() => setAnswers((current) => ({ ...current, [index]: option }))}
                        />
                        {option}
                      </label>
                    ))}
                  </div>
                ) : (
                  <textarea
                    value={answers[index] ?? ""}
                    maxLength={2_000}
                    rows={question.type === "long_text" ? 5 : 2}
                    placeholder={question.type === "long_text" ? "Write a detailed answer…" : "Write a short answer…"}
                    onChange={(event) => setAnswers((current) => ({ ...current, [index]: event.target.value }))}
                  />
                )}
                {grades?.[index] && (
                  <div className={`assessment-feedback ${grades[index].correct ? "is-correct" : "is-incorrect"}`}>
                    {grades[index].feedback}
                    {!grades[index].correct && <p>Expected: {question.correct_answer}<br />{question.explanation}</p>}
                  </div>
                )}
              </fieldset>
            ))}
          </div>
          {!locked && (
            <button
              type="button"
              className="feature-action"
              disabled={grading || answeredCount !== study.questions.length}
              onClick={() => void submitAssessment()}
            >
              {grading ? "Grading…" : "Check answers"}
            </button>
          )}
          {score !== null && score < 30 && (
            <button
              type="button"
              className="assessment-retry-button"
              disabled={grading}
              onClick={retryAssessment}
            >
              <Icon name="history" size={16} />
              Retry assessment
            </button>
          )}

          {(study.youtube_videos.length > 0 || study.images.length > 0) && (
            <div className="assessment-media">
              {study.youtube_videos.length > 0 && (
                <div>
                  <h3>Curated YouTube videos</h3>
                  {study.youtube_videos.map((video) => {
                    const embedUrl = getYouTubeEmbedUrl(video.url);
                    return (
                      <article className="assessment-video" key={video.url}>
                        <h4>{video.title}</h4>
                        {embedUrl && (
                          <iframe
                            src={embedUrl}
                            title={video.title}
                            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                            referrerPolicy="strict-origin-when-cross-origin"
                            allowFullScreen
                          />
                        )}
                        <a href={video.url} target="_blank" rel="noreferrer">Open and play on YouTube</a>
                      </article>
                    );
                  })}
                </div>
              )}
              {study.images.length > 0 && (
                <div>
                  <h3>Curated web images</h3>
                  <div className="assessment-image-grid">
                    {study.images.map((image) => (
                      <figure key={image.url}>
                        <Image
                          src={image.url}
                          alt={image.alt_text}
                          width={320}
                          height={220}
                          unoptimized
                          referrerPolicy="no-referrer"
                        />
                        <figcaption><a href={image.source_url} target="_blank" rel="noreferrer">Image source</a></figcaption>
                      </figure>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </section>
      )}
      {fileViewer && (
        <div className="file-viewer-backdrop" role="presentation" onClick={() => {
          setFileViewer(null);
        }}>
          <section
            className="file-viewer-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="file-viewer-title"
            onClick={(event) => event.stopPropagation()}
          >
            <header>
              <h2 id="file-viewer-title">{fileViewer.file.name}</h2>
              <button
                type="button"
                aria-label="Close file preview"
                onClick={() => setFileViewer(null)}
              >
                <Icon name="close" size={17} />
              </button>
            </header>
            {fileViewer.loading && <p role="status">Loading preview…</p>}
            {fileViewer.error && <p className="feature-error" role="alert">{fileViewer.error}</p>}
            {fileViewer.url && fileViewer.file.type.startsWith("image/") && (
              <Image
                src={fileViewer.url}
                alt={`Full preview of ${fileViewer.file.name}`}
                width={1600}
                height={1200}
                unoptimized
              />
            )}
            {fileViewer.url && fileViewer.file.type === "application/pdf" && (
              <iframe src={fileViewer.url} title={`Full preview of ${fileViewer.file.name}`} />
            )}
            {fileViewer.content !== undefined && <pre>{fileViewer.content}</pre>}
          </section>
        </div>
      )}
    </section>
  );
}
