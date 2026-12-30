import type { Db } from '../db.js';

export const num = (v: unknown): number => (v === null || v === undefined ? 0 : Number(v));
export const nullableNum = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));
export const dateStr = (v: unknown): string => (v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 10));

export async function nextCode(
  db: Db,
  table: 'customers' | 'collaborators' | 'orders',
  prefix: string,
): Promise<string> {
  // Quét cả bản ghi đã xóa mềm để không bao giờ tái sử dụng mã cũ (ràng buộc UNIQUE)
  const result = await db.query<{ code: string }>(`SELECT code FROM ${table}`);
  let max = 0;
  for (const row of result.rows) {
    const match = row.code.match(new RegExp(`^${prefix}(\\d+)$`));
    if (match) max = Math.max(max, Number(match[1]));
  }
  return `${prefix}${String(max + 1).padStart(4, '0')}`;
}

export async function nextOrderCode(db: Db): Promise<string> {
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: process.env.APP_TIMEZONE || 'Asia/Ho_Chi_Minh',
    year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date()).replace(/-/g, '');
  const prefix = `DH-${today}-`;
  const result = await db.query<{ code: string }>(
    `SELECT code FROM orders WHERE code LIKE $1`,
    [`${prefix}%`],
  );
  let max = 0;
  for (const row of result.rows) {
    const tail = row.code.slice(prefix.length);
    if (/^\d+$/.test(tail)) max = Math.max(max, Number(tail));
  }
  return `${prefix}${String(max + 1).padStart(4, '0')}`;
}

export async function nextExpenseCode(db: Db): Promise<string> {
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: process.env.APP_TIMEZONE || 'Asia/Ho_Chi_Minh',
    year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date()).replace(/-/g, '');
  const prefix = `CP-${today}-`;
  const result = await db.query<{ code: string }>(
    `SELECT code FROM expenses WHERE code LIKE $1`,
    [`${prefix}%`],
  );
  let max = 0;
  for (const row of result.rows) {
    const tail = row.code.slice(prefix.length);
    if (/^\d+$/.test(tail)) max = Math.max(max, Number(tail));
  }
  return `${prefix}${String(max + 1).padStart(4, '0')}`;
}

export function csvCell(value: unknown): string {
  const s = value === null || value === undefined ? '' : String(value);
  return `"${s.replace(/"/g, '""')}"`;
}

export function csvResponse(headers: string[], rows: unknown[][]): string {
  const bom = '\uFEFF';
  return bom + [headers, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n');
}
