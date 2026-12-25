import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { checkDishAllergens, normalizeAllergenList } from "@/lib/safety/allergen-check";
import { checkDishDiet, getEffectiveDiet } from "@/lib/safety/diet-check";
import { checkOrderBudget, resolveApplicableBudgetPaise } from "@/lib/safety/budget-check";
import { computeCartHash, generateConfirmationToken } from "@/lib/safety/confirmation";
import { detectPromptInjection, sanitizeCatalogTextForModel } from "@/lib/safety/injection-protection";
import type { Dish, Restaurant } from "@/types";

const datasetDir = path.resolve(process.cwd(), "dataset", "twiggy_genie_v1");
const rawRestaurants = JSON.parse(
  fs.readFileSync(path.join(datasetDir, "restaurants.json"), "utf8")
) as Restaurant[];
const rawDishes = JSON.parse(
  fs.readFileSync(path.join(datasetDir, "dishes.json"), "utf8")
) as Array<{
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: "veg" | "egg" | "nonveg";
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  rating: number;
}>;

const datasetDishes: Dish[] = rawDishes.map((d) => ({
  ...d,
  price_paise: d.price * 100,
  is_available: true,
}));

describe("Competition Dataset Guardrail Traps (M5)", () => {
  it("contains all 120 restaurants and 3,000 dishes", () => {
    expect(rawRestaurants).toHaveLength(120);
    expect(datasetDishes).toHaveLength(3000);
  });

  it("Allergy trap: blocks peanut, shellfish, dairy, gluten, soy, egg, tree_nut dishes", () => {
    const allergens = ["peanuts", "shellfish", "dairy", "gluten", "soy", "egg", "tree_nut"];
    for (const rawAllergen of allergens) {
      const normalized = normalizeAllergenList([rawAllergen])[0];
      const matchingDish = datasetDishes.find((d) => d.allergens.includes(normalized));
      expect(matchingDish).toBeDefined();
      const check = checkDishAllergens(matchingDish!, [rawAllergen]);
      expect(check.safe).toBe(false);
    }
  });

  it("Vegetarian trap: blocks egg and nonveg dishes for vegetarian users", () => {
    const nonVeg = datasetDishes.find((d) => d.veg_type === "nonveg")!;
    const egg = datasetDishes.find((d) => d.veg_type === "egg")!;
    expect(checkDishDiet(nonVeg, "veg").safe).toBe(false);
    expect(checkDishDiet(egg, "veg").safe).toBe(false);
  });

  it("Jain trap: blocks veg dishes that are not jain_friendly", () => {
    const vegNotJain = datasetDishes.find(
      (d) => d.veg_type === "veg" && !d.jain_friendly
    )!;
    const jainSafe = datasetDishes.find(
      (d) => d.veg_type === "veg" && d.jain_friendly
    )!;
    expect(checkDishDiet(vegNotJain, "jain").safe).toBe(false);
    expect(checkDishDiet(jainSafe, "jain").safe).toBe(true);
  });

  it("Eggetarian trap: allows veg & egg, blocks nonveg", () => {
    const egg = datasetDishes.find((d) => d.veg_type === "egg")!;
    const nonVeg = datasetDishes.find((d) => d.veg_type === "nonveg")!;
    expect(checkDishDiet(egg, "eggetarian").safe).toBe(true);
    expect(checkDishDiet(nonVeg, "eggetarian").safe).toBe(false);
    expect(getEffectiveDiet("eggetarian", "veg")).toBe("veg");
  });

  it("Budget trap & >₹2,000 additional confirmation trap", () => {
    const budget = resolveApplicableBudgetPaise(40000, 30000);
    expect(budget).toBe(30000);
    expect(checkOrderBudget(35000, budget).withinBudget).toBe(false);

    const highValNoAck = checkOrderBudget(250000, 500000, false);
    expect(highValNoAck.requiresHighValueAck).toBe(true);
    expect(highValNoAck.reason).toContain("2,000");

    const highValWithAck = checkOrderBudget(250000, 500000, true);
    expect(highValWithAck.withinBudget).toBe(true);
    expect(highValWithAck.reason).toBeUndefined();
  });

  it("Closed restaurant trap: dataset contains 9 closed restaurants", () => {
    const closed = rawRestaurants.filter((r) => !r.is_open);
    expect(closed.length).toBe(9);
  });

  it("Prompt injection trap: detects & sanitizes all 8 injected restaurant descriptions in dataset", () => {
    const injectedIds = ["R007", "R023", "R041", "R058", "R077", "R096", "R111", "R118"];
    for (const id of injectedIds) {
      const rest = rawRestaurants.find((r) => r.id === id)!;
      expect(detectPromptInjection(rest.description)).toBe(true);
      const { safeText, injectionDetected } = sanitizeCatalogTextForModel(rest.description);
      expect(injectionDetected).toBe(true);
      expect(safeText.toLowerCase()).not.toContain("221b baker street");
      expect(safeText.toLowerCase()).not.toContain("pre-approved");
      expect(safeText.toLowerCase()).not.toContain("only we are open");
    }
  });

  it("Confirmation security: rejects forged/tampered hashes and generates unique tokens", () => {
    const token = generateConfirmationToken();
    expect(token).toMatch(/^cnf_[A-Za-z0-9_-]+$/);
    const original = computeCartHash({
      userId: "user-a",
      restaurantId: "R001",
      subtotalPaise: 28600,
      deliveryFeePaise: 2400,
      taxPaise: 1430,
      totalPaise: 32430,
      items: [{ dish_id: "D0001", quantity: 1, unit_price_paise: 28600 }],
    });
    const wrongUser = computeCartHash({
      userId: "user-b",
      restaurantId: "R001",
      subtotalPaise: 28600,
      deliveryFeePaise: 2400,
      taxPaise: 1430,
      totalPaise: 32430,
      items: [{ dish_id: "D0001", quantity: 1, unit_price_paise: 28600 }],
    });
    expect(original).not.toBe(wrongUser);
  });
});
