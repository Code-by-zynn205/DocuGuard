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
    <div className="overflow-hidden rounded-xl border border-[#DFDCD3] dark:border-[#323741] bg-[#FAF9F5] dark:bg-[#23262C]">
      {/* Clean Spreadsheet Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[#E5E2D9] dark:border-[#323741] bg-[#EFECE5] dark:bg-[#2A2E36] px-4 py-2.5">
        <div className="flex flex-1 flex-wrap items-center gap-2.5 min-w-[200px]">
          {viewMode === 'table' && (
            <div className="relative flex-1 max-w-xs">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#78716C]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Tìm nhanh trong bảng..."
                className="h-8 w-full rounded-lg border border-[#D4D0C5] dark:border-[#3A404B] bg-[#FAF9F5] dark:bg-[#1C1E22] pl-8 pr-7 text-[13px] text-[#24231F] dark:text-[#E6E4DF] placeholder:text-[#8A857C] focus:border-[#36537E] focus:outline-none"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  aria-label="Xóa tìm kiếm"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-[#78716C] hover:text-[#24231F] cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          )}

          <span className="font-mono text-xs text-[#57534E] dark:text-[#A8A49B] whitespace-nowrap">
            {dataRows.length} dòng • {headerRow.length} cột
            {fileName ? ` • ${fileName}` : ''}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {mode === 'edit' && viewMode === 'table' && (
            <button
              type="button"
              onClick={handleAddRow}
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#C6D6E8] dark:border-[#33445C] bg-[#E6EEF6] dark:bg-[#222D3D] px-2.5 text-xs font-semibold text-[#2E4A73] dark:text-[#96B8E5] hover:opacity-90 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              Thêm dòng
            </button>
          )}

          {/* Switch between Spreadsheet & Raw Text */}
          <div className="inline-flex rounded-lg bg-[#E2DFD6] dark:bg-[#1C1E22] p-0.5">
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={[
                'inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition-all cursor-pointer',
                viewMode === 'table'
                  ? 'bg-[#FAF9F5] dark:bg-[#2D313A] text-[#24231F] dark:text-[#EAE8E3] shadow-2xs'
                  : 'text-[#57534E] dark:text-[#9E9A90] hover:text-[#24231F]',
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
                  ? 'bg-[#FAF9F5] dark:bg-[#2D313A] text-[#24231F] dark:text-[#EAE8E3] shadow-2xs'
                  : 'text-[#57534E] dark:text-[#9E9A90] hover:text-[#24231F]',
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
            className="w-full bg-[#F7F6F2] dark:bg-[#1C1E22] p-4 font-mono text-[13px] leading-relaxed text-[#24231F] dark:text-[#E6E4DF] focus:outline-none"
          />
        ) : (
          <pre className="max-h-[58vh] overflow-auto bg-[#F7F6F2] dark:bg-[#1C1E22] p-4 font-mono text-[13px] leading-relaxed text-[#24231F] dark:text-[#E6E4DF] whitespace-pre-wrap break-words">
            {value || '(Tệp rỗng)'}
          </pre>
        )
      ) : parsedRows.length === 0 ? (
        <div className="py-12 text-center text-sm text-[#6B665E]">
          Tệp bảng tính đang trống.
        </div>
      ) : (
        <div className="max-h-[54vh] overflow-auto">
          <table className="w-full border-collapse text-[13px]">
            <thead className="sticky top-0 z-10 bg-[#EAE7E0] dark:bg-[#2A2E36]">
              <tr>
                <th className="w-11 border-b border-r border-[#DCD8CE] dark:border-[#363C47] px-2 py-2.5 text-center font-mono text-[11px] font-semibold text-[#6B665E] dark:text-[#969288]">
                  #
                </th>
                {headerRow.map((col, colIdx) => (
                  <th
                    key={`h-${colIdx}`}
                    className="min-w-[120px] max-w-[260px] border-b border-r border-[#DCD8CE] dark:border-[#363C47] px-3 py-2.5 text-left text-xs font-bold text-[#24231F] dark:text-[#EAE8E3] whitespace-nowrap"
                  >
                    {mode === 'edit' ? (
                      <input
                        type="text"
                        value={col}
                        onChange={(e) =>
                          handleCellChange(0, colIdx, e.target.value)
                        }
                        className="w-full bg-transparent font-bold text-[#24231F] dark:text-[#EAE8E3] focus:bg-[#FAF9F5] dark:focus:bg-[#1C1E22] focus:px-1.5 focus:rounded focus:outline-none"
                      />
                    ) : (
                      col || `Cột ${colIdx + 1}`
                    )}
                  </th>
                ))}
                {mode === 'edit' && (
                  <th className="w-10 border-b border-[#DCD8CE] dark:border-[#363C47] px-2 py-2.5" />
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EAE7E0] dark:divide-[#2E333C]">
              {visibleRows.map(({ originalRowIndex, cells }) => (
                <tr
                  key={`r-${originalRowIndex}`}
                  className="group hover:bg-[#F2EFE8] dark:hover:bg-[#2A2E36]/70"
                >
                  <td className="border-r border-[#EAE7E0] dark:border-[#2E333C] bg-[#F4F2EC] dark:bg-[#1F2228] px-2 py-2 text-center font-mono text-[11px] text-[#78716C] tabular-nums">
                    {originalRowIndex}
                  </td>
                  {cells.map((cell, colIdx) => (
                    <td
                      key={`c-${originalRowIndex}-${colIdx}`}
                      className="max-w-[280px] border-r border-[#EAE7E0] dark:border-[#2E333C] px-2.5 py-1.5 align-top text-[#24231F] dark:text-[#E6E4DF]"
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
                          className="w-full min-w-[90px] rounded bg-transparent px-1 py-0.5 text-[13px] text-[#24231F] dark:text-[#E6E4DF] focus:bg-[#FAF9F5] dark:focus:bg-[#1C1E22] focus:ring-1 focus:ring-[#36537E] focus:outline-none"
                        />
                      ) : (
                        <span className="block whitespace-pre-wrap break-words leading-snug">
                          {cell || <span className="text-[#A8A49B]">—</span>}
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
                        className="rounded p-1 text-[#8A857C] opacity-40 hover:bg-[#F7E7E9] hover:text-[#9E3542] group-hover:opacity-100 cursor-pointer"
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
            <div className="flex items-center justify-center border-t border-[#E5E2D9] dark:border-[#323741] bg-[#EFECE5] dark:bg-[#2A2E36] py-2.5">
              <button
                type="button"
                onClick={() => setVisibleLimit((prev) => prev + 100)}
                className="rounded-lg border border-[#D4D0C5] dark:border-[#3D434F] bg-[#FAF9F5] dark:bg-[#23262C] px-4 py-1.5 text-xs font-semibold text-[#36537E] dark:text-[#8FB3E6] hover:bg-[#E6EEF6] cursor-pointer"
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
