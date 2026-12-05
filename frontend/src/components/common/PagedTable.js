import React, { useEffect, useMemo, useState } from 'react';

// Search, sorting and pages for the lists (Inventory, Products, Sales, Reports), in the app
// itself: only the rows of the page on screen are built. Before, jQuery DataTables was handed
// every row (7,000+ products, 77,000 orders), which took 10-20 s and froze the till; it also moved
// React's table around, which can crash a screen ("removeChild ... not a child of this node").
// The markup copies DataTables 2 (dt-container, dt-search, dt-paging ...), so its stylesheet
// (datatables.net-dt, imported in App.js) styles it exactly as before.

const fold = (text) => String(text ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** DataTables' "smart" search: every word (or "quoted phrase") must appear somewhere in the row. */
export const matchesSearch = (haystack, search) => {
    const terms = (String(search ?? '').match(/"[^"]*"|\S+/g) || []).map((t) => fold(t.replace(/^"|"$/g, ''))).filter(Boolean);
    if (!terms.length) return true;
    const text = fold(haystack);
    return terms.every((term) => text.includes(term));
};

// The same orders DataTables 2 used, so the list comes out in the same order as before:
// - text with non-ASCII characters (product names): its "string-utf8" type, i.e. lower case,
//   localeCompare in the browser's language with numeric: true and ignorePunctuation: true;
// - plain ASCII text (barcodes): its "string" type, lower case compared character by character;
// - numbers (prices, stock): numerically, empty or unreadable values first.
const language = () => (typeof navigator !== 'undefined' && ((navigator.languages && navigator.languages[0]) || navigator.language)) || undefined;
const lower = (v) => (v === null || v === undefined ? '' : String(v).toLowerCase());
const compareUtf8 = (a, b) => lower(a).localeCompare(lower(b), language(), { numeric: true, ignorePunctuation: true });
const compareAscii = (a, b) => {
    const x = lower(a);
    const y = lower(b);
    return x < y ? -1 : x > y ? 1 : 0;
};
const toNumber = (v) => {
    const n = parseFloat(String(v ?? '').replace(/[^0-9.,-]/g, '').replace(',', '.'));
    return Number.isFinite(n) ? n : -Infinity;
};
const compareValues = (a, b, type) => {
    if (type === 'number') return toNumber(a) - toNumber(b);
    if (type === 'utf8') return compareUtf8(a, b);
    return compareAscii(a, b);
};
/** DataTables picked "string-utf8" for a column when any value had a non-ASCII character. */
export const textType = (values) => (values.some((v) => typeof v === 'string' && /[^\x00-\x7F]/.test(v)) ? 'utf8' : 'ascii');

/**
 * rows: all rows; search: the search text; toText(row): the searchable text of a row;
 * columns: { key: { value(row), type: 'number' | 'string' } } that can be sorted.
 */
export function usePagedRows(rows, { search, toText, columns, initialSort, lengths = [15, 25, 50], initialLength, totalCount }) {
    const [pageLength, setPageLength] = useState(initialLength || lengths[0]);
    const [page, setPage] = useState(0);
    const [sort, setSort] = useState(initialSort); // { key, dir: 'asc' | 'desc' }

    // Exactly DataTables' order: sorted ascending with equal values in the list's own order (the
    // order the products came in), and descending as that order reversed (equal values too). The
    // search then picks rows from that order.
    const ordered = useMemo(() => {
        const column = sort && columns[sort.key];
        if (!column) return rows;
        const ascending = rows
            .map((row, index) => ({ row, index }))
            .sort((a, b) => compareValues(column.value(a.row), column.value(b.row), column.type) || a.index - b.index)
            .map((item) => item.row);
        return sort.dir === 'desc' ? ascending.reverse() : ascending;
    }, [rows, sort, columns]);
    const sorted = useMemo(() => (search ? ordered.filter((row) => matchesSearch(toText(row), search)) : ordered), [ordered, search, toText]);

    const pages = Math.max(1, Math.ceil(sorted.length / pageLength));
    // A new search, or a shorter list after an edit: back to a page that exists.
    useEffect(() => setPage(0), [search, pageLength]);
    useEffect(() => {
        if (page > pages - 1) setPage(pages - 1);
    }, [page, pages]);

    const toggleSort = (key) =>
        setSort((s) => (s && s.key === key ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'asc' }));

    return {
        pageRows: sorted.slice(page * pageLength, (page + 1) * pageLength),
        total: totalCount ?? rows.length, // before a filter outside the search (e.g. a category)
        matched: sorted.length,
        page,
        pages,
        setPage,
        pageLength,
        setPageLength,
        lengths,
        sort,
        toggleSort,
    };
}

/** A sortable column title, marked like DataTables (dt-ordering-asc / -desc). */
export function SortHeader({ label, columnKey, paging }) {
    const active = paging.sort && paging.sort.key === columnKey ? paging.sort.dir : null;
    return (
        <th
            className={`dt-orderable-asc dt-orderable-desc${active ? ` dt-ordering-${active}` : ''}`}
            aria-sort={active === 'asc' ? 'ascending' : active === 'desc' ? 'descending' : undefined}
            tabIndex={0}
            onClick={() => paging.toggleSort(columnKey)}
            onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), paging.toggleSort(columnKey))}
        >
            <span className="dt-column-title" role="button">{label}</span>
            <span className="dt-column-order" />
        </th>
    );
}

