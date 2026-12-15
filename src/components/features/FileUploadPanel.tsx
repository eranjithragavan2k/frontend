"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";

import FormattedResponse from "@/components/ui/FormattedResponse";
import Icon from "@/components/ui/Icon";
import {
  createFileStudy,
  gradeAssessment,
  type ChatResponse,
  type FileStudyResponse,
  type StudyQuestionType,
} from "@/lib/api";

const DEFAULT_SUMMARIZATION_PROMPT =
  "Summarize this document and list its key points.";

interface Props {
  connected: boolean;
  geminiConfigured: boolean;
  selectedFile: File | null;
  onFileChange: (file: File | null) => void;
  onSend: (
    message: string,
    previousInteractionId: string | null,
    signal?: AbortSignal,
    file?: File | null,
  ) => Promise<ChatResponse>;
}

export default function FileUploadPanel({
  connected,
  geminiConfigured,
  selectedFile,
  onFileChange,
  onSend,
}: Props) {
  const [analysisPrompt, setAnalysisPrompt] = useState(DEFAULT_SUMMARIZATION_PROMPT);
  const [response, setResponse] = useState<ChatResponse | null>(null);
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const [filePreviewUrl, setFilePreviewUrl] = useState<string | null>(null);
  const [minimum, setMinimum] = useState(5);
  const [maximum, setMaximum] = useState(10);
  const [questionTypes, setQuestionTypes] = useState<StudyQuestionType[]>(["mcq"]);
  const [depth, setDepth] = useState("intermediate");
  const [study, setStudy] = useState<FileStudyResponse | null>(null);
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [grades, setGrades] = useState<Array<{ correct: boolean; feedback: string }> | null>(null);
  const [score, setScore] = useState<number | null>(null);
  const [studyError, setStudyError] = useState("");
  const [creatingStudy, setCreatingStudy] = useState(false);
  const [grading, setGrading] = useState(false);
  const filePreviewUrlRef = useRef<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    return () => {
      if (filePreviewUrlRef.current) {
        URL.revokeObjectURL(filePreviewUrlRef.current);
      }
    };
  }, []);

  const updateSelectedFile = (file: File | null) => {
    onFileChange(file);
    if (filePreviewUrlRef.current) {
      URL.revokeObjectURL(filePreviewUrlRef.current);
    }
    const previewUrl = file?.type.startsWith("image/")
      ? URL.createObjectURL(file)
      : null;
    filePreviewUrlRef.current = previewUrl;
    setFilePreviewUrl(previewUrl);
    setResponse(null);
    setError("");
    setStudy(null);
    setAnswers({});
    setGrades(null);
    setScore(null);
    setStudyError("");

    if (!file) setAnalysisPrompt(DEFAULT_SUMMARIZATION_PROMPT);
  };

  const submit = async () => {
    if (!selectedFile || !analysisPrompt.trim() || sending) return;
    if (selectedFile.size > 10 * 1024 * 1024) {
      setError("Files must be 10 MB or smaller.");
      return;
    }

    setSending(true);
    setError("");
    setResponse(null);
    try {
      const result = await onSend(analysisPrompt.trim(), null, undefined, selectedFile);
      setResponse(result);
      onFileChange(null);
      if (filePreviewUrlRef.current) {
        URL.revokeObjectURL(filePreviewUrlRef.current);
      }
      filePreviewUrlRef.current = null;
      setFilePreviewUrl(null);
      setAnalysisPrompt(DEFAULT_SUMMARIZATION_PROMPT);
    } catch (sendError) {
      setError(sendError instanceof Error ? sendError.message : "Could not analyze this file.");
    } finally {
      setSending(false);
    }
  };

  const createStudy = async () => {
    if (!selectedFile || !questionTypes.length || creatingStudy) return;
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

    setCreatingStudy(true);
    setStudyError("");
    setStudy(null);
    setAnswers({});
    setGrades(null);
    setScore(null);
    try {
      const result = await createFileStudy(
        selectedFile,
        minimum,
        maximum,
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
        Files are processed in memory and are not retained by the backend.
      </p>

      <div className={`file-dropzone ${!connected ? "is-disabled" : ""}`}>
        <input
          ref={fileInputRef}
          type="file"
          className="sr-only"
          disabled={!connected || sending}
          accept=".pdf,.docx,.pptx,.xlsx,.txt,.md,.csv,.json,.yaml,.yml,.log,.png,.jpg,.jpeg,.gif,.webp"
          onChange={(event) => {
            updateSelectedFile(event.currentTarget.files?.[0] ?? null);
            event.currentTarget.value = "";
          }}
        />
        <button
          type="button"
          className="file-drop-icon-button"
          aria-label="Choose a file to analyze"
          title="Choose a file to analyze"
          disabled={!connected || sending}
          onClick={() => fileInputRef.current?.click()}
        >
          <Icon name="upload" size={25} />
        </button>
        <strong>{selectedFile ? selectedFile.name : "Choose a file from this device"}</strong>
        <span>PDF, DOCX, PPTX, XLSX, text, or common image · maximum 10 MB</span>
      </div>

      {selectedFile && (
        <>
          <div className="file-selected-preview" aria-live="polite">
            {filePreviewUrl ? (
              <Image
                src={filePreviewUrl}
                alt={`Preview of ${selectedFile.name}`}
                width={160}
                height={120}
                unoptimized
              />
            ) : (
              <span className="file-selected-icon"><Icon name="file" size={24} /></span>
            )}
            <span className="file-selected-name" title={selectedFile.name}>
              {selectedFile.name}
            </span>
          </div>
          <div className="file-analysis-controls">
            <textarea
              value={analysisPrompt}
              onChange={(event) => setAnalysisPrompt(event.target.value)}
              rows={3}
              placeholder="Summarize this document, create MCQs, make a mind map, or ask a question…"
              disabled={sending}
            />
            <div className="flex items-center justify-between gap-3">
              <button
                type="button"
                className="text-button"
                disabled={sending}
                onClick={() => updateSelectedFile(null)}
              >
                Remove file
              </button>
              <button
                type="button"
                className="primary-button px-4 py-2 text-sm disabled:opacity-40"
                disabled={!connected || !geminiConfigured || sending || !analysisPrompt.trim()}
                onClick={() => void submit()}
              >
                {sending ? "Analyzing…" : "Send"}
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
                      disabled={creatingStudy}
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
                  disabled={creatingStudy}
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
                  disabled={creatingStudy}
                />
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
            {!questionTypes.length && (
              <p className="feature-error">Select at least one question type.</p>
            )}
            <button
              type="button"
              className="feature-action"
              disabled={!connected || !geminiConfigured || creatingStudy || !questionTypes.length}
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
          <div className="feature-eyebrow">STUDY SET · {study.filename}</div>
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

          {(study.youtube_videos.length > 0 || study.images.length > 0) && (
            <div className="assessment-media">
              {study.youtube_videos.length > 0 && (
                <div>
                  <h3>Curated YouTube videos</h3>
                  {study.youtube_videos.map((video) => (
                    <a key={video.url} href={video.url} target="_blank" rel="noreferrer">{video.title}</a>
                  ))}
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
    </section>
  );
}
