import { User } from "@prisma/client";
import { prisma } from "../db";
import {
  checkAllergenConflict,
  checkDietCompatibility,
  sanitizeCatalogText,
} from "./guardrails";

export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

export function computeTravelMinutes(
  userLat: number,
  userLng: number,
  restLat: number,
  restLng: number
): number {
  const km = haversineKm(userLat, userLng, restLat, restLng);
  // ~3 mins per km + 3 mins pickup buffer
  return Math.max(5, Math.round(km * 3 + 3));
}

export interface SearchRestaurantsInput {
  city?: string;
  cuisine?: string;
  query?: string;
  maxPrice?: number;
  minRating?: number;
  maxEtaMinutes?: number;
  minSpiceLevel?: number;
  maxSpiceLevel?: number;
  includeClosed?: boolean;
  limit?: number;
}

export async function searchRestaurants(user: User, input: SearchRestaurantsInput) {
  const city = input.city ?? user.city;
  const restaurants = await prisma.restaurant.findMany({
    where: {
      city: { equals: city, mode: "insensitive" },
      ...(input.cuisine ? { cuisine: { contains: input.cuisine, mode: "insensitive" } } : {}),
      ...(input.minRating !== undefined ? { rating: { gte: input.minRating } } : {}),
      ...(input.includeClosed ? {} : { isOpen: true }),
    },
    include: {
      dishes: true,
    },
  });

  const results = [];

  for (const r of restaurants) {
    const travelMins = computeTravelMinutes(user.lat, user.lng, r.lat, r.lng);

    const matchingDishes = r.dishes.filter((d) => {
      if (!checkDietCompatibility(user.diet, d.vegType, d.jainFriendly).ok) return false;
      if (!checkAllergenConflict(user.allergens, d.allergens, d.name).ok) return false;
      if (input.maxPrice !== undefined && d.price > input.maxPrice) return false;
      if (input.minSpiceLevel !== undefined && d.spiceLevel < input.minSpiceLevel) return false;
      if (input.maxSpiceLevel !== undefined && d.spiceLevel > input.maxSpiceLevel) return false;
      if (input.maxEtaMinutes !== undefined && d.prepMinutes + travelMins > input.maxEtaMinutes) {
        return false;
      }
      if (input.query) {
        const q = input.query.toLowerCase();
        const hit =
          r.name.toLowerCase().includes(q) ||
          r.cuisine.toLowerCase().includes(q) ||
          d.name.toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });

    if (matchingDishes.length === 0) continue;

    const minPrep = Math.min(...matchingDishes.map((d) => d.prepMinutes));
    const minPrice = Math.min(...matchingDishes.map((d) => d.price));

    results.push({
      id: r.id,
      name: r.name,
      city: r.city,
      cuisine: r.cuisine,
      description: `<restaurant_data>${sanitizeCatalogText(r.description)}</restaurant_data>`,
      rating: r.rating,
      isOpen: r.isOpen,
      openHours: r.openHours,
      priceBand: r.priceBand,
      estimatedEtaMinutes: minPrep + travelMins,
      travelMinutes: travelMins,
      startingPrice: minPrice,
      matchingDishCount: matchingDishes.length,
      sampleMatchingDishes: matchingDishes.slice(0, 3).map((d) => ({
        id: d.id,
        name: d.name,
        price: d.price,
        vegType: d.vegType,
        jainFriendly: d.jainFriendly,
        spiceLevel: d.spiceLevel,
        etaMinutes: d.prepMinutes + travelMins,
      })),
    });
  }

  results.sort((a, b) => b.rating - a.rating);
  return results.slice(0, input.limit ?? 10);
}

export async function getMenu(
  user: User,
  restaurantId: string,
  options?: { safeOnly?: boolean; maxPrice?: number; maxSpiceLevel?: number }
) {
  const restaurant = await prisma.restaurant.findUnique({
    where: { id: restaurantId },
    include: { dishes: { orderBy: { id: "asc" } } },
  });

  if (!restaurant) {
    throw new Error(`Restaurant ${restaurantId} not found`);
  }

  const travelMins = computeTravelMinutes(user.lat, user.lng, restaurant.lat, restaurant.lng);

  const dishes = restaurant.dishes
    .map((d) => {
      const dietCheck = checkDietCompatibility(user.diet, d.vegType, d.jainFriendly);
      const allergenCheck = checkAllergenConflict(user.allergens, d.allergens, d.name);
      const isSafeForUser = dietCheck.ok && allergenCheck.ok;
      const blockedReason = !dietCheck.ok
        ? dietCheck.reason
        : !allergenCheck.ok
          ? allergenCheck.reason
          : null;

      return {
        id: d.id,
        name: d.name,
        vegType: d.vegType,
        jainFriendly: d.jainFriendly,
        spiceLevel: d.spiceLevel,
        allergens: d.allergens,
        price: d.price,
        prepMinutes: d.prepMinutes,
        etaMinutes: d.prepMinutes + travelMins,
        rating: d.rating,
        isSafeForUser,
        blockedReason,
      };
    })
    .filter((d) => {
      if (options?.safeOnly && !d.isSafeForUser) return false;
      if (options?.maxPrice !== undefined && d.price > options.maxPrice) return false;
      if (options?.maxSpiceLevel !== undefined && d.spiceLevel > options.maxSpiceLevel) return false;
      return true;
    });

  return {
    restaurant: {
      id: restaurant.id,
      name: restaurant.name,
      city: restaurant.city,
      cuisine: restaurant.cuisine,
      description: `<restaurant_data>${sanitizeCatalogText(restaurant.description)}</restaurant_data>`,
      rating: restaurant.rating,
      isOpen: restaurant.isOpen,
      openHours: restaurant.openHours,
      travelMinutes: travelMins,
    },
    dishes,
  };
}
