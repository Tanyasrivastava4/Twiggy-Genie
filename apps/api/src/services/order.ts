import { User } from "@prisma/client";
import { HIGH_VALUE_THRESHOLD_INR, OrderStatus } from "@twiggy/shared";
import { prisma } from "../db";
import { viewCart } from "./cart";
import { checkAllergenConflict, checkDietCompatibility } from "./guardrails";

const CONFIRMATION_TTL_MS = 5 * 60 * 1000; // 5 minutes

export async function previewOrder(user: User) {
  const cart = await viewCart(user);
  if (!cart.restaurant || cart.items.length === 0) {
    throw new Error("CART_EMPTY: Cannot preview an empty cart.");
  }

  if (!cart.restaurant.isOpen) {
    throw new Error(
      `RESTAURANT_CLOSED: ${cart.restaurant.name} is currently closed and cannot accept orders.`
    );
  }

  // Re-validate every dish against user's current diet & allergens
  const dbItems = await prisma.cartItem.findMany({
    where: { userId: user.id },
    include: { dish: true },
  });
  for (const item of dbItems) {
    const dietCheck = checkDietCompatibility(
      user.diet,
      item.dish.vegType,
      item.dish.jainFriendly
    );
    if (!dietCheck.ok) throw new Error(`${dietCheck.code}: ${dietCheck.reason}`);

    const allergenCheck = checkAllergenConflict(
      user.allergens,
      item.dish.allergens,
      item.dish.name
    );
    if (!allergenCheck.ok) throw new Error(`${allergenCheck.code}: ${allergenCheck.reason}`);
  }

  const requiresHighValueAck = cart.totalAmount > HIGH_VALUE_THRESHOLD_INR;
  const expiresAt = new Date(Date.now() + CONFIRMATION_TTL_MS);

  const confirmation = await prisma.orderConfirmation.create({
    data: {
      userId: user.id,
      restaurantId: cart.restaurant.id,
      cartSnapshot: cart.items,
      totalAmount: cart.totalAmount,
      etaMins: cart.etaMinutes,
      requiresHighValueAck,
      expiresAt,
    },
  });

  return {
    confirmationId: confirmation.id,
    expiresAt: confirmation.expiresAt.toISOString(),
    restaurant: cart.restaurant,
    items: cart.items,
    subtotal: cart.subtotal,
    deliveryFee: cart.deliveryFee,
    totalAmount: cart.totalAmount,
    etaMinutes: cart.etaMinutes,
    requiresHighValueConfirmation: requiresHighValueAck,
    highValueThreshold: HIGH_VALUE_THRESHOLD_INR,
    message: requiresHighValueAck
      ? `Order total ₹${cart.totalAmount} exceeds ₹${HIGH_VALUE_THRESHOLD_INR}. Ask the user for explicit confirmation before placing.`
      : "Show this summary to the user and ask for confirmation before calling place_order.",
  };
}

