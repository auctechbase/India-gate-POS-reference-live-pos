// The Sales list, one page at a time (GET /orders/list, /orders/dates).
//
// The Sales screen used to load every order with its cart (GET /orders: 77,000 orders, 56 MB on
// the shop's till) and hand them to jQuery DataTables, which froze the screen for many seconds
// ("The POS screen stopped responding"). Now the server sends the page on screen. Search, sort
// and the date filter work as DataTables did on that list, so the screen behaves the same:
// - search: every word (or "quoted phrase") must appear in the row's shown text;
// - sort: numbers as numbers, the date as shown (to the minute), cashier names as text; equal
//   values keep the list's order and descending is that order reversed;
// - date filter: the shown date (this PC's local time, as the screen shows it).

const pad = (n) => String(n).padStart(2, '0');

/** As helpers/utils.js formatDatefromTimestamp on the screen (local time). */
function shownDate(timestamp, dayOnly = false) {
    const d = new Date(timestamp);
    if (Number.isNaN(d.getTime())) return dayOnly ? 'NaN-NaN-NaN' : 'NaN-NaN-NaN NaN:NaN';
    const day = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    return dayOnly ? day : `${day} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const fold = (text) => String(text ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** DataTables' smart search: words and "quoted phrases", all of them, in any order and case. */
function matchesSearch(haystack, search) {
    const terms = (String(search ?? '').match(/"[^"]*"|\S+/g) || [])
        .map((t) => fold(t.replace(/^"|"$/g, '')))
        .filter(Boolean);
    if (!terms.length) return true;
    const text = fold(haystack);
    return terms.every((t) => text.includes(t));
}

const toNumber = (v) => {
    const n = parseFloat(String(v ?? '').replace(/[^0-9.,-]/g, '').replace(',', '.'));
    return Number.isFinite(n) ? n : -Infinity;
};
const lower = (v) => (v === null || v === undefined ? '' : String(v).toLowerCase());
const compareAscii = (a, b) => {
    const x = lower(a);
    const y = lower(b);
    return x < y ? -1 : x > y ? 1 : 0;
};
const compareUtf8 = (a, b) => lower(a).localeCompare(lower(b), undefined, { numeric: true, ignorePunctuation: true });

/** One order as a row of the list (what the screen shows). */
function toRow(order, registerOfOrder, currency) {
    const amount = parseFloat(order.amount);
    return {
        id: order.id,
        date: shownDate(order.created_at),
        register_id: registerOfOrder ?? null,
        session_id: order.session_id,
        amount: `${currency} ${amount.toFixed(2)}`,
        cashier: order.cashier ?? null,
        // DataTables rowCallback: no register, or a closed one → "activated"
        closed: !order.reg_id || !Number(order.reg_status),
        createdAt: order.created_at,
    };
}

const searchText = (row) => [row.id, row.date, row.register_id ?? '', row.session_id ?? '', row.amount, row.cashier ?? '', 'View'].join('  ');

function sortRows(rows, sort, dir) {
    let key;
    let cmp;
    const cashierType = rows.some((r) => typeof r.cashier === 'string' && /[^\x00-\x7F]/.test(r.cashier)) ? compareUtf8 : compareAscii;
    switch (sort) {
        case 'id': key = (r) => toNumber(r.id); break;
        case 'date': key = (r) => { const t = Date.parse(r.date.replace(' ', 'T')); return Number.isFinite(t) ? t : -Infinity; }; break;
        case 'register': key = (r) => toNumber(r.register_id); break;
        case 'session': key = (r) => toNumber(r.session_id); break;
        case 'amount': key = (r) => toNumber(r.amount); break;
        case 'cashier': cmp = (a, b) => cashierType(a.cashier, b.cashier); break;
        default: return rows; // the list's own order: newest first
    }
    const compare = cmp || ((a, b) => key(a) - key(b));
    const ascending = rows.map((row, index) => ({ row, index })).sort((a, b) => compare(a.row, b.row) || a.index - b.index).map((x) => x.row);
    return dir === 'desc' ? ascending.reverse() : ascending;
}

/**
 * All orders of this user (admin: all) as light rows, newest first. One query for the orders and
 * one for their register ids; no cart data.
 */
async function loadRows(knex, { cashierId = null, currency = '€' } = {}) {
    const q = knex('orders as o')
        .leftJoin('users as u', 'u.id', 'o.cashier_id')
        .leftJoin('cash_register as r', 'r.id', 'o.cash_register_id')
        .select('o.id', 'o.created_at', 'o.amount', 'o.session_id', 'u.name as cashier', 'r.id as reg_id', 'r.status as reg_status')
        .orderBy('o.id', 'desc');
    if (cashierId !== null) q.where('o.cashier_id', cashierId);
    const [orders, sessions] = await Promise.all([
        q,
        knex('cashier_sessions').select('order_id', 'cash_register_id').orderBy('id', 'asc'),
    ]);
    // The screen showed the order's session's register (the first session of an order).
    const registerOf = new Map();
    for (const s of sessions) if (!registerOf.has(s.order_id)) registerOf.set(s.order_id, s.cash_register_id);
    return orders.map((o) => toRow(o, registerOf.get(o.id), currency));
}

/** The page asked for: { total, filtered, rows }. */
function pageOf(rows, { search = '', date = '', sort = '', dir = 'asc', start = 0, length = 10 } = {}) {
    const total = rows.length;
    let list = sortRows(rows, sort, dir);
    if (date) list = list.filter((r) => r.date.split(' ')[0] === date);
    if (search) list = list.filter((r) => matchesSearch(searchText(r), search));
    const from = Math.max(0, Number(start) || 0);
    const size = Math.min(Math.max(1, Number(length) || 10), 500);
    return { total, filtered: list.length, rows: list.slice(from, from + size).map(({ createdAt, ...row }) => row) };
}

/** The days that have orders, as the date filter lists them (newest first). */
function datesOf(rows) {
    const seen = new Set();
    for (const r of rows) seen.add(r.date.split(' ')[0]);
    return [...seen];
}

module.exports = { shownDate, matchesSearch, sortRows, loadRows, pageOf, datesOf, toRow };
