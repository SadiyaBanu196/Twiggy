import type { CartView, DietType, UserProfile } from "@/types";

export interface ProfileSaveValues {
  name: string;
  city: string;
  address: string;
  diet: DietType;
  allergens: string[];
  budget: number;
}

export async function saveProfileAndRefreshCart(input: {
  values: ProfileSaveValues;
  setProfile: (profile: UserProfile | null) => void;
  refreshCart: () => Promise<CartView | null>;
  fetchImpl?: typeof fetch;
}): Promise<UserProfile> {
  const fetchImpl = input.fetchImpl ?? fetch;
  const res = await fetchImpl("/api/profile", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: input.values.name,
      city: input.values.city,
      address: input.values.address,
      diet: input.values.diet,
      allergens: input.values.allergens,
      default_budget_rupees: Number(input.values.budget) || 0,
    }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.message || "Update failed");
  const nextProfile = json.profile as UserProfile;
  input.setProfile(nextProfile);
  await input.refreshCart();
  return nextProfile;
}
