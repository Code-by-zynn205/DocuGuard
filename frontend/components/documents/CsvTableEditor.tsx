'use client';

import React, { useMemo, useState } from 'react';
import { Code2, Plus, Search, Table2, Trash2, X } from 'lucide-react';

export interface CsvTableEditorProps {
  value: string;
  onChange?: (nextCsv: string) => void;
  mode: 'view' | 'edit';
  fileName?: string;
}

/**
 * RFC-4180 CSV parser: hỗ trợ đầy đủ tiếng Việt UTF-8 (có BOM), dấu phẩy và xuống dòng trong ngoặc kép.
 */
export function parseCsv(raw: string): string[][] {
  const text = raw.replace(/^\uFEFF/, '');
  if (!text.trim()) return [];

  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];

    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') i += 1;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (ch === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  if (field !== '' || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  // Bỏ các dòng trống hoàn toàn ở cuối
  while (
    rows.length > 0 &&
    rows[rows.length - 1].every((cell) => cell.trim() === '')
  ) {
    rows.pop();
  }

  const maxCols = rows.reduce((max, r) => Math.max(max, r.length), 0);
  return rows.map((r) => {
    if (r.length >= maxCols) return r;
    return [...r, ...Array<string>(maxCols - r.length).fill('')];
  });
}

