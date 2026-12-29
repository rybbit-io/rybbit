import {
  ResponsiveDialog,
  ResponsiveDialogContent,
  ResponsiveDialogHeader,
  ResponsiveDialogTitle,
} from "@/components/ui/responsive-dialog";
import { Input } from "@/components/ui/input";
import { TableSortIndicator } from "@/components/ui/table";
import { Filter, FilterParameter } from "@rybbit/shared";
import {
  ColumnDef,
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  SortingState,
  useReactTable,
} from "@tanstack/react-table";
import { useDebounce, useIntersectionObserver } from "@uidotdev/usehooks";
import { Loader2, SquareArrowOutUpRight } from "lucide-react";
import { useExtracted } from "next-intl";
import { ReactNode, useEffect, useMemo, useState } from "react";
import { useInfiniteMetric } from "../../../../../api/analytics/hooks/useGetMetric";
import { MetricResponse } from "../../../../../api/analytics/endpoints";
import { ErrorState } from "../../../../../components/ErrorState";
import { addFilter } from "../../../../../lib/store";
import { cn, formatSecondsAsMinutesAndSeconds } from "../../../../../lib/utils";
import { Time } from "../../../../../components/DateSelector/types";

export interface StandardSectionDialogBodyProps {
  title: string;
  getKey: (item: MetricResponse) => string;
  getLabel: (item: MetricResponse) => ReactNode;
  getValue: (item: MetricResponse) => string;
  getFilterLabel?: (item: MetricResponse) => string;
  getLink?: (item: MetricResponse) => string;
  countLabel?: string;
  filterParameter: FilterParameter;
  customFilters?: Filter[];
  additionalFilters?: Filter[];
  customTime?: Time;
  lite?: boolean;
}

interface StandardSectionDialogProps extends StandardSectionDialogBodyProps {
  expanded?: boolean;
  close: () => void;
}

const columnHelper = createColumnHelper<MetricResponse>();

