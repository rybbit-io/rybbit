"use client";

import { useExtracted } from "next-intl";
import { useMemo } from "react";
import { cn } from "@/lib/utils";
import { EVENT_TYPE_CONFIG, EventType } from "@/lib/events";
import { EventTypeIcon } from "./EventIcons";
import { ToggleChip } from "./ToggleChip";
import { useGetSite } from "../api/admin/hooks/useSites";

interface EventTypeFilterProps {
  visibleTypes: Set<string>;
  onToggle: (type: string) => void;
  events: { type: string }[];
}

export function EventTypeFilter({
  visibleTypes,
  onToggle,
  events,
}: EventTypeFilterProps) {
  const t = useExtracted();
  const { data: siteMetadata } = useGetSite();
  const isApp = siteMetadata?.type === "mobile";

  const translatedLabels: Record<string, string> = {
    Pageview: isApp ? t("Screenview") : t("Pageview"),
    Event: t("Event"),
    Outbound: t("Outbound"),
    "Button Click": t("Button Click"),
    Copy: t("Copy"),
    "Form Submit": t("Form Submit"),
    "Input Change": t("Input Change"),
    Error: t("Error"),
  };

  // Calculate counts for each event type
  const counts = useMemo(() => {
    const result: Record<string, number> = {};
    for (const event of events) {
      result[event.type] = (result[event.type] || 0) + 1;
    }
    return result;
  }, [events]);

  return (
    <div className="flex items-center space-x-2 overflow-x-auto">
      {EVENT_TYPE_CONFIG.map((option) => {
        const isSelected = visibleTypes.has(option.value);
        const count = counts[option.value] || 0;

        return (
          <ToggleChip
            key={option.value}
            isSelected={isSelected}
            onClick={() => onToggle(option.value)}
            indicator={
              <EventTypeIcon
                type={option.value as EventType}
                className="h-3 w-3"
              />
            }
            label={translatedLabels[option.label] || option.label}
            rightAdornment={
              count > 0 ? (
                <span
                  className={cn(
                    "ml-1 px-1.5 py-0.5 rounded-full text-xs leading-none tabular-nums",
                    isSelected
                      ? "bg-neutral-200 dark:bg-neutral-700 text-neutral-700 dark:text-neutral-200"
                      : "bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400"
                  )}
                >
                  {count}
                </span>
              ) : null
            }
          />
        );
      })}
    </div>
  );
}
