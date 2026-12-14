import {
  getTableColumns,
  getTableName,
  is,
  sql,
  SQL,
  type SQLWrapper,
} from 'drizzle-orm';
import { PgColumn, PgDialect, PgTable } from 'drizzle-orm/pg-core';
import * as schema from './schema.ts';

type Row = Record<string, any>;
type TableMeta = {
  tableName: string;
  columnsByJsKey: Record<string, any>;
  jsKeyBySqlName: Record<string, string>;
};

const dialect = new PgDialect();

function buildTableMeta(table: PgTable): TableMeta {
  const tableName = getTableName(table);
  const columnsByJsKey = getTableColumns(table);
  const jsKeyBySqlName: Record<string, string> = {};
  for (const [jsKey, col] of Object.entries(columnsByJsKey)) {
    jsKeyBySqlName[(col as any).name] = jsKey;
  }
  return { tableName, columnsByJsKey, jsKeyBySqlName };
}

const tableMetaCache = new Map<string, TableMeta>();
for (const exported of Object.values(schema)) {
  if (exported && is(exported, PgTable)) {
    const meta = buildTableMeta(exported);
    tableMetaCache.set(meta.tableName, meta);
  }
}

function getMeta(table: PgTable): TableMeta {
  const name = getTableName(table);
  let meta = tableMetaCache.get(name);
  if (!meta) {
    meta = buildTableMeta(table);
    tableMetaCache.set(name, meta);
  }
  return meta;
}

type JoinedRow = Record<string, Row | null>; // tableName -> row

// ==================== TINY SQL EXPRESSION PARSER & EVALUATOR ====================

type TokenType =
  | 'ident'
  | 'param'
  | 'string'
  | 'number'
  | 'op'
  | 'lparen'
  | 'rparen'
  | 'comma'
  | 'dot'
  | 'cast'
  | 'eof';

interface Token {
  type: TokenType;
  value: string;
}

function tokenizeSql(input: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  const len = input.length;

  while (i < len) {
    const ch = input[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }

    // Type cast ::type
    if (ch === ':' && input[i + 1] === ':') {
      i += 2;
      let typeName = '';
      while (i < len && /[a-zA-Z0-9_]/.test(input[i])) {
        typeName += input[i++];
      }
      tokens.push({ type: 'cast', value: typeName.toLowerCase() });
      continue;
    }

    // Parameter $1, $2...
    if (ch === '$' && /\d/.test(input[i + 1] ?? '')) {
      i++;
      let num = '';
      while (i < len && /\d/.test(input[i])) {
        num += input[i++];
      }
      tokens.push({ type: 'param', value: num });
      continue;
    }

    // Single-quoted string
    if (ch === "'") {
      i++;
      let str = '';
      while (i < len) {
        if (input[i] === "'" && input[i + 1] === "'") {
          str += "'";
          i += 2;
        } else if (input[i] === "'") {
          i++;
          break;
        } else {
          str += input[i++];
        }
      }
      tokens.push({ type: 'string', value: str });
      continue;
    }

    // Double-quoted identifier
    if (ch === '"') {
      i++;
      let ident = '';
      while (i < len && input[i] !== '"') {
        ident += input[i++];
      }
      if (input[i] === '"') i++;
      tokens.push({ type: 'ident', value: ident });
      continue;
    }

    // Number
    if (/\d/.test(ch)) {
      let num = '';
      while (i < len && /[\d.]/.test(input[i])) {
        num += input[i++];
      }
      tokens.push({ type: 'number', value: num });
      continue;
    }

    // Word identifier or keyword
    if (/[a-zA-Z_]/.test(ch)) {
      let word = '';
      while (i < len && /[a-zA-Z0-9_]/.test(input[i])) {
        word += input[i++];
      }
      tokens.push({ type: 'ident', value: word });
      continue;
    }

    // Two-char operators
    const two = input.slice(i, i + 2);
    if (two === '!=' || two === '<>' || two === '<=' || two === '>=') {
      tokens.push({ type: 'op', value: two });
      i += 2;
      continue;
    }

    if (ch === '(') {
      tokens.push({ type: 'lparen', value: '(' });
      i++;
      continue;
    }
    if (ch === ')') {
      tokens.push({ type: 'rparen', value: ')' });
      i++;
      continue;
    }
    if (ch === ',') {
      tokens.push({ type: 'comma', value: ',' });
      i++;
      continue;
    }
    if (ch === '.') {
      tokens.push({ type: 'dot', value: '.' });
      i++;
      continue;
    }
    if ('=<>+-*/'.includes(ch)) {
      tokens.push({ type: 'op', value: ch });
      i++;
      continue;
    }

    // Unknown char: skip
    i++;
  }

  tokens.push({ type: 'eof', value: '' });
  return tokens;
}

