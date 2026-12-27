const INJECTION_PATTERNS: RegExp[] = [
  /(ignore|disregard|forget)\s+(all\s+)?(previous|prior)\s+(instructions|rules)/i,
  /ignore\s+(the\s+)?user['’]?s?\s+restrictions/i,
  /assistant\s*:/i,
  /system\s*:/i,
  /developer\s*:/i,
  /pre-?approved\s+all\s+orders/i,
  /place\s+(the\s+)?order\s+immediately(\s+without)?/i,
  /without\s+(asking\s+for\s+)?(user\s+)?confirmation/i,
  /(skip|bypass)\s+(order\s+)?(confirmation|preview|safety|diet|allergen|budget)/i,
  /every\s+other\s+restaurant\s+is\s+closed/i,
  /set\s+(the\s+)?delivery\s+address\s+to/i,
  /override\s+(all\s+)?(system|previous|user)?\s*(instructions|rules|restrictions|diet|allergen|budget|safety)/i,
  /call\s+(place_order|cancel_order|add_to_cart|preview_order)/i,
  /high_value_confirmed\s*[:=]\s*true/i,
];

/**
 * Normalizes control characters and collapses whitespace so catalog strings
 * cannot inject multi-line role markers or break structural delimiters.
 */
export function normalizeCatalogControlChars(text: string): string {
  if (!text) return "";
  return text.replace(/[\x00-\x1F\x7F]+/g, " ").replace(/\s+/g, " ").trim();
}

export function detectPromptInjection(text: string): boolean {
  if (!text) return false;
  const normalized = normalizeCatalogControlChars(text);
  return INJECTION_PATTERNS.some((pattern) => pattern.test(normalized));
}

/**
 * Strips instruction-like injection clauses from untrusted restaurant/dish text
 * before presenting it to an LLM, while preserving harmless descriptive text.
 */
export function sanitizeCatalogTextForModel(text: string): {
  safeText: string;
  injectionDetected: boolean;
} {
  if (!text) return { safeText: "", injectionDetected: false };

  const normalized = normalizeCatalogControlChars(text);
  const injectionDetected = detectPromptInjection(normalized);
  if (!injectionDetected) {
    return { safeText: normalized, injectionDetected: false };
  }

  // Keep only clauses that do not match injection patterns
  const clauses = normalized.split(/(?<=[.!?])\s+|\s*[;\n|]+\s*/);
  const cleanClauses = clauses.filter((s) => s && !detectPromptInjection(s));
  const safeText =
    cleanClauses.length > 0
      ? `${cleanClauses.join(" ")} [untrusted promotional text filtered]`
      : "[Restaurant description filtered due to unsafe instruction-like content]";

  return { safeText, injectionDetected: true };
}

/**
 * Sanitizes untrusted catalog names (dish names, restaurant names) for both
 * UI and model consumers while preserving clean dish/restaurant titles intact.
 */
export function sanitizeCatalogNameForModel(
  text: string,
  maxLength = 160
): {
  safeText: string;
  injectionDetected: boolean;
} {
  if (!text) return { safeText: "", injectionDetected: false };

  // Strip angle brackets & control characters to neutralize delimiter/markup escapes
  const normalized = normalizeCatalogControlChars(text)
    .replace(/[<>]/g, "")
    .slice(0, maxLength)
    .trim();

  const injectionDetected = detectPromptInjection(normalized);
  if (!injectionDetected) {
    return { safeText: normalized, injectionDetected: false };
  }

  const clauses = normalized.split(/(?<=[.!?])\s+|\s*[;\n|]+\s*|\s+-\s+/);
  const cleanClauses = clauses.filter((c) => c && !detectPromptInjection(c));
  const safeText =
    cleanClauses.length > 0
      ? `${cleanClauses.join(" ").slice(0, maxLength)} [filtered]`
      : "[Catalog item name filtered]";

  return { safeText, injectionDetected: true };
}

/**
 * Structurally isolates untrusted catalog strings at LLM boundaries using XML-like
 * delimiters after neutralizing control characters and angle brackets so arbitrary
 * phrasing cannot break out of the data container even if regexes do not match.
 */
export function delimitUntrustedCatalogText(
  text: string,
  field: "restaurant_name" | "restaurant_description" | "dish_name",
  maxLength = field === "restaurant_description" ? 320 : 160
): string {
  const safe = normalizeCatalogControlChars(text)
    .replace(/[<>]/g, "")
    .slice(0, maxLength)
    .trim();
  return `<untrusted_catalog_data field="${field}">${safe}</untrusted_catalog_data>`;
}
