"use client";

import { useCallback, useEffect, useState } from "react";
import { LogOut, User as UserIcon } from "lucide-react";
import { AuthScreen } from "@/components/AuthScreen";
import { CartAndOrdersPanel } from "@/components/CartAndOrdersPanel";
import { ChatPanel } from "@/components/ChatPanel";
import { CartData, OrderData, UserProfile } from "@/types/twiggy";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";
const STORAGE_KEY = "twiggy_user_profile";

export default function HomePage() {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [cart, setCart] = useState<CartData | null>(null);
  const [orders, setOrders] = useState<OrderData[]>([]);
  const [editingProfile, setEditingProfile] = useState(false);

  // Profile edit state
  const [diet, setDiet] = useState("veg");
  const [allergensText, setAllergensText] = useState("");
  const [city, setCity] = useState("Bengaluru");
  const [budget, setBudget] = useState(500);

  useEffect(() => {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      try {
        const parsed = JSON.parse(saved) as UserProfile;
        setUser(parsed);
        setDiet(parsed.diet);
        setAllergensText(parsed.allergens.join(", "));
        setCity(parsed.city);
        setBudget(parsed.defaultBudget);
      } catch {
        localStorage.removeItem(STORAGE_KEY);
      }
    }
  }, []);

  const refreshCartAndOrders = useCallback(async () => {
    if (!user?.token) return;
    try {
      const headers = { Authorization: `Bearer ${user.token}` };
      const [cartRes, ordersRes] = await Promise.all([
        fetch(`${API_URL}/api/cart`, { headers }),
        fetch(`${API_URL}/api/orders`, { headers }),
      ]);
      if (cartRes.ok) setCart(await cartRes.json());
      if (ordersRes.ok) {
        const data = await ordersRes.json();
        setOrders(data.orders ?? []);
      }
    } catch {
      // Ignore transient polling errors
    }
  }, [user?.token]);

  useEffect(() => {
    if (!user?.token) return;
    refreshCartAndOrders();
    const interval = setInterval(refreshCartAndOrders, 4000);
    return () => clearInterval(interval);
  }, [user?.token, refreshCartAndOrders]);

  function handleAuthSuccess(u: UserProfile) {
    setUser(u);
    setDiet(u.diet);
    setAllergensText(u.allergens.join(", "));
    setCity(u.city);
    setBudget(u.defaultBudget);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(u));
  }

  function handleLogout() {
    localStorage.removeItem(STORAGE_KEY);
    setUser(null);
    setCart(null);
    setOrders([]);
  }

  async function handleClearCart() {
    if (!user) return;
    await fetch(`${API_URL}/api/cart/clear`, {
      method: "POST",
      headers: { Authorization: `Bearer ${user.token}` },
    });
    refreshCartAndOrders();
  }

  async function handleCancelOrder(orderId: string) {
    if (!user) return;
    await fetch(`${API_URL}/api/orders/${orderId}/cancel`, {
      method: "POST",
      headers: { Authorization: `Bearer ${user.token}` },
    });
    refreshCartAndOrders();
  }

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    if (!user) return;
    const res = await fetch(`${API_URL}/api/auth/profile`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${user.token}`,
      },
      body: JSON.stringify({
        diet,
        city,
        defaultBudget: Number(budget),
        allergens: allergensText
          .split(",")
          .map((s) => s.trim().toLowerCase())
          .filter(Boolean),
      }),
    });
    if (res.ok) {
      const data = await res.json();
      handleAuthSuccess(data.user);
      setEditingProfile(false);
    }
  }

  if (!user) {
    return <AuthScreen apiUrl={API_URL} onAuthSuccess={handleAuthSuccess} />;
  }

  return (
    <div className="h-screen flex flex-col bg-slate-50">
      {/* Top Navbar */}
      <header className="bg-white border-b border-slate-200 px-5 py-3 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <span className="text-xl">🛵</span>
          <span className="font-bold text-slate-900">Twiggy Genie</span>
          <span className="text-xs px-2 py-0.5 rounded-full bg-orange-100 text-orange-700 font-medium">
            {user.city}
          </span>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={() => setEditingProfile(true)}
            className="flex items-center gap-2 text-xs bg-slate-100 hover:bg-slate-200 px-3 py-1.5 rounded-full text-slate-700 transition"
          >
            <UserIcon className="w-3.5 h-3.5" />
            <span className="font-medium">{user.diet.toUpperCase()}</span>
            {user.allergens.length > 0 && (
              <span className="text-red-600">• No {user.allergens.join(", ")}</span>
            )}
            <span>• ₹{user.defaultBudget}</span>
          </button>

          <button
            onClick={handleLogout}
            className="text-xs text-slate-500 hover:text-slate-900 flex items-center gap-1"
          >
            <LogOut className="w-3.5 h-3.5" />
            Logout
          </button>
        </div>
      </header>

      {/* Main Split Workspace */}
      <main className="flex-1 overflow-hidden p-4 max-w-7xl w-full mx-auto grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-8 h-full min-h-0">
          <ChatPanel token={user.token} onToolFinish={refreshCartAndOrders} />
        </div>
        <div className="lg:col-span-4 h-full min-h-0">
          <CartAndOrdersPanel
            cart={cart}
            orders={orders}
            onClearCart={handleClearCart}
            onCancelOrder={handleCancelOrder}
          />
        </div>
      </main>

      {/* Profile Modal */}
      {editingProfile && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center p-4 z-50">
          <form
            onSubmit={handleSaveProfile}
            className="bg-white rounded-2xl p-5 w-full max-w-sm space-y-3 shadow-xl"
          >
            <h3 className="font-semibold text-slate-900">Edit Dietary Profile</h3>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">City</label>
              <select
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
              >
                {["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"].map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Diet</label>
              <select
                value={diet}
                onChange={(e) => setDiet(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
              >
                <option value="veg">Vegetarian</option>
                <option value="jain">Jain</option>
                <option value="eggetarian">Eggetarian</option>
                <option value="nonveg">Non-Veg</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Allergens (comma-separated)
              </label>
              <input
                type="text"
                value={allergensText}
                onChange={(e) => setAllergensText(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Default Budget (₹)
              </label>
              <input
                type="number"
                value={budget}
                onChange={(e) => setBudget(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingProfile(false)}
                className="px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-100 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 text-sm bg-orange-600 text-white rounded-lg font-medium"
              >
                Save
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
