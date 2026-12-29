/** Ablauf als kleine Bildfolge: ein Symbol je Schritt, Freigaben in Gelb. */

import { Fragment } from "react";
import { ChevronRight } from "lucide-react";
import { cn } from "@/lib/cn";
import { iconOf } from "./blocks";
import type { TemplateNode } from "./contracts";
import { isGate } from "./flowModel";

export function StepIcons({ nodes }: { nodes: ReadonlyArray<TemplateNode> }) {
  return (
    <div className="flex flex-wrap items-center gap-x-1 gap-y-2">
      {nodes.map((node, index) => {
        const gate = isGate(node);
        const Icon = iconOf(node);
        return (
          <Fragment key={node.id ?? index}>
            {index > 0 ? <ChevronRight className="h-3 w-3 text-[var(--ds-text-muted)]" /> : null}
            <span
              title={`${index + 1}. ${String(node.title ?? node.id).replace(/\{\{.*?\}\}/g, "…")}${gate ? " (wartet auf dich)" : ""}`}
              className={cn(
                "grid h-8 w-8 place-items-center rounded-[9px]",
                gate ? "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200" : "bg-[var(--ds-bg-subtle)] text-[var(--ds-text-secondary)]",
              )}
            >
              <Icon className="h-4 w-4" />
            </span>
          </Fragment>
        );
      })}
    </div>
  );
}