/** The page numbers DataTables shows: 1 … 4 5 6 … 471 (at most 7 buttons). */
function pageNumbers(page, pages) {
    if (pages <= 7) return Array.from({ length: pages }, (_, i) => i);
    if (page < 4) return [0, 1, 2, 3, 4, 'end-gap', pages - 1];
    if (page > pages - 5) return [0, 'start-gap', pages - 5, pages - 4, pages - 3, pages - 2, pages - 1];
    return [0, 'start-gap', page - 1, page, page + 1, 'end-gap', pages - 1];
}

/** Search box and "entries per page" above the table, info and page buttons below (DataTables markup). */
export function PagedFrame({ paging, search, onSearch, onSearchClick, children, unit = 'entries', one = 'entry', idPrefix = 'list' }) {
    const { page, pages, setPage, pageLength, setPageLength, lengths, matched, total } = paging;
    const first = matched ? page * pageLength + 1 : 0;
    const last = Math.min(matched, (page + 1) * pageLength);
    const n = (x) => x.toLocaleString('en-US');
    const button = (label, target, extra, aria) => {
        const disabled = target < 0 || target > pages - 1 || target === page;
        return (
            <button
                key={extra}
                type="button"
                className={`dt-paging-button${disabled ? ' disabled' : ''} ${extra}`}
                aria-disabled={disabled}
                aria-label={aria}
                tabIndex={disabled ? -1 : 0}
                onClick={() => !disabled && setPage(target)}
            >
                {label}
            </button>
        );
    };
    return (
        <div className="dt-container">
            <div className="dt-layout-row">
                <div className="dt-layout-cell dt-layout-start">
                    <div className="dt-length">
                        <select className="dt-input" id={`${idPrefix}-length`} value={pageLength} onChange={(e) => setPageLength(Number(e.target.value))}>
                            {lengths.map((l) => (
                                <option key={l} value={l}>{l}</option>
                            ))}
                        </select>
                        <label htmlFor={`${idPrefix}-length`}> {unit} per page</label>
                    </div>
                </div>
                <div className="dt-layout-cell dt-layout-end">
                    <div className="dt-search">
                        <label htmlFor={`${idPrefix}-search`}>Search:</label>
                        <input type="search" className="dt-input" id={`${idPrefix}-search`} value={search} onChange={(e) => onSearch(e.target.value)} onClick={onSearchClick} />
                    </div>
                </div>
            </div>
            <div className="dt-layout-row dt-layout-table">
                <div className="dt-layout-cell dt-layout-full">{children}</div>
            </div>
            <div className="dt-layout-row">
                <div className="dt-layout-cell dt-layout-start">
                    <div className="dt-info" aria-live="polite" role="status">
                        {matched ? `Showing ${n(first)} to ${n(last)} of ${n(matched)} ${matched === 1 ? one : unit}` : `Showing 0 to 0 of 0 ${unit}`}
                        {matched !== total ? ` (filtered from ${n(total)} total ${total === 1 ? one : unit})` : ''}
                    </div>
                </div>
                <div className="dt-layout-cell dt-layout-end">
                    <div className="dt-paging">
                        <nav aria-label="pagination">
                            {button('«', 0, 'first', 'First')}
                            {button('‹', page - 1, 'previous', 'Previous')}
                            {pageNumbers(page, pages).map((p) =>
                                typeof p === 'string' ? (
                                    <span key={p} className="ellipsis">…</span>
                                ) : (
                                    <button
                                        key={p}
                                        type="button"
                                        className={`dt-paging-button${p === page ? ' current' : ''}`}
                                        aria-current={p === page ? 'page' : undefined}
                                        onClick={() => setPage(p)}
                                    >
                                        {p + 1}
                                    </button>
                                )
                            )}
                            {button('›', page + 1, 'next', 'Next')}
                            {button('»', pages - 1, 'last', 'Last')}
                        </nav>
                    </div>
                </div>
            </div>
        </div>
    );
}
