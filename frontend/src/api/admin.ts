import { apiClient } from "./client";
import type {
  Category,
  Order,
  OrderListResponse,
  Product,
  ProductListResponse,
  Promotion,
  PromotionType,
} from "@/types/api";
import type { RuleVersionSummary } from "./promotions";

export interface AdminProductQuery {
  page?: number;
  page_size?: number;
  search?: string;
  category?: string;
  in_stock?: boolean;
  include_inactive?: boolean;
  sort?: "newest" | "price_asc" | "price_desc" | "name_asc";
}

export interface ProductPayload {
  sku: string;
  name: string;
  description: string;
  category_id?: string;
  category_slug?: string;
  price_minor: number;
  stock_quantity: number;
  image_url?: string | null;
  active: boolean;
}

export interface CategoryPayload {
  name: string;
  slug: string;
  description: string;
}

export interface PromotionPayload {
  id: string;
  name: string;
  promotion_type: PromotionType;
  priority: number;
  exclusivity_group: string | null;
  eligibility: Record<string, unknown>;
  discount: Record<string, unknown>;
  active: boolean;
  starts_at: string | null;
  ends_at: string | null;
}

export const adminApi = {
  async getHealth(): Promise<{ status: string; rule_version: number }> {
    const { data } = await apiClient.get<{ status: string; rule_version: number }>("/health");
    return data;
  },

  // Products
  async listProducts(params: AdminProductQuery = {}): Promise<ProductListResponse> {
    const cleanParams = Object.fromEntries(
      Object.entries(params).filter(([, value]) => value !== undefined && value !== ""),
    );
    const { data } = await apiClient.get<ProductListResponse>("/products", { params: cleanParams });
    return data;
  },

  async createProduct(payload: ProductPayload): Promise<Product> {
    const { data } = await apiClient.post<Product>("/products", payload);
    return data;
  },

  async updateProduct(productId: string, payload: Partial<ProductPayload>): Promise<Product> {
    const { data } = await apiClient.put<Product>(
      `/products/${encodeURIComponent(productId)}`,
      payload,
    );
    return data;
  },

  async deleteProduct(productId: string): Promise<void> {
    await apiClient.delete(`/products/${encodeURIComponent(productId)}`);
  },

  // Categories
  async listCategories(): Promise<Category[]> {
    const { data } = await apiClient.get<Category[]>("/categories");
    return data;
  },

  async createCategory(payload: CategoryPayload): Promise<Category> {
    const { data } = await apiClient.post<Category>("/categories", payload);
    return data;
  },

  async updateCategory(categoryId: string, payload: Partial<CategoryPayload>): Promise<Category> {
    const { data } = await apiClient.put<Category>(
      `/categories/${encodeURIComponent(categoryId)}`,
      payload,
    );
    return data;
  },

  async deleteCategory(categoryId: string): Promise<void> {
    await apiClient.delete(`/categories/${encodeURIComponent(categoryId)}`);
  },

  // Promotions & Versions (existing P3 APIs)
  async listPromotions(): Promise<Promotion[]> {
    const { data } = await apiClient.get<Promotion[]>("/promotions");
    return data;
  },

  async createPromotion(payload: PromotionPayload): Promise<Promotion> {
    const { data } = await apiClient.post<Promotion>("/promotions", payload);
    return data;
  },

  async updatePromotion(promotionId: string, payload: PromotionPayload): Promise<Promotion> {
    const { data } = await apiClient.put<Promotion>(
      `/promotions/${encodeURIComponent(promotionId)}`,
      payload,
    );
    return data;
  },

  async deletePromotion(promotionId: string): Promise<void> {
    await apiClient.delete(`/promotions/${encodeURIComponent(promotionId)}`);
  },

  async publishPromotions(): Promise<{ version: number; count: number; created_at: string }> {
    const { data } = await apiClient.post<{ version: number; count: number; created_at: string }>(
      "/promotions/publish",
    );
    return data;
  },

  async listRuleVersions(): Promise<RuleVersionSummary[]> {
    const { data } = await apiClient.get<RuleVersionSummary[]>("/promotions/versions");
    return data;
  },

  async getRuleVersion(version: number): Promise<{ version: number; rules: Promotion[]; created_at: string }> {
    const { data } = await apiClient.get<{ version: number; rules: Promotion[]; created_at: string }>(
      `/promotions/versions/${version}`,
    );
    return data;
  },

  // Orders
  async listOrders(params: {
    page?: number;
    page_size?: number;
    status?: string;
    user_id?: string;
  } = {}): Promise<OrderListResponse> {
    const cleanParams = Object.fromEntries(
      Object.entries(params).filter(([, value]) => value !== undefined && value !== ""),
    );
    const { data } = await apiClient.get<OrderListResponse>("/admin/orders", { params: cleanParams });
    return data;
  },

  async updateOrderStatus(
    orderRef: string,
    status: "confirmed" | "processing" | "shipped" | "delivered" | "cancelled",
  ): Promise<Order> {
    const { data } = await apiClient.patch<Order>(
      `/admin/orders/${encodeURIComponent(orderRef)}/status`,
      { status },
    );
    return data;
  },
};
