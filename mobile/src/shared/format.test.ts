import { describe, expect, it } from "vitest";
import { cleanAnswerText, extractSourceHosts } from "./format";

describe("cleanAnswerText", () => {
  it("strips browser-search citation markers", () => {
    const raw =
      "- I built checkout retries at scale【1†L13-L18】.\n- We cut failures 40% [2].\n- I like the team's work.";
    expect(cleanAnswerText(raw)).toBe(
      "- I built checkout retries at scale.\n- We cut failures 40%.\n- I like the team's work.",
    );
  });

  it("leaves plain bullets and ordinary brackets alone", () => {
    expect(cleanAnswerText("- I shipped the v2 API [beta].")).toBe("- I shipped the v2 API [beta].");
  });
});

describe("extractSourceHosts", () => {
  it("reads deduplicated hosts from browser-search output and caps the list", () => {
    const output = [
      "L0: ",
      "L1: URL: https://exa.ai/search?q=Stripe",
      "L3: \\\\* 【0†Everything we announced at Sessions 2026†stripe.com】",
      "L4: \\\\* 【1†Stripe newsroom†www.stripe.com】",
      "L5: \\\\* 【2†Stripe and Anthropic†anthropic.com】",
      "L6: \\\\* 【3†Payments protocol†payments.example.dev】",
      "L7: \\\\* 【4†Another result†techcrunch.com】",
      "L8: \\\\* 【5†One too many†news.ycombinator.com】",
    ].join("\n");
    expect(extractSourceHosts(output)).toEqual([
      "stripe.com",
      "anthropic.com",
      "payments.example.dev",
      "techcrunch.com",
    ]);
  });

  it("ignores text that is not a source marker", () => {
    expect(extractSourceHosts("No results were found.")).toEqual([]);
    expect(extractSourceHosts("【0†Title†not a host】")).toEqual([]);
  });
});
