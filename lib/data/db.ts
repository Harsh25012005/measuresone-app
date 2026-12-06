import * as SQLite from 'expo-sqlite';

/**
 * Local mirror of the Supabase tables an offline session needs to read/write.
 * Column sets intentionally match the server schema (see database.types.ts)
 * so rows can be copied in either direction without a translation layer.
 */
const SCHEMA_SQL = `
create table if not exists customers (
  id text primary key,
  shop_id text not null,
  name text not null,
  phone text,
  address text,
  book_number text,
  created_at text not null,
  updated_at text not null
);

create table if not exists orders (
  id text primary key,
  shop_id text not null,
  order_number text not null,
  customer_id text not null,
  cloth_type text,
  cloth_count integer,
  design_photo_url text,
  design_photo_urls text not null default '[]',
  measurement_id text,
  order_date text not null,
  delivery_date text,
  trial_date text,
  status text not null,
  priority text not null,
  is_rush integer not null default 0,
  rush_fee real,
  assigned_staff_id text,
  bill_book_number text,
  total_amount real,
  paid_amount real not null default 0,
  payment_mode text,
  created_at text not null,
  updated_at text not null
);

create table if not exists order_items (
  id text primary key,
  shop_id text not null,
  order_id text not null,
  garment_type text not null,
  cloth_count integer not null default 1,
  unit_price real not null default 0,
  notes text,
  measurement_id text,
  created_at text not null
);

create table if not exists staff (
  id text primary key,
  shop_id text not null,
  name text not null,
  phone text,
  role text,
  wage_type text not null,
  wage_amount real not null default 0,
  wage_amount_pant real,
  wage_amount_shirt real,
  wage_amount_pair real,
  is_active integer not null default 1,
  created_at text not null,
  updated_at text not null
);

create table if not exists bills (
  id text primary key,
  shop_id text not null,
  order_id text,
  customer_id text not null,
  fabric_cost real not null default 0,
  stitching_charge real not null default 0,
  discount real not null default 0,
  tax real not null default 0,
  total_amount real,
  payment_status text not null,
  created_at text not null,
  updated_at text not null
);

create table if not exists payments (
  id text primary key,
  shop_id text not null,
  bill_id text not null,
  customer_id text not null,
  amount_paid real not null,
  payment_mode text,
  payment_date text not null
);

create table if not exists universal_measurement_templates (
  id text primary key,
  shop_id text not null,
  template_name text not null,
  sort_order integer not null default 0,
  created_at text not null,
  updated_at text not null
);

create table if not exists universal_measurement_fields (
  id text primary key,
  template_id text not null,
  field_name text not null,
  sort_order integer not null default 0,
  created_at text not null
);

create table if not exists customer_measurements (
  id text primary key,
  customer_id text not null unique,
  template_id text,
  measurements text not null default '{}',
  created_at text not null,
  updated_at text not null
);

create table if not exists staff_work_entries (
  id text primary key,
  shop_id text not null,
  staff_id text not null,
  work_date text not null,
  work_type text not null,
  quantity integer not null default 1,
  rate_applied real not null default 0,
  created_at text not null
);

-- Local-only bookkeeping (never synced to Supabase directly).
create table if not exists pending_ops (
  op_id text primary key,
  entity text not null,
  row_id text not null,
  op_type text not null check (op_type in ('insert', 'update', 'delete')),
  payload text not null,
  created_at text not null
);

create table if not exists sync_meta (
  entity text primary key,
  last_synced_at text
);
`;

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;

/**
 * Column additions to already-installed local databases. `CREATE TABLE IF NOT
 * EXISTS` above only ever runs once per device, so a new column needs an
 * explicit ALTER TABLE here — each wrapped so "duplicate column" on devices
 * that already have it (or a fresh install where the CREATE already included
 * it) doesn't block startup.
 */
