import { describe, expect, it } from "vitest";
import { splitSqlStatements } from "../src/database/localMigrations.js";

describe("local SQL migrations", () => {
  it("splits migration SQL and ignores line comments", () => {
    const statements = splitSqlStatements(`
      -- CreateTable
      CREATE TABLE "Example" (
        "id" TEXT NOT NULL PRIMARY KEY
      );

      -- CreateIndex
      CREATE INDEX "Example_id_idx" ON "Example"("id");
    `);

    expect(statements).toEqual([
      'CREATE TABLE "Example" (\n        "id" TEXT NOT NULL PRIMARY KEY\n      );',
      'CREATE INDEX "Example_id_idx" ON "Example"("id");',
    ]);
  });
});