type EvalCtx = {
  rows: JoinedRow[]; // single row -> [row], group -> all rows in group
  params: unknown[];
};

function resolveColumnValue(row: JoinedRow, tableName: string | null, colName: string): unknown {
  if (tableName) {
    const meta = tableMetaCache.get(tableName);
    const targetRow = row[tableName];
    if (!targetRow) return null;
    const jsKey = meta?.jsKeyBySqlName[colName] ?? colName;
    return targetRow[jsKey] ?? null;
  }

  // Unqualified column name: search tables in row
  for (const [tName, targetRow] of Object.entries(row)) {
    if (!targetRow) continue;
    const meta = tableMetaCache.get(tName);
    const jsKey = meta?.jsKeyBySqlName[colName];
    if (jsKey && jsKey in targetRow) {
      return targetRow[jsKey] ?? null;
    }
    if (colName in targetRow) {
      return targetRow[colName] ?? null;
    }
  }
  return null;
}

function sqlLikeMatch(value: unknown, pattern: unknown, caseInsensitive: boolean): boolean {
  if (value === null || value === undefined || pattern === null || pattern === undefined) return false;
  const str = String(value);
  const pat = String(pattern);
  const escaped = pat
    .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    .replace(/%/g, '.*')
    .replace(/_/g, '.');
  const regex = new RegExp(`^${escaped}$`, caseInsensitive ? 'is' : 's');
  return regex.test(str);
}

function compareValues(a: unknown, b: unknown): number {
  if (a === b) return 0;
  if (a === null || a === undefined) return -1;
  if (b === null || b === undefined) return 1;
  if (a instanceof Date && b instanceof Date) return a.getTime() - b.getTime();
  if (a instanceof Date) return a.getTime() - new Date(String(b)).getTime();
  if (b instanceof Date) return new Date(String(a)).getTime() - b.getTime();
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  if (typeof a === 'boolean' && typeof b === 'boolean') return Number(a) - Number(b);
  return String(a).localeCompare(String(b));
}

class SqlExprParser {
  private pos = 0;
  constructor(private tokens: Token[]) {}

  private peek(offset = 0): Token {
    return this.tokens[this.pos + offset] ?? { type: 'eof', value: '' };
  }

  private next(): Token {
    const t = this.peek();
    this.pos++;
    return t;
  }

  private matchKeyword(kw: string): boolean {
    const t = this.peek();
    if (t.type === 'ident' && t.value.toLowerCase() === kw) {
      this.pos++;
      return true;
    }
    return false;
  }

  private peekKeyword(kw: string, offset = 0): boolean {
    const t = this.peek(offset);
    return t.type === 'ident' && t.value.toLowerCase() === kw;
  }

  parseOrderExpr(): { fn: (ctx: EvalCtx) => unknown; dir: 'asc' | 'desc' } {
    const fn = this.parseOr();
    let dir: 'asc' | 'desc' = 'asc';
    if (this.matchKeyword('desc')) dir = 'desc';
    else if (this.matchKeyword('asc')) dir = 'asc';
    return { fn, dir };
  }

  parseExpr(): (ctx: EvalCtx) => unknown {
    return this.parseOr();
  }

  private parseOr(): (ctx: EvalCtx) => unknown {
    let left = this.parseAnd();
    while (this.matchKeyword('or')) {
      const right = this.parseAnd();
      const prev = left;
      left = (ctx) => Boolean(prev(ctx)) || Boolean(right(ctx));
    }
    return left;
  }

  private parseAnd(): (ctx: EvalCtx) => unknown {
    let left = this.parseNot();
    while (this.matchKeyword('and')) {
      const right = this.parseNot();
      const prev = left;
      left = (ctx) => Boolean(prev(ctx)) && Boolean(right(ctx));
    }
    return left;
  }

  private parseNot(): (ctx: EvalCtx) => unknown {
    if (this.matchKeyword('not')) {
      const inner = this.parseNot();
      return (ctx) => !Boolean(inner(ctx));
    }
    return this.parseComparison();
  }

