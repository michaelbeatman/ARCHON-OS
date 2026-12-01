import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

export const SUPPORTED_LOCALES = [
  { code: "de", label: "Deutsch" },
  { code: "en", label: "English" },
  { code: "es", label: "Español" },
  { code: "fr", label: "Français" },
  { code: "it", label: "Italiano" },
  { code: "nl", label: "Nederlands" },
  { code: "pt", label: "Português" },
  { code: "ru", label: "Русский" },
  { code: "ja", label: "日本語" },
  { code: "ko", label: "한국어" },
  { code: "zh", label: "中文" },
] as const;

export type LocaleCode = (typeof SUPPORTED_LOCALES)[number]["code"];

const STORAGE_KEY = "archon_language";
const VALID_CODES = new Set<string>(SUPPORTED_LOCALES.map((l) => l.code));

type Dict = Record<string, unknown>;
export type I18nParams = Record<string, string | number>;

function interpolate(template: string, params?: I18nParams): string {
  if (!params) return template;
  return template.replace(/\{([A-Za-z0-9_]+)\}/g, (match, name: string) =>
    Object.prototype.hasOwnProperty.call(params, name) ? String(params[name]) : match,
  );
}

interface I18nContextValue {
  lang: LocaleCode;
  setLang: (code: LocaleCode) => void;
  t: (key: string, fallback?: string, params?: I18nParams) => string;
  isLoading: boolean;
}

const I18nContext = createContext<I18nContextValue | null>(null);

function readInitialLang(): LocaleCode {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (stored && VALID_CODES.has(stored)) {
      return stored as LocaleCode;
    }
  } catch {
    // Ignore storage errors (private mode / sandbox)
  }
  return "de";
}

function resolveKey(dict: Dict, path: string): string | undefined {
  const parts = path.split(".");
  let current: unknown = dict;
  for (const part of parts) {
    if (!current || typeof current !== "object" || !(part in current)) {
      return undefined;
    }
    current = (current as Dict)[part];
  }
  return typeof current === "string" ? current : undefined;
}

const localeCache = new Map<LocaleCode, Dict>();

async function fetchLocale(code: LocaleCode, signal?: AbortSignal): Promise<Dict> {
  const cached = localeCache.get(code);
  if (cached) return cached;

  const res = await fetch(`/static/locales/${code}.json`, {
    credentials: "include",
    signal,
  });
  if (!res.ok) {
    throw new Error(`Locale ${code} could not be loaded (HTTP ${res.status})`);
  }
  const data = (await res.json()) as Dict;
  localeCache.set(code, data);
  return data;
}

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<LocaleCode>(readInitialLang);
  const [dict, setDict] = useState<Dict>(() => localeCache.get(readInitialLang()) ?? {});
  const [isLoading, setIsLoading] = useState<boolean>(!localeCache.has(readInitialLang()));

  const setLang = useCallback((code: LocaleCode) => {
    setLangState(code);
    try {
      window.localStorage.setItem(STORAGE_KEY, code);
    } catch {
      // Ignore storage errors
    }
    document.documentElement.lang = code;
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
    const controller = new AbortController();
    let active = true;

    const cached = localeCache.get(lang);
    if (cached) {
      setDict(cached);
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    fetchLocale(lang, controller.signal)
      .then((loaded) => {
        if (!active) return;
        setDict(loaded);
      })
      .catch(() => {
        if (!active || lang === "de") return;
        fetchLocale("de", controller.signal)
          .then((fallbackDict) => {
            if (active) setDict(fallbackDict);
          })
          .catch(() => {});
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [lang]);

  const t = useCallback(
    (key: string, fallback?: string, params?: I18nParams): string => {
      const value = resolveKey(dict, key);
      const raw = value !== undefined ? value : (fallback ?? key);
      return interpolate(raw, params);
    },
    [dict],
  );

  const value = useMemo<I18nContextValue>(
    () => ({ lang, setLang, t, isLoading }),
    [lang, setLang, t, isLoading],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) {
    throw new Error("useI18n must be used inside <I18nProvider>");
  }
  return ctx;
}
