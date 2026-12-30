"use client";
import { Button } from "@/components/ui/button";
import { canGoBack, canGoForward, goBack, goForward, useStore } from "@/lib/store";
import { FilterParameter } from "@rybbit/shared";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useExtracted } from "next-intl";
import { Filters } from "./Filters/Filters";

import { DateSelector } from "../../../../components/DateSelector/DateSelector";
import { MobileSidebar } from "../Sidebar/MobileSidebar";
import { NewFilterButton } from "./Filters/NewFilterButton";
import { LiveUserCount } from "./LiveUserCount";
import { ShareExportButton } from "./ShareExportButton";

export function SubHeader({ availableFilters }: { availableFilters?: FilterParameter[] }) {
  const { time, setTime } = useStore();
  const t = useExtracted();

  return (
    <div>
      <div className="flex gap-2 justify-between">
        <div className="flex items-center gap-2">
          <MobileSidebar />
          <div className="hidden md:block">
            <NewFilterButton availableFilters={availableFilters} />
          </div>
        </div>
        <div className="flex items-center gap-2">
          <LiveUserCount />
          <ShareExportButton />
          <DateSelector time={time} setTime={setTime} />
          <div className="flex items-center">
            <Button
              variant="secondary"
              size="icon"
              onClick={goBack}
              aria-label={t("Previous period")}
              disabled={!canGoBack(time)}
              className="rounded-r-none h-8 w-8"
            >
              <ChevronLeft />
            </Button>
            <Button
              variant="secondary"
              size="icon"
              onClick={goForward}
              aria-label={t("Next period")}
              disabled={!canGoForward(time)}
              className="rounded-l-none -ml-px h-8 w-8"
            >
              <ChevronRight />
            </Button>
          </div>
        </div>
      </div>
      <div>
        <div className="md:hidden mt-3">
          <NewFilterButton availableFilters={availableFilters} />
        </div>
        <div className="mt-2">
          <Filters availableFilters={availableFilters} />
        </div>
      </div>
    </div>
  );
}
