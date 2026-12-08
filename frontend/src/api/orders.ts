import { apiClient } from "./client";
import type { Order, OrderListResponse, OrderReturn, ShippingAddress } from "@/types/api";

export interface CheckoutPayload {
  quote_id?: string | null;
  shipping_address: ShippingAddress;
  notes?: string;
}

export interface OrderReturnItemPayload {
  line_number: number;
  quantity: number;
}

export interface OrderReturnPayload {
  reason?: string;
  items: OrderReturnItemPayload[];
}

export interface RedemptionRecord {
  id: string;
  promotion_id: string;
  branch_id: string;
  status: string;
  created_at: string;
  expires_at: string;
}

export const ordersApi = {
  async checkout(payload: CheckoutPayload): Promise<Order> {
    const { data } = await apiClient.post<Order>("/checkout", payload);
    return data;
  },

  async listOrders(params: { page?: number; page_size?: number; status?: string } = {}): Promise<OrderListResponse> {
    const cleanParams = Object.fromEntries(
      Object.entries(params).filter(([, value]) => value !== undefined && value !== ""),
    );
    const { data } = await apiClient.get<OrderListResponse>("/orders", { params: cleanParams });
    return data;
  },

  async getOrder(orderRef: string): Promise<Order> {
    const { data } = await apiClient.get<Order>(`/orders/${encodeURIComponent(orderRef)}`);
    return data;
  },

  async cancelOrder(orderRef: string): Promise<Order> {
    const { data } = await apiClient.post<Order>(`/orders/${encodeURIComponent(orderRef)}/cancel`);
    return data;
  },

  async createReturn(orderRef: string, payload: OrderReturnPayload): Promise<OrderReturn> {
    const { data } = await apiClient.post<OrderReturn>(
      `/orders/${encodeURIComponent(orderRef)}/returns`,
      payload,
    );
    return data;
  },

  async replayQuote(quoteId: string): Promise<{
    quote_id: string;
    rule_version: number;
    original_total: number;
    final_total: number;
    total_discount: number;
  }> {
    const { data } = await apiClient.get(`/quotes/${encodeURIComponent(quoteId)}/replay`);
    return data;
  },

  async listRedemptions(customerId: string): Promise<RedemptionRecord[]> {
    const { data } = await apiClient.get<RedemptionRecord[]>(
      `/redemptions/${encodeURIComponent(customerId)}`,
    );
    return data;
  },
};
