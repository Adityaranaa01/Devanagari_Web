// API Service for communicating with the backend
const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || "http://localhost:3001/api";

interface ApiResponse<T = any> {
  data?: T;
  error?: string;
  message?: string;
}

class ApiService {
  private baseURL: string;
  private token: string | null = null;

  constructor(baseURL: string) {
    this.baseURL = baseURL;
    this.loadToken();
  }

  private loadToken() {
    // Load token from localStorage or sessionStorage
    this.token =
      localStorage.getItem("supabase.auth.token") ||
      sessionStorage.getItem("supabase.auth.token") ||
      null;
  }

  private async getAuthHeaders(): Promise<HeadersInit> {
    this.loadToken(); // Refresh token in case it was updated

    const headers: HeadersInit = {
      "Content-Type": "application/json",
    };

    if (this.token) {
      headers["Authorization"] = `Bearer ${this.token}`;
    }

    return headers;
  }

  private async handleResponse<T>(response: Response): Promise<ApiResponse<T>> {
    try {
      const data = await response.json();

      if (!response.ok) {
        return {
          error:
            data.error || `HTTP ${response.status}: ${response.statusText}`,
        };
      }

      return { data };
    } catch (error) {
      return {
        error: `Failed to parse response: ${
          error instanceof Error ? error.message : "Unknown error"
        }`,
      };
    }
  }

  private async request<T>(
    endpoint: string,
    options: RequestInit = {}
  ): Promise<ApiResponse<T>> {
    try {
      const url = `${this.baseURL}${endpoint}`;
      const headers = await this.getAuthHeaders();

      const response = await fetch(url, {
        ...options,
        headers: {
          ...headers,
          ...options.headers,
        },
      });

      return await this.handleResponse<T>(response);
    } catch (error) {
      return {
        error: `Network error: ${
          error instanceof Error ? error.message : "Unknown error"
        }`,
      };
    }
  }

  // =====================================================
  // AUTHENTICATION METHODS
  // =====================================================

  async getProfile(): Promise<ApiResponse> {
    return this.request("/auth/profile");
  }

  async updateProfile(profileData: {
    name?: string;
    full_name?: string;
    phone?: string;
    avatar_url?: string;
  }): Promise<ApiResponse> {
    return this.request("/auth/profile", {
      method: "PUT",
      body: JSON.stringify(profileData),
    });
  }

  // =====================================================
  // PRODUCT METHODS
  // =====================================================

  async getProducts(): Promise<ApiResponse> {
    return this.request("/products");
  }

  async getProduct(id: string): Promise<ApiResponse> {
    return this.request(`/products/${id}`);
  }

  // Admin product methods
  async createProduct(productData: {
    name: string;
    description?: string;
    price: number;
    image_url?: string;
    stock?: number;
    weight: number;
    category?: string;
  }): Promise<ApiResponse> {
    return this.request("/admin/products", {
      method: "POST",
      body: JSON.stringify(productData),
    });
  }

  async updateProduct(
    id: string,
    productData: {
      name?: string;
      description?: string;
      price?: number;
      image_url?: string;
      stock?: number;
      weight?: number;
      category?: string;
      is_active?: boolean;
    }
  ): Promise<ApiResponse> {
    return this.request(`/admin/products/${id}`, {
      method: "PUT",
      body: JSON.stringify(productData),
    });
  }

  async deleteProduct(id: string): Promise<ApiResponse> {
    return this.request(`/admin/products/${id}`, {
      method: "DELETE",
    });
  }

  // =====================================================
  // CART METHODS
  // =====================================================

  async getCart(): Promise<ApiResponse> {
    return this.request("/cart");
  }

  async addToCart(productId: string, quantity: number): Promise<ApiResponse> {
    return this.request("/cart", {
      method: "POST",
      body: JSON.stringify({
        product_id: productId,
        quantity,
      }),
    });
  }

  async updateCartItem(itemId: string, quantity: number): Promise<ApiResponse> {
    return this.request(`/cart/${itemId}`, {
      method: "PUT",
      body: JSON.stringify({ quantity }),
    });
  }

  async removeFromCart(itemId: string): Promise<ApiResponse> {
    return this.request(`/cart/${itemId}`, {
      method: "DELETE",
    });
  }

  async clearCart(): Promise<ApiResponse> {
    return this.request("/cart", {
      method: "DELETE",
    });
  }

  // =====================================================
  // ORDER METHODS
  // =====================================================

  async getOrders(): Promise<ApiResponse> {
    return this.request("/orders");
  }

  async getOrder(id: string): Promise<ApiResponse> {
    return this.request(`/orders/${id}`);
  }

  async createOrder(orderData: {
    cart_items: Array<{
      product_id: string;
      quantity: number;
    }>;
    payment_data: {
      payment_id: string;
      payment_order_id: string;
      payment_signature: string;
    };
    shipping_address: any;
  }): Promise<ApiResponse> {
    return this.request("/orders", {
      method: "POST",
      body: JSON.stringify(orderData),
    });
  }

  async cancelOrder(
    orderId: string,
    refundData?: {
      refund_id: string;
      refund_amount: number;
      refund_reason: string;
      refund_status: "pending" | "processed" | "failed";
      refunded_at: string;
    }
  ): Promise<ApiResponse> {
    return this.request(`/orders/${orderId}/cancel`, {
      method: "PUT",
      body: JSON.stringify({ refund_data: refundData }),
    });
  }

  // =====================================================
  // RAZORPAY METHODS
  // =====================================================

