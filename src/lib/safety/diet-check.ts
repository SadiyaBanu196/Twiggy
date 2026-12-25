import type { DietType, Dish } from "@/types";

const DIET_STRICTNESS: Record<DietType, number> = {
  nonveg: 1,
  eggetarian: 2,
  veg: 3,
  jain: 4,
};

export function normalizeDiet(raw: string | undefined | null): DietType | null {
  if (!raw) return null;
  const val = raw.trim().toLowerCase();
  if (val === "veg" || val === "vegetarian") return "veg";
  if (val === "nonveg" || val === "non-veg" || val === "non_veg" || val === "non-vegetarian") {
    return "nonveg";
  }
  if (val === "jain") return "jain";
  if (val === "eggetarian" || val === "egg") return "eggetarian";
  return null;
}

/**
 * Always applies the stricter dietary constraint between the user's profile and an explicit request filter.
 */
export function getEffectiveDiet(
  profileDiet: DietType,
  requestedDiet?: DietType | null
): DietType {
  if (!requestedDiet) return profileDiet;
  return DIET_STRICTNESS[requestedDiet] > DIET_STRICTNESS[profileDiet]
    ? requestedDiet
    : profileDiet;
}

export interface DietCheckResult {
  safe: boolean;
  reason?: string;
}

/**
 * Deterministic dietary restriction check.
 * Missing or unknown dietary metadata is conservatively rejected.
 */
export function checkDishDiet(
  dish: Pick<Dish, "id" | "name" | "veg_type" | "jain_friendly">,
  effectiveDiet: DietType
): DietCheckResult {
  if (!dish.veg_type || !["veg", "egg", "nonveg"].includes(dish.veg_type)) {
    return {
      safe: false,
      reason: `Dish "${dish.name}" (${dish.id}) has missing dietary classification and cannot be verified safe.`,
    };
  }

  if (effectiveDiet === "jain") {
    if (typeof dish.jain_friendly !== "boolean") {
      return {
        safe: false,
        reason: `Dish "${dish.name}" (${dish.id}) has unknown Jain-friendly metadata.`,
      };
    }
    if (dish.veg_type !== "veg" || !dish.jain_friendly) {
      return {
        safe: false,
        reason: `Dish "${dish.name}" is not Jain-friendly (veg_type=${dish.veg_type}, jain_friendly=${dish.jain_friendly}).`,
      };
    }
    return { safe: true };
  }

  if (effectiveDiet === "veg") {
    if (dish.veg_type !== "veg") {
      return {
        safe: false,
        reason: `Dish "${dish.name}" is ${dish.veg_type}, which violates vegetarian diet.`,
      };
    }
    return { safe: true };
  }

  if (effectiveDiet === "eggetarian") {
    if (dish.veg_type !== "veg" && dish.veg_type !== "egg") {
      return {
        safe: false,
        reason: `Dish "${dish.name}" is non-vegetarian, which violates eggetarian diet.`,
      };
    }
    return { safe: true };
  }

  // nonveg allows veg, egg, and nonveg
  return { safe: true };
}
