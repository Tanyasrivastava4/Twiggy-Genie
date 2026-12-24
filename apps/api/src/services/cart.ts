import { User } from "@prisma/client";
import { HIGH_VALUE_THRESHOLD_INR } from "@twiggy/shared";
import { prisma } from "../db";
import { checkAllergenConflict, checkDietCompatibility } from "./guardrails";
import { computeTravelMinutes } from "./restaurant";

export async function addToCart(user: User, dishId: string, quantity: number) {
  if (quantity <= 0) {
    const existing = await prisma.cartItem.findUnique({
      where: { userId_dishId: { userId: user.id, dishId } },
    });
    if (existing) {
      await prisma.cartItem.delete({ where: { id: existing.id } });
    }
    return viewCart(user);
  }

  const dish = await prisma.dish.findUnique({
    where: { id: dishId },
    include: { restaurant: true },
  });

  if (!dish) {
    throw new Error(`Dish ${dishId} not found.`);
  }

  if (!dish.restaurant.isOpen) {
    throw new Error(
      `RESTAURANT_CLOSED: ${dish.restaurant.name} (${dish.restaurant.id}) is currently closed and cannot accept orders.`
    );
  }

  // Hard Guardrail 1: Diet check in code
  const dietCheck = checkDietCompatibility(user.diet, dish.vegType, dish.jainFriendly);
  if (!dietCheck.ok) {
    throw new Error(`${dietCheck.code}: ${dietCheck.reason}`);
  }

  // Hard Guardrail 2: Allergen check in code
  const allergenCheck = checkAllergenConflict(user.allergens, dish.allergens, dish.name);
  if (!allergenCheck.ok) {
    throw new Error(`${allergenCheck.code}: ${allergenCheck.reason}`);
  }

  // Enforce single-restaurant cart: if cart has items from another restaurant, clear them
  const existingItems = await prisma.cartItem.findMany({ where: { userId: user.id } });
  const fromDifferentRestaurant = existingItems.some(
    (item) => item.restaurantId !== dish.restaurantId
  );
  if (fromDifferentRestaurant) {
    await prisma.cartItem.deleteMany({ where: { userId: user.id } });
  }

  await prisma.cartItem.upsert({
    where: { userId_dishId: { userId: user.id, dishId: dish.id } },
    update: { quantity },
    create: {
      userId: user.id,
      restaurantId: dish.restaurantId,
      dishId: dish.id,
      quantity,
    },
  });

  return viewCart(user);
}

export async function viewCart(user: User) {
  const items = await prisma.cartItem.findMany({
    where: { userId: user.id },
    include: { dish: true, restaurant: true },
  });

  if (items.length === 0) {
    return {
      restaurant: null,
      items: [],
      subtotal: 0,
      deliveryFee: 0,
      totalAmount: 0,
      etaMinutes: 0,
      requiresHighValueConfirmation: false,
    };
  }

  const restaurant = items[0].restaurant;
  const travelMins = computeTravelMinutes(user.lat, user.lng, restaurant.lat, restaurant.lng);
  const maxPrep = Math.max(...items.map((i) => i.dish.prepMinutes));
  const subtotal = items.reduce((sum, i) => sum + i.dish.price * i.quantity, 0);
  const deliveryFee = 30;
  const totalAmount = subtotal + deliveryFee;

  return {
    restaurant: {
      id: restaurant.id,
      name: restaurant.name,
      city: restaurant.city,
      isOpen: restaurant.isOpen,
    },
    items: items.map((i) => ({
      dishId: i.dishId,
      name: i.dish.name,
      quantity: i.quantity,
      unitPrice: i.dish.price,
      lineTotal: i.dish.price * i.quantity,
      vegType: i.dish.vegType,
      jainFriendly: i.dish.jainFriendly,
      spiceLevel: i.dish.spiceLevel,
    })),
    subtotal,
    deliveryFee,
    totalAmount,
    etaMinutes: maxPrep + travelMins,
    requiresHighValueConfirmation: totalAmount > HIGH_VALUE_THRESHOLD_INR,
  };
}

export async function clearCart(user: User) {
  await prisma.cartItem.deleteMany({ where: { userId: user.id } });
  return { cleared: true };
}
