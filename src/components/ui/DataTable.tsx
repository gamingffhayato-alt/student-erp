"use client";

import React, { useEffect, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Search,
} from "lucide-react";
import { cn } from "@/lib/utils/cn";
import { TableSkeleton } from "./Skeleton";
import { EmptyState } from "./EmptyState";
import type { PaginationMeta } from "@/types/api";

export interface DataTableColumn<T> {
  key: string;
  header: string;
  sortable?: boolean;
  sortKey?: string;
  align?: "left" | "center" | "right";
  className?: string;
  render: (row: T) => React.ReactNode;
}

export interface DataTableProps<T> {
  columns: DataTableColumn<T>[];
  data: T[];
  rowKey: (row: T) => string;
  isLoading?: boolean;
  searchValue?: string;
  onSearchChange?: (value: string) => void;
  searchPlaceholder?: string;
  filters?: React.ReactNode;
  actions?: React.ReactNode;
  sortBy?: string;
  sortOrder?: "asc" | "desc";
  onSortChange?: (sortBy: string, sortOrder: "asc" | "desc") => void;
  pagination?: PaginationMeta;
  onPageChange?: (page: number) => void;
  onPageSizeChange?: (pageSize: number) => void;
  emptyTitle?: string;
  emptyDescription?: string;
  emptyAction?: React.ReactNode;
  onRowClick?: (row: T) => void;
}

export function DataTable<T>({
  columns,
  data,
  rowKey,
  isLoading = false,
  searchValue,
  onSearchChange,
  searchPlaceholder = "Search...",
  filters,
  actions,
  sortBy,
  sortOrder = "desc",
  onSortChange,
  pagination,
  onPageChange,
  onPageSizeChange,
  emptyTitle = "No records found",
  emptyDescription = "Try adjusting your search query or active filters.",
  emptyAction,
  onRowClick,
}: DataTableProps<T>) {
  const [localSearch, setLocalSearch] = useState(searchValue ?? "");

  useEffect(() => {
    setLocalSearch(searchValue ?? "");
  }, [searchValue]);

  useEffect(() => {
    if (!onSearchChange) return;
    if (localSearch === (searchValue ?? "")) return;
    const timer = setTimeout(() => {
      onSearchChange(localSearch);
    }, 300);
    return () => clearTimeout(timer);
  }, [localSearch, searchValue, onSearchChange]);

  const handleSortClick = (column: DataTableColumn<T>) => {
    if (!column.sortable || !onSortChange) return;
    const targetSortKey = column.sortKey ?? column.key;
    const nextOrder: "asc" | "desc" =
      sortBy === targetSortKey && sortOrder === "asc" ? "desc" : "asc";
    onSortChange(targetSortKey, nextOrder);
  };

  const showToolbar = Boolean(onSearchChange || filters || actions);

  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
      {showToolbar ? (
        <div className="flex flex-col gap-3 border-b border-slate-200 bg-slate-50/60 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-1 flex-wrap items-center gap-2.5">
            {onSearchChange ? (
              <div className="relative w-full sm:max-w-xs">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  value={localSearch}
                  onChange={(e) => setLocalSearch(e.target.value)}
                  placeholder={searchPlaceholder}
                  className="h-9 w-full rounded-lg border border-slate-300 bg-white pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
                />
              </div>
            ) : null}
            {filters}
          </div>
          {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
        </div>
      ) : null}

      <div className="overflow-x-auto">
        {isLoading ? (
          <TableSkeleton rows={6} columns={Math.max(columns.length, 4)} />
        ) : data.length === 0 ? (
          <EmptyState
            title={emptyTitle}
            description={emptyDescription}
            action={emptyAction}
          />
        ) : (
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-semibold tracking-wide text-slate-500 uppercase">
                {columns.map((column) => {
                  const activeKey = column.sortKey ?? column.key;
                  const isSorted = sortBy === activeKey;
                  const alignClass =
                    column.align === "right"
                      ? "text-right"
                      : column.align === "center"
                      ? "text-center"
                      : "text-left";

                  return (
                    <th
                      key={column.key}
                      className={cn("px-4 py-3 whitespace-nowrap", alignClass, column.className)}
                    >
                      {column.sortable && onSortChange ? (
                        <button
                          type="button"
                          onClick={() => handleSortClick(column)}
                          className={cn(
                            "inline-flex items-center gap-1.5 font-semibold transition-colors hover:text-slate-900",
                            isSorted ? "text-indigo-700" : "text-slate-600"
                          )}
                        >
                          <span>{column.header}</span>
                          {isSorted ? (
                            sortOrder === "asc" ? (
                              <ArrowUp className="h-3.5 w-3.5" />
                            ) : (
                              <ArrowDown className="h-3.5 w-3.5" />
                            )
                          ) : (
                            <ArrowUpDown className="h-3.5 w-3.5 opacity-45" />
                          )}
                        </button>
                      ) : (
                        column.header
                      )}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.map((row) => (
                <tr
                  key={rowKey(row)}
                  onClick={onRowClick ? () => onRowClick(row) : undefined}
                  className={cn(
                    "transition-colors hover:bg-slate-50/80",
                    onRowClick ? "cursor-pointer" : ""
                  )}
                >
                  {columns.map((column) => {
                    const alignClass =
                      column.align === "right"
                        ? "text-right"
                        : column.align === "center"
                        ? "text-center"
                        : "text-left";

                    return (
                      <td
                        key={column.key}
                        className={cn(
                          "px-4 py-3 text-slate-700",
                          alignClass,
                          column.className
                        )}
                      >
                        {column.render(row)}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {pagination ? (
        <div className="flex flex-col gap-3 border-t border-slate-200 bg-slate-50/50 px-4 py-3 text-xs text-slate-600 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <span className="tabular-nums">
              Showing{" "}
              <strong className="font-semibold text-slate-900">
                {pagination.total === 0
                  ? 0
                  : (pagination.page - 1) * pagination.pageSize + 1}
              </strong>{" "}
              to{" "}
              <strong className="font-semibold text-slate-900">
                {Math.min(pagination.page * pagination.pageSize, pagination.total)}
              </strong>{" "}
              of <strong className="font-semibold text-slate-900">{pagination.total}</strong>{" "}
              records
            </span>

            {onPageSizeChange ? (
              <select
                value={pagination.pageSize}
                onChange={(e) => onPageSizeChange(Number(e.target.value))}
                aria-label="Rows per page"
                className="h-7 rounded-md border border-slate-300 bg-white px-2 text-xs text-slate-700 focus:border-indigo-500 focus:outline-none"
              >
                {[10, 25, 50].map((size) => (
                  <option key={size} value={size}>
                    {size} / page
                  </option>
                ))}
              </select>
            ) : null}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={!pagination.hasPrevPage || !onPageChange}
              onClick={() => onPageChange?.(pagination.page - 1)}
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              Previous
            </button>
            <span className="px-2 font-medium text-slate-700 tabular-nums">
              Page {pagination.page} of {pagination.totalPages}
            </span>
            <button
              type="button"
              disabled={!pagination.hasNextPage || !onPageChange}
              onClick={() => onPageChange?.(pagination.page + 1)}
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45"
            >
              Next
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