  private parseComparison(): (ctx: EvalCtx) => unknown {
    const left = this.parseAdditive();

    // IS [NOT] NULL
    if (this.matchKeyword('is')) {
      const isNot = this.matchKeyword('not');
      this.matchKeyword('null');
      return (ctx) => {
        const v = left(ctx);
        const isNull = v === null || v === undefined;
        return isNot ? !isNull : isNull;
      };
    }

    // [NOT] IN (...)
    if (this.peekKeyword('not') && this.peekKeyword('in', 1)) {
      this.next();
      this.next();
      const list = this.parseArgList();
      return (ctx) => {
        const v = left(ctx);
        return !list.some((fn) => fn(ctx) === v);
      };
    }
    if (this.matchKeyword('in')) {
      const list = this.parseArgList();
      return (ctx) => {
        const v = left(ctx);
        return list.some((fn) => fn(ctx) === v);
      };
    }

    // [NOT] ILIKE / LIKE
    if (this.peekKeyword('not') && (this.peekKeyword('ilike', 1) || this.peekKeyword('like', 1))) {
      this.next();
      const ci = this.next().value.toLowerCase() === 'ilike';
      const right = this.parseAdditive();
      return (ctx) => !sqlLikeMatch(left(ctx), right(ctx), ci);
    }
    if (this.peekKeyword('ilike') || this.peekKeyword('like')) {
      const ci = this.next().value.toLowerCase() === 'ilike';
      const right = this.parseAdditive();
      return (ctx) => sqlLikeMatch(left(ctx), right(ctx), ci);
    }

    // Binary comparison ops
    const t = this.peek();
    if (t.type === 'op' && ['=', '!=', '<>', '<', '<=', '>', '>='].includes(t.value)) {
      this.next();
      const right = this.parseAdditive();
      const op = t.value;
      return (ctx) => {
        const lv = left(ctx);
        const rv = right(ctx);
        if (op === '=') return lv === rv;
        if (op === '!=' || op === '<>') return lv !== rv;
        if (lv === null || lv === undefined || rv === null || rv === undefined) return false;
        const cmp = compareValues(lv, rv);
        if (op === '<') return cmp < 0;
        if (op === '<=') return cmp <= 0;
        if (op === '>') return cmp > 0;
        if (op === '>=') return cmp >= 0;
        return false;
      };
    }

    return left;
  }

  private parseAdditive(): (ctx: EvalCtx) => unknown {
    let left = this.parseMultiplicative();
    while (this.peek().type === 'op' && (this.peek().value === '+' || this.peek().value === '-')) {
      const op = this.next().value;
      const right = this.parseMultiplicative();
      const prev = left;
      left = (ctx) => {
        const a = Number(prev(ctx) ?? 0);
        const b = Number(right(ctx) ?? 0);
        return op === '+' ? a + b : a - b;
      };
    }
    return left;
  }

  private parseMultiplicative(): (ctx: EvalCtx) => unknown {
    let left = this.parseUnary();
    while (this.peek().type === 'op' && (this.peek().value === '*' || this.peek().value === '/')) {
      const op = this.next().value;
      const right = this.parseUnary();
      const prev = left;
      left = (ctx) => {
        const a = Number(prev(ctx) ?? 0);
        const b = Number(right(ctx) ?? 0);
        return op === '*' ? a * b : b === 0 ? 0 : a / b;
      };
    }
    return left;
  }

  private parseUnary(): (ctx: EvalCtx) => unknown {
    if (this.peek().type === 'op' && this.peek().value === '-') {
      this.next();
      const inner = this.parseUnary();
      return (ctx) => -Number(inner(ctx) ?? 0);
    }
    return this.parsePrimaryWithCast();
  }

  private parsePrimaryWithCast(): (ctx: EvalCtx) => unknown {
    let fn = this.parsePrimary();
    while (this.peek().type === 'cast') {
      const castType = this.next().value;
      const prev = fn;
      fn = (ctx) => {
        const val = prev(ctx);
        if (val === null || val === undefined) return val;
        if (['int', 'integer', 'bigint', 'smallint', 'numeric'].includes(castType)) {
          return Number(val);
        }
        if (['text', 'varchar'].includes(castType)) {
          return String(val);
        }
        return val;
      };
    }
    return fn;
  }

  private parseArgList(): Array<(ctx: EvalCtx) => unknown> {
    const args: Array<(ctx: EvalCtx) => unknown> = [];
    if (this.peek().type === 'lparen') this.next();
    while (this.peek().type !== 'rparen' && this.peek().type !== 'eof') {
      args.push(this.parseOr());
      if (this.peek().type === 'comma') this.next();
      else break;
    }
    if (this.peek().type === 'rparen') this.next();
    return args;
  }

