"use client";

import { ShoppingBag, Trash2, Clock, CheckCircle2, XCircle } from "lucide-react";
import { CartData, OrderData } from "@/types/twiggy";

const LIFECYCLE_STEPS = ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"];

interface CartAndOrdersPanelProps {
  cart: CartData | null;
  orders: OrderData[];
  onClearCart: () => void;
  onCancelOrder: (orderId: string) => void;
}

export function CartAndOrdersPanel({
  cart,
  orders,
  onClearCart,
  onCancelOrder,
}: CartAndOrdersPanelProps) {
  return (
    <div className="flex flex-col gap-4 h-full overflow-y-auto">
      {/* Live Cart Card */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <ShoppingBag className="w-4 h-4 text-orange-600" />
            <h2 className="font-semibold text-slate-900 text-sm">Live Cart</h2>
          </div>
          {cart && cart.items.length > 0 && (
            <button
              onClick={onClearCart}
              className="text-xs text-slate-500 hover:text-red-600 flex items-center gap-1"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Clear
            </button>
          )}
        </div>

        {!cart || cart.items.length === 0 ? (
          <p className="text-xs text-slate-500 py-6 text-center">
            Your cart is empty. Ask Genie to find something delicious!
          </p>
        ) : (
          <div className="space-y-3">
            {cart.restaurant && (
              <div className="text-xs font-medium text-orange-700 bg-orange-50 px-2.5 py-1.5 rounded-lg flex justify-between">
                <span>{cart.restaurant.name}</span>
                <span>~{cart.etaMinutes} mins</span>
              </div>
            )}

            <div className="divide-y divide-slate-100">
              {cart.items.map((item) => (
                <div key={item.dishId} className="py-2 flex justify-between text-xs">
                  <div>
                    <div className="font-medium text-slate-800">
                      {item.quantity}x {item.name}
                    </div>
                    <div className="text-slate-500">
                      {item.vegType} {item.jainFriendly ? "• Jain" : ""} • Spice {item.spiceLevel}/5
                    </div>
                  </div>
                  <div className="font-semibold text-slate-900">₹{item.lineTotal}</div>
                </div>
              ))}
            </div>

            <div className="border-t border-slate-200 pt-2.5 space-y-1 text-xs">
              <div className="flex justify-between text-slate-600">
                <span>Subtotal</span>
                <span>₹{cart.subtotal}</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Delivery fee</span>
                <span>₹{cart.deliveryFee}</span>
              </div>
              <div className="flex justify-between font-bold text-slate-900 text-sm pt-1">
                <span>Total</span>
                <span>₹{cart.totalAmount}</span>
              </div>
            </div>

            {cart.requiresHighValueConfirmation && (
              <div className="rounded-lg bg-amber-50 border border-amber-200 px-2.5 py-2 text-[11px] text-amber-800">
                Order exceeds ₹2,000. Genie will ask for extra confirmation before placing.
              </div>
            )}
          </div>
        )}
      </div>

      {/* Live Order Tracker */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 flex-1">
        <div className="flex items-center gap-2 mb-3">
          <Clock className="w-4 h-4 text-orange-600" />
          <h2 className="font-semibold text-slate-900 text-sm">Live Order Tracker</h2>
        </div>

        {orders.length === 0 ? (
          <p className="text-xs text-slate-500 py-6 text-center">No orders placed yet.</p>
        ) : (
          <div className="space-y-3">
            {orders.map((order) => {
              const stepIdx = LIFECYCLE_STEPS.indexOf(order.status);
              const isCancelled = order.status === "CANCELLED";
              const canCancel =
                !isCancelled &&
                order.status !== "OUT_FOR_DELIVERY" &&
                order.status !== "DELIVERED";

              return (
                <div
                  key={order.orderId}
                  className="rounded-xl border border-slate-200 p-3 space-y-2 text-xs"
                >
                  <div className="flex justify-between items-start">
                    <div>
                      <div className="font-semibold text-slate-900">{order.restaurantName}</div>
                      <div className="text-[11px] text-slate-500">
                        {order.items.map((i) => `${i.quantity}x ${i.dishName}`).join(", ")}
                      </div>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                        isCancelled
                          ? "bg-red-100 text-red-700"
                          : order.status === "DELIVERED"
                            ? "bg-emerald-100 text-emerald-700"
                            : "bg-orange-100 text-orange-700"
                      }`}
                    >
                      {order.status.replace(/_/g, " ")}
                    </span>
                  </div>

                  {!isCancelled && (
                    <div className="grid grid-cols-5 gap-1 pt-1">
                      {LIFECYCLE_STEPS.map((step, idx) => (
                        <div key={step} className="flex flex-col items-center gap-1">
                          <div
                            className={`h-1.5 w-full rounded-full ${
                              idx <= stepIdx ? "bg-orange-500" : "bg-slate-200"
                            }`}
                          />
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="flex justify-between items-center pt-1 text-[11px] text-slate-600">
                    <span>
                      ₹{order.totalAmount} • ETA {order.etaMinutes}m
                    </span>
                    {order.status === "DELIVERED" ? (
                      <span className="flex items-center gap-1 text-emerald-600 font-medium">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Delivered
                      </span>
                    ) : canCancel ? (
                      <button
                        onClick={() => onCancelOrder(order.orderId)}
                        className="flex items-center gap-1 text-red-600 hover:underline font-medium"
                      >
                        <XCircle className="w-3.5 h-3.5" /> Cancel
                      </button>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
