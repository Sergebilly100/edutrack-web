import * as React from "react"
import {
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  useReactTable,
  type ColumnDef,
  type ColumnFiltersState,
  type PaginationState,
  type SortingState,
  type Updater,
} from "@tanstack/react-table"

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { cn } from "@/lib/utils"
import { EmptyState } from "@/shared/components/EmptyState"
import {
  ArrowDownIcon,
  ArrowUpDownIcon,
  ArrowUpIcon,
} from "@/shared/components/icons"

import { ListPagination } from "@/shared/components/ListPagination"

import { DataTablePagination } from "./DataTablePagination"
import { DataTableSkeleton } from "./DataTableSkeleton"
import { DataTableToolbar } from "./DataTableToolbar"
import { busyZoneClass } from "../BusyZone"
import { Button } from "@/components/ui/button"

interface DataTableProps<TData, TValue> {
  columns: ColumnDef<TData, TValue>[]
  data: TData[]
  isLoading?: boolean
  /** Vrai tant que les lignes sont celles de l'ancien paramètre (`isPlaceholderData`) : liste atténuée et non cliquable, sans squelette. */
  busy?: boolean
  searchKey?: string
  searchPlaceholder?: string
  emptyState?: React.ReactNode
  pageSize?: number
  onRowClick?: (row: TData) => void
  mobileCard?: (row: TData) => React.ReactNode
  toolbarActions?: React.ReactNode
  serverPagination?: { pageIndex: number; pageCount: number; total: number; onPageChange: (pageIndex: number) => void }
  /** Pagination numérotée « 1 - 20 sur 73 élèves » (nom au pluriel) au lieu du pied standard. */
  paginationNoun?: string
  /** `embedded` : table posée dans une carte (sans bordure propre, pied de liste dans la carte). */
  variant?: "default" | "embedded"
}

export function DataTable<TData, TValue>({
  columns,
  data,
  isLoading,
  busy = false,
  searchKey,
  searchPlaceholder,
  emptyState,
  pageSize = 20,
  onRowClick,
  mobileCard,
  toolbarActions,
  serverPagination,
  paginationNoun,
  variant = "default",
}: DataTableProps<TData, TValue>) {
  const [sorting, setSorting] = React.useState<SortingState>([])
  const [columnFilters, setColumnFilters] = React.useState<ColumnFiltersState>([])

  // eslint-disable-next-line react-hooks/incompatible-library -- useReactTable est la source d'etat officielle TanStack
  const table = useReactTable({
    data,
    columns,
    onSortingChange: setSorting,
    onColumnFiltersChange: setColumnFilters,
    ...(serverPagination ? {
      manualPagination: true,
      pageCount: serverPagination.pageCount,
      onPaginationChange: (updater: Updater<PaginationState>) => {
        const current = { pageIndex: serverPagination.pageIndex, pageSize }
        const next = typeof updater === "function" ? updater(current) : updater
        if (next.pageIndex !== current.pageIndex) serverPagination.onPageChange(next.pageIndex)
      },
    } : {}),
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    enableSorting: !serverPagination,
    getFilteredRowModel: getFilteredRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    initialState: {
      pagination: {
        pageSize,
      },
    },
    state: {
      sorting,
      columnFilters,
      ...(serverPagination ? { pagination: { pageIndex: serverPagination.pageIndex, pageSize } } : {}),
    },
  })

  if (isLoading) {
    return <DataTableSkeleton columns={columns.length} />
  }

  const renderTable = (className?: string) => (
    <div className={cn(variant === "embedded" ? "border-y border-border" : "rounded-lg border border-border", className)}>
      <Table>
        <TableHeader>
          {table.getHeaderGroups().map((headerGroup) => (
            <TableRow key={headerGroup.id}>
              {headerGroup.headers.map((header) => {
                const canSort = header.column.getCanSort()
                const sorted = header.column.getIsSorted()

                return (
                  <TableHead key={header.id}>
                    {header.isPlaceholder ? null : canSort ? (
                      <Button variant="ghost"
                        type="button"
                        className="inline-flex items-center gap-1 text-left text-sm h-auto min-h-0 p-0 justify-start gap-1 whitespace-normal hover:bg-transparent hover:text-current hover:translate-y-0 [&_svg]:size-3.5"
                        onClick={header.column.getToggleSortingHandler()}
                      >
                        {flexRender(header.column.columnDef.header, header.getContext())}
                        {sorted === "asc" ? (
                          <ArrowUpIcon className="h-3.5 w-3.5" />
                        ) : sorted === "desc" ? (
                          <ArrowDownIcon className="h-3.5 w-3.5" />
                        ) : (
                          <ArrowUpDownIcon className="h-3.5 w-3.5" />
                        )}
                      </Button>
                    ) : (
                      flexRender(header.column.columnDef.header, header.getContext())
                    )}
                  </TableHead>
                )
              })}
            </TableRow>
          ))}
        </TableHeader>
        <TableBody>
          {table.getRowModel().rows.length ? (
            table.getRowModel().rows.map((row) => (
              <TableRow
                key={row.id}
                className={cn(
                  "transition-colors duration-100",
                  onRowClick ? "cursor-pointer hover:bg-muted/50" : undefined
                )}
                onClick={onRowClick ? () => onRowClick(row.original) : undefined}
              >
                {row.getVisibleCells().map((cell) => (
                  <TableCell key={cell.id}>
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </TableCell>
                ))}
              </TableRow>
            ))
          ) : (
            <TableRow>
              <TableCell colSpan={columns.length} className="h-40 text-center">
                {emptyState ?? <EmptyState title="Aucun resultat" message="Affinez votre recherche pour continuer." />}
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </div>
  )

  return (
    <div className="space-y-4">
      {(searchKey || toolbarActions) ? (
        <DataTableToolbar
          table={table}
          searchKey={searchKey}
          searchPlaceholder={searchPlaceholder}
          actions={toolbarActions}
        />
      ) : null}

      <div className={cn("space-y-4", busyZoneClass(busy))} aria-busy={busy}>
      {mobileCard ? (
        <>
          <ul className={cn("space-y-3 md:hidden", variant === "embedded" && "px-4")}>
            {table.getRowModel().rows.length ? (
              table.getRowModel().rows.map((row) => (
                <li key={row.id}>{mobileCard(row.original)}</li>
              ))
            ) : (
              <li>{emptyState ?? <EmptyState title="Aucun resultat" message="Affinez votre recherche pour continuer." />}</li>
            )}
          </ul>
          {renderTable("hidden md:block")}
        </>
      ) : (
        renderTable("overflow-x-auto")
      )}

      {paginationNoun ? (
        <ListPagination
          className={variant === "embedded" ? "px-4 pb-4 sm:px-6" : undefined}
          page={table.getState().pagination.pageIndex + 1}
          pageSize={pageSize}
          total={serverPagination?.total ?? table.getFilteredRowModel().rows.length}
          noun={paginationNoun}
          onPageChange={(page) => table.setPageIndex(page - 1)}
        />
      ) : (
        <DataTablePagination table={table} pageSize={pageSize} serverTotal={serverPagination?.total} />
      )}
      </div>
    </div>
  )
}
