export type UserRole = "customer" | "admin";

export interface User {
  id: string;
  email: string;
  full_name: string;
  role: UserRole;
  is_active: boolean;
  visit_count: number;
  created_at: string;
}

export interface TokenResponse {
  access_token: string;
  token_type: string;
  expires_in: number;
  user: User;
}

export interface Category {
  id: string;
  name: string;
  slug: string;
  description: string;
  created_at: string;
  updated_at: string;
}

export interface Product {
  id: string;
  sku: string;
  name: string;
  description: string;
  category_id: string;
  category_slug: string;
  category_name: string;
  price_minor: number;
  stock_quantity: number;
  image_url: string | null;
  active: boolean;
  created_at: string;
  updated_at: string;
}

export interface ProductListResponse {
  items: Product[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}

export interface CartItem {
  id: string;
  product_id: string;
  sku: string;
  name: string;
  category_slug: string;
  category_name: string;
  image_url: string | null;
  unit_price_minor: number;
  quantity: number;
  stock_quantity: number;
  active: boolean;
  line_number: number;
  original_minor: number;
  discount_minor: number;
  final_minor: number;
}

export interface PromotionAppliedDetail {
  rule: string;
  name: string | null;
  promotion_type: string | null;
  units: string[];
  saving: number;
}

export interface PromotionRejectedDetail {
  rule: string;
  name: string | null;
  promotion_type: string | null;
  reason: string;
}

export interface Cart {
  quote_id: string | null;
  rule_version: number;
  visit_number: number;
  items: CartItem[];
  original_total_minor: number;
  total_discount_minor: number;
  final_total_minor: number;
  applied: PromotionAppliedDetail[];
  rejected: PromotionRejectedDetail[];
  line_allocations: Array<Record<string, unknown>>;
}

export interface ShippingAddress {
  full_name: string;
  phone: string;
  line1: string;
  line2?: string;
  city: string;
  state: string;
  postal_code: string;
  country: string;
}

export interface OrderItem {
  id: string;
  product_id: string;
  line_number: number;
  sku: string;
  product_name: string;
  category_slug: string;
  quantity: number;
  returned_quantity: number;
  unit_price_minor: number;
  original_minor: number;
  discount_minor: number;
  final_minor: number;
  unit_allocations: Array<Record<string, unknown>>;
}

export interface OrderReturn {
  id: string;
  order_id: string;
  user_id: string;
  reason: string;
  items: Array<{
    line_number: number;
    sku: string;
    quantity: number;
    refund_minor: number;
  }>;
  refund_minor: number;
  created_at: string;
}

export interface Order {
  id: string;
  order_number: string;
  user_id: string;
  quote_id: string;
  rule_version: number;
  status: string;
  original_total_minor: number;
  total_discount_minor: number;
  final_total_minor: number;
  refunded_total_minor: number;
  applied_promotions: PromotionAppliedDetail[];
  rejected_promotions: PromotionRejectedDetail[];
  shipping_address: ShippingAddress;
  notes: string;
  cancelled_at: string | null;
  created_at: string;
  updated_at: string;
  items: OrderItem[];
  returns: OrderReturn[];
}

export interface OrderListResponse {
  items: Order[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}

export type PromotionType =
  | "item_percentage"
  | "item_fixed"
  | "category_percentage"
  | "category_fixed"
  | "buy_x_get_y"
  | "bundle"
  | "order_threshold"
  | "nth_visit"
  | "once_per_30_days";

export interface Promotion {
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
