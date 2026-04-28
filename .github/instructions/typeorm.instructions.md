---
applyTo: "**/*.ts"
---

# TypeORM Rules

## ❌ Never use `synchronize: true`

**`synchronize: true` is forbidden in this project** — in any environment (dev, debug, or production).

- It silently mutates the database schema, which can cause **irreversible data loss** in production.
- It hides schema drift and makes deployments unpredictable.
- It is already set to `false` in `AppModule` — do not change it.

```ts
// ✅ Correct — always keep synchronize: false
synchronize: false,
migrationsRun: true,
```

## ✅ Always use migrations for schema changes

Every change to a TypeORM entity that affects the database schema **must be accompanied by a new migration file**.

### When to create a migration

- Adding, renaming, or removing a column
- Adding or removing an entity (`@Entity`)
- Changing column type, nullability, uniqueness, or default value
- Adding or removing an index or constraint
- Adding or changing an enum type

### How to create a migration

1. Make your entity changes in `src/**/*.entity.ts`.
2. Generate a migration via the CLI:
   ```bash
   npm run migration:generate -- src/database/migrations/<MigrationName>
   ```
3. Review the generated SQL in the new file under `src/database/migrations/`.
4. **Never edit entity files and skip the migration** — the two must stay in sync.

### Migration file conventions

- Files live in `src/database/migrations/`.
- File name format: `<timestamp>-<PascalCaseName>.ts` (e.g., `1714284000000-InitialSchema.ts`).
- Each migration class must implement both `up()` and `down()`.
- Import and register new migrations in `AppModule`:
  ```ts
  migrations: [InitialSchema1714284000000, YourNewMigration],
  migrationsRun: true,
  ```

### CLI scripts (available in `package.json`)

| Script | Purpose |
|---|---|
| `npm run migration:generate -- src/database/migrations/<Name>` | Auto-generate migration from entity diff |
| `npm run migration:run` | Run all pending migrations manually |
| `npm run migration:revert` | Revert the last applied migration |

### Data source for the CLI

The TypeORM CLI uses `src/database/data-source.ts` as the connection config.
Ensure your `.env` is populated before running any CLI command.
