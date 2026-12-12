import { chmodSync, closeSync, openSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

export function openLocalSelectionStore() {
  const path = fileURLToPath(new URL('../.local-data/shared-selections.sqlite', import.meta.url));
  closeSync(openSync(path, 'a', 0o600));
  chmodSync(path, 0o600);
  const db = new DatabaseSync(path);
  db.exec(readFileSync(new URL('../workers/catalog-api/selection-migrations/0001_shared_selections.sql', import.meta.url), 'utf8'));

  // Apply 0002 migration safely without wiping existing local share records.
  const columns = db.prepare('PRAGMA table_info(shared_selections)').all();
  const hasExpiresAt = columns.some((col) => col.name === 'expires_at');
  const migration0002 = readFileSync(
    new URL('../workers/catalog-api/selection-migrations/0002_selection_expiry_and_rate_limits.sql', import.meta.url),
    'utf8',
  );
  if (!hasExpiresAt) {
    db.exec(migration0002);
  } else {
    const rest = migration0002.replace(/ALTER TABLE shared_selections ADD COLUMN expires_at INTEGER;/i, '');
    db.exec(rest);
  }

  return {
    prepare(sql) {
      const query = db.prepare(sql);
      return {
        bind(...args) {
          return {
            first: async () => query.get(...args) ?? null,
            all: async () => ({ results: query.all(...args) }),
            run: async () => {
              const info = query.run(...args);
              return { meta: { changes: Number(info?.changes ?? 0) } };
            },
          };
        },
      };
    },
  };
}
