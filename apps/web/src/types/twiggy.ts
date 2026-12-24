export interface UserProfile {
  id: string;
  email: string | null;
  name: string;
  city: string;
  address: string;
  diet: "jain" | "veg" | "eggetarian" | "nonveg";
  allergens: string[];
  defaultBudget: number;
  token: string;
}

export interface CartItem {
  dishId: string;
  name: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  vegType: string;
  jainFriendly: boolean;
  spiceLevel: number;
}

export interface CartData {
  restaurant: {
    id: string;
    name: string;
    city: string;
    isOpen: boolean;
  } | null;
  items: CartItem[];
  subtotal: number;
  deliveryFee: number;
  totalAmount: number;
  etaMinutes: number;
  requiresHighValueConfirmation: boolean;
}

export interface OrderData {
  orderId: string;
  status: "PLACED" | "ACCEPTED" | "PREPARING" | "OUT_FOR_DELIVERY" | "DELIVERED" | "CANCELLED";
  restaurantName: string;
  totalAmount: number;
  etaMinutes: number;
  items: Array<{
    id: string;
    dishId: string;
    dishName: string;
    quantity: number;
    unitPrice: number;
  }>;
  createdAt: string;
}
