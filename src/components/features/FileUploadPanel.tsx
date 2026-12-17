"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";

import FormattedResponse from "@/components/ui/FormattedResponse";
import Icon from "@/components/ui/Icon";
import {
  createFileStudy,
  gradeAssessment,
  type FileStudySection,
  type FileStudyStreamEvent,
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
  selectedFiles: File[];
  onFilesChange: (files: File[]) => void;
  systemPrompt: string;
}

export default function FileUploadPanel({
  connected,
  selectedFiles,
  onFilesChange,
  systemPrompt,
}: Props) {
  const [analysisPrompt, setAnalysisPrompt] = useState(DEFAULT_SUMMARIZATION_PROMPT);
  const [sending, setSending] = useState(false);
  const [minimum, setMinimum] = useState(5);
  const [maximum, setMaximum] = useState(10);
  const [questionTypes, setQuestionTypes] = useState<StudyQuestionType[]>(["mcq"]);
  const [depth, setDepth] = useState("intermediate");
  const [study, setStudy] = useState<FileStudyResponse | null>(null);
  const [studySections, setStudySections] = useState<FileStudySection[]>([]);
  const [progressText, setProgressText] = useState("");
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [grades, setGrades] = useState<Array<{ correct: boolean; feedback: string }> | null>(null);
  const [score, setScore] = useState<number | null>(null);
  const [studyError, setStudyError] = useState("");
  const [grading, setGrading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const filePreviewUrlsRef = useRef<Map<File, string>>(new Map());
  const [filePreviewUrls, setFilePreviewUrls] = useState<Map<File, string>>(new Map());

  useEffect(() => {
    return () => {
      for (const url of filePreviewUrlsRef.current.values()) URL.revokeObjectURL(url);
    };
  }, []);

  const updateSelectedFiles = (files: File[]) => {
    const nextUrls = new Map(
      [...filePreviewUrlsRef.current].filter(([file]) => files.includes(file)),
    );
    for (const file of files) {
      if (file.type.startsWith("image/") && !nextUrls.has(file)) {
        nextUrls.set(file, URL.createObjectURL(file));
      }
    }
    for (const [file, url] of filePreviewUrlsRef.current) {
      if (!files.includes(file)) URL.revokeObjectURL(url);
    }
    filePreviewUrlsRef.current = nextUrls;
    setFilePreviewUrls(nextUrls);
    onFilesChange(files);
    setStudy(null);
    setStudySections([]);
    setProgressText("");
    setAnswers({});
    setGrades(null);
    setScore(null);
    setStudyError("");

    if (!files.length) setAnalysisPrompt(DEFAULT_SUMMARIZATION_PROMPT);
  };

  const submit = async () => {
    if (!selectedFiles.length || !analysisPrompt.trim() || sending) return;
    if (selectedFiles.length > 20) {
      setStudyError("Select 20 files or fewer in one study request.");
      return;
    }
    if (!questionTypes.length) {
      setStudyError("Select at least one question type.");
      return;
    }
    if (
      !Number.isInteger(minimum) ||
      !Number.isInteger(maximum) ||
      minimum < 1 ||
      maximum > 30 ||
      minimum > maximum
    ) {
      setStudyError("Choose a question range between 1 and 30, with minimum no greater than maximum.");
      return;
    }
    if (selectedFiles.some((file) => {
      const isPdf = file.name.toLowerCase().endsWith(".pdf") || file.type === "application/pdf";
      return file.size > (isPdf ? 1_000_000_000 : 10 * 1024 * 1024);
    })) {
      setStudyError("PDF files may be up to 1,000 MB; other file types are limited to 10 MB.");
      return;
    }
    if (selectedFiles.reduce((total, file) => total + file.size, 0) > 1_000_000_000) {
      setStudyError("The total upload must be 1,000 MB or smaller.");
      return;
    }

    setSending(true);
    setProgressText("Uploading file. Large PDF uploads may take a while…");
    setStudyError("");
    setStudy(null);
    setStudySections([]);
    setAnswers({});
    setGrades(null);
    setScore(null);
    try {
      const result = await createFileStudy(
        selectedFiles,
        analysisPrompt.trim(),
        minimum,
        maximum,
        questionTypes,
        depth,
        systemPrompt,
        undefined,
        (event: FileStudyStreamEvent) => {
          if (event.type === "progress") {
            setProgressText(
              event.section && event.filename && event.label
                ? `Analyzing section ${event.section}: ${event.filename} · ${event.label}`
                : event.message || "Analyzing document sections…",
            );
          } else if (event.type === "section") {
            setStudySections((current) => [...current, event.section]);
            setProgressText(`Completed section ${event.section.index}: ${event.section.label}`);
          }
        },
      );
      updateSelectedFiles([]);
      setStudy(result);
      setStudySections(result.sections);
    } catch (requestError) {
      setStudyError(
        requestError instanceof Error
          ? requestError.message
          : "Could not process the uploaded files.",
      );
    } finally {
      setSending(false);
    }
  };

  const submitAssessment = async () => {
    if (!study || grading || Object.keys(answers).length !== study.questions.length) return;
    setGrading(true);
    setStudyError("");
    try {
      const result = await gradeAssessment(
        study.questions.map((question, index) => ({
          question: question.question,
          type: question.type,
          expected_answer: question.correct_answer,
          response: answers[index] ?? "",
        })),
      );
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
        Files are processed in memory and are not retained by the backend. Prompts and replies support English, Tamil, and Tanglish.
      </p>

      <div className={`file-dropzone ${selectedFiles.length ? "has-files" : ""} ${!connected ? "is-disabled" : ""}`}>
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
        {!selectedFiles.length && (
          <>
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
            <strong>Choose files from this device</strong>
            <span>PDF up to 1,000 MB · other supported formats up to 10 MB</span>
          </>
        )}
      </div>

      {selectedFiles.length > 0 && (
        <>
          <div className="file-selected-list" aria-live="polite">
            {selectedFiles.map((file, index) => {
              const previewUrl = filePreviewUrls.get(file);
              return (
                <div className="file-selected-item" key={`${file.name}:${file.size}:${file.lastModified}`}>
                  <div className="file-selected-preview">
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
                  </div>
                  <button
                    type="button"
                    className="file-remove-icon"
                    aria-label={`Remove ${file.name}`}
                    title={`Remove ${file.name}`}
                    disabled={sending}
                    onClick={() => updateSelectedFiles(
                      selectedFiles.filter((_, fileIndex) => fileIndex !== index),
                    )}
                  >
                    <Icon name="close" size={14} />
                  </button>
                </div>
              );
            })}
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
                      disabled={sending}
                    />
                    {label}
                  </label>
                ))}
              </fieldset>
              <label className="field-label" htmlFor="assessment-minimum">
                Minimum questions
                <input
                  id="assessment-minimum"
                  type="number"
                  min={1}
                  max={30}
                  value={minimum}
                  onChange={(event) => setMinimum(Number(event.target.value))}
                  disabled={sending}
                />
              </label>
              <label className="field-label" htmlFor="assessment-maximum">
                Maximum questions
                <input
                  id="assessment-maximum"
                  type="number"
                  min={1}
                  max={30}
                  value={maximum}
                  onChange={(event) => setMaximum(Number(event.target.value))}
                  disabled={sending}
                />
              </label>
              <label className="field-label" htmlFor="assessment-depth">
                Depth
                <select
                  id="assessment-depth"
                  value={depth}
                  onChange={(event) => setDepth(event.target.value)}
                  disabled={sending}
                >
                  <option value="beginner">Beginner</option>
                  <option value="intermediate">Intermediate</option>
                  <option value="advanced">Advanced</option>
                </select>
              </label>
            </div>
            {!questionTypes.length && (
              <p className="feature-error">Select at least one question type.</p>
            )}
          </section>
          <div className="file-analysis-controls">
            <button
              type="button"
              className="file-upload-inline-button"
              aria-label="Add files"
              title="Add files"
              disabled={!connected || sending}
              onClick={() => fileInputRef.current?.click()}
            >
              <Icon name="upload" size={18} />
            </button>
            <textarea
              value={analysisPrompt}
              onChange={(event) => setAnalysisPrompt(event.target.value)}
              rows={6}
              maxLength={8_000}
              placeholder="Summarize this document, create MCQs, make a mind map, or ask a question…"
              aria-label="Document analysis request"
              disabled={sending}
            />
            <button
              type="button"
              className={`file-send-button ${sending ? "is-sending" : ""}`}
              aria-label={sending ? "Processing files" : "Send"}
              title={sending ? "Processing files" : "Send"}
              disabled={!connected || sending || !analysisPrompt.trim() || !questionTypes.length}
              onClick={() => void submit()}
            >
              <Icon name={sending ? "activity" : "send"} size={17} />
            </button>
          </div>
        </>
      )}

      {!connected && <p className="feature-error">The backend is offline. Start it to analyze files.</p>}
      {studyError && <p className="feature-error" role="alert">{studyError}</p>}
      {sending && <div className="empty-state" role="status">{progressText || "Analyzing document sections…"}</div>}
      {studySections.length > 0 && (
        <section className="assessment-result file-study-sections" aria-labelledby="section-results-title">
          <div className="feature-eyebrow">SECTION BY SECTION RESULTS</div>
          <h2 id="section-results-title">Document content</h2>
          {studySections.map((section) => (
            <article className="file-study-section" key={`${section.filename}-${section.index}`}>
              <h3>{section.filename} · {section.label}</h3>
              <FormattedResponse content={section.analysis} />
              {section.key_topics.length > 0 && (
                <div className="assessment-topics">
                  {section.key_topics.map((topic) => <span key={topic}>{topic}</span>)}
                </div>
              )}
              {(section.youtube_videos.length > 0 || section.images.length > 0 ||
                section.youtube_search_url || section.google_images_search_url) && (
                <div className="assessment-media">
                  {(section.youtube_videos.length > 0 || section.youtube_search_url) && (
                    <div>
                      <h4>Related YouTube videos</h4>
                      {section.youtube_videos.map((video) => {
                        const embedUrl = getYouTubeEmbedUrl(video.url);
                        return (
                          <article className="assessment-video" key={video.url}>
                            <h5>{video.title}</h5>
                            {embedUrl && (
                              <iframe
                                src={embedUrl}
                                title={video.title}
                                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                                referrerPolicy="strict-origin-when-cross-origin"
                                allowFullScreen
                              />
                            )}
                            <a href={video.url} target="_blank" rel="noreferrer">Open on YouTube</a>
                          </article>
                        );
                      })}
                      {section.youtube_search_url && (
                        <a href={section.youtube_search_url} target="_blank" rel="noreferrer">
                          Search this section on YouTube
                        </a>
                      )}
                    </div>
                  )}
                  {(section.images.length > 0 || section.google_images_search_url) && (
                    <div>
                      <h4>Related Google Search images</h4>
                      {section.google_images_search_url && (
                        <a href={section.google_images_search_url} target="_blank" rel="noreferrer">
                          Find images for this section on Google
                        </a>
                      )}
                      {section.images.length > 0 && (
                        <div className="assessment-image-grid">
                          {section.images.map((image) => (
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
                      )}
                    </div>
                  )}
                </div>
              )}
            </article>
          ))}
        </section>
      )}
      {study && (
        <section className="assessment-result" aria-labelledby="assessment-title">
          <div className="feature-eyebrow">STUDY SET · {study.filenames.join(", ")}</div>
          <p>{study.analysis}</p>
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
                  <span>Question {index + 1} · {question.type.replace("_", " ")}</span>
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

        </section>
      )}
    </section>
  );
}
