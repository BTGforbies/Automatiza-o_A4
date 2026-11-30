import { DatabaseSync } from 'node:sqlite';
import { readFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname } from 'node:path';

const path = fileURLToPath(new URL('../.sites-runtime/history.sqlite', import.meta.url));
mkdirSync(dirname(path), { recursive: true });
const sqlite = new DatabaseSync(path);
sqlite.exec(readFileSync(new URL('../drizzle/0000_history.sql', import.meta.url), 'utf8')
  .replace('CREATE TABLE `reports`', 'CREATE TABLE IF NOT EXISTS `reports`')
  .replace('CREATE INDEX `reports_owner_updated_idx`', 'CREATE INDEX IF NOT EXISTS `reports_owner_updated_idx`')
  .replace('--> statement-breakpoint', ''));

export const localDb = {
  prepare(sql) {
    return { bind(...params) {
      const statement = sqlite.prepare(sql);
      return {
        all: async () => ({ results: statement.all(...params) }),
        first: async () => statement.get(...params),
        run: async () => ({ meta: { changes: Number(statement.run(...params).changes) } })
      };
    } };
  }
};