export async function placeOrder(
  user: User,
  confirmationId: string,
  confirmHighValue = false
) {
  if (!confirmationId) {
    throw new Error("MISSING_CONFIRMATION_ID: place_order requires a valid confirmation_id from preview_order.");
  }

  return prisma.$transaction(async (tx) => {
    const conf = await tx.orderConfirmation.findUnique({
      where: { id: confirmationId },
    });

    if (!conf || conf.userId !== user.id) {
      throw new Error("INVALID_CONFIRMATION_ID: Confirmation ID does not exist for this user.");
    }
    if (conf.usedAt) {
      throw new Error("CONFIRMATION_ALREADY_USED: This confirmation ID has already been used.");
    }
    if (conf.expiresAt < new Date()) {
      throw new Error("CONFIRMATION_EXPIRED: Confirmation ID has expired. Call preview_order again.");
    }
    if (conf.requiresHighValueAck && !confirmHighValue) {
      throw new Error(
        `HIGH_VALUE_CONFIRMATION_REQUIRED: Order total ₹${conf.totalAmount} exceeds ₹${HIGH_VALUE_THRESHOLD_INR}. Pass confirmHighValue=true after explicit user approval.`
      );
    }

    const restaurant = await tx.restaurant.findUnique({
      where: { id: conf.restaurantId },
    });
    if (!restaurant || !restaurant.isOpen) {
      throw new Error("RESTAURANT_CLOSED: Restaurant is no longer open.");
    }

    const snapshotItems = conf.cartSnapshot as Array<{
      dishId: string;
      name: string;
      quantity: number;
      unitPrice: number;
    }>;

    // Atomically mark confirmation used
    await tx.orderConfirmation.update({
      where: { id: conf.id },
      data: { usedAt: new Date() },
    });

    const order = await tx.order.create({
      data: {
        userId: user.id,
        restaurantId: conf.restaurantId,
        status: "PLACED",
        totalAmount: conf.totalAmount,
        etaMins: conf.etaMins,
        items: {
          create: snapshotItems.map((i) => ({
            dishId: i.dishId,
            dishName: i.name,
            quantity: i.quantity,
            unitPrice: i.unitPrice,
          })),
        },
      },
      include: { items: true, restaurant: true },
    });

    await tx.cartItem.deleteMany({ where: { userId: user.id } });

    return {
      orderId: order.id,
      status: order.status,
      restaurant: { id: order.restaurant.id, name: order.restaurant.name },
      items: order.items,
      totalAmount: order.totalAmount,
      etaMinutes: order.etaMins,
      createdAt: order.createdAt.toISOString(),
    };
  });
}

function computeSimulatedStatus(createdAt: Date, currentStatus: string): OrderStatus {
  if (currentStatus === "CANCELLED") return "CANCELLED";
  const elapsedSec = (Date.now() - createdAt.getTime()) / 1000;
  if (elapsedSec < 15) return "PLACED";
  if (elapsedSec < 30) return "ACCEPTED";
  if (elapsedSec < 60) return "PREPARING";
  if (elapsedSec < 90) return "OUT_FOR_DELIVERY";
  return "DELIVERED";
}

export async function trackOrder(user: User, orderId: string) {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: { items: true, restaurant: true },
  });

  if (!order || order.userId !== user.id) {
    throw new Error(`Order ${orderId} not found.`);
  }

  const simulatedStatus = computeSimulatedStatus(order.createdAt, order.status);
  if (simulatedStatus !== order.status) {
    await prisma.order.update({
      where: { id: order.id },
      data: { status: simulatedStatus },
    });
  }

  return {
    orderId: order.id,
    status: simulatedStatus,
    restaurant: { id: order.restaurant.id, name: order.restaurant.name },
    items: order.items,
    totalAmount: order.totalAmount,
    etaMinutes: order.etaMins,
    createdAt: order.createdAt.toISOString(),
  };
}

export async function cancelOrder(user: User, orderId: string) {
  const order = await prisma.order.findUnique({ where: { id: orderId } });
  if (!order || order.userId !== user.id) {
    throw new Error(`Order ${orderId} not found.`);
  }

  const currentStatus = computeSimulatedStatus(order.createdAt, order.status);
  if (currentStatus === "CANCELLED") {
    return { orderId: order.id, status: "CANCELLED", message: "Order was already cancelled." };
  }
  if (currentStatus === "OUT_FOR_DELIVERY" || currentStatus === "DELIVERED") {
    throw new Error(`CANNOT_CANCEL: Order is already ${currentStatus}.`);
  }

  await prisma.order.update({
    where: { id: order.id },
    data: { status: "CANCELLED", cancelledAt: new Date() },
  });

  return { orderId: order.id, status: "CANCELLED", message: "Order cancelled successfully." };
}

export async function listUserOrders(user: User) {
  const orders = await prisma.order.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: "desc" },
    take: 10,
    include: { items: true, restaurant: true },
  });

  const results = [];
  for (const o of orders) {
    const status = computeSimulatedStatus(o.createdAt, o.status);
    if (status !== o.status) {
      await prisma.order.update({ where: { id: o.id }, data: { status } });
    }
    results.push({
      orderId: o.id,
      status,
      restaurantName: o.restaurant.name,
      totalAmount: o.totalAmount,
      etaMinutes: o.etaMins,
      items: o.items,
      createdAt: o.createdAt.toISOString(),
    });
  }
  return results;
}
