import { Router } from "express";
import { AuthenticatedRequest, requireAuth } from "../middleware/auth";
import { clearCart, viewCart } from "../services/cart";
import { cancelOrder, listUserOrders, trackOrder } from "../services/order";

export const commerceRouter = Router();
commerceRouter.use(requireAuth);

commerceRouter.get("/cart", async (req: AuthenticatedRequest, res) => {
  try {
    const cart = await viewCart(req.user!);
    res.json(cart);
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

commerceRouter.post("/cart/clear", async (req: AuthenticatedRequest, res) => {
  try {
    const result = await clearCart(req.user!);
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

commerceRouter.get("/orders", async (req: AuthenticatedRequest, res) => {
  try {
    const orders = await listUserOrders(req.user!);
    res.json({ orders });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

commerceRouter.get("/orders/:id", async (req: AuthenticatedRequest, res) => {
  try {
    const order = await trackOrder(req.user!, String(req.params.id));
    res.json(order);
  } catch (err) {
    res.status(404).json({ error: (err as Error).message });
  }
});

commerceRouter.post("/orders/:id/cancel", async (req: AuthenticatedRequest, res) => {
  try {
    const result = await cancelOrder(req.user!, String(req.params.id));
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});
