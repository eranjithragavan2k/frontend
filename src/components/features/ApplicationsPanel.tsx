"use client";

import { useEffect, useState } from "react";

import Icon from "@/components/ui/Icon";
import type { IconName } from "@/components/ui/Icon";
import {
  automateMicrosoftOffice,
  createProject,
  listProjects,
  openProject,
  type DesktopApplication,
  type ProjectEntry,
} from "@/lib/api";

const applicationPresentation: Record<string, { icon: IconName; description: string }> = {
  "file-explorer": {
    icon: "file",
    description: "Open an existing folder in Windows File Explorer.",
  },
  cmd: {
    icon: "terminal",
    description: "Open a Windows Command Prompt without running a command.",
  },
  "kali-terminal": {
    icon: "terminal",
    description: "Open the installed Kali Linux WSL terminal without running a command.",
  },
  anaconda: {
    icon: "appWindow",
    description: "Open the Anaconda Navigator installed on this computer.",
  },
  jupyter: {
    icon: "appWindow",
    description: "Start Jupyter Notebook from your local Anaconda installation.",
  },
  github: {
    icon: "code",
    description: "Open GitHub in Google Chrome and access your repositories.",
  },
  "git-bash": {
    icon: "terminal",
    description: "Open Git Bash on Windows or Kali Linux's default terminal.",
  },
  vercel: {
    icon: "triangle",
    description: "Open your Vercel dashboard in Google Chrome.",
  },
  render: {
    icon: "cloud",
    description: "Open your Render dashboard in Google Chrome.",
  },
};

function getApplicationDescription(application: DesktopApplication): string | undefined {
  if (application.id !== "git-bash") {
    return applicationPresentation[application.id]?.description;
  }
  if (application.platform === "Windows") return "Launch the installed Git Bash terminal.";
  if (application.platform === "Kali Linux") {
    return "Open Kali Linux's default terminal using your configured shell.";
  }
  return "Open the default Linux terminal using your configured shell.";
}

function getApplicationActionLabel(application: DesktopApplication): string {
  if (!application.available) return "Not installed";
  if (application.id === "file-explorer") return "Open folder";
  if (application.id === "kali-terminal") return "Open Kali Terminal";
  if (application.id === "cmd") return "Open Command Prompt";
  if (application.id === "git-bash" && application.platform === "Kali Linux") {
    return "Open Terminal";
  }
  if (application.id === "git-bash") return "Open Git Bash";
  return "Open application";
}

interface Props {
  connected: boolean;
  localAgentConnected: boolean;
  applications: DesktopApplication[];
  onOpen: (
    applicationId: string,
    workingDirectory?: string,
  ) => Promise<{ application: string }>;
}

