import { describe, it, expect } from "vitest";
import {
  prepareSpeechText,
  formatPriceForSpeech,
  formatInrForSpeech,
} from "@/lib/tts/speech-text";

describe("prepareSpeechText - Markdown tables", () => {
  it("converts a simple table into a spoken summary", () => {
    const md = "| Dish | Price |\n|------|-------|\n| Dosa | ₹50   |\n| Idli | ₹30   |";
    const result = prepareSpeechText(md);
    expect(result).toContain("Table with 2 column(s)");
    expect(result).toContain("Dish");
    expect(result).toContain("Price");
    expect(result).toContain("Row 1:");
    expect(result).toContain("Dosa");
    expect(result).toContain("Row 2:");
    expect(result).toContain("Idli");
    // No Markdown pipes or separator syntax should remain
    expect(result).not.toContain("|");
    expect(result).not.toContain("---");
  });

  it("handles tables without separator row", () => {
    const md = "| Item | Cost |\n| Tea | ₹10 |\n| Coffee | ₹15 |";
    const result = prepareSpeechText(md);
    expect(result).toContain("Table with 2 column(s)");
    expect(result).toContain("Tea");
    expect(result).toContain("Coffee");
  });

  it("returns empty string for non-table input", () => {
    expect(prepareSpeechText("Hello world")).not.toContain("Table");
  });
});

describe("prepareSpeechText - Markdown formatting", () => {
  it("strips bold markers", () => {
    expect(prepareSpeechText("**bold text**")).toBe("bold text");
  });

  it("strips italic markers", () => {
    expect(prepareSpeechText("*italic text*")).toBe("italic text");
  });

  it("strips strikethrough markers", () => {
    expect(prepareSpeechText("~~strikethrough~~")).toBe("strikethrough");
  });

  it("strips inline code backticks", () => {
    expect(prepareSpeechText("`code`")).toBe("code");
  });

  it("strips heading markers", () => {
    expect(prepareSpeechText("# Heading 1")).toBe("Heading 1");
    expect(prepareSpeechText("## Heading 2")).toBe("Heading 2");
  });

  it("strips link URLs but keeps text", () => {
    expect(prepareSpeechText("[click here](https://example.com)")).toBe(
      "click here"
    );
  });

  it("strips blockquote markers", () => {
    expect(prepareSpeechText("> quoted text")).toBe("quoted text");
  });

  it("removes code blocks entirely", () => {
    const md = "Some text\n```\ncode block\n```\nMore text";
    const result = prepareSpeechText(md);
    expect(result).not.toContain("code block");
    expect(result).toContain("Some text");
    expect(result).toContain("More text");
  });

  it("removes list markers", () => {
    expect(prepareSpeechText("- item 1\n- item 2")).toContain("item 1");
    expect(prepareSpeechText("- item 1\n- item 2")).toContain("item 2");
    expect(prepareSpeechText("- item 1\n- item 2")).not.toContain("-");
  });

  it("removes numbered list markers", () => {
    const result = prepareSpeechText("1. first\n2. second");
    expect(result).toContain("first");
    expect(result).toContain("second");
    expect(result).not.toMatch(/^\d/);
  });
});

describe("prepareSpeechText - prices and units", () => {
  it("preserves prices in text", () => {
    const result = prepareSpeechText("The dosa costs ₹50 and idli costs ₹30.");
    expect(result).toContain("₹50");
    expect(result).toContain("₹30");
  });

  it("preserves percentages", () => {
    expect(prepareSpeechText("Discount: 50% off")).toContain("50%");
  });

  it("cleans up multiple spaces and newlines", () => {
    const result = prepareSpeechText("Hello   world\n\n\n\nNext paragraph");
    expect(result).not.toContain("   ");
    expect(result).not.toContain("\n\n\n");
  });
});

describe("formatPriceForSpeech", () => {
  it("formats whole rupees", () => {
    expect(formatPriceForSpeech(5000)).toBe("50 rupees");
  });

  it("formats fractional rupees", () => {
    expect(formatPriceForSpeech(5050)).toBe("50.50 rupees");
  });

  it("formats zero", () => {
    expect(formatPriceForSpeech(0)).toBe("0 rupees");
  });
});

describe("formatInrForSpeech", () => {
  it("converts amount to rupees for speech", () => {
    expect(formatInrForSpeech(250)).toBe("250 rupees");
    expect(formatInrForSpeech(250.5)).toBe("250.50 rupees");
  });
});

describe("prepareSpeechText - mixed content", () => {
  it("handles mixed markdown with table and text", () => {
    const md = "# Menu\n\n| Dish | Price |\n|------|-------|\n| Dosa | ₹50   |\n\nEnjoy your meal!";
    const result = prepareSpeechText(md);
    expect(result).toContain("Menu");
    expect(result).toContain("Table with");
    expect(result).toContain("Dosa");
    expect(result).toContain("Enjoy your meal");
    expect(result).not.toContain("#");
    expect(result).not.toContain("|");
    expect(result).not.toContain("---");
  });

  it("removes HTML tags", () => {
    expect(prepareSpeechText("<b>bold</b> and <i>italic</i>")).toBe(
      "bold and italic"
    );
  });
});