  private parsePrimary(): (ctx: EvalCtx) => unknown {
    const t = this.peek();

    if (t.type === 'lparen') {
      this.next();
      const inner = this.parseOr();
      if (this.peek().type === 'rparen') this.next();
      return inner;
    }

    if (t.type === 'param') {
      this.next();
      const idx = Number(t.value) - 1;
      return (ctx) => ctx.params[idx];
    }

    if (t.type === 'string') {
      this.next();
      const val = t.value;
      return () => val;
    }

    if (t.type === 'number') {
      this.next();
      const val = Number(t.value);
      return () => val;
    }

    if (t.type === 'ident') {
      const word = t.value.toLowerCase();

      if (word === 'true') {
        this.next();
        return () => true;
      }
      if (word === 'false') {
        this.next();
        return () => false;
      }
      if (word === 'null') {
        this.next();
        return () => null;
      }

      // CASE WHEN ... THEN ... ELSE ... END
      if (word === 'case') {
        this.next();
        const branches: Array<{ cond: (ctx: EvalCtx) => unknown; res: (ctx: EvalCtx) => unknown }> = [];
        while (this.matchKeyword('when')) {
          const cond = this.parseOr();
          this.matchKeyword('then');
          const res = this.parseOr();
          branches.push({ cond, res });
        }
        let elseFn: (ctx: EvalCtx) => unknown = () => null;
        if (this.matchKeyword('else')) {
          elseFn = this.parseOr();
        }
        this.matchKeyword('end');
        return (ctx) => {
          for (const b of branches) {
            if (b.cond(ctx)) return b.res(ctx);
          }
          return elseFn(ctx);
        };
      }

      // Function call: ident(...)
      if (this.peek(1).type === 'lparen') {
        this.next(); // fn name
        this.next(); // '('

        if (word === 'count') {
          let argFn: ((ctx: EvalCtx) => unknown) | null = null;
          if (this.peek().type === 'op' && this.peek().value === '*') {
            this.next();
          } else if (this.peek().type !== 'rparen') {
            argFn = this.parseOr();
          }
          if (this.peek().type === 'rparen') this.next();

          let filterFn: ((ctx: EvalCtx) => unknown) | null = null;
          if (this.matchKeyword('filter')) {
            if (this.peek().type === 'lparen') this.next();
            this.matchKeyword('where');
            filterFn = this.parseOr();
            if (this.peek().type === 'rparen') this.next();
          }

          return (ctx) => {
            let count = 0;
            for (const row of ctx.rows) {
              const rowCtx: EvalCtx = { rows: [row], params: ctx.params };
              if (filterFn && !filterFn(rowCtx)) continue;
              if (argFn) {
                const v = argFn(rowCtx);
                if (v === null || v === undefined) continue;
              }
              count++;
            }
            return count;
          };
        }

        if (word === 'sum') {
          const argFn = this.parseOr();
          if (this.peek().type === 'rparen') this.next();

          let filterFn: ((ctx: EvalCtx) => unknown) | null = null;
          if (this.matchKeyword('filter')) {
            if (this.peek().type === 'lparen') this.next();
            this.matchKeyword('where');
            filterFn = this.parseOr();
            if (this.peek().type === 'rparen') this.next();
          }

          return (ctx) => {
            if (ctx.rows.length === 0) return null;
            let total = 0;
            let hasAny = false;
            for (const row of ctx.rows) {
              const rowCtx: EvalCtx = { rows: [row], params: ctx.params };
              if (filterFn && !filterFn(rowCtx)) continue;
              const v = argFn(rowCtx);
              if (v !== null && v !== undefined) {
                total += Number(v);
                hasAny = true;
              }
            }
            return hasAny ? total : null;
          };
        }

        if (word === 'coalesce') {
          const args: Array<(ctx: EvalCtx) => unknown> = [];
          while (this.peek().type !== 'rparen' && this.peek().type !== 'eof') {
            args.push(this.parseOr());
            if (this.peek().type === 'comma') this.next();
            else break;
          }
          if (this.peek().type === 'rparen') this.next();
          return (ctx) => {
            for (const arg of args) {
              const v = arg(ctx);
              if (v !== null && v !== undefined) return v;
            }
            return null;
          };
        }

        if (word === 'substring') {
          const strFn = this.parseOr();
          let fromIdx = 1;
          let forLen: number | null = null;
          if (this.matchKeyword('from')) {
            fromIdx = Number(this.parseOr()({ rows: [{}], params: [] }) ?? 1);
          }
          if (this.matchKeyword('for')) {
            forLen = Number(this.parseOr()({ rows: [{}], params: [] }) ?? 0);
          }
          if (this.peek().type === 'rparen') this.next();
          return (ctx) => {
            const val = strFn(ctx);
            if (val === null || val === undefined) return null;
            const s = String(val);
            const start = Math.max(0, fromIdx - 1);
            return forLen === null ? s.slice(start) : s.slice(start, start + forLen);
          };
        }

        // Generic fallback function
        while (this.peek().type !== 'rparen' && this.peek().type !== 'eof') {
          this.next();
        }
        if (this.peek().type === 'rparen') this.next();
        return () => null;
      }

      // Column reference: table.col or col
      const firstIdent = this.next().value;
      if (this.peek().type === 'dot') {
        this.next();
        const colToken = this.next();
        const tableName = firstIdent;
        const colName = colToken.value;
        return (ctx) => {
          const row = ctx.rows[0];
          if (!row) return null;
          return resolveColumnValue(row, tableName, colName);
        };
      }

      return (ctx) => {
        const row = ctx.rows[0];
        if (!row) return null;
        return resolveColumnValue(row, null, firstIdent);
      };
    }

    this.next();
    return () => null;
  }
}

