import { Search } from "lucide-react";
import { Input, Select } from "@/components/ui";
import type { UsecaseSource } from "@/lib/api";
import {
  EVIDENCE_OPTIONS,
  RATING_OPTIONS,
  SCOPE_OPTIONS,
  type TFn,
} from "@/views/usecases/shared";

export interface CatalogFilters {
  scope: string;
  source: string;
  category: string;
  minRating: string;
  minEvidence: string;
  q: string;
}

export const DEFAULT_FILTERS: CatalogFilters = {
  scope: "shortlist",
  source: "",
  category: "",
  minRating: "0",
  minEvidence: "0",
  q: "",
};

export interface FilterBarProps {
  t: TFn;
  filters: CatalogFilters;
  sources: ReadonlyArray<UsecaseSource>;
  categories: ReadonlyArray<string>;
  onChange: (patch: Partial<CatalogFilters>) => void;
}

export function FilterBar({ t, filters, sources, categories, onChange }: FilterBarProps) {
  return (
    <div className="flex flex-wrap gap-2">
      <div className="flex-1 min-w-[200px]">
        <Input
          type="search"
          value={filters.q}
          onChange={(event) => onChange({ q: event.target.value })}
          placeholder={t("view.usecase_catalog.ph_search", "Usecase, Tool oder Quelle suchen…")}
          leadingIcon={<Search className="w-3.5 h-3.5" />}
          aria-label={t("view.usecase_catalog.ph_search", "Usecase, Tool oder Quelle suchen…")}
        />
      </div>

      <Select
        value={filters.scope}
        onChange={(event) => onChange({ scope: event.target.value })}
        aria-label={t("view.usecase_catalog.scope_shortlist", "Shortlist")}
      >
        {SCOPE_OPTIONS.map((option) => (
          <option key={option.value} value={option.value}>
            {option.i18nKey ? t(option.i18nKey, option.fallback) : option.fallback}
          </option>
        ))}
      </Select>

      <Select
        value={filters.source}
        onChange={(event) => onChange({ source: event.target.value })}
        aria-label={t("view.usecase_catalog.opt_all_sources", "Alle Quellen")}
      >
        <option value="">{t("view.usecase_catalog.opt_all_sources", "Alle Quellen")}</option>
        {sources.map((source) => (
          <option key={source.id} value={source.id}>
            {source.name}
          </option>
        ))}
      </Select>

      {(categories.length > 0 || filters.category) && (
        <Select
          value={filters.category}
          onChange={(event) => onChange({ category: event.target.value })}
          aria-label={t("view.usecase_catalog.opt_all_categories", "Alle Kategorien")}
        >
          <option value="">{t("view.usecase_catalog.opt_all_categories", "Alle Kategorien")}</option>
          {categories.map((category) => (
            <option key={category} value={category}>
              {category}
            </option>
          ))}
        </Select>
      )}

      <Select
        value={filters.minRating}
        onChange={(event) => onChange({ minRating: event.target.value })}
        aria-label={t("view.usecase_catalog.opt_all_ratings", "Alle Ratings")}
      >
        {RATING_OPTIONS.map((option) => (
          <option key={option.value} value={option.value}>
            {option.i18nKey ? t(option.i18nKey, option.fallback) : option.fallback}
          </option>
        ))}
      </Select>

      <Select
        value={filters.minEvidence}
        onChange={(event) => onChange({ minEvidence: event.target.value })}
        aria-label={t("view.usecase_catalog.opt_all_evidence", "Alle Belege")}
      >
        {EVIDENCE_OPTIONS.map((option) => (
          <option key={option.value} value={option.value}>
            {option.i18nKey ? t(option.i18nKey, option.fallback) : option.fallback}
          </option>
        ))}
      </Select>
    </div>
  );
}
