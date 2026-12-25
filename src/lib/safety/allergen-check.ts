import type { Dish } from "@/types";

const ALLERGEN_ALIASES: Record<string, string> = {
  peanut: "peanut",
  peanuts: "peanut",
  groundnut: "peanut",
  groundnuts: "peanut",
  tree_nut: "tree_nut",
  tree_nuts: "tree_nut",
  treenut: "tree_nut",
  treenuts: "tree_nut",
  "tree nut": "tree_nut",
  "tree nuts": "tree_nut",
  almond: "tree_nut",
  almonds: "tree_nut",
  cashew: "tree_nut",
  cashews: "tree_nut",
  walnut: "tree_nut",
  walnuts: "tree_nut",
  pistachio: "tree_nut",
  pistachios: "tree_nut",
  nuts: "tree_nut",
  dairy: "dairy",
  milk: "dairy",
  lactose: "dairy",
  cheese: "dairy",
  butter: "dairy",
  ghee: "dairy",
  cream: "dairy",
  gluten: "gluten",
  wheat: "gluten",
  barley: "gluten",
  rye: "gluten",
  soy: "soy",
  soya: "soy",
  soybean: "soy",
  soybeans: "soy",
  egg: "egg",
  eggs: "egg",
  shellfish: "shellfish",
  prawn: "shellfish",
  prawns: "shellfish",
  shrimp: "shellfish",
  crab: "shellfish",
  lobster: "shellfish",
  crustacean: "shellfish",
  crustaceans: "shellfish",
};

export function normalizeAllergen(raw: string): string {
  const cleaned = raw.trim().toLowerCase().replace(/[\s-]+/g, "_");
  if (ALLERGEN_ALIASES[cleaned]) return ALLERGEN_ALIASES[cleaned];
  const spaceCleaned = raw.trim().toLowerCase();
  if (ALLERGEN_ALIASES[spaceCleaned]) return ALLERGEN_ALIASES[spaceCleaned];
  // Fallback: strip trailing 's' if known singular
  if (cleaned.endsWith("s") && ALLERGEN_ALIASES[cleaned.slice(0, -1)]) {
    return ALLERGEN_ALIASES[cleaned.slice(0, -1)];
  }
  return cleaned;
}

export function normalizeAllergenList(list: string[] | null | undefined): string[] {
  if (!Array.isArray(list)) return [];
  const result = new Set<string>();
  for (const item of list) {
    if (typeof item === "string" && item.trim().length > 0) {
      const normalized = normalizeAllergen(item);
      // Special case: "nuts" covers both peanut and tree_nut conservatively
      if (item.trim().toLowerCase() === "nuts" || item.trim().toLowerCase() === "nut") {
        result.add("peanut");
        result.add("tree_nut");
      } else {
        result.add(normalized);
      }
    }
  }
  return [...result].sort();
}

export interface AllergenCheckResult {
  safe: boolean;
  reason?: string;
  matchedAllergens: string[];
}

/**
 * Deterministic allergen validation.
 * Missing/null allergen metadata is conservatively rejected whenever the user has allergen restrictions.
 */
export function checkDishAllergens(
  dish: Pick<Dish, "id" | "name" | "allergens" | "veg_type">,
  restrictedAllergens: string[]
): AllergenCheckResult {
  const userAllergens = normalizeAllergenList(restrictedAllergens);
  if (userAllergens.length === 0) {
    return { safe: true, matchedAllergens: [] };
  }

  // Conservative rule: missing allergen metadata cannot silently pass as safe
  if (!Array.isArray(dish.allergens)) {
    return {
      safe: false,
      reason: `Dish "${dish.name}" (${dish.id}) has unknown allergen metadata and cannot be verified safe.`,
      matchedAllergens: [],
    };
  }

  const dishAllergens = new Set(normalizeAllergenList(dish.allergens));
  // Implicit egg allergen if veg_type is 'egg'
  if (dish.veg_type === "egg") {
    dishAllergens.add("egg");
  }

  const matched = userAllergens.filter((a) => dishAllergens.has(a));
  if (matched.length > 0) {
    return {
      safe: false,
      reason: `Dish "${dish.name}" contains restricted allergen(s): ${matched.join(", ")}.`,
      matchedAllergens: matched,
    };
  }

  return { safe: true, matchedAllergens: [] };
}