export default function ApplicationsPanel({
  connected,
  localAgentConnected,
  applications,
  onOpen,
}: Props) {
  const [opening, setOpening] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [wordPath, setWordPath] = useState("");
  const [powerPointPath, setPowerPointPath] = useState("");
  const [powerPointSlide, setPowerPointSlide] = useState("1");
  const [powerPointText, setPowerPointText] = useState("");
  const [excelPath, setExcelPath] = useState("");
  const [excelCell, setExcelCell] = useState("A1");
  const [excelValue, setExcelValue] = useState("");
  const [gitBashWorkingDirectory, setGitBashWorkingDirectory] = useState("");
  const [fileExplorerFolder, setFileExplorerFolder] = useState("");
  const [projects, setProjects] = useState<ProjectEntry[]>([]);
  const [projectRoot, setProjectRoot] = useState("");
  const [projectName, setProjectName] = useState("");
  const [projectTemplate, setProjectTemplate] = useState("");
  const [projectBusy, setProjectBusy] = useState(false);

  useEffect(() => {
    if (!connected) return;
    void listProjects()
      .then((result) => {
        setProjects(result.projects);
        setProjectRoot(result.root);
      })
      .catch((projectError) => {
        setError(projectError instanceof Error ? projectError.message : "Could not load projects.");
      });
  }, [connected]);

  const launch = async (
    application: DesktopApplication,
    workingDirectory?: string,
  ) => {
    setOpening(application.id);
    setMessage("");
    setError("");
    try {
      const result = await onOpen(application.id, workingDirectory?.trim() || undefined);
      setMessage(`Opening ${result.application} on this computer.`);
    } catch (openError) {
      setError(
        openError instanceof Error
          ? openError.message
          : "Could not open this application."
      );
    } finally {
      setOpening(null);
    }
  };

  const runOfficeAction = async (
    applicationId: "microsoft-word" | "microsoft-powerpoint" | "microsoft-excel",
    action: "open" | "new" | "open_existing" | "add_slide" | "edit_slide" | "read" | "edit" | "save" | "save_close",
    payload: Record<string, string | number> = {},
  ) => {
    setOpening(applicationId);
    setMessage("");
    setError("");
    try {
      const result = await automateMicrosoftOffice({
        application_id: applicationId,
        action,
        ...payload,
      });
      setMessage(`${result.application}: ${result.status}.${result.value !== undefined ? ` Value: ${String(result.value)}` : ""}`);
    } catch (automationError) {
      setError(
        automationError instanceof Error
          ? automationError.message
          : "Could not run the Microsoft Office automation.",
      );
    } finally {
      setOpening(null);
    }
  };

  const createNewProject = async () => {
    const name = projectName.trim();
    if (!name || projectBusy) return;
    setProjectBusy(true);
    setError("");
    setMessage("");
    try {
      const result = await createProject(name, projectTemplate);
      setMessage(`Project created: ${result.path}`);
      setProjectName("");
      const updated = await listProjects();
      setProjects(updated.projects);
      setProjectRoot(updated.root);
    } catch (projectError) {
      setError(projectError instanceof Error ? projectError.message : "Could not create the project.");
    } finally {
      setProjectBusy(false);
    }
  };

  const openExistingProject = async (path: string) => {
    setProjectBusy(true);
    setError("");
    setMessage("");
    try {
      const result = await openProject(path);
      setMessage(`Opened ${result.name} in Visual Studio Code.`);
    } catch (projectError) {
      setError(projectError instanceof Error ? projectError.message : "Could not open the project.");
    } finally {
      setProjectBusy(false);
    }
  };

  const officeCards = [
    { id: "microsoft-word" as const, name: "Microsoft Word", icon: "document" as const },
    { id: "microsoft-powerpoint" as const, name: "Microsoft PowerPoint", icon: "presentation" as const },
    { id: "microsoft-excel" as const, name: "Microsoft Excel", icon: "spreadsheet" as const },
  ];
  const officeIds: Set<string> = new Set(officeCards.map((application) => application.id));

  return (
    <section className="feature-page">
      <div className="feature-eyebrow">LOCAL DESKTOP AUTOMATION</div>
      <h1>Applications</h1>
      <p className="feature-intro">
        Apps supported on this computer are listed here. Install an app to enable its launch button.
      </p>

      {connected && (
        <section className="project-management" aria-labelledby="project-management-title">
          <div>
            <div className="feature-eyebrow">VS CODE PROJECTS</div>
            <h2 id="project-management-title" className="project-title">FRIDAY Project Folder</h2>
            {projectRoot && <p className="project-path">{projectRoot}</p>}
          </div>
          <div className="project-create">
            <input
              className="office-input"
              value={projectName}
              onChange={(event) => setProjectName(event.target.value)}
              placeholder="New project name"
              aria-label="New project name"
            />
            <select
              className="project-template"
              value={projectTemplate}
              onChange={(event) => setProjectTemplate(event.target.value)}
              aria-label="Project template"
            >
              <option value="">No template</option>
              <option value="python">Python</option>
              <option value="typescript">TypeScript</option>
              <option value="web">Web</option>
            </select>
            <button
              className="feature-action"
              type="button"
              onClick={() => void createNewProject()}
              disabled={!projectName.trim() || projectBusy}
            >
              Create & open
            </button>
          </div>
          {projects.length > 0 && (
            <div className="project-list">
              {projects.map((project) => (
                <button
                  key={project.path}
                  type="button"
                  className="project-row"
                  onClick={() => void openExistingProject(project.path)}
                  disabled={projectBusy}
                >
                  <span>{project.name}</span>
                  <small>{project.path}</small>
                  <Icon name="externalLink" size={14} />
                </button>
              ))}
            </div>
          )}
        </section>
      )}

      {!connected ? (
        <div className="feature-notice">
          <Icon name="wifiOff" size={18} />
          Connect to the FRIDAY backend to discover applications.
        </div>
      ) : !localAgentConnected ? (
        <div className="feature-notice">
          <Icon name="wifiOff" size={18} />
          Start the local FRIDAY agent on this device to discover and open its installed applications.
        </div>
      ) : (
        <div className="application-grid">
          {officeCards.map((office) => {
            const officeApplication = applications.find((application) => application.id === office.id);
            const installed = officeApplication?.available ?? false;
            const wineOffice = officeApplication?.platform === "Kali Linux" || officeApplication?.platform === "Linux";
            const filePathPlaceholder = wineOffice
              ? "/home/you/Documents/file"
              : "C:\\Files\\file";
            const busy = opening === office.id;
            return (
              <article className="application-card office-card" key={office.id}>
                <div className="application-icon">
                  <Icon name={office.icon} size={23} />
                </div>
                <div className="application-name">{office.name}</div>
                <div className="application-caption">
                  {installed ? "AVAILABLE ON THIS DESKTOP" : "NOT INSTALLED"}
                </div>
                <div className="office-actions">
                  <button
                    className="feature-action"
                    onClick={() => void runOfficeAction(office.id, "open")}
                    disabled={!connected || !localAgentConnected || !installed || opening !== null}
                  >
                    {busy ? "Opening…" : "Open"}
                  </button>
                  <button
                    className="feature-action"
                    onClick={() => void runOfficeAction(office.id, "new")}
                    disabled={!connected || !localAgentConnected || !installed || opening !== null}
                  >
                    New
                  </button>
                </div>

                {office.id === "microsoft-word" && (
                  <>
                    <input
                      className="office-input"
                      value={wordPath}
                      onChange={(event) => setWordPath(event.target.value)}
                      placeholder={`${filePathPlaceholder}.docx`}
                      aria-label="Word document path"
                    />
                    <div className="office-actions">
                      <button className="feature-action" onClick={() => void runOfficeAction(office.id, "open_existing", { path: wordPath })} disabled={!installed || !wordPath.trim() || opening !== null}>Open document</button>
                      {!wineOffice && (
                        <>
                          <button className="feature-action" onClick={() => void runOfficeAction(office.id, "save", { path: wordPath })} disabled={!installed || opening !== null}>Save</button>
                          <button className="feature-action" onClick={() => void runOfficeAction(office.id, "save_close", { path: wordPath })} disabled={!installed || opening !== null}>Save & close</button>
                        </>
                      )}
                    </div>
                  </>
                )}

                {office.id === "microsoft-powerpoint" && (
                  <>
                    <input
                      className="office-input"
                      value={powerPointPath}
                      onChange={(event) => setPowerPointPath(event.target.value)}
                      placeholder={`${filePathPlaceholder}.pptx`}
                      aria-label="PowerPoint presentation path"
                    />
                    {!wineOffice && (
                      <input
                        className="office-input"
                        value={powerPointText}
                        onChange={(event) => setPowerPointText(event.target.value)}
                        placeholder="Slide text"
                        aria-label="PowerPoint slide text"
                      />
                    )}
                    <div className="office-actions">
                      <button className="feature-action" onClick={() => void runOfficeAction(office.id, "open_existing", { path: powerPointPath })} disabled={!installed || !powerPointPath.trim() || opening !== null}>Open presentation</button>
                      {!wineOffice && (
                        <>
                          <button className="feature-action" onClick={() => void runOfficeAction(office.id, "add_slide")} disabled={!installed || opening !== null}>Add slide</button>
                          <input className="office-number" type="number" min="1" value={powerPointSlide} onChange={(event) => setPowerPointSlide(event.target.value)} aria-label="PowerPoint slide number" />
                          <button className="feature-action" onClick={() => void runOfficeAction(office.id, "edit_slide", { slide_index: Number(powerPointSlide), text: powerPointText })} disabled={!installed || !powerPointText.trim() || opening !== null}>Edit slide</button>
                          <button className="feature-action" onClick={() => void runOfficeAction(office.id, "save", { path: powerPointPath })} disabled={!installed || opening !== null}>Save</button>
                          <button className="feature-action" onClick={() => void runOfficeAction(office.id, "save_close", { path: powerPointPath })} disabled={!installed || opening !== null}>Save & close</button>
                        </>
                      )}
                    </div>
                  </>
                )}

                {office.id === "microsoft-excel" && (
                  <>
                    <input
                      className="office-input"
                      value={excelPath}
                      onChange={(event) => setExcelPath(event.target.value)}
                      placeholder={`${filePathPlaceholder}.xlsx`}
                      aria-label="Excel workbook path"
                    />
                    <div className="office-actions">
                      <button className="feature-action" onClick={() => void runOfficeAction(office.id, "open_existing", { path: excelPath })} disabled={!installed || !excelPath.trim() || opening !== null}>Open workbook</button>
                    </div>
                    {!wineOffice && (
                      <>
                        <div className="excel-controls">
                          <input className="office-input" value={excelCell} onChange={(event) => setExcelCell(event.target.value)} placeholder="A1" aria-label="Excel cell" />
                          <input className="office-input" value={excelValue} onChange={(event) => setExcelValue(event.target.value)} placeholder="Cell value" aria-label="Excel cell value" />
                        </div>
                        <div className="office-actions">
                          <button className="feature-action" onClick={() => void runOfficeAction(office.id, "read", { cell: excelCell })} disabled={!installed || !excelCell.trim() || opening !== null}>Read</button>
                          <button className="feature-action" onClick={() => void runOfficeAction(office.id, "edit", { cell: excelCell, value: excelValue })} disabled={!installed || !excelCell.trim() || opening !== null}>Edit</button>
                          <button className="feature-action" onClick={() => void runOfficeAction(office.id, "save", { path: excelPath })} disabled={!installed || opening !== null}>Save</button>
                          <button className="feature-action" onClick={() => void runOfficeAction(office.id, "save_close", { path: excelPath })} disabled={!installed || opening !== null}>Save & close</button>
                        </div>
                      </>
                    )}
                  </>
                )}
              </article>
            );
          })}

          {applications
            .filter((application) => !officeIds.has(application.id))
            .map((application) => (
              <article className="application-card" key={application.id}>
                <div className="application-icon">
                  <Icon name={applicationPresentation[application.id]?.icon ?? "appWindow"} size={23} />
                </div>
                <div className="application-name">{application.name}</div>
                {applicationPresentation[application.id] && (
                  <p className="application-description">
                    {getApplicationDescription(application)}
                  </p>
                )}
                <div className="application-caption">
                  {application.available ? "AVAILABLE ON THIS DESKTOP" : "NOT INSTALLED"}
                </div>
                {application.id === "git-bash" && (
                  <input
                    className="office-input"
                    value={gitBashWorkingDirectory}
                    onChange={(event) => setGitBashWorkingDirectory(event.target.value)}
                    placeholder="Working directory (optional)"
                    aria-label="Git Bash working directory"
                    disabled={!application.available}
                  />
                )}
                {application.id === "file-explorer" && (
                  <input
                    className="office-input"
                    value={fileExplorerFolder}
                    onChange={(event) => setFileExplorerFolder(event.target.value)}
                    placeholder="C:\\Users\\you\\Documents"
                    aria-label="Folder path to open in File Explorer"
                    disabled={!application.available}
                  />
                )}
                <button
                  className="feature-action"
                  onClick={() => void launch(
                    application,
                    application.id === "git-bash"
                      ? gitBashWorkingDirectory
                      : application.id === "file-explorer"
                        ? fileExplorerFolder
                        : undefined,
                  )}
                  disabled={
                    !connected ||
                    !localAgentConnected ||
                    !application.available ||
                    opening !== null ||
                    (application.id === "file-explorer" && !fileExplorerFolder.trim())
                  }
                >
                  {opening === application.id
                    ? "Opening…"
                    : getApplicationActionLabel(application)}
                  {application.available && opening !== application.id && <Icon name="externalLink" size={15} />}
                </button>
              </article>
            ))}
        </div>
      )}

      {message && <p className="feature-success" role="status">{message}</p>}
      {error && <p className="feature-error" role="alert">{error}</p>}
      <p className="feature-footnote">
        You can also say <strong>“Friday, open Firefox”</strong> from the FRIDAY
        Console.
      </p>
    </section>
  );
}
