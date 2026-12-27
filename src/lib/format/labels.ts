import type { DietType } from "@/types";

const DIET_LABELS: Record<DietType, string> = {
  veg: "Vegetarian",
  jain: "Jain",
  eggetarian: "Eggetarian",
  nonveg: "Non-vegetarian",
};

export function dietLabel(diet: DietType | string): string {
  return DIET_LABELS[diet as DietType] ?? diet;
}

const ALLERGEN_LABELS: Record<string, string> = {
  peanut: "Peanut",
  tree_nut: "Tree nuts",
  dairy: "Dairy",
  gluten: "Gluten",
  soy: "Soy",
  egg: "Egg",
  shellfish: "Shellfish",
};

export function allergenLabel(allergen: string): string {
  return ALLERGEN_LABELS[allergen] ?? allergen.replace(/_/g, " ");
}

const ROLE_LABELS: Record<string, string> = {
  ORGANIZER: "Organizer",
  MEMBER: "Member",
};

export function groupRoleLabel(role: string): string {
  return ROLE_LABELS[role] ?? role;
}