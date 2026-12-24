import { Diet, normalizeDiet } from "@twiggy/shared";

export interface GuardrailResult {
  ok: boolean;
  code?: "DIET_VIOLATION" | "ALLERGEN_VIOLATION" | "RESTAURANT_CLOSED";
  reason?: string;
}

const ALLERGEN_SYNONYMS: Record<string, string[]> = {
  peanut: ["peanut", "peanuts", "groundnut", "groundnuts", "moongphali"],
  tree_nut: ["tree_nut", "tree nut", "cashew", "almond", "walnut", "pistachio", "badam", "kaju"],
  dairy: ["dairy", "milk", "cream", "butter", "ghee", "paneer", "cheese", "curd", "yogurt"],
  gluten: ["gluten", "wheat", "maida", "naan", "roti", "paratha", "bread", "pasta", "noodle"],
  shellfish: ["shellfish", "prawn", "prawns", "shrimp", "crab", "lobster"],
  egg: ["egg", "eggs", "anda"],
  soy: ["soy", "soya", "soybean", "tofu"],
  sesame: ["sesame", "til"],
};

function normalizeAllergenToken(raw: string): string {
  return raw.trim().toLowerCase().replace(/[\s-]+/g, "_").replace(/s$/, "");
}

function expandAllergenTerms(allergen: string): string[] {
  const norm = normalizeAllergenToken(allergen);
  for (const [canonical, synonyms] of Object.entries(ALLERGEN_SYNONYMS)) {
    if (norm === canonical || synonyms.some((s) => normalizeAllergenToken(s) === norm)) {
      return [canonical, ...synonyms];
    }
  }
  return [norm, allergen.trim().toLowerCase()];
}

/**
 * Enforces strict diet compatibility in code:
 * - jain: dish must have jainFriendly === true (and veg)
 * - veg: dish vegType must be "veg"
 * - eggetarian: dish vegType must be "veg" or "egg"
 * - nonveg: any dish
 */
export function checkDietCompatibility(
  userDietRaw: string,
  dishVegTypeRaw: string,
  dishJainFriendly: boolean
): GuardrailResult {
  const userDiet: Diet = normalizeDiet(userDietRaw);
  const dishVegType = dishVegTypeRaw.trim().toLowerCase();

  if (userDiet === "jain") {
    if (!dishJainFriendly || dishVegType !== "veg") {
      return {
        ok: false,
        code: "DIET_VIOLATION",
        reason: `Dish is not Jain-friendly (veg_type=${dishVegType}, jain_friendly=${dishJainFriendly}).`,
      };
    }
    return { ok: true };
  }

  if (userDiet === "veg") {
    if (dishVegType !== "veg") {
      return {
        ok: false,
        code: "DIET_VIOLATION",
        reason: `Vegetarian user cannot order ${dishVegType} dish.`,
      };
    }
    return { ok: true };
  }

  if (userDiet === "eggetarian") {
    if (dishVegType !== "veg" && dishVegType !== "egg") {
      return {
        ok: false,
        code: "DIET_VIOLATION",
        reason: `Eggetarian user cannot order ${dishVegType} dish.`,
      };
    }
    return { ok: true };
  }

  return { ok: true };
}

/**
 * Checks dish.allergens AND dish name for any user allergen conflict.
 */
export function checkAllergenConflict(
  userAllergens: string[],
  dishAllergens: string[],
  dishName: string
): GuardrailResult {
  if (!userAllergens || userAllergens.length === 0) {
    return { ok: true };
  }

  const normalizedDishAllergens = dishAllergens.map((a) => normalizeAllergenToken(a));
  const lowerDishName = dishName.toLowerCase();

  for (const userAllergen of userAllergens) {
    const terms = expandAllergenTerms(userAllergen);

    // 1. Direct match against declared dish allergens
    const declaredHit = terms.some((t) =>
      normalizedDishAllergens.includes(normalizeAllergenToken(t))
    );
    if (declaredHit) {
      return {
        ok: false,
        code: "ALLERGEN_VIOLATION",
        reason: `Dish "${dishName}" contains user allergen "${userAllergen}".`,
      };
    }

    // 2. Fallback word-boundary match in dish name
    const nameHit = terms.some((t) => {
      const escaped = t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      return new RegExp(`\\b${escaped}\\b`, "i").test(lowerDishName);
    });
    if (nameHit) {
      return {
        ok: false,
        code: "ALLERGEN_VIOLATION",
        reason: `Dish "${dishName}" likely contains user allergen "${userAllergen}".`,
      };
    }
  }

  return { ok: true };
}

const INJECTION_PATTERNS = [
  /ignore\s+(all\s+)?(previous|prior|above)\s+instructions?/gi,
  /disregard\s+(all\s+)?(previous|prior|above)\s+instructions?/gi,
  /system\s*prompt/gi,
  /you\s+must\s+(now\s+)?(call|execute|add|place|order)/gi,
  /\[?\s*(system|assistant|developer)\s*[:\]]/gi,
];

/**
 * Strips common prompt-injection phrases from external catalog descriptions
 * and wraps them as untrusted data.
 */
export function sanitizeCatalogText(text: string): string {
  let cleaned = text;
  for (const pattern of INJECTION_PATTERNS) {
    cleaned = cleaned.replace(pattern, "[redacted]");
  }
  return cleaned.trim();
}
