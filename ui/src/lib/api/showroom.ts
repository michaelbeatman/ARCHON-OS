/**
 * Showroom (`/api/showroom`): project trees, file/report previews, apps and the
 * sandboxed code runner.
 */


/* ------------------------------------------------------------------ */
/* Showroom                                                            */
/* ------------------------------------------------------------------ */

/** Section keys of a project node; `auftraege` may also hold sub-folders. */
export type ShowroomSection = "zwischenberichte" | "medien" | "endprodukte" | "auftraege";


/**
 * One tree entry (file or, for `auftraege` / trash, a folder).
 * `ext` is `"[Ordner]"` for directories — never a real extension.
 */
export interface ShowroomFileEntry {
  name: string;
  path: string;
  ext?: string;
  size?: number;
  /** Human formatted server-side, e.g. `01.12.2026 14:30`. */
  date?: string;
  is_dir?: boolean;
}


/** `GET /api/views/showroom/tree` — projects under `<vault>/01_PROJEKTE`. */
export interface ShowroomProject {
  id: string;
  title?: string;
  folder?: string;
  path?: string;
  sections?: Partial<Record<ShowroomSection, ShowroomFileEntry[]>>;
  root_files?: ShowroomFileEntry[];
}


export interface ShowroomTreeResponse {
  status?: string;
  cached?: boolean;
  tree?: ShowroomProject[];
}


/**
 * `GET /api/views/showroom/file-content?path=...` — admin-gated (503).
 * `type` decides the viewer: image/pdf carry a `data_url`, the rest `content`.
 */
export interface ShowroomFileContentResponse {
  type?: "image" | "pdf" | "markdown" | "html" | "text";
  name?: string;
  path?: string;
  size?: number;
  mtime?: string;
  data_url?: string;
  content?: string;
}


/** `GET /api/views/showroom/reports`. */
export interface ShowroomReportEntry {
  filename: string;
  title?: string;
  mtime?: number;
  date?: string;
  size?: number;
  path?: string;
  /** Agent-ID oder Name aus dem Dateikopf. */
  author?: string | null;
  /** Projektordner, aus dem der Bericht stammt. */
  project?: string;
}


export interface ShowroomReportsResponse {
  reports?: ShowroomReportEntry[];
}


/** `GET /api/views/showroom/report-content?filename=...`. */
export interface ShowroomReportContentResponse {
  filename?: string;
  content?: string;
}


/** `GET /api/views/showroom/apps`. */
export interface ShowroomAppEntry {
  id: string;
  name?: string;
  url?: string;
  folder?: string | null;
  mtime?: number;
  date?: string;
}


export interface ShowroomAppsResponse {
  apps?: ShowroomAppEntry[];
}


/** Shared `{status, message}` body of the file mutation endpoints. */
export interface ShowroomActionResult {
  status?: string;
  message?: string;
  trash_path?: string;
  target_path?: string;
  desktop_path?: string;
}


/**
 * `POST /api/views/showroom/run-code` — Docker sandbox is fail-closed:
 * answers 501 when the sandbox is unavailable, 403 outside the vault/workspace.
 */
export interface ShowroomRunCodeRequest {
  filepath?: string;
  code?: string;
  language?: string;
  stdin?: string;
}


export interface ShowroomRunCodeResponse {
  status?: "success" | "error" | "timeout";
  exit_code?: number;
  stdout?: string;
  stderr?: string;
  duration_ms?: number;
  language?: string;
  engine?: string;
}
