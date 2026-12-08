import { apiClient } from "./client";
import type { Cart } from "@/types/api";

export interface AddCartItemPayload {
  product_id?: string;
  sku?: string;
  quantity: number;
}

export const cartApi = {
  async getCart(): Promise<Cart> {
    const { data } = await apiClient.get<Cart>("/cart");
    return data;
  },

  async addItem(payload: AddCartItemPayload): Promise<Cart> {
    const { data } = await apiClient.post<Cart>("/cart/items", payload);
    return data;
  },

  async updateItem(productRef: string, quantity: number): Promise<Cart> {
    const { data } = await apiClient.patch<Cart>(
      `/cart/items/${encodeURIComponent(productRef)}`,
      { quantity },
    );
    return data;
  },

  async removeItem(productRef: string): Promise<Cart> {
    const { data } = await apiClient.delete<Cart>(
      `/cart/items/${encodeURIComponent(productRef)}`,
    );
    return data;
  },

  async clearCart(): Promise<void> {
    await apiClient.delete("/cart");
  },

  async createCartQuote(): Promise<Cart> {
    const { data } = await apiClient.post<Cart>("/cart/quote");
    return data;
  },
};
