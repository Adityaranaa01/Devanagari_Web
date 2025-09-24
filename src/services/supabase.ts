import { supabase } from "../lib/supabaseClient";
import apiService from "./api";

export type Product = {
  id: string;
  name: string;
  description: string;
  price: number;
  image_url: string;
  stock: number;
  weight: number; // in grams
  created_at: string;
};

export type CartItem = {
  id: string;
  user_id: string;
  product_id: string;
  quantity: number;
  product?: Product;
};

export type Order = {
  id: string;
  user_id: string;
  order_number?: string;
  subtotal: number;
  total: number;
  tax_amount?: number;
  shipping_amount?: number;
  discount_amount?: number;
  status:
    | "pending"
    | "processing"
    | "shipped"
    | "delivered"
    | "cancelled"
    | "refunded";
  payment_id?: string;
  payment_order_id?: string;
  payment_signature?: string;
  payment_status?: "pending" | "paid" | "failed" | "refunded";
  payment_method?: string;
  currency?: string;
  shipping_address?: any;
  billing_address?: any;
  notes?: string;
  admin_notes?: string;
  // Refund information
  refund_id?: string;
  refund_amount?: number;
  refund_reason?: string;
  refund_status?: "pending" | "processed" | "failed";
  refunded_at?: string;
  created_at: string;
  updated_at?: string;
};

export type OrderItem = {
  id: string;
  order_id: string;
  product_id: string;
  product_name: string;
  product_price: number;
  quantity: number;
  total_price: number;
  product?: Product;
};

export type UserAddress = {
  id: string;
  user_id: string;
  name: string;
  phone: string;
  address_line_1: string;
  address_line_2?: string;
  city: string;
  state: string;
  postal_code: string;
  country: string;
  is_default: boolean;
  created_at: string;
  updated_at?: string;
};

// Products Service - Now using backend API for security
export const productsService = {
  async getAllProducts(): Promise<Product[]> {
    const response = await apiService.getProducts();
    if (response.error) {
      console.error("Error fetching products:", response.error);
      throw new Error(response.error);
    }
    return response.data || [];
  },

  async getProductById(id: string): Promise<Product | null> {
    const response = await apiService.getProduct(id);
    if (response.error) {
      console.error("Error fetching product:", response.error);
      return null;
    }
    return response.data;
  },

  async createProduct(
    product: Omit<Product, "id" | "created_at">
  ): Promise<Product> {
    const response = await apiService.createProduct(product);
    if (response.error) {
      console.error("Error creating product:", response.error);
      throw new Error(response.error);
    }
    return response.data;
  },

  async ensureSampleProducts(): Promise<Product[]> {
    // Check if products exist
    const existingProducts = await this.getAllProducts();

    if (existingProducts.length > 0) {
      return existingProducts;
    }

    // Create sample products if none exist
    const sampleProducts = [
      {
        name: "Devanagari Health Mix 200g",
        description:
          "A premium blend of 21 natural grains, millets, and pulses, carefully crafted to provide complete nutrition. This 200g pack is perfect for trying our signature health mix.",
        price: 200.0,
        image_url: "/src/assets/shop/First page Flipkart.png",
        stock: 100,
        weight: 200,
      },
      {
        name: "Devanagari Health Mix 450g",
        description:
          "A premium blend of 21 natural grains, millets, and pulses, carefully crafted to provide complete nutrition. This 450g pack offers great value for regular consumption.",
        price: 400.0,
        image_url: "/src/assets/shop/First page Flipkart.png",
        stock: 100,
        weight: 450,
      },
      {
        name: "Devanagari Health Mix 900g",
        description:
          "A premium blend of 21 natural grains, millets, and pulses, carefully crafted to provide complete nutrition. This 900g family pack is perfect for households.",
        price: 800.0,
        image_url: "/src/assets/shop/First page Flipkart.png",
        stock: 100,
        weight: 900,
      },
    ];

    const createdProducts: Product[] = [];
    for (const product of sampleProducts) {
      try {
        const created = await this.createProduct(product);
        createdProducts.push(created);
      } catch (error) {
        console.error("Error creating sample product:", error);
      }
    }

    return createdProducts;
  },
};

