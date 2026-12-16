import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { parseSnapshot } from "../src/data/loader.ts";

const good = {
  id: "one",
  title: "Example",
  category: "research",
  summary: "",
  source_id: "Example",
  original_url: "https://example.org",
};
const payload = {
  items: [good],
  generated_at: "2026-12-11",
  stats: { total_items: 1 },
};
test("invalid snapshots fail visibly, unusable rows and source URLs stay out of the UI", () => {
  for (const bad of [
    null,
    {},
    { ...payload, items: null },
    { ...payload, items: [null] },
  ])
    assert.throws(() => parseSnapshot(bad));
  const result = parseSnapshot({
    ...payload,
    items: [
      { ...good, related_sources: [{ url: "data:text/plain,invalid" }] },
      { ...good, category: "unknown" },
      { ...good, original_url: "file:///foo" },
    ],
  });
  assert.equal(result.items.length, 1);
  assert.deepEqual(result.items[0].related_sources, []);
  assert.deepEqual(result.module_digests, []);
});
function worker() {
  const handlers = {},
    storage = new Map();
  const origin = "https://example.org";
  let reply;
  const self = {
    location: { origin },
    addEventListener: (event, cb) => (handlers[event] = cb),
    clients: { claim() {} },
  };
  const caches = {
    keys: async () => ["ai-radar-v2", "other"],
    delete: (name) => storage.delete(name),
    open: async () => ({
      match: async (r) => storage.get(r.url)?.clone(),
      put: async (r, res) => storage.set(r.url, res),
    }),
  };
  vm.runInNewContext(
    readFileSync(new URL("../public/sw.js", import.meta.url), "utf8"),
    {
      self,
      caches,
      URL,
      fetch: async () => {
        if (!reply) throw Error("offline");
        return reply;
      },
    },
  );
  function request(path, response) {
    reply = response;
    let answered;
    handlers.fetch({
      request: new Request(new URL(path, origin)),
      respondWith: (promise) => (answered = promise),
    });
    return answered;
  }
  return { request, handlers, storage };
}
test("worker preserves good public data on outages, HTTP errors and SPA redirects", async () => {
  const { request } = worker();
  const path = "/data/radar.json";
  for (const response of [
    Response.json(payload),
    new Response("", { status: 503 }),
    new Response("<html>"),
    Response.json({}),
    null,
  ]) {
    const result = await request(path, response);
    assert.deepEqual(await result.json(), payload);
  }
  assert.equal(request("https://other.example.org/data/radar.json"), undefined);
  assert.equal(request("/api/private"), undefined);
});
test("worker only retires its own cache", async () => {
  const { storage, handlers } = worker();
  storage.set("other", 1);
  storage.set("ai-radar-v2", 1);
  let done;
  handlers.activate({ waitUntil: (p) => (done = p) });
  await done;
  assert.deepEqual([...storage.keys()], ["other"]);
});