async function runColumnMigrations(db: SQLite.SQLiteDatabase): Promise<void> {
  const migrations = [
    'alter table customers add column book_number text',
    // Indexes: every screen filters by shop_id and joins on these ids; without them each
    // list load scans whole tables, which gets slow as an order book grows.
    'create index if not exists idx_orders_shop_created on orders (shop_id, created_at)',
    'create index if not exists idx_orders_customer on orders (customer_id)',
    'create index if not exists idx_order_items_order on order_items (order_id)',
    'create index if not exists idx_customers_shop on customers (shop_id)',
    'create index if not exists idx_staff_shop on staff (shop_id)',
    'create index if not exists idx_bills_shop on bills (shop_id)',
    'create index if not exists idx_bills_order on bills (order_id)',
    'create index if not exists idx_bills_customer on bills (customer_id)',
    'create index if not exists idx_payments_bill on payments (bill_id)',
    'create index if not exists idx_payments_shop on payments (shop_id)',
    'create index if not exists idx_cust_meas_customer on customer_measurements (customer_id)',
    'create index if not exists idx_ufields_template on universal_measurement_fields (template_id)',
    'create index if not exists idx_work_staff on staff_work_entries (staff_id)',
    'create index if not exists idx_work_shop on staff_work_entries (shop_id)',
  ];
  for (const sql of migrations) {
    try {
      await db.execAsync(sql);
    } catch {
      // Column already exists — nothing to do.
    }
  }
}

async function ensureSchema(db: SQLite.SQLiteDatabase): Promise<void> {
  await db.execAsync(SCHEMA_SQL);
  await runColumnMigrations(db);
}

const HEALED_METHODS = new Set(['getAllAsync', 'getFirstAsync', 'runAsync', 'execAsync']);

/**
 * On web the database file can be reset underneath a running page (a second tab
 * or a reload racing the first open), which surfaces as "no such table: orders"
 * on every screen. When that happens, recreate the schema once and retry the
 * statement instead of failing — the sync engine then refills the empty tables.
 */
function selfHealing(db: SQLite.SQLiteDatabase): SQLite.SQLiteDatabase {
  let healing: Promise<void> | null = null;
  const heal = () => {
    healing ??= ensureSchema(db).finally(() => {
      healing = null;
    });
    return healing;
  };
  return new Proxy(db, {
    get(target, prop, receiver) {
      const value = Reflect.get(target, prop, receiver);
      if (typeof value !== 'function') return value;
      if (typeof prop === 'string' && HEALED_METHODS.has(prop)) {
        return async (...args: unknown[]) => {
          try {
            return await (value as (...a: unknown[]) => Promise<unknown>).apply(target, args);
          } catch (err) {
            if (!/no such table/i.test(err instanceof Error ? err.message : String(err))) throw err;
            await heal();
            return (value as (...a: unknown[]) => Promise<unknown>).apply(target, args);
          }
        };
      }
      return value.bind(target);
    },
  });
}

export function getDb(): Promise<SQLite.SQLiteDatabase> {
  if (!dbPromise) {
    dbPromise = (async () => {
      const db = await SQLite.openDatabaseAsync('measuresone_offline.db');
      await db.execAsync('PRAGMA journal_mode = WAL;');
      await ensureSchema(db);
      return selfHealing(db);
    })().catch((err) => {
      // don't cache a failed open — the next call should try again
      dbPromise = null;
      throw err;
    });
  }
  return dbPromise;
}

/**
 * expo-sqlite's BEGIN/COMMIT-based transactions aren't safe to overlap on a
 * single connection — SQLite has no nested transactions, so a second
 * `withTransactionAsync` starting while the first is still mid-flight fails
 * with "cannot rollback - no transaction is active". Local writes
 * (repository.ts) and the sync engine (sync.ts) both open transactions and
 * can genuinely race (a write's fire-and-forget sync kicks off while the
 * write's own transaction is still closing), so every transactional call
 * funnels through this queue to force them to run one at a time.
 */
let dbQueue: Promise<unknown> = Promise.resolve();

export function runExclusive<T>(fn: () => Promise<T>): Promise<T> {
  const result = dbQueue.then(fn, fn);
  dbQueue = result.then(
    () => undefined,
    () => undefined
  );
  return result;
}

export const SYNCED_ENTITIES = [
  'customers',
  'orders',
  'order_items',
  'staff',
  'bills',
  'payments',
  'universal_measurement_templates',
  'universal_measurement_fields',
  'customer_measurements',
  'staff_work_entries',
] as const;

export type SyncedEntity = (typeof SYNCED_ENTITIES)[number];
