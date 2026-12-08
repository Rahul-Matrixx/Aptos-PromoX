import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { cartApi, type AddCartItemPayload } from "@/api/cart";
import { useAuth } from "@/context/AuthContext";
import type { Cart } from "@/types/api";

interface CartContextValue {
  cart: Cart | null;
  itemCount: number;
  loading: boolean;
  refreshCart: () => Promise<Cart | null>;
  addToCart: (payload: AddCartItemPayload) => Promise<Cart>;
  updateCartItem: (productRef: string, quantity: number) => Promise<Cart>;
  removeCartItem: (productRef: string) => Promise<Cart>;
  clearCart: () => Promise<void>;
  createCartQuote: () => Promise<Cart>;
  clearLocalCart: () => void;
}

const CartContext = createContext<CartContextValue | undefined>(undefined);

export function CartProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [cart, setCart] = useState<Cart | null>(null);
  const [loading, setLoading] = useState(false);

  const refreshCart = useCallback(async (): Promise<Cart | null> => {
    if (!user) {
      setCart(null);
      return null;
    }
    setLoading(true);
    try {
      const data = await cartApi.getCart();
      setCart(data);
      return data;
    } catch {
      return null;
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void refreshCart();
  }, [refreshCart]);

  const addToCart = useCallback(async (payload: AddCartItemPayload): Promise<Cart> => {
    const updated = await cartApi.addItem(payload);
    setCart(updated);
    return updated;
  }, []);

  const updateCartItem = useCallback(async (productRef: string, quantity: number): Promise<Cart> => {
    const updated = await cartApi.updateItem(productRef, quantity);
    setCart(updated);
    return updated;
  }, []);

  const removeCartItem = useCallback(async (productRef: string): Promise<Cart> => {
    const updated = await cartApi.removeItem(productRef);
    setCart(updated);
    return updated;
  }, []);

  const clearCart = useCallback(async (): Promise<void> => {
    await cartApi.clearCart();
    setCart((prev) =>
      prev
        ? {
            ...prev,
            quote_id: null,
            items: [],
            original_total_minor: 0,
            total_discount_minor: 0,
            final_total_minor: 0,
            applied: [],
            rejected: [],
            line_allocations: [],
          }
        : null,
    );
  }, []);

  const createCartQuote = useCallback(async (): Promise<Cart> => {
    const quoted = await cartApi.createCartQuote();
    setCart(quoted);
    return quoted;
  }, []);

  const clearLocalCart = useCallback(() => {
    setCart((prev) =>
      prev
        ? {
            ...prev,
            quote_id: null,
            items: [],
            original_total_minor: 0,
            total_discount_minor: 0,
            final_total_minor: 0,
            applied: [],
            rejected: [],
            line_allocations: [],
          }
        : null,
    );
  }, []);

  const itemCount = useMemo(
    () => (cart ? cart.items.reduce((sum, item) => sum + item.quantity, 0) : 0),
    [cart],
  );

  return (
    <CartContext.Provider
      value={{
        cart,
        itemCount,
        loading,
        refreshCart,
        addToCart,
        updateCartItem,
        removeCartItem,
        clearCart,
        createCartQuote,
        clearLocalCart,
      }}
    >
      {children}
    </CartContext.Provider>
  );
}

export function useCart(): CartContextValue {
  const ctx = useContext(CartContext);
  if (!ctx) {
    throw new Error("useCart must be used inside CartProvider");
  }
  return ctx;
}