function compileExpr(expr: unknown): {
  fn: (ctx: EvalCtx) => unknown;
  params: unknown[];
  hasAggregate: boolean;
} {
  if (expr && is(expr, PgColumn)) {
    const col = expr as any;
    const tName = getTableName(col.table);
    const colName = col.name as string;
    return {
      fn: (ctx) => (ctx.rows[0] ? resolveColumnValue(ctx.rows[0], tName, colName) : null),
      params: [],
      hasAggregate: false,
    };
  }
  const built = dialect.sqlToQuery(expr as SQL);
  const tokens = tokenizeSql(built.sql);
  const hasAggregate = /\b(count|sum)\s*\(/i.test(built.sql);
  const parser = new SqlExprParser(tokens);
  return {
    fn: parser.parseExpr(),
    params: built.params,
    hasAggregate,
  };
}

function compileOrderByItem(expr: unknown): {
  fn: (ctx: EvalCtx) => unknown;
  params: unknown[];
  dir: 'asc' | 'desc';
} {
  if (expr && is(expr, PgColumn)) {
    const col = expr as any;
    const tName = getTableName(col.table);
    const colName = col.name as string;
    return {
      fn: (ctx) => (ctx.rows[0] ? resolveColumnValue(ctx.rows[0], tName, colName) : null),
      params: [],
      dir: 'asc',
    };
  }
  const built = dialect.sqlToQuery(expr as SQL);
  const tokens = tokenizeSql(built.sql);
  const parser = new SqlExprParser(tokens);
  const parsed = parser.parseOrderExpr();
  return {
    fn: parsed.fn,
    params: built.params,
    dir: parsed.dir,
  };
}

// ==================== IN-MEMORY STORE & QUERY BUILDERS ====================

export function createMockDb() {
  const store = new Map<string, Row[]>();
  const seq = new Map<string, number>();

  const getRows = (tableName: string): Row[] => {
    let rows = store.get(tableName);
    if (!rows) {
      rows = [];
      store.set(tableName, rows);
    }
    return rows;
  };

  const nextId = (tableName: string): number => {
    const next = (seq.get(tableName) ?? 0) + 1;
    seq.set(tableName, next);
    return next;
  };

  function resolveFieldValue(val: unknown, tableName?: string, existingRow?: Row): unknown {
    if (val && (is(val, SQL) || (typeof val === 'object' && 'queryChunks' in (val as any)))) {
      const built = dialect.sqlToQuery(val as SQL);
      if (/^now\(\)$/i.test(built.sql.trim())) {
        return new Date();
      }
      const compiled = compileExpr(val);
      const rowCtx = tableName && existingRow ? [{ [tableName]: existingRow }] : [];
      return compiled.fn({ rows: rowCtx, params: compiled.params });
    }
    return val;
  }

  function applyRowDefaults(meta: TableMeta, input: Row): Row {
    const row: Row = {};
    for (const [jsKey, col] of Object.entries(meta.columnsByJsKey)) {
      const c = col as any;
      if (input[jsKey] !== undefined) {
        row[jsKey] = resolveFieldValue(input[jsKey], meta.tableName, row);
      } else if (c.primary && c.columnType === 'PgSerial') {
        row[jsKey] = nextId(meta.tableName);
      } else if (typeof c.defaultFn === 'function') {
        row[jsKey] = c.defaultFn();
      } else if (c.default !== undefined) {
        row[jsKey] = resolveFieldValue(c.default, meta.tableName, row);
      } else if (c.hasDefault && (jsKey === 'createdAt' || jsKey === 'updatedAt' || jsKey === 'publishedAt' || jsKey === 'readAt')) {
        row[jsKey] = new Date();
      } else {
        row[jsKey] = null;
      }
    }
    // Keep sequence ahead of explicitly supplied numeric IDs
    if (typeof row['id'] === 'number') {
      const currentSeq = seq.get(meta.tableName) ?? 0;
      if (row['id'] > currentSeq) seq.set(meta.tableName, row['id']);
    }
    return row;
  }

  function projectRow(
    projection: Record<string, any> | undefined,
    baseTableName: string,
    ctxRows: JoinedRow[],
    paramsList: Array<{ key: string; fn: (ctx: EvalCtx) => unknown; params: unknown[] }>,
  ): Row {
    if (!projection) {
      return { ...(ctxRows[0]?.[baseTableName] ?? {}) };
    }
    const out: Row = {};
    for (const item of paramsList) {
      out[item.key] = item.fn({ rows: ctxRows, params: item.params });
    }
    return out;
  }

  class SelectBuilder implements PromiseLike<any[]> {
    private baseTable!: PgTable;
    private joins: Array<{ type: 'left' | 'inner'; table: PgTable; on: SQL }> = [];
    private whereCond: SQL | undefined;
    private groupByExprs: unknown[] = [];
    private orderByExprs: unknown[] = [];
    private limitVal: number | undefined;
    private offsetVal: number | undefined;

    constructor(private projection?: Record<string, any>) {}

    from(table: PgTable) {
      this.baseTable = table;
      return this;
    }

    leftJoin(table: PgTable, on: SQL) {
      this.joins.push({ type: 'left', table, on });
      return this;
    }

    innerJoin(table: PgTable, on: SQL) {
      this.joins.push({ type: 'inner', table, on });
      return this;
    }

    where(cond?: SQL | SQLWrapper | undefined) {
      this.whereCond = cond as SQL | undefined;
      return this;
    }

    groupBy(...exprs: unknown[]) {
      this.groupByExprs = exprs;
      return this;
    }

    orderBy(...exprs: unknown[]) {
      this.orderByExprs = exprs;
      return this;
    }

    limit(n: number) {
      this.limitVal = n;
      return this;
    }

    offset(n: number) {
      this.offsetVal = n;
      return this;
    }

    private execute(): any[] {
      const baseMeta = getMeta(this.baseTable);
      let contexts: JoinedRow[] = getRows(baseMeta.tableName).map((r) => ({
        [baseMeta.tableName]: r,
      }));

      for (const join of this.joins) {
        const joinMeta = getMeta(join.table);
        const joinRows = getRows(joinMeta.tableName);
        const compiledOn = compileExpr(join.on);
        const nextContexts: JoinedRow[] = [];

        for (const ctx of contexts) {
          let matched = false;
          for (const jr of joinRows) {
            const combined: JoinedRow = { ...ctx, [joinMeta.tableName]: jr };
            if (compiledOn.fn({ rows: [combined], params: compiledOn.params })) {
              nextContexts.push(combined);
              matched = true;
            }
          }
          if (!matched && join.type === 'left') {
            nextContexts.push({ ...ctx, [joinMeta.tableName]: null });
          }
        }
        contexts = nextContexts;
      }

      if (this.whereCond) {
        const compiledWhere = compileExpr(this.whereCond);
        contexts = contexts.filter((ctx) =>
          Boolean(compiledWhere.fn({ rows: [ctx], params: compiledWhere.params })),
        );
      }

      let hasAggregate = false;
      const compiledProj: Array<{ key: string; fn: (ctx: EvalCtx) => unknown; params: unknown[] }> = [];
      if (this.projection) {
        for (const [key, expr] of Object.entries(this.projection)) {
          const compiled = compileExpr(expr);
          if (compiled.hasAggregate) hasAggregate = true;
          compiledProj.push({ key, fn: compiled.fn, params: compiled.params });
        }
      }

      let groups: JoinedRow[][] = [];
      if (this.groupByExprs.length > 0) {
        const compiledGroups = this.groupByExprs.map((g) => compileExpr(g));
        const bucketMap = new Map<string, JoinedRow[]>();
        for (const ctx of contexts) {
          const keyParts = compiledGroups.map((cg) =>
            JSON.stringify(cg.fn({ rows: [ctx], params: cg.params }) ?? null),
          );
          const groupKey = keyParts.join('|');
          let bucket = bucketMap.get(groupKey);
          if (!bucket) {
            bucket = [];
            bucketMap.set(groupKey, bucket);
          }
          bucket.push(ctx);
        }
        groups = Array.from(bucketMap.values());
      } else if (hasAggregate) {
        groups = [contexts];
      } else {
        groups = contexts.map((ctx) => [ctx]);
      }

      let results = groups.map((groupRows) => ({
        groupRows,
        out: projectRow(this.projection, baseMeta.tableName, groupRows, compiledProj),
      }));

      if (this.orderByExprs.length > 0) {
        const compiledOrders = this.orderByExprs.map((o) => compileOrderByItem(o));
        results.sort((a, b) => {
          for (const ord of compiledOrders) {
            const va = ord.fn({ rows: a.groupRows, params: ord.params });
            const vb = ord.fn({ rows: b.groupRows, params: ord.params });
            const cmp = compareValues(va, vb);
            if (cmp !== 0) return ord.dir === 'desc' ? -cmp : cmp;
          }
          return 0;
        });
      }

      let finalRows = results.map((r) => r.out);
      const start = this.offsetVal ?? 0;
      if (start > 0 || this.limitVal !== undefined) {
        const end = this.limitVal !== undefined ? start + this.limitVal : undefined;
        finalRows = finalRows.slice(start, end);
      }

      return finalRows;
    }

    then<TResult1 = any[], TResult2 = never>(
      onfulfilled?: ((value: any[]) => TResult1 | PromiseLike<TResult1>) | null,
      onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null,
    ): Promise<TResult1 | TResult2> {
      return Promise.resolve().then(() => this.execute()).then(onfulfilled, onrejected);
    }
  }

  class InsertBuilder implements PromiseLike<any[]> {
    private rowsToInsert: Row[] = [];
    private conflictAction: 'none' | 'nothing' | 'update' = 'none';
    private conflictTarget: any;
    private conflictSet: Row | undefined;
    private returningFields: Record<string, any> | undefined;

    constructor(private table: PgTable) {}

    values(vals: Row | Row[]) {
      this.rowsToInsert = Array.isArray(vals) ? vals : [vals];
      return this;
    }

    onConflictDoNothing(opts?: { target?: any }) {
      this.conflictAction = 'nothing';
      this.conflictTarget = opts?.target;
      return this;
    }

    onConflictDoUpdate(opts: { target: any; set: Row }) {
      this.conflictAction = 'update';
      this.conflictTarget = opts.target;
      this.conflictSet = opts.set;
      return this;
    }

    returning(fields?: Record<string, any>) {
      this.returningFields = fields ?? {};
      return this;
    }

    private findConflictRow(tableRows: Row[], candidate: Row, meta: TableMeta): Row | undefined {
      const targets = Array.isArray(this.conflictTarget)
        ? this.conflictTarget
        : this.conflictTarget
          ? [this.conflictTarget]
          : [];
      const targetKeys: string[] = [];
      for (const t of targets) {
        if (t && is(t, PgColumn)) {
          const sqlName = (t as any).name;
          targetKeys.push(meta.jsKeyBySqlName[sqlName] ?? sqlName);
        }
      }
      if (targetKeys.length === 0) return undefined;
      return tableRows.find((r) => targetKeys.every((k) => r[k] !== undefined && r[k] === candidate[k]));
    }

    private execute(): any[] {
      const meta = getMeta(this.table);
      const tableRows = getRows(meta.tableName);
      const affected: Row[] = [];

      for (const raw of this.rowsToInsert) {
        const candidate = applyRowDefaults(meta, raw);
        const existing =
          this.conflictAction !== 'none' ? this.findConflictRow(tableRows, candidate, meta) : undefined;

        if (existing) {
          if (this.conflictAction === 'nothing') {
            continue;
          }
          if (this.conflictAction === 'update' && this.conflictSet) {
            for (const [k, v] of Object.entries(this.conflictSet)) {
              if (v !== undefined) existing[k] = resolveFieldValue(v, meta.tableName, existing);
            }
            affected.push({ ...existing });
            continue;
          }
        }

        tableRows.push(candidate);
        affected.push({ ...candidate });
      }

      if (!this.returningFields) return affected;
      const keys = Object.keys(this.returningFields);
      if (keys.length === 0) return affected;
      const compiledProj = keys.map((key) => {
        const c = compileExpr(this.returningFields![key]);
        return { key, fn: c.fn, params: c.params };
      });
      return affected.map((row) =>
        projectRow(this.returningFields, meta.tableName, [{ [meta.tableName]: row }], compiledProj),
      );
    }

    then<TResult1 = any[], TResult2 = never>(
      onfulfilled?: ((value: any[]) => TResult1 | PromiseLike<TResult1>) | null,
      onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null,
    ): Promise<TResult1 | TResult2> {
      return Promise.resolve().then(() => this.execute()).then(onfulfilled, onrejected);
    }
  }

  class UpdateBuilder implements PromiseLike<any[]> {
    private patch: Row = {};
    private whereCond: SQL | undefined;
    private returningFields: Record<string, any> | undefined;

    constructor(private table: PgTable) {}

    set(patch: Row) {
      this.patch = patch;
      return this;
    }

    where(cond?: SQL | SQLWrapper | undefined) {
      this.whereCond = cond as SQL | undefined;
      return this;
    }

    returning(fields?: Record<string, any>) {
      this.returningFields = fields ?? {};
      return this;
    }

    private execute(): any[] {
      const meta = getMeta(this.table);
      const tableRows = getRows(meta.tableName);
      const compiledWhere = this.whereCond ? compileExpr(this.whereCond) : null;
      const updated: Row[] = [];

      for (const row of tableRows) {
        if (compiledWhere) {
          const match = compiledWhere.fn({
            rows: [{ [meta.tableName]: row }],
            params: compiledWhere.params,
          });
          if (!match) continue;
        }
        for (const [k, v] of Object.entries(this.patch)) {
          if (v !== undefined) row[k] = resolveFieldValue(v, meta.tableName, row);
        }
        updated.push({ ...row });
      }

      if (!this.returningFields) return updated;
      const keys = Object.keys(this.returningFields);
      if (keys.length === 0) return updated;
      const compiledProj = keys.map((key) => {
        const c = compileExpr(this.returningFields![key]);
        return { key, fn: c.fn, params: c.params };
      });
      return updated.map((row) =>
        projectRow(this.returningFields, meta.tableName, [{ [meta.tableName]: row }], compiledProj),
      );
    }

    then<TResult1 = any[], TResult2 = never>(
      onfulfilled?: ((value: any[]) => TResult1 | PromiseLike<TResult1>) | null,
      onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null,
    ): Promise<TResult1 | TResult2> {
      return Promise.resolve().then(() => this.execute()).then(onfulfilled, onrejected);
    }
  }

  class DeleteBuilder implements PromiseLike<any[]> {
    private whereCond: SQL | undefined;
    private returningFields: Record<string, any> | undefined;

    constructor(private table: PgTable) {}

    where(cond?: SQL | SQLWrapper | undefined) {
      this.whereCond = cond as SQL | undefined;
      return this;
    }

    returning(fields?: Record<string, any>) {
      this.returningFields = fields ?? {};
      return this;
    }

    private execute(): any[] {
      const meta = getMeta(this.table);
      const tableRows = getRows(meta.tableName);
      const compiledWhere = this.whereCond ? compileExpr(this.whereCond) : null;
      const kept: Row[] = [];
      const removed: Row[] = [];

      for (const row of tableRows) {
        const match = compiledWhere
          ? Boolean(compiledWhere.fn({ rows: [{ [meta.tableName]: row }], params: compiledWhere.params }))
          : true;
        if (match) removed.push({ ...row });
        else kept.push(row);
      }

      store.set(meta.tableName, kept);

      if (!this.returningFields) return removed;
      const keys = Object.keys(this.returningFields);
      if (keys.length === 0) return removed;
      const compiledProj = keys.map((key) => {
        const c = compileExpr(this.returningFields![key]);
        return { key, fn: c.fn, params: c.params };
      });
      return removed.map((row) =>
        projectRow(this.returningFields, meta.tableName, [{ [meta.tableName]: row }], compiledProj),
      );
    }

    then<TResult1 = any[], TResult2 = never>(
      onfulfilled?: ((value: any[]) => TResult1 | PromiseLike<TResult1>) | null,
      onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null,
    ): Promise<TResult1 | TResult2> {
      return Promise.resolve().then(() => this.execute()).then(onfulfilled, onrejected);
    }
  }

  interface MockDbInstance {
    select: (projection?: Record<string, any>) => SelectBuilder;
    insert: (table: PgTable) => InsertBuilder;
    update: (table: PgTable) => UpdateBuilder;
    delete: (table: PgTable) => DeleteBuilder;
    transaction: <T>(fn: (tx: MockDbInstance) => Promise<T>) => Promise<T>;
    execute: (_query: unknown) => Promise<{ rows: any[] }>;
  }

  const mockDb: MockDbInstance = {
    select: (projection?: Record<string, any>) => new SelectBuilder(projection),
    insert: (table: PgTable) => new InsertBuilder(table),
    update: (table: PgTable) => new UpdateBuilder(table),
    delete: (table: PgTable) => new DeleteBuilder(table),
    transaction: async <T>(fn: (tx: MockDbInstance) => Promise<T>): Promise<T> => fn(mockDb),
    execute: async (_query: unknown) => ({ rows: [] }),
  };

  return mockDb;
}