  async createRazorpayOrder(orderData: {
    amount: number;
    currency?: string;
    receipt?: string;
    notes?: Record<string, any>;
  }): Promise<ApiResponse> {
    return this.request("/razorpay/create-order", {
      method: "POST",
      body: JSON.stringify(orderData),
    });
  }

  async verifyRazorpayPayment(paymentData: {
    razorpay_payment_id: string;
    razorpay_order_id: string;
    razorpay_signature: string;
  }): Promise<ApiResponse> {
    return this.request("/razorpay/verify-payment", {
      method: "POST",
      body: JSON.stringify(paymentData),
    });
  }

  // =====================================================
  // ADMIN METHODS
  // =====================================================

  async getUsers(): Promise<ApiResponse> {
    return this.request("/admin/users");
  }

  async updateUserRole(
    userId: string,
    roleData: {
      role: "user" | "admin" | "super_admin";
      is_admin?: boolean;
    }
  ): Promise<ApiResponse> {
    return this.request(`/admin/users/${userId}/role`, {
      method: "PUT",
      body: JSON.stringify(roleData),
    });
  }

  async getAdminOrders(): Promise<ApiResponse> {
    return this.request("/admin/orders");
  }

  async updateOrderStatus(
    orderId: string,
    status: string
  ): Promise<ApiResponse> {
    return this.request(`/admin/orders/${orderId}/status`, {
      method: "PUT",
      body: JSON.stringify({ status }),
    });
  }

  async cancelOrderAdmin(
    orderId: string,
    refundData?: {
      refund_id: string;
      refund_amount: number;
      refund_reason: string;
      refund_status: "pending" | "processed" | "failed";
      refunded_at: string;
    },
    reason?: string
  ): Promise<ApiResponse> {
    return this.request(`/admin/orders/${orderId}/cancel`, {
      method: "PUT",
      body: JSON.stringify({ refund_data: refundData, reason }),
    });
  }

  async getAdminActions(): Promise<ApiResponse> {
    return this.request("/admin/actions");
  }

  async getAdminStats(): Promise<ApiResponse> {
    return this.request("/admin/stats");
  }

  // =====================================================
  // ADDRESS METHODS
  // =====================================================

  async getAddresses(): Promise<ApiResponse> {
    return this.request("/addresses");
  }

  async createAddress(addressData: {
    name: string;
    phone: string;
    address_line_1: string;
    address_line_2?: string;
    city: string;
    state: string;
    postal_code: string;
    country?: string;
    is_default?: boolean;
  }): Promise<ApiResponse> {
    return this.request("/addresses", {
      method: "POST",
      body: JSON.stringify(addressData),
    });
  }

  async updateAddress(
    addressId: string,
    addressData: {
      name?: string;
      phone?: string;
      address_line_1?: string;
      address_line_2?: string;
      city?: string;
      state?: string;
      postal_code?: string;
      country?: string;
      is_default?: boolean;
    }
  ): Promise<ApiResponse> {
    return this.request(`/addresses/${addressId}`, {
      method: "PUT",
      body: JSON.stringify(addressData),
    });
  }

  async deleteAddress(addressId: string): Promise<ApiResponse> {
    return this.request(`/addresses/${addressId}`, {
      method: "DELETE",
    });
  }

  // =====================================================
  // PROMO CODE METHODS
  // =====================================================

  async getPromoCodes(): Promise<ApiResponse> {
    return this.request("/promo-codes");
  }

  async validatePromoCode(
    code: string,
    subtotal: number
  ): Promise<ApiResponse> {
    return this.request("/promo/validate", {
      method: "POST",
      body: JSON.stringify({ code, subtotal }),
    });
  }

  async applyPromoCode(code: string, subtotal: number): Promise<ApiResponse> {
    return this.request("/promo/apply", {
      method: "POST",
      body: JSON.stringify({ code, subtotal }),
    });
  }

  // Admin promo code methods
  async getAdminPromoCodes(): Promise<ApiResponse> {
    return this.request("/admin/promo-codes");
  }

  async createPromoCode(promoData: {
    code: string;
    description: string;
    discount_type: "percentage" | "fixed" | "shipping";
    discount_value: number;
    min_order_amount: number;
    max_discount_amount?: number;
    usage_limit?: number;
    is_active?: boolean;
    valid_from?: string;
    valid_until?: string;
  }): Promise<ApiResponse> {
    return this.request("/admin/promo-codes", {
      method: "POST",
      body: JSON.stringify(promoData),
    });
  }

  async updatePromoCode(
    id: string,
    promoData: {
      code?: string;
      description?: string;
      discount_type?: "percentage" | "fixed" | "shipping";
      discount_value?: number;
      min_order_amount?: number;
      max_discount_amount?: number;
      usage_limit?: number;
      is_active?: boolean;
      valid_from?: string;
      valid_until?: string;
    }
  ): Promise<ApiResponse> {
    return this.request(`/admin/promo-codes/${id}`, {
      method: "PUT",
      body: JSON.stringify(promoData),
    });
  }

  async deletePromoCode(id: string): Promise<ApiResponse> {
    return this.request(`/admin/promo-codes/${id}`, {
      method: "DELETE",
    });
  }

  // =====================================================
  // UTILITY METHODS
  // =====================================================

  setToken(token: string | null) {
    this.token = token;
    if (token) {
      localStorage.setItem("supabase.auth.token", token);
    } else {
      localStorage.removeItem("supabase.auth.token");
    }
  }

  clearToken() {
    this.token = null;
    localStorage.removeItem("supabase.auth.token");
    sessionStorage.removeItem("supabase.auth.token");
  }

  isAuthenticated(): boolean {
    return !!this.token;
  }
}

// Create and export a singleton instance
export const apiService = new ApiService(API_BASE_URL);
export default apiService;
