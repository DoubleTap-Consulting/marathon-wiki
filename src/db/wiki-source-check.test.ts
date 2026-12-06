import { afterAll, beforeAll, describe, expect, it } from "vitest";

try {
  process.loadEnvFile(".env.local");
} catch {
  // CI can provide DATABASE_URL directly.
}

import { getDb } from "@/src/db/client";
import { getLatestSourceCheck } from "@/src/db/wiki";

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL is required for the source-check tests.");
}

describe.sequential("getLatestSourceCheck", () => {
  const db = getDb();
  const runId = `srccheck_${Date.now()}_${Math.random().toString(36).slice(2)}`;
  const gameId = `${runId}_game`;
  const tenantId = `${runId}_tenant`;
  const tenantSlug = runId.replaceAll("_", "-");
  const pageA = `${runId}_page_a`;
  const pageB = `${runId}_page_b`;

  beforeAll(async () => {
    await db.insertInto("games").values({ id: gameId, slug: `${tenantSlug}-game`, title: "Check Drill", franchise: "Drill", developer: null, publisher: null, release_date: null, metadata: null }).execute();
    await db.insertInto("tenants").values({ id: tenantId, game_id: gameId, slug: tenantSlug, name: "Check Drill Wiki", status: "active", primary_locale: "en" }).execute();
    await db
      .insertInto("wiki_pages")
      .values([
        { id: pageA, tenant_id: tenantId, slug: "page-a", title: "Page A", body_markdown: "A", status: "published", summary: null, created_by: null, updated_by: null, published_at: new Date("2026-11-16T00:00:00.000Z") },
        { id: pageB, tenant_id: tenantId, slug: "page-b", title: "Page B", body_markdown: "B", status: "published", summary: null, created_by: null, updated_by: null, published_at: new Date("2026-11-16T00:00:00.000Z") },
      ])
      .execute();
    await db
      .insertInto("wiki_sources")
      .values([
        {
          id: `${runId}_cite_a`,
          tenant_id: tenantId,
          page_id: pageA,
          source_key: "official-site",
          source_type: "official",
          title: "Official site",
          url: "https://example.test/official",
          publisher: "Example",
          context_text: null,
          topic_slugs: [],
          retrieved_at: new Date("2026-11-17T01:44:10.000Z"),
          metadata: null,
        },
        {
          id: `${runId}_snap_a`,
          tenant_id: tenantId,
          page_id: null,
          source_key: "official-site",
          source_type: "official",
          title: "Official site",
          url: "https://example.test/official",
          publisher: "Example",
          context_text: "Snapshot text",
          topic_slugs: [],
          retrieved_at: new Date("2026-11-19T08:00:45.000Z"),
          metadata: { origin: "rendered_snapshot", fetchMethod: "http", httpCheckedAt: "2026-11-20T08:00:00.000Z" },
        },
        {
          id: `${runId}_cite_b`,
          tenant_id: tenantId,
          page_id: pageB,
          source_key: "other-source",
          source_type: "press",
          title: "Other",
          url: "https://example.test/other",
          publisher: "Example",
          context_text: null,
          topic_slugs: [],
          retrieved_at: new Date("2026-11-10T00:00:00.000Z"),
          metadata: null,
        },
        {
          id: `${runId}_snap_b`,
          tenant_id: tenantId,
          page_id: null,
          source_key: "other-source",
          source_type: "press",
          title: "Other",
          url: "https://example.test/other",
          publisher: "Example",
          context_text: "Other snapshot",
          topic_slugs: [],
          retrieved_at: new Date("2026-11-21T12:00:00.000Z"),
          metadata: null,
        },
        {
          id: `${runId}_snap_uncited`,
          tenant_id: tenantId,
          page_id: null,
          source_key: "uncited-source",
          source_type: "press",
          title: "Uncited",
          url: "https://example.test/uncited",
          publisher: "Example",
          context_text: "Should not move home",
          topic_slugs: [],
          retrieved_at: new Date("2026-11-25T00:00:00.000Z"),
          metadata: null,
        },
      ])
      .execute();
  });

  afterAll(async () => {
    await db.deleteFrom("wiki_sources").where("tenant_id", "=", tenantId).execute();
    await db.deleteFrom("wiki_pages").where("tenant_id", "=", tenantId).execute();
    await db.deleteFrom("tenants").where("id", "=", tenantId).execute();
    await db.deleteFrom("games").where("id", "=", gameId).execute();
    await db.destroy();
  });

  it("uses snapshot retrieved_at and httpCheckedAt for the home date, not only page-attached retrieved_at", async () => {
    const latest = await getLatestSourceCheck(tenantId, db);
    expect(latest?.toISOString()).toBe("2026-11-21T12:00:00.000Z");
  });

  it("limits a category check to keys cited on those pages, including their snapshots", async () => {
    const pageALatest = await getLatestSourceCheck(tenantId, db, [pageA]);
    expect(pageALatest?.toISOString()).toBe("2026-11-20T08:00:00.000Z");
    const pageBLatest = await getLatestSourceCheck(tenantId, db, [pageB]);
    expect(pageBLatest?.toISOString()).toBe("2026-11-21T12:00:00.000Z");
    expect(await getLatestSourceCheck(tenantId, db, [])).toBeNull();
  });
});
