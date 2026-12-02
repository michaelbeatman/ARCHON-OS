/**
 * Vault & library (`/api/vault`, `/api/library`, `/api/memory`): file tree,
 * book ingestion and memory stats.
 */


/* ------------------------------------------------------------------ */
/* Wissensbibliothek (Obsidian Vault, Bücher-Katalog, Memory)          */
/* ------------------------------------------------------------------ */

/**
 * Vault tree node as produced by `_build_vault_tree_fast()` in `views_core.py`.
 * Directories carry `children`, files carry `extension` + `size`. The scan is
 * depth-capped (max_depth 4) and skips dot-folders plus a few blocklisted names.
 */
export interface VaultNode {
  name: string;
  path: string;
  type: "directory" | "file";
  children?: VaultNode[];
  extension?: string;
  size?: number;
}


export interface VaultTreeResponse {
  vault_path?: string;
  tree?: VaultNode[];
  cached?: boolean;
  source?: "memory" | "disk" | "live";
}


export interface VaultFileResponse {
  path?: string;
  filename?: string;
  content?: string;
  truncated?: boolean;
  mtime?: number;
}


/** `GET /api/v1/library/books` → `list_indexed_books()`. */
export interface LibraryBookEntry {
  filename: string;
  title: string;
  rel_path: string;
  category: string;
  total_pages?: number;
  ocr_used?: boolean;
  is_index?: boolean;
  size_bytes?: number;
}


export interface LibraryBooksResponse {
  status?: string;
  count?: number;
  books?: LibraryBookEntry[];
}


export interface LibraryBookContentResponse {
  status?: string;
  path?: string;
  filename?: string;
  content?: string;
  size?: number;
}


/** Per-file ingest summary nested in the upload response. */
export interface LibraryIngestItem {
  status?: string;
  total_pages?: number;
  chapters_count?: number;
  category?: string;
  error?: string;
}


export interface LibraryUploadItem {
  filename?: string;
  size_bytes?: number;
  saved_path?: string;
  ingest?: LibraryIngestItem;
}


export interface LibraryUploadResponse {
  status?: string;
  uploaded_count?: number;
  items?: LibraryUploadItem[];
}


export interface LibraryIngestResponse {
  status?: string;
  summary?: Record<string, unknown>;
}


/** `GET /api/v1/memory/stats` */
export interface MemoryStatsResponse {
  status?: string;
  learnings_count?: number;
  conversations_count?: number;
  stale_count?: number;
  vault_notes_count?: number;
  vault_path?: string;
}


export interface MemoryConsolidateResponse {
  status?: "success" | "empty";
  message?: string;
  note_file?: string | null;
  facts_count?: number;
}


export interface MemoryEvictResponse {
  status?: string;
  conversations_pruned?: number;
  learnings_pruned?: number;
  threshold?: number;
  dry_run?: boolean;
}
