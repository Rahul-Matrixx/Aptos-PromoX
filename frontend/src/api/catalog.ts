import { apiClient } from "./client";
import type { Category, Product, ProductListResponse } from "@/types/api";

export interface ProductQueryParams {
  page?: number;
  page_size?: number;
  search?: string;
  category?: string;
  min_price_minor?: number;
  max_price_minor?: number;
  in_stock?: boolean;
  sort?: "newest" | "price_asc" | "price_desc" | "name_asc";
}

export const catalogApi = {
  async listCategories(): Promise<Category[]> {
    const { data } = await apiClient.get<Category[]>("/categories");
    return data;
  },

  async getCategory(ref: string): Promise<Category> {
    const { data } = await apiClient.get<Category>(`/categories/${encodeURIComponent(ref)}`);
    return data;
  },

  async listProducts(params: ProductQueryParams = {}): Promise<ProductListResponse> {
    const cleanParams = Object.fromEntries(
      Object.entries(params).filter(([, value]) => value !== undefined && value !== ""),
    );
    const { data } = await apiClient.get<ProductListResponse>("/products", {
      params: cleanParams,
    });
    return data;
  },

  async getProduct(ref: string): Promise<Product> {
    const { data } = await apiClient.get<Product>(`/products/${encodeURIComponent(ref)}`);
    return data;
  },
};
