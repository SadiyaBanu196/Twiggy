import "dotenv/config";
import dotenv from "dotenv";
import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import { normalizeAllergenList } from "../src/lib/safety/allergen-check";

// Load .env.local if present
const envLocalPath = path.resolve(process.cwd(), ".env.local");
if (fs.existsSync(envLocalPath)) {
  dotenv.config({ path: envLocalPath, override: true });
}

interface RawRestaurant {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
}

interface RawDish {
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
}

async function main() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !serviceKey) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in environment."
    );
  }

  const supabase = createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const datasetDir = path.resolve(process.cwd(), "dataset", "twiggy_genie_v1");
  const restaurantsRaw = JSON.parse(
    fs.readFileSync(path.join(datasetDir, "restaurants.json"), "utf8")
  ) as RawRestaurant[];
  const dishesRaw = JSON.parse(
    fs.readFileSync(path.join(datasetDir, "dishes.json"), "utf8")
  ) as RawDish[];

  console.log(
    `Loaded ${restaurantsRaw.length} restaurants and ${dishesRaw.length} dishes from dataset.`
  );

  const restaurantRows = restaurantsRaw.map((r) => ({
    id: r.id,
    name: r.name,
    city: r.city,
    cuisine: r.cuisine,
    description: r.description,
    lat: r.lat,
    lng: r.lng,
    rating: r.rating,
    open_hours: r.open_hours,
    is_open: r.is_open,
    price_band: r.price_band,
  }));

  const { error: restError } = await supabase
    .from("restaurants")
    .upsert(restaurantRows, { onConflict: "id" });

  if (restError) {
    throw new Error(`Failed seeding restaurants: ${restError.message}`);
  }
  console.log(`Upserted ${restaurantRows.length} restaurants.`);

  const dishRows = dishesRaw.map((d) => ({
    id: d.id,
    restaurant_id: d.restaurant_id,
    name: d.name,
    veg_type: d.veg_type,
    jain_friendly: Boolean(d.jain_friendly),
    spice_level: d.spice_level,
    allergens: normalizeAllergenList(d.allergens),
    price_paise: Math.round(d.price * 100),
    prep_minutes: d.prep_minutes,
    rating: d.rating,
    is_available: true,
  }));

  const BATCH_SIZE = 500;
  for (let i = 0; i < dishRows.length; i += BATCH_SIZE) {
    const batch = dishRows.slice(i, i + BATCH_SIZE);
    const { error: dishError } = await supabase
      .from("dishes")
      .upsert(batch, { onConflict: "id" });
    if (dishError) {
      throw new Error(`Failed seeding dishes batch ${i}: ${dishError.message}`);
    }
    console.log(`Upserted dishes ${i + 1}..${i + batch.length}`);
  }

  const { count: restCount } = await supabase
    .from("restaurants")
    .select("*", { count: "exact", head: true });
  const { count: dishCount } = await supabase
    .from("dishes")
    .select("*", { count: "exact", head: true });

  console.log(`Verification: restaurants=${restCount}, dishes=${dishCount}`);
}

main().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