// Cart Service - Now using backend API for security
export const cartService = {
  async getCartItems(userId: string): Promise<CartItem[]> {
    const response = await apiService.getCart();
    if (response.error) {
      console.error("Error fetching cart items:", response.error);
      throw new Error(response.error);
    }
    return response.data || [];
  },

  async addToCart(
    userId: string,
    productData: {
      name: string;
      weight: number;
      price: number;
      description?: string;
      image_url?: string;
    },
    quantity: number = 1
  ): Promise<void> {
    try {
      console.log("🛒 Adding to cart:", { productData, quantity, userId });

      // First, ensure the product exists in the database
      let productId: string;

      // Check if product already exists
      const { data: existingProduct, error: productCheckError } = await supabase
        .from("products")
        .select("id")
        .eq("name", productData.name)
        .eq("weight", productData.weight)
        .single();

      if (productCheckError && productCheckError.code !== "PGRST116") {
        console.error("❌ Error checking existing product:", productCheckError);
        throw new Error(
          `Failed to check existing product: ${productCheckError.message}`
        );
      }

      if (existingProduct) {
        // Product exists, use its ID
        productId = existingProduct.id;
        console.log("Using existing product ID:", productId);
      } else {
        // Create new product
        const { data: newProduct, error: createError } = await supabase
          .from("products")
          .insert({
            name: productData.name,
            description:
              productData.description ||
              "A premium blend of 21 natural grains, millets, and pulses",
            price: productData.price,
            image_url:
              productData.image_url ||
              "/src/assets/shop/First page Flipkart.png",
            stock: 100,
            weight: productData.weight,
          })
          .select("id")
          .single();

        if (createError) {
          console.error("❌ Error creating product:", createError);
          throw new Error(`Failed to create product: ${createError.message}`);
        }

        productId = newProduct.id;
      }

      // Use backend API to add to cart
      const response = await apiService.addToCart(productId, quantity);
      if (response.error) {
        console.error("Error adding to cart:", response.error);
        throw new Error(response.error);
      }
    } catch (error) {
      console.error("Cart service error:", error);
      throw error;
    }
  },

  async updateCartItemQuantity(
    cartItemId: string,
    quantity: number
  ): Promise<void> {
    if (quantity <= 0) {
      await this.removeFromCart(cartItemId);
      return;
    }

    const response = await apiService.updateCartItem(cartItemId, quantity);
    if (response.error) {
      console.error("Error updating cart item quantity:", response.error);
      throw new Error(response.error);
    }
  },

  async removeFromCart(cartItemId: string): Promise<void> {
    const response = await apiService.removeFromCart(cartItemId);
    if (response.error) {
      console.error("Error removing cart item:", response.error);
      throw new Error(response.error);
    }
  },

  async clearCart(userId: string): Promise<void> {
    const response = await apiService.clearCart();
    if (response.error) {
      console.error("Error clearing cart:", response.error);
      throw new Error(response.error);
    }
  },
};

// Orders Service - Now using backend API for security
export const ordersService = {
  async createOrder(
    userId: string,
    cartItems: CartItem[],
    paymentData?: {
      payment_id?: string;
      payment_order_id?: string;
      payment_signature?: string;
      payment_status?: string;
      payment_method?: string;
      currency?: string;
    },
    shippingAddress?: any
  ): Promise<Order> {
    // Prepare order data for backend API
    const orderData = {
      cart_items: cartItems.map((item) => ({
        product_id: item.product_id,
        quantity: item.quantity,
      })),
      payment_data: {
        razorpay_payment_id: paymentData?.payment_id || "",
        razorpay_order_id: paymentData?.payment_order_id || "",
        razorpay_signature: paymentData?.payment_signature || "",
      },
      shipping_address: shippingAddress || {},
    };

    console.log("Order data being sent:", orderData);
    const response = await apiService.createOrder(orderData);
    if (response.error) {
      console.error("Error creating order:", response.error);
      throw new Error(response.error);
    }

    return response.data;
  },

  async updateOrderPayment(
    orderId: string,
    paymentData: {
      payment_id: string;
      payment_signature: string;
      payment_status: string;
    }
  ): Promise<void> {
    // This is now handled by the backend during order creation
    console.log(
      "Order payment update handled by backend during order creation"
    );
  },

  async getUserOrders(
    userId: string
  ): Promise<(Order & { order_items: OrderItem[] })[]> {
    const response = await apiService.getOrders();
    if (response.error) {
      console.error("Error fetching user orders:", response.error);
      throw new Error(response.error);
    }
    return response.data || [];
  },

  async updateOrderStatus(
    orderId: string,
    status: Order["status"]
  ): Promise<void> {
    const response = await apiService.updateOrderStatus(orderId, status);
    if (response.error) {
      console.error("Error updating order status:", response.error);
      throw new Error(response.error);
    }
  },

  async updateOrderRefund(
    orderId: string,
    refundData: {
      refund_id: string;
      refund_amount: number;
      refund_reason: string;
      refund_status: "pending" | "processed" | "failed";
      refunded_at: string;
      status?: "cancelled" | "refunded";
      payment_status?: "refunded";
    }
  ): Promise<void> {
    // This should be handled by admin through the backend API
    console.log(
      "Order refund update should be handled by admin through backend API"
    );
  },

  async cancelOrder(
    orderId: string,
    refundData?: {
      refund_id: string;
      refund_amount: number;
      refund_reason: string;
      refund_status: "pending" | "processed" | "failed";
      refunded_at: string;
    }
  ): Promise<void> {
    const response = await apiService.cancelOrder(orderId, refundData);
    if (response.error) {
      console.error("Error cancelling order:", response.error);
      throw new Error(response.error);
    }
  },
};

