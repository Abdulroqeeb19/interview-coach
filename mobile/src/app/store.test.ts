import { describe, expect, it } from "vitest";
import type { KeyValueStore } from "../native/SecureStore";
import { createAppStore, sanitizeSettings } from "./store";

function memoryStore(): KeyValueStore & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    async getItem(key) {
      return data.get(key) ?? null;
    },
    async setItem(key, value) {
      data.set(key, value);
    },
    async removeItem(key) {
      data.delete(key);
    },
  };
}

describe("app store", () => {
  it("starts the trial on first launch and keeps the same start", async () => {
    const kv = memoryStore();
    let now = 1_000_000;
    const store = createAppStore(kv, () => now);
    const first = await store.load();
    expect(first.trialStartedAt).toBe(1_000_000);

    now = 2_000_000;
    const second = createAppStore(kv, () => now);
    expect((await second.load()).trialStartedAt).toBe(1_000_000);
  });

  it("cleans keys, caps CV and sanitizes custom questions", async () => {
    const kv = memoryStore();
    const store = createAppStore(kv);
    await store.load();
    const next = await store.update({
      deepgramKey: "  dg key  ",
      groqKey: "gsk one",
      cv: "x".repeat(10_000),
      customQuestions: ["Tell me about yourself.", "Describe a hard bug.", "Describe a hard bug."],
    });
    expect(next.deepgramKey).toBe("dgkey");
    expect(next.groqKey).toBe("gskone");
    expect(next.cv.length).toBeLessThanOrEqual(6_000);
    expect(next.customQuestions).toEqual(["Describe a hard bug."]);
  });

  it("keeps practice history newest first and deletes by id", async () => {
    const kv = memoryStore();
    const store = createAppStore(kv);
    await store.load();
    const feedback = {
      scores: { clarity: 4, structure: 4, evidence: 3, brevity: 5 },
      improvement: "Add a number.",
      followUp: "What was the result?",
    };
    const first = { id: "a", question: "Q1", answer: "A1", feedback, durationMs: 1000, createdAt: 1 };
    const second = { id: "b", question: "Q2", answer: "A2", feedback, durationMs: 2000, createdAt: 2 };
    await store.saveSession(first);
    const list = await store.saveSession(second);
    expect(list.map((item) => item.id)).toEqual(["b", "a"]);
    expect((await store.deleteSession("b")).map((item) => item.id)).toEqual(["a"]);
    expect(await store.clearHistory()).toEqual([]);
  });

  it("falls back to defaults for bad stored data", () => {
    expect(sanitizeSettings(null).deepgramKey).toBe("");
    expect(sanitizeSettings({ webResearch: false, customQuestions: "bad" }).customQuestions).toEqual([]);
    expect(sanitizeSettings({ trialStartedAt: -5 }).trialStartedAt).toBe(0);
  });
});