function escapeCsvCell(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export function serializeCsv(rows: string[][]): string {
  return rows.map((r) => r.map(escapeCsvCell).join(',')).join('\n');
}

const INITIAL_VISIBLE_ROWS = 80;

export function CsvTableEditor({
  value,
  onChange,
  mode,
  fileName,
}: CsvTableEditorProps) {
  const [viewMode, setViewMode] = useState<'table' | 'raw'>('table');
  const [search, setSearch] = useState('');
  const [visibleLimit, setVisibleLimit] = useState(INITIAL_VISIBLE_ROWS);

  const parsedRows = useMemo(() => parseCsv(value), [value]);

  const headerRow = useMemo(
    () => (parsedRows.length > 0 ? parsedRows[0] : []),
    [parsedRows],
  );
  const dataRows = useMemo(
    () =>
      parsedRows.slice(1).map((cells, idx) => ({
        originalRowIndex: idx + 1,
        cells,
      })),
    [parsedRows],
  );

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return dataRows;
    return dataRows.filter((row) =>
      row.cells.some((cell) => cell.toLowerCase().includes(q)),
    );
  }, [dataRows, search]);

  const visibleRows = useMemo(
    () => filteredRows.slice(0, visibleLimit),
    [filteredRows, visibleLimit],
  );

  const handleCellChange = (
    rowIndex: number,
    colIndex: number,
    nextVal: string,
  ) => {
    if (!onChange) return;
    const nextRows = parsedRows.map((r, rIdx) =>
      rIdx === rowIndex
        ? r.map((c, cIdx) => (cIdx === colIndex ? nextVal : c))
        : r,
    );
    onChange(serializeCsv(nextRows));
  };

  const handleAddRow = () => {
    if (!onChange) return;
    const colCount = Math.max(headerRow.length, 1);
    const nextRows = [...parsedRows, Array<string>(colCount).fill('')];
    onChange(serializeCsv(nextRows));
    setVisibleLimit((prev) => Math.max(prev, nextRows.length));
  };

  const handleDeleteRow = (rowIndex: number) => {
    if (!onChange) return;
    const nextRows = parsedRows.filter((_, idx) => idx !== rowIndex);
    onChange(serializeCsv(nextRows));
  };

  return (
    <div className="overflow-hidden rounded-xl border border-border-subtle bg-surface">
      {/* Clean Spreadsheet Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-border-subtle bg-surface-hover px-4 py-2.5">
        <div className="flex flex-1 flex-wrap items-center gap-2.5 min-w-[200px]">
          {viewMode === 'table' && (
            <div className="relative flex-1 max-w-xs">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-muted" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Tìm nhanh trong bảng..."
                className="h-8 w-full rounded-lg border border-border-strong bg-surface pl-8 pr-7 text-[13px] text-ink placeholder:text-ink-muted focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  aria-label="Xóa tìm kiếm"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          )}

          <span className="font-mono text-xs text-ink-secondary whitespace-nowrap">
            {dataRows.length} dòng • {headerRow.length} cột
            {fileName ? ` • ${fileName}` : ''}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {mode === 'edit' && viewMode === 'table' && (
            <button
              type="button"
              onClick={handleAddRow}
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-brand-border bg-brand-soft px-2.5 text-xs font-semibold text-brand-text hover:opacity-90 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              Thêm dòng
            </button>
          )}

          {/* Switch between Spreadsheet & Raw Text */}
          <div className="inline-flex rounded-lg bg-surface-muted p-0.5">
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={[
                'inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition-all cursor-pointer',
                viewMode === 'table'
                  ? 'bg-surface text-ink shadow-2xs'
                  : 'text-ink-secondary hover:text-ink',
              ].join(' ')}
            >
              <Table2 className="h-3.5 w-3.5" />
              Bảng tính
            </button>
            <button
              type="button"
              onClick={() => setViewMode('raw')}
              className={[
                'inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition-all cursor-pointer',
                viewMode === 'raw'
                  ? 'bg-surface text-ink shadow-2xs'
                  : 'text-ink-secondary hover:text-ink',
              ].join(' ')}
            >
              <Code2 className="h-3.5 w-3.5" />
              Văn bản thô
            </button>
          </div>
        </div>
      </div>

      {/* Body: Interactive Table or Soft Warm Raw Editor */}
      {viewMode === 'raw' ? (
        mode === 'edit' ? (
          <textarea
            rows={14}
            value={value}
            onChange={(e) => onChange?.(e.target.value)}
            className="w-full bg-surface-subtle p-4 font-mono text-[13px] leading-relaxed text-ink focus:outline-none"
          />
        ) : (
          <pre className="max-h-[58vh] overflow-auto bg-surface-subtle p-4 font-mono text-[13px] leading-relaxed text-ink whitespace-pre-wrap break-words">
            {value || '(Tệp rỗng)'}
          </pre>
        )
      ) : parsedRows.length === 0 ? (
        <div className="py-12 text-center text-sm text-ink-muted">
          Tệp bảng tính đang trống.
        </div>
      ) : (
        <div className="max-h-[54vh] overflow-auto">
          <table className="w-full border-collapse text-[13px]">
            <thead className="sticky top-0 z-10 bg-surface-muted">
              <tr>
                <th className="w-11 border-b border-r border-border-subtle px-2 py-2.5 text-center font-mono text-[11px] font-semibold text-ink-muted">
                  #
                </th>
                {headerRow.map((col, colIdx) => (
                  <th
                    key={`h-${colIdx}`}
                    className="min-w-[120px] max-w-[260px] border-b border-r border-border-subtle px-3 py-2.5 text-left text-xs font-bold text-ink whitespace-nowrap"
                  >
                    {mode === 'edit' ? (
                      <input
                        type="text"
                        value={col}
                        onChange={(e) =>
                          handleCellChange(0, colIdx, e.target.value)
                        }
                        className="w-full bg-transparent font-bold text-ink focus:bg-surface focus:px-1.5 focus:rounded focus:outline-none"
                      />
                    ) : (
                      col || `Cột ${colIdx + 1}`
                    )}
                  </th>
                ))}
                {mode === 'edit' && (
                  <th className="w-10 border-b border-border-subtle px-2 py-2.5" />
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-border-subtle">
              {visibleRows.map(({ originalRowIndex, cells }) => (
                <tr
                  key={`r-${originalRowIndex}`}
                  className="group hover:bg-surface-hover"
                >
                  <td className="border-r border-border-subtle bg-surface-subtle px-2 py-2 text-center font-mono text-[11px] text-ink-muted tabular-nums">
                    {originalRowIndex}
                  </td>
                  {cells.map((cell, colIdx) => (
                    <td
                      key={`c-${originalRowIndex}-${colIdx}`}
                      className="max-w-[280px] border-r border-border-subtle px-2.5 py-1.5 align-top text-ink"
                    >
                      {mode === 'edit' ? (
                        <input
                          type="text"
                          value={cell}
                          onChange={(e) =>
                            handleCellChange(
                              originalRowIndex,
                              colIdx,
                              e.target.value,
                            )
                          }
                          className="w-full min-w-[90px] rounded bg-transparent px-1 py-0.5 text-[13px] text-ink focus:bg-surface focus:ring-1 focus:ring-brand focus:outline-none"
                        />
                      ) : (
                        <span className="block whitespace-pre-wrap break-words leading-snug">
                          {cell || <span className="text-ink-muted">—</span>}
                        </span>
                      )}
                    </td>
                  ))}
                  {mode === 'edit' && (
                    <td className="px-2 py-1.5 text-center">
                      <button
                        type="button"
                        onClick={() => handleDeleteRow(originalRowIndex)}
                        title="Xóa dòng này"
                        className="rounded p-1 text-ink-muted opacity-40 hover:bg-danger-soft hover:text-danger-text group-hover:opacity-100 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>

          {filteredRows.length > visibleLimit && (
            <div className="flex items-center justify-center border-t border-border-subtle bg-surface-hover py-2.5">
              <button
                type="button"
                onClick={() => setVisibleLimit((prev) => prev + 100)}
                className="rounded-lg border border-border-strong bg-surface px-4 py-1.5 text-xs font-semibold text-brand-text hover:bg-brand-soft cursor-pointer"
              >
                Hiển thị thêm ({filteredRows.length - visibleLimit} dòng còn lại)
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