// User Service - Now using backend API for security
export const userService = {
  async createOrUpdateUser(user: {
    id: string;
    email: string;
    name?: string;
    avatar_url?: string;
  }): Promise<void> {
    try {
      console.log("Creating/updating user in database:", {
        id: user.id,
        email: user.email,
      });

      // This is now handled by the backend during authentication
      console.log(
        "✅ User creation/update handled by backend during authentication"
      );
    } catch (error) {
      console.error("❌ User service error:", error);
      throw error;
    }
  },

  async getUser(userId: string) {
    try {
      const response = await apiService.getProfile();
      if (response.error) {
        console.error("Error fetching user:", response.error);
        return null;
      }
      return response.data;
    } catch (error) {
      console.error("Error in getUser:", error);
      return null;
    }
  },

  async ensureUserExists(user: {
    id: string;
    email: string;
    name?: string;
    avatar_url?: string;
  }): Promise<void> {
    try {
      // This is now handled by the backend during authentication
      console.log(
        "✅ User existence check handled by backend during authentication"
      );
    } catch (error) {
      console.error("Error ensuring user exists:", error);
      throw error;
    }
  },

  async updateUserLastLogin(userId: string): Promise<void> {
    try {
      // This is now handled by the backend during authentication
      console.log(
        "✅ User last_login update handled by backend during authentication"
      );
    } catch (error) {
      console.error("Error updating user last_login:", error);
      throw error;
    }
  },
};

// Address Service - Now using backend API for security
export const addressService = {
  async getUserAddresses(userId: string): Promise<UserAddress[]> {
    const response = await apiService.getAddresses();
    if (response.error) {
      console.error("Error fetching user addresses:", response.error);
      throw new Error(response.error);
    }
    return response.data || [];
  },

  async createAddress(
    userId: string,
    addressData: Omit<
      UserAddress,
      "id" | "user_id" | "created_at" | "updated_at"
    >
  ): Promise<UserAddress> {
    const response = await apiService.createAddress(addressData);
    if (response.error) {
      console.error("Error creating address:", response.error);
      throw new Error(response.error);
    }
    return response.data;
  },

  async updateAddress(
    addressId: string,
    addressData: Partial<
      Omit<UserAddress, "id" | "user_id" | "created_at" | "updated_at">
    >
  ): Promise<UserAddress> {
    const response = await apiService.updateAddress(addressId, addressData);
    if (response.error) {
      console.error("Error updating address:", response.error);
      throw new Error(response.error);
    }
    return response.data;
  },

  async deleteAddress(addressId: string): Promise<void> {
    const response = await apiService.deleteAddress(addressId);
    if (response.error) {
      console.error("Error deleting address:", response.error);
      throw new Error(response.error);
    }
  },

  async setDefaultAddress(addressId: string, userId: string): Promise<void> {
    // Update the address to be default
    const response = await apiService.updateAddress(addressId, {
      is_default: true,
    });
    if (response.error) {
      console.error("Error setting default address:", response.error);
      throw new Error(response.error);
    }
  },
};