export function StandardSectionDialogBody({
  title,
  getKey,
  getLabel,
  getValue,
  getFilterLabel,
  getLink,
  countLabel,
  filterParameter,
  customFilters,
  additionalFilters,
  customTime,
  lite = false,
}: StandardSectionDialogBodyProps) {
  const t = useExtracted();
  const { data, isLoading, isError, error, refetch, fetchNextPage, hasNextPage, isFetchingNextPage } =
    useInfiniteMetric({
      parameter: filterParameter,
      limit: 100,
      customFilters,
      additionalFilters,
      customTime,
      lite,
    });

  const [searchTerm, setSearchTerm] = useState("");
  const debouncedSearchTerm = useDebounce(searchTerm, 200);
  const [sorting, setSorting] = useState<SortingState>([{ id: "count", desc: true }]);

  // Use the intersection observer hook
  const [ref, entry] = useIntersectionObserver({
    threshold: 0,
    root: null,
    rootMargin: "0px 0px 200px 0px", // Load more when user is 200px from the bottom
  });

  // Flatten the pages data, deduping by key: offset pagination can return the
  // same row on two pages when the underlying data shifts between fetches.
  const allItems = useMemo(() => {
    if (!data) return [];
    const seen = new Set<string>();
    return data.pages
      .flatMap(page => page.data)
      .filter(item => {
        const key = getKey(item);
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
  }, [data, getKey]);

  // Filter data based on search term
  const filteredData = useMemo(() => {
    if (!allItems) return [];

    const labelFnToUse = getFilterLabel || getValue;

    return allItems.filter((item: MetricResponse) => {
      const label = typeof labelFnToUse(item) === "string" ? (labelFnToUse(item) as string) : labelFnToUse(item);

      return String(label).toLowerCase().includes(debouncedSearchTerm.toLowerCase());
    });
  }, [allItems, getFilterLabel, getValue, debouncedSearchTerm]);

  const columns = useMemo(() => {
    const cols: ColumnDef<MetricResponse, any>[] = [
      columnHelper.accessor("value", {
        header: title,
        cell: ({ row }) => (
          <div className="flex flex-row gap-1 items-center text-left">
            {getLabel(row.original)}
            {getLink && (
              <a
                rel="noopener noreferrer"
                href={getLink(row.original)}
                target="_blank"
                onClick={e => e.stopPropagation()}
              >
                <SquareArrowOutUpRight
                  className="ml-0.5 w-3.5 h-3.5 text-neutral-600 hover:text-neutral-900 dark:text-neutral-300 dark:hover:text-neutral-100"
                  strokeWidth={3}
                />
              </a>
            )}
          </div>
        ),
      }),
      columnHelper.accessor("count", {
        header: countLabel || t("Sessions"),
        cell: info => (
          <div className="flex flex-row gap-1 items-center sm:justify-end">{info.getValue().toLocaleString()}</div>
        ),
      }),
      columnHelper.accessor("percentage", {
        header: t("Session %"),
        cell: info => (
          <div className="flex flex-row gap-1 items-center sm:justify-end">{info.getValue().toFixed(1)}%</div>
        ),
      }),
    ];

    // Only check for additional columns if we have data
    if (filteredData.length > 0) {
      const hasPageviews =
        filteredData[0]?.pageviews !== undefined && filteredData[0]?.pageviews_percentage !== undefined;
      if (hasPageviews) {
        cols.push(
          columnHelper.accessor("pageviews", {
            header: t("Pageviews"),
            cell: info => (
              <div className="flex flex-row gap-1 items-center sm:justify-end">{info.getValue()?.toLocaleString()}</div>
            ),
          }) satisfies ColumnDef<MetricResponse, number>
        );
        cols.push(
          columnHelper.accessor("pageviews_percentage", {
            header: t("Pageviews %"),
            cell: info => (
              <div className="flex flex-row gap-1 items-center sm:justify-end">{info.getValue()?.toFixed(1)}%</div>
            ),
          }) satisfies ColumnDef<MetricResponse, number>
        );
      }

      // Exit pages never have a time on page, so their list has no Duration column.
      const hasDuration = allItems.some(item => item.time_on_page_seconds != null);
      if (hasDuration) {
        cols.push(
          columnHelper.accessor(row => row.time_on_page_seconds ?? undefined, {
            id: "time_on_page_seconds",
            header: t("Duration"),
            sortUndefined: "last",
            cell: info => {
              const seconds = info.getValue();
              return (
                <div className="text-right">
                  {seconds === undefined ? "—" : formatSecondsAsMinutesAndSeconds(Math.round(seconds))}
                </div>
              );
            },
          }) satisfies ColumnDef<MetricResponse, number>
        );
      }

      const hasBounceRate = filteredData[0]?.bounce_rate !== undefined;
      if (hasBounceRate) {
        cols.push(
          columnHelper.accessor("bounce_rate", {
            header: t("Bounce Rate"),
            cell: info => (
              <div className="flex flex-row gap-1 items-center sm:justify-end">{info.getValue()?.toFixed(1)}%</div>
            ),
          }) satisfies ColumnDef<MetricResponse, number>
        );
      }
    }

    return cols;
  }, [allItems, filteredData, title, getLabel, getLink, countLabel, t]);

  // Fetch next page when intersection observer detects the target is visible
  useEffect(() => {
    if (entry?.isIntersecting && hasNextPage && !isFetchingNextPage && !isLoading) {
      fetchNextPage();
    }
  }, [entry?.isIntersecting, fetchNextPage, hasNextPage, isFetchingNextPage, isLoading]);

  // Set up table instance
  const table = useReactTable({
    data: filteredData || [],
    columns,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    state: {
      sorting,
    },
    onSortingChange: setSorting,
    manualSorting: false,
    sortDescFirst: true,
  });

  if (isError) {
    return (
      <ErrorState
        title={t("Failed to load data")}
        message={error?.message || t("An error occurred while fetching data")}
        refetch={refetch}
      />
    );
  }

  if (isLoading || !data) {
    return (
      <div className="flex justify-center items-center h-40">
        <Loader2 className="h-8 w-8 animate-spin text-neutral-600 dark:text-neutral-400" />
      </div>
    );
  }

  return (
    <>
      <Input
        type="text"
        placeholder={t("Filter {count} items...", { count: String(allItems.length) })}
        className="bg-white dark:bg-neutral-900 border-neutral-200 dark:border-neutral-700 text-xs"
        value={searchTerm}
        inputSize="sm"
        onChange={e => setSearchTerm(e.target.value)}
      />
      <div className="min-h-0 flex-1 overflow-auto relative overflow-x-auto">
        <table className="w-full text-xs text-left min-w-max">
          <thead className="sticky top-0 z-10 bg-neutral-100 dark:bg-neutral-850 [&_tr]:border-b-0">
            {table.getHeaderGroups().map(headerGroup => (
              <tr key={headerGroup.id} className="border-b-0">
                {headerGroup.headers.map((header, index) => (
                  <th
                    key={header.id}
                    className={cn(
                      "h-8 px-2 text-left align-middle font-medium text-neutral-500 dark:text-neutral-400 first:rounded-l-lg last:rounded-r-lg",
                      "font-medium whitespace-nowrap cursor-pointer select-none",
                      index === 0 ? "text-left" : "text-right"
                    )}
                    style={{
                      minWidth: header.id === "user_id" ? "100px" : "auto",
                    }}
                    onClick={header.column.getToggleSortingHandler()}
                  >
                    <div className={cn("flex items-center gap-1", index !== 0 && "justify-end")}>
                      {header.isPlaceholder ? null : flexRender(header.column.columnDef.header, header.getContext())}
                      <TableSortIndicator sortDirection={header.column.getIsSorted()} />
                    </div>
                  </th>
                ))}
              </tr>
            ))}
          </thead>
          <tbody className="[&_tr:last-child]:border-0 bg-white dark:bg-neutral-900">
            {table.getRowModel().rows.map(row => {
              return (
                <tr
                  key={row.id}
                  className="border-b border-b-neutral-100 transition-colors hover:bg-neutral-100/50 dark:border-b-neutral-800 dark:hover:bg-neutral-800/20 cursor-pointer group"
                  onClick={() =>
                    addFilter({
                      parameter: filterParameter,
                      value: [getValue(row.original)],
                      type: "equals",
                    })
                  }
                >
                  {row.getVisibleCells().map((cell, cellIndex) => (
                    <td
                      key={cell.id}
                      className={cn(
                        "p-2 align-middle [&:has([role=checkbox])]:pr-0 *:[role=checkbox]:translate-y-[2px]",
                        "relative",
                        cellIndex !== 0 && "text-right"
                      )}
                    >
                      <span className="relative z-0">{flexRender(cell.column.columnDef.cell, cell.getContext())}</span>
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>

        {/* Infinite scroll loading indicator and observer anchor */}
        {filteredData.length > 0 && (
          <div ref={ref} className="py-4 flex justify-center">
            {isFetchingNextPage && (
              <div className="flex items-center gap-2 text-neutral-600 dark:text-neutral-400 text-xs">
                <Loader2 className="h-4 w-4 animate-spin" />
                {t("Loading more...")}
              </div>
            )}
          </div>
        )}
      </div>
    </>
  );
}

export function StandardSectionDialog({ expanded, close, ...bodyProps }: StandardSectionDialogProps) {
  return (
    <ResponsiveDialog open={expanded} onOpenChange={open => !open && close()}>
      <ResponsiveDialogContent className="max-w-[1000px] w-screen max-h-[1000px] h-[calc(100vh-2rem)] p-2 sm:p-4 flex flex-col gap-2">
        <ResponsiveDialogHeader>
          <ResponsiveDialogTitle>{bodyProps.title}</ResponsiveDialogTitle>
        </ResponsiveDialogHeader>
        <StandardSectionDialogBody {...bodyProps} />
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  );
}
