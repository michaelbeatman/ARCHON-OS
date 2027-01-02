export interface AexPortSpec {
  type: "text" | "json" | "file_path" | "media_audio" | "media_video" | "directory";
  required?: boolean;
  description?: string;
  filename?: string;
  default?: unknown;
}

export interface AexCredentialStatus {
  env_key: string;
  label: string;
  required: boolean;
  description: string;
  auth_header: string;
  configured: boolean;
}

export interface AexSafetySpec {
  side_effects: "read_only" | "write_reversible" | "write_irreversible" | "physical_actuation";
  require_hitl: boolean;
  require_passkey: boolean;
  dry_run_supported: boolean;
  simulate_first: boolean;
}

export interface AexUiSurfaceSpec {
  enabled: boolean;
  slot: "none" | "sidebar" | "operations_tab";
  sidebar_section: "operative" | "kognition" | "wirtschaft" | "infrastruktur" | "extensions";
  embed_mode: "native_route" | "iframe_sandbox";
  label?: string;
  subtitle?: string;
  route?: string;
  iframe_url?: string;
}

export interface AexUiSpec {
  icon?: string;
  banner_color?: string;
  logo_url?: string;
  docs_url?: string;
  tags?: string[];
  surface?: AexUiSurfaceSpec | null;
}

export interface ArcxSurfaceItem {
  id: string;
  name: string;
  icon: string;
  banner_color: string;
  builtin: boolean;
  extension_enabled: boolean;
  surface_enabled: boolean;
  active: boolean;
  slot: "none" | "sidebar" | "operations_tab";
  sidebar_section: string;
  embed_mode: "native_route" | "iframe_sandbox";
  label: string;
  subtitle: string;
  route: string;
  iframe_url: string;
  network: "none" | "local" | "allowlist";
  safety?: AexSafetySpec;
}

export interface AexAdapterSpec {
  type: "cli" | "http" | "mcp" | "python_module" | "wasm" | "core_hook" | "a2a" | "mqtt" | "ros2";
  protocol?: string;
  auth_type?: string;
  command?: string[];
  endpoint?: string;
  openapi_url?: string;
  module_path?: string;
  wasm_path?: string;
  topic?: string;
  ros_action?: string;
  core_plugin_id?: string;
  timeout_sec?: number;
  network?: "none" | "local" | "allowlist";
  omniroute_proxy?: boolean;
}

export interface AexSourceSpec {
  repo_url?: string;
  commit_sha?: string;
  homepage?: string;
  author?: string;
}

export interface AexVerificationSpec {
  state: "" | "real" | "simulated" | "broken";
  needs?: string;
  note?: string;
}

export const VERIFICATION_LABELS: Record<Exclude<AexVerificationSpec["state"], "">, string> = {
  real: "Funktioniert, echt geprüft.",
  simulated: "Nur mit nachgestellten Antworten geprüft.",
  broken: "Funktioniert noch nicht.",
};

export interface AexManifestData {
  aex_version?: string;
  id: string;
  name: string;
  version?: string;
  description?: string;
  category?: string;
  license?: string;
  enabled?: boolean;
  builtin?: boolean;
  trust_tier?: "sandboxed" | "host_verified";
  expose_as?: string[];
  adapter: AexAdapterSpec;
  safety?: AexSafetySpec;
  ui?: AexUiSpec;
  settings?: Record<string, unknown>;
  inputs?: Record<string, AexPortSpec>;
  outputs?: Record<string, AexPortSpec>;
  source?: AexSourceSpec;
  verification?: AexVerificationSpec;
}

export interface AexItem {
  manifest: AexManifestData;
  sha256: string;
  path: string;
  readme_available?: boolean;
  credential_status?: AexCredentialStatus[];
  core_hook_info?: {
    core_plugin_id: string;
    runtime_enabled: boolean;
    wired_hooks: string[];
    runtime_config: Record<string, unknown>;
  } | null;
  workflow_node?: Record<string, unknown> | null;
  agent_tool?: Record<string, unknown> | null;
  valid: boolean;
  error?: string;
}

export interface ThemeBucket {
  id: string;
  label: string;
  categories: readonly string[];
  accent: string;
}

export const PLUGIN_THEME_BUCKETS: readonly ThemeBucket[] = [
  { id: "all", label: "Alle", categories: [], accent: "#334155" },
  { id: "security", label: "Sicherheit & Core", categories: ["security", "core", "tool", "governance", "operations"], accent: "#b91c1c" },
  { id: "erp", label: "Konnektivität & ERP", categories: ["erp", "crm", "business", "publishing", "calendar"], accent: "#7c3aed" },
  { id: "media", label: "Media & Audio", categories: ["media", "audio", "video", "image", "design"], accent: "#db2777" },
  { id: "knowledge", label: "Wissen & OCR", categories: ["knowledge", "ocr", "documents", "data"], accent: "#0d9488" },
  { id: "coding", label: "Coding & Automation", categories: ["coding", "automation", "mcp", "community", "general", "development"], accent: "#2563eb" },
  { id: "research", label: "Research & Finanzen", categories: ["research", "finance", "analytics"], accent: "#059669" },
  { id: "robotics", label: "Robotik & IoT", categories: ["robotics", "iot", "hardware"], accent: "#ea580c" },
];

export const ADAPTER_LABELS: Record<string, string> = {
  cli: "CLI",
  http: "HTTP/API",
  mcp: "MCP",
  python_module: "Python",
  wasm: "WASM",
  core_hook: "CORE",
  a2a: "A2A",
  mqtt: "MQTT",
  ros2: "ROS 2",
};

export function themeForCategory(category?: string): ThemeBucket {
  const low = (category || "general").toLowerCase();
  return (
    PLUGIN_THEME_BUCKETS.find((b) => b.id !== "all" && b.categories.includes(low)) ??
    PLUGIN_THEME_BUCKETS[5]!
  );
}
