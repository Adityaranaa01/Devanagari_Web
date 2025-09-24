import React, { useState, useEffect, useMemo } from "react";
import {
  X,
  ChevronDown,
  Tag,
  MapPin,
  CreditCard,
  Check,
  ArrowRight,
  Plus,
} from "lucide-react";
import { useCart } from "../context/CartContext";
import { useAuth } from "../context/AuthContext";
import { useNotification } from "../context/NotificationContext";
import {
  addressService,
  UserAddress,
  ordersService,
} from "../services/supabase";
import { supabase } from "../lib/supabaseClient";
import razorpayService from "../services/razorpay";
import apiService from "../services/api";

interface CheckoutModalProps {
  isOpen: boolean;
  onClose: () => void;
}

interface RazorpayPaymentResponse {
  razorpay_payment_id: string;
  razorpay_order_id: string;
  razorpay_signature: string;
}

interface AddressFormData {
  name: string;
  phone: string;
  address_line_1: string;
  address_line_2: string;
  city: string;
  state: string;
  postal_code: string;
  country: string;
  is_default: boolean;
}

const CheckoutModal: React.FC<CheckoutModalProps> = ({ isOpen, onClose }) => {
  const { items: cartItems, totalPrice, clearCart } = useCart();

  // Debug cart items structure
  console.log("Cart items in CheckoutModal:", cartItems);
  const { user } = useAuth();
  const { showSuccess, showError, showInfo } = useNotification();

  // Modal state
  const [currentStep, setCurrentStep] = useState(1);
  const [isOrderSummaryOpen, setIsOrderSummaryOpen] = useState(false);
  const [promoCode, setPromoCode] = useState("");
  const [promoApplied, setPromoApplied] = useState(false);
  const [promoDiscount, setPromoDiscount] = useState(0);
  const [addresses, setAddresses] = useState<UserAddress[]>([]);
  const [selectedAddress, setSelectedAddress] = useState<UserAddress | null>(
    null
  );
  const [loading, setLoading] = useState(false);
  const [paymentLoading, setPaymentLoading] = useState(false);
  const [showOffersModal, setShowOffersModal] = useState(false);
  const [availableOffers, setAvailableOffers] = useState<any[]>([]);
  const [showPolicyModal, setShowPolicyModal] = useState(false);
  const [showAddressForm, setShowAddressForm] = useState(false);
  const [editingAddress, setEditingAddress] = useState<UserAddress | null>(
    null
  );
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [addressToDelete, setAddressToDelete] = useState<string | null>(null);
  const [addressFormData, setAddressFormData] = useState<AddressFormData>({
    name: "",
    phone: "",
    address_line_1: "",
    address_line_2: "",
    city: "",
    state: "",
    postal_code: "",
    country: "India",
    is_default: false,
  });

  // Free delivery pincodes
  const freeDeliveryPincodes = [
    "577001",
    "577002",
    "577003",
    "577004",
    "577005",
    "577006",
    "577008",
  ];

  // Calculate totals
  const subtotal = totalPrice;
  const isFreeDelivery =
    selectedAddress &&
    freeDeliveryPincodes.includes(selectedAddress.postal_code);
  const shipping = isFreeDelivery ? 0 : 99;
  const discount = promoApplied ? promoDiscount : 0;
  const total = subtotal + shipping - discount;

  // Fetch available offers from database
  const fetchOffers = async () => {
    try {
      const { data, error } = await supabase
        .from("promo_codes")
        .select("*")
        .eq("is_active", true)
        .order("created_at", { ascending: false });

      if (error) throw error;

      const offers = (data || []).map((promo) => ({
        code: promo.code,
        discount: promo.discount_value,
        type: promo.discount_type,
        description: promo.description,
        minOrder: promo.min_order_amount,
        applicable: subtotal >= promo.min_order_amount,
      }));

      setAvailableOffers(offers);
    } catch (error) {
      console.error("Error fetching offers:", error);
      // Fallback to empty array if fetch fails
      setAvailableOffers([]);
    }
  };

  // Calculate offers based on current subtotal
  const offers = useMemo(() => {
    return availableOffers.map((offer) => ({
      ...offer,
      applicable: subtotal >= offer.minOrder,
    }));
  }, [availableOffers, subtotal]);

  // Load addresses and offers when modal opens
  useEffect(() => {
    if (isOpen && user) {
      fetchAddresses();
      fetchOffers();
    }
  }, [isOpen, user]);

  // Prevent body scroll when modal is open
  useEffect(() => {
    if (isOpen) {
      // Save current scroll position
      const scrollY = window.scrollY;

      // Prevent body scroll
      document.body.style.position = "fixed";
      document.body.style.top = `-${scrollY}px`;
      document.body.style.width = "100%";
      document.body.style.overflow = "hidden";

      return () => {
        // Restore scroll position and body styles
        document.body.style.position = "";
        document.body.style.top = "";
        document.body.style.width = "";
        document.body.style.overflow = "";
        window.scrollTo(0, scrollY);
      };
    }
  }, [isOpen]);

  const fetchAddresses = async () => {
    if (!user) return;

    try {
      setLoading(true);
      const userAddresses = await addressService.getUserAddresses(user.id);
      setAddresses(userAddresses);

      // Auto-select default address if available
      const defaultAddress = userAddresses.find((addr) => addr.is_default);
      if (defaultAddress) {
        setSelectedAddress(defaultAddress);
      }
    } catch (error) {
      console.error("Error fetching addresses:", error);
      showError("Error", "Failed to load addresses");
    } finally {
      setLoading(false);
    }
  };

  const handlePromoCode = async () => {
    if (!promoCode.trim()) {
      showError("Invalid Code", "Please enter a promo code");
      return;
    }

    try {
      const response = await apiService.validatePromoCode(promoCode, subtotal);

      if (response.error) {
        showError("Invalid Code", response.error);
        return;
      }

      if (response.data && response.data.valid) {
        setPromoApplied(true);
        // Use the discount amount calculated by the server
        setPromoDiscount(response.data.discountAmount || 0);
        showSuccess("Promo Applied", `${response.data.description}`);
      } else {
        showError("Invalid Code", "The promo code you entered is not valid");
      }
    } catch (error) {
      console.error("Promo code validation error:", error);
      showError("Error", "Failed to validate promo code. Please try again.");
    }
  };

  const handleOfferSelect = (offer: any) => {
    if (offer.applicable) {
      setPromoCode(offer.code);
      setShowOffersModal(false);
    } else {
      showError(
        "Not Applicable",
        `This offer requires a minimum order of ₹${
          offer.minOrder
        }. Your current order is ₹${subtotal.toFixed(2)}`
      );
    }
  };

  const handleContinue = () => {
    if (currentStep === 1) {
      if (!selectedAddress) {
        showError("Address Required", "Please select a shipping address");
        return;
      }
      setCurrentStep(2);
    }
  };

  const handlePayment = async () => {
    if (!selectedAddress) {
      showError("Address Required", "Please select a shipping address");
      return;
    }

    if (!user?.email) {
      showError("Authentication Required", "Please sign in to make a payment");
      return;
    }

    setPaymentLoading(true);
    try {
      // Create Razorpay order
      const order = await razorpayService.createOrder(
        total, // Amount in INR
        cartItems.map((item) => ({
          id: item.id,
          name: item.product?.name || "Product",
          quantity: item.quantity,
          price: item.product?.price || 0,
        })),
        user.email
      );

      // Open payment modal
      await razorpayService.openPaymentModal(
        order,
        user.email,
        user.user_metadata?.full_name || user.email,
        user.user_metadata?.phone,
        async (response) => {
          try {
            // Verify payment first
            const verification = await razorpayService.verifyPayment(response);

            if (verification.isValid) {
              console.log("Payment verified, creating order with:", {
                userId: user.id,
                cartItems: cartItems,
                paymentData: {
                  payment_id: response.razorpay_payment_id,
                  payment_order_id: order.id,
                  payment_signature: response.razorpay_signature,
                  payment_status: "paid",
                  payment_method: "razorpay",
                  currency: "INR",
                },
                selectedAddress: selectedAddress,
              });

              // Create order in database using the ordersService
              const createdOrder = await ordersService.createOrder(
                user.id,
                cartItems,
                {
                  payment_id: response.razorpay_payment_id,
                  payment_order_id: order.id,
                  payment_signature: response.razorpay_signature,
                  payment_status: "paid",
                  payment_method: "razorpay",
                  currency: "INR",
                },
                selectedAddress
              );

              showSuccess(
                "Payment Successful",
                `Your order has been placed successfully! Order #${
                  createdOrder.order_number || createdOrder.id.slice(0, 8)
                }`
              );
              clearCart();
              onClose();
              // Navigate to profile page where orders are displayed
              window.location.href = "/profile";
            } else {
              throw new Error("Payment verification failed");
            }
          } catch (error) {
            console.error("Error processing payment success:", error);
            showError(
              "Payment Error",
              "Payment was successful but there was an error processing your order. Please contact support."
            );
          }
        },
        (error) => {
          showError("Payment Failed", error.message);
        }
      );
    } catch (error) {
      console.error("Payment error:", error);
      showError(
        "Payment Error",
        "Failed to initiate payment. Please try again."
      );
    } finally {
      setPaymentLoading(false);
    }
  };

  const handleAddressSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;

    try {
      if (editingAddress) {
        await addressService.updateAddress(editingAddress.id, addressFormData);
        showSuccess("Address Updated", "Address updated successfully!");
      } else {
        await addressService.createAddress(user.id, addressFormData);
        showSuccess("Address Added", "Address added successfully!");
      }
      await fetchAddresses();
      resetAddressForm();
    } catch (error) {
      console.error("Error saving address:", error);
      showError("Save Failed", "Failed to save address. Please try again.");
    }
  };

  const handleEditAddress = (address: UserAddress) => {
    setEditingAddress(address);
    setAddressFormData({
      name: address.name,
      phone: address.phone,
      address_line_1: address.address_line_1,
      address_line_2: address.address_line_2 || "",
      city: address.city,
      state: address.state,
      postal_code: address.postal_code,
      country: address.country,
      is_default: address.is_default,
    });
    setShowAddressForm(true);
  };

  const handleDeleteAddress = (addressId: string) => {
    setAddressToDelete(addressId);
    setShowDeleteModal(true);
  };

  const confirmDeleteAddress = async () => {
    if (!addressToDelete) return;

    try {
      await addressService.deleteAddress(addressToDelete);
      await fetchAddresses();

      // If the deleted address was selected, clear selection
      if (selectedAddress?.id === addressToDelete) {
        setSelectedAddress(null);
      }

      showSuccess("Address Deleted", "Address deleted successfully!");
    } catch (error) {
      console.error("Error deleting address:", error);
      showError("Delete Failed", "Failed to delete address. Please try again.");
    } finally {
      setShowDeleteModal(false);
      setAddressToDelete(null);
    }
  };

  const resetAddressForm = () => {
    setAddressFormData({
      name: "",
      phone: "",
      address_line_1: "",
      address_line_2: "",
      city: "",
      state: "",
      postal_code: "",
      country: "India",
      is_default: false,
    });
    setEditingAddress(null);
    setShowAddressForm(false);
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-2 sm:p-4 z-50">
      <div className="bg-white rounded-xl shadow-2xl max-w-2xl w-full max-h-[95vh] sm:max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-center justify-between p-4 sm:p-6 border-b border-gray-200">
          <div className="flex items-center space-x-2 sm:space-x-3">
            <img
              src="/src/assets/logo.png"
              alt="Logo"
              className="h-6 w-6 sm:h-8 sm:w-8"
            />
            <h2 className="text-lg sm:text-xl font-bold text-[#4A5C3D]">
              Devanagari
            </h2>
          </div>
          <button
            onClick={onClose}
            className="text-gray-400 hover:text-gray-600 transition-colors p-1"
          >
            <X size={20} className="sm:w-6 sm:h-6" />
          </button>
        </div>

        {/* Progress Indicator */}
        <div className="px-4 sm:px-6 py-3 sm:py-4 border-b border-gray-200">
          <div className="flex items-center justify-center space-x-4 sm:space-x-8">
            <div className="flex items-center space-x-1 sm:space-x-2">
              <div
                className={`w-6 h-6 sm:w-8 sm:h-8 rounded-full flex items-center justify-center text-xs sm:text-sm ${
                  currentStep >= 1
                    ? "bg-[#4A5C3D] text-white"
                    : "bg-gray-200 text-gray-500"
                }`}
              >
                {currentStep > 1 ? (
                  <Check size={12} className="sm:w-4 sm:h-4" />
                ) : (
                  "1"
                )}
              </div>
              <span
                className={`text-xs sm:text-sm font-medium ${
                  currentStep >= 1 ? "text-[#4A5C3D]" : "text-gray-500"
                }`}
              >
                Address
              </span>
            </div>
            <div className="w-4 sm:w-8 h-0.5 bg-gray-200"></div>
            <div className="flex items-center space-x-1 sm:space-x-2">
              <div
                className={`w-6 h-6 sm:w-8 sm:h-8 rounded-full flex items-center justify-center text-xs sm:text-sm ${
                  currentStep >= 2
                    ? "bg-[#4A5C3D] text-white"
                    : "bg-gray-200 text-gray-500"
                }`}
              >
                {currentStep > 2 ? (
                  <Check size={12} className="sm:w-4 sm:h-4" />
                ) : (
                  "2"
                )}
              </div>
              <span
                className={`text-xs sm:text-sm font-medium ${
                  currentStep >= 2 ? "text-[#4A5C3D]" : "text-gray-500"
                }`}
              >
                Pay
              </span>
            </div>
          </div>
        </div>

        {/* Order Summary */}
        <div className="px-4 sm:px-6 py-3 sm:py-4 border-b border-gray-200">
          <button
            onClick={() => setIsOrderSummaryOpen(!isOrderSummaryOpen)}
            className="flex items-center justify-between w-full text-left"
          >
            <span className="text-sm sm:text-base font-semibold text-[#4A5C3D]">
              Order Summary
            </span>
            <ChevronDown
              size={18}
              className={`transition-transform sm:w-5 sm:h-5 ${
                isOrderSummaryOpen ? "rotate-180" : ""
              }`}
            />
          </button>
          {isOrderSummaryOpen && (
            <div className="mt-4 space-y-4">
              {/* Product Details */}
              <div className="space-y-3">
                <h4 className="font-semibold text-[#4A5C3D] text-sm">
                  Items in your order:
                </h4>
                {cartItems.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center space-x-3 p-2 bg-gray-50 rounded-lg"
                  >
                    <img
                      src={item.product?.image_url || "/src/assets/logo.png"}
                      alt={item.product?.name || "Product"}
                      className="w-12 h-12 object-cover rounded"
                    />
                    <div className="flex-1">
                      <h5 className="font-medium text-sm text-gray-900">
                        {item.product?.name || "Product"}
                      </h5>
                      <p className="text-xs text-gray-600">
                        {item.product?.weight}g pack × {item.quantity}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="font-semibold text-sm">
                        ₹
                        {((item.product?.price || 0) * item.quantity).toFixed(
                          2
                        )}
                      </p>
                    </div>
                  </div>
                ))}
              </div>

              {/* Price Breakdown */}
              <div className="space-y-2 border-t border-gray-200 pt-3">
                <div className="flex justify-between">
                  <span className="text-gray-600">Subtotal</span>
                  <span className="font-semibold">₹{subtotal.toFixed(2)}</span>
                </div>
                {promoApplied && (
                  <div className="flex justify-between text-green-600">
                    <span>Discount</span>
                    <span>-₹{discount.toFixed(2)}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-gray-600">Shipping</span>
                  <span className="font-semibold">
                    {isFreeDelivery ? "Free" : `₹${shipping}`}
                  </span>
                </div>
                <div className="border-t border-gray-200 pt-2">
                  <div className="flex justify-between font-bold text-lg">
                    <span>Total</span>
                    <span>₹{total.toFixed(2)}</span>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Step 1: Address Selection */}
        {currentStep === 1 && (
          <div className="p-4 sm:p-6 space-y-4 sm:space-y-6">
            {/* Welcome Message */}
            <div className="flex items-center justify-between">
              <div className="flex-1 min-w-0">
                <h3 className="text-base sm:text-lg font-semibold text-[#4A5C3D] truncate">
                  Hey! Welcome back{" "}
                  {user?.user_metadata?.full_name?.split(" ")[0] ||
                    user?.user_metadata?.name?.split(" ")[0] ||
                    user?.email?.split("@")[0] ||
                    "Customer"}
                </h3>
              </div>
              <button className="text-[#4A5C3D] text-xs sm:text-sm font-medium flex-shrink-0 ml-2">
                Edit
              </button>
            </div>

            {/* Promo Code Section */}
            <div className="bg-[#E6D9C5] rounded-lg p-3 sm:p-4">
              <div className="flex items-center space-x-2 mb-3">
                <Tag className="text-[#4A5C3D] sm:w-5 sm:h-5" size={16} />
                <span className="text-sm sm:text-base font-semibold text-[#4A5C3D]">
                  ENTER COUPON CODE
                </span>
              </div>
              <div className="flex flex-col sm:flex-row space-y-2 sm:space-y-0 sm:space-x-2">
                <input
                  type="text"
                  value={promoCode}
                  onChange={(e) => setPromoCode(e.target.value)}
                  placeholder="Enter coupon code"
                  className="flex-1 px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#4A5C3D] focus:border-transparent"
                  disabled={promoApplied}
                />
                <button
                  onClick={handlePromoCode}
                  disabled={promoApplied || !promoCode.trim()}
                  className="px-4 py-2 text-sm bg-[#4A5C3D] text-white rounded-lg hover:bg-[#3a4a2f] disabled:bg-gray-400 disabled:cursor-not-allowed transition-colors"
                >
                  {promoApplied ? "Applied" : "Apply"}
                </button>
              </div>
              <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center mt-2 space-y-1 sm:space-y-0">
                <span className="text-xs sm:text-sm text-gray-600">
                  {offers.length} coupon{offers.length !== 1 ? "s" : ""}{" "}
                  available
                </span>
                <button
                  onClick={() => setShowOffersModal(true)}
                  className="text-[#4A5C3D] text-xs sm:text-sm font-medium hover:underline text-left sm:text-right"
                >
                  View Coupons →
                </button>
              </div>
            </div>

            {/* Shipping Address Section */}
            <div>
              <div className="flex items-center justify-between mb-3 sm:mb-4">
                <h3 className="text-base sm:text-lg font-semibold text-[#4A5C3D]">
                  Shipping Address
                </h3>
                <button
                  onClick={() => setShowAddressForm(true)}
                  className="text-[#4A5C3D] text-xs sm:text-sm font-medium"
                >
                  + Add address
                </button>
              </div>

              {loading ? (
                <div className="text-center py-6 sm:py-8">
                  <div className="animate-spin rounded-full h-6 w-6 sm:h-8 sm:w-8 border-b-2 border-[#4A5C3D] mx-auto mb-3 sm:mb-4"></div>
                  <p className="text-sm sm:text-base text-gray-600">
                    Loading addresses...
                  </p>
                </div>
              ) : addresses.length === 0 ? (
                <div className="text-center py-6 sm:py-8 bg-gray-50 rounded-lg">
                  <MapPin className="h-10 w-10 sm:h-12 sm:w-12 text-gray-400 mx-auto mb-3 sm:mb-4" />
                  <p className="text-sm sm:text-base text-gray-600 mb-3 sm:mb-4">
                    No addresses found
                  </p>
                  <button
                    onClick={() => setShowAddressForm(true)}
                    className="text-[#4A5C3D] text-xs sm:text-sm font-medium"
                  >
                    Add your first address
                  </button>
                </div>
              ) : (
                <div className="space-y-2 sm:space-y-3">
                  {addresses.map((address) => (
                    <div
                      key={address.id}
                      className={`p-3 sm:p-4 border rounded-lg cursor-pointer transition-colors ${
                        selectedAddress?.id === address.id
                          ? "border-[#4A5C3D] bg-green-50"
                          : "border-gray-200 hover:border-gray-300"
                      }`}
                      onClick={() => setSelectedAddress(address)}
                    >
                      <div className="flex items-start justify-between">
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center space-x-2 mb-2">
                            <div
                              className={`w-3 h-3 sm:w-4 sm:h-4 rounded-full border-2 flex-shrink-0 ${
                                selectedAddress?.id === address.id
                                  ? "border-[#4A5C3D] bg-[#4A5C3D]"
                                  : "border-gray-300"
                              }`}
                            >
                              {selectedAddress?.id === address.id && (
                                <div className="w-full h-full rounded-full bg-white scale-50"></div>
                              )}
                            </div>
                            <h4 className="font-semibold text-sm sm:text-base text-gray-900 truncate">
                              {address.name}
                            </h4>
                          </div>
                          <div className="text-xs sm:text-sm text-gray-600 space-y-1">
                            <p className="break-words">
                              {address.address_line_1}
                            </p>
                            {address.address_line_2 && (
                              <p className="break-words">
                                {address.address_line_2}
                              </p>
                            )}
                            <p className="break-words">
                              {address.city}, {address.state}{" "}
                              {address.postal_code}
                            </p>
                            <p className="break-words">{address.country}</p>
                            <p className="font-medium break-words">
                              {address.phone}
                            </p>
                          </div>
                        </div>
                        <div className="flex flex-col sm:flex-row space-y-1 sm:space-y-0 sm:space-x-2 ml-2">
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              handleEditAddress(address);
                            }}
                            className="text-[#4A5C3D] text-xs sm:text-sm font-medium hover:underline"
                          >
                            Edit
                          </button>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDeleteAddress(address.id);
                            }}
                            className="text-red-500 text-xs sm:text-sm font-medium hover:underline"
                          >
                            Delete
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Continue Button */}
            <button
              onClick={handleContinue}
              disabled={!selectedAddress}
              className="w-full bg-[#4A5C3D] text-white py-3 sm:py-4 rounded-lg font-semibold hover:bg-[#3a4a2f] disabled:bg-gray-400 disabled:cursor-not-allowed transition-colors flex items-center justify-center space-x-2 text-sm sm:text-base"
            >
              <span>Continue</span>
              <ArrowRight size={16} className="sm:w-5 sm:h-5" />
            </button>
          </div>
        )}

        {/* Step 2: Payment */}
        {currentStep === 2 && (
          <div className="p-4 sm:p-6 space-y-4 sm:space-y-6">
            <div className="text-center">
              <h3 className="text-lg sm:text-xl font-semibold text-[#4A5C3D] mb-2">
                Payment Details
              </h3>
              <p className="text-sm sm:text-base text-gray-600">
                Complete your order with secure payment
              </p>
            </div>

            {/* Order Summary for Payment Step */}
            <div className="bg-gray-50 rounded-lg p-3 sm:p-4">
              <h4 className="text-sm sm:text-base font-semibold text-[#4A5C3D] mb-3">
                Order Summary
              </h4>
              <div className="space-y-2">
                <div className="flex justify-between">
                  <span className="text-xs sm:text-sm text-gray-600">
                    Items ({cartItems.length})
                  </span>
                  <span className="text-sm sm:text-base font-semibold">
                    ₹{subtotal.toFixed(2)}
                  </span>
                </div>
                {promoApplied && (
                  <div className="flex justify-between text-green-600">
                    <span className="text-xs sm:text-sm">Discount</span>
                    <span className="text-sm sm:text-base font-semibold">
                      -₹{discount.toFixed(2)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-xs sm:text-sm text-gray-600">
                    Shipping
                  </span>
                  <span className="text-sm sm:text-base font-semibold">
                    {isFreeDelivery ? "Free" : `₹${shipping}`}
                  </span>
                </div>
                <div className="border-t border-gray-200 pt-2">
                  <div className="flex justify-between font-bold text-base sm:text-lg">
                    <span>Total</span>
                    <span>₹{total.toFixed(2)}</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Selected Address */}
            {selectedAddress && (
              <div className="bg-green-50 rounded-lg p-3 sm:p-4">
                <h4 className="text-sm sm:text-base font-semibold text-[#4A5C3D] mb-2">
                  Delivery Address
                </h4>
                <div className="text-xs sm:text-sm text-gray-600 space-y-1">
                  <p className="font-medium break-words">
                    {selectedAddress.name}
                  </p>
                  <p className="break-words">
                    {selectedAddress.address_line_1}
                  </p>
                  {selectedAddress.address_line_2 && (
                    <p className="break-words">
                      {selectedAddress.address_line_2}
                    </p>
                  )}
                  <p className="break-words">
                    {selectedAddress.city}, {selectedAddress.state}{" "}
                    {selectedAddress.postal_code}
                  </p>
                  <p className="break-words">{selectedAddress.country}</p>
                  <p className="font-medium break-words">
                    {selectedAddress.phone}
                  </p>
                </div>
              </div>
            )}

            {/* Payment Button */}
            <button
              onClick={handlePayment}
              disabled={paymentLoading}
              className="w-full bg-[#4A5C3D] text-white py-3 sm:py-4 rounded-lg font-semibold hover:bg-[#3a4a2f] disabled:bg-gray-400 disabled:cursor-not-allowed transition-colors flex items-center justify-center space-x-2 text-sm sm:text-base"
            >
              {paymentLoading ? (
                <>
                  <div className="animate-spin rounded-full h-4 w-4 sm:h-5 sm:w-5 border-b-2 border-white"></div>
                  <span>Processing...</span>
                </>
              ) : (
                <>
                  <CreditCard size={16} className="sm:w-5 sm:h-5" />
                  <span>Pay ₹{total.toFixed(2)}</span>
                </>
              )}
            </button>

            {/* Back Button */}
            <button
              onClick={() => setCurrentStep(1)}
              className="w-full text-[#4A5C3D] py-2 font-medium hover:bg-gray-50 rounded-lg transition-colors text-sm sm:text-base"
            >
              ← Back to Address
            </button>
          </div>
        )}

        {/* Footer */}
        <div className="px-4 sm:px-6 py-3 sm:py-4 border-t border-gray-200 bg-gray-50">
          <div className="flex flex-col sm:flex-row items-center justify-between text-xs text-gray-500 space-y-2 sm:space-y-0">
            <div className="flex space-x-2 sm:space-x-4">
              <button
                onClick={() => setShowPolicyModal(true)}
                className="hover:text-[#4A5C3D] transition-colors"
              >
                Terms and Policies
              </button>
            </div>
            <div className="flex flex-col sm:flex-row items-center space-y-1 sm:space-y-0 sm:space-x-4 text-center sm:text-left">
              <span className="hidden sm:inline">PCI DSS Certified</span>
              <span>100% Secured Payments</span>
              <span className="hidden sm:inline">Verified Merchant</span>
            </div>
          </div>
        </div>
      </div>

      {/* Offers Modal */}
      {showOffersModal && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-2 sm:p-4 z-60">
          <div className="bg-white rounded-xl shadow-2xl max-w-md w-full max-h-[90vh] sm:max-h-[80vh] overflow-y-auto">
            <div className="p-4 sm:p-6">
              <div className="flex items-center justify-between mb-4 sm:mb-6">
                <h3 className="text-lg sm:text-xl font-bold text-[#4A5C3D]">
                  Available Offers
                </h3>
                <button
                  onClick={() => setShowOffersModal(false)}
                  className="text-gray-400 hover:text-gray-600 transition-colors p-1"
                >
                  <X size={20} className="sm:w-6 sm:h-6" />
                </button>
              </div>

              <div className="space-y-3 sm:space-y-4">
                {offers.map((offer, index) => (
                  <div
                    key={index}
                    onClick={() => handleOfferSelect(offer)}
                    className={`border rounded-lg p-3 sm:p-4 transition-colors cursor-pointer ${
                      offer.applicable
                        ? "border-gray-200 hover:border-[#4A5C3D] hover:bg-green-50"
                        : "border-gray-200 bg-gray-50 opacity-60 cursor-not-allowed"
                    }`}
                  >
                    <div className="flex items-center justify-between mb-2">
                      <h4
                        className={`text-sm sm:text-base font-semibold truncate ${
                          offer.applicable ? "text-[#4A5C3D]" : "text-gray-500"
                        }`}
                      >
                        {offer.code}
                      </h4>
                      <div className="flex items-center space-x-1 sm:space-x-2 flex-shrink-0 ml-2">
                        {offer.applicable ? (
                          <span className="bg-green-100 text-green-800 px-1.5 sm:px-2 py-0.5 sm:py-1 rounded-full text-xs font-medium">
                            {offer.type === "shipping"
                              ? "FREE SHIPPING"
                              : `${offer.discount}% OFF`}
                          </span>
                        ) : (
                          <span className="bg-red-100 text-red-800 px-1.5 sm:px-2 py-0.5 sm:py-1 rounded-full text-xs font-medium">
                            NOT APPLICABLE
                          </span>
                        )}
                      </div>
                    </div>
                    <p
                      className={`text-xs sm:text-sm mb-2 break-words ${
                        offer.applicable ? "text-gray-600" : "text-gray-500"
                      }`}
                    >
                      {offer.description}
                    </p>
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between space-y-1 sm:space-y-0">
                      <p
                        className={`text-xs break-words ${
                          offer.applicable ? "text-gray-500" : "text-red-500"
                        }`}
                      >
                        {offer.applicable
                          ? offer.minOrder > 0
                            ? `Minimum order: ₹${offer.minOrder}`
                            : "No minimum order required"
                          : `Requires minimum order of ₹${offer.minOrder}`}
                      </p>
                      {offer.applicable && (
                        <span className="text-xs text-[#4A5C3D] font-medium">
                          Click to apply →
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              <div className="mt-4 sm:mt-6 pt-3 sm:pt-4 border-t border-gray-200">
                <button
                  onClick={() => setShowOffersModal(false)}
                  className="w-full bg-[#4A5C3D] text-white py-2.5 sm:py-3 rounded-lg font-semibold hover:bg-[#3a4a2f] transition-colors text-sm sm:text-base"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Policy Modal */}
      {showPolicyModal && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-60">
          <div className="bg-white rounded-xl shadow-2xl max-w-md w-full max-h-[80vh] overflow-y-auto">
            <div className="p-6">
              <div className="flex items-center justify-between mb-6">
                <h3 className="text-xl font-bold text-[#4A5C3D]">
                  Policies & Terms
                </h3>
                <button
                  onClick={() => setShowPolicyModal(false)}
                  className="text-gray-400 hover:text-gray-600 transition-colors"
                >
                  <X size={24} />
                </button>
              </div>

              <div className="space-y-4">
                {/* Terms and Conditions */}
                <div className="border border-gray-200 rounded-lg p-4 hover:border-[#4A5C3D] transition-colors">
                  <a
                    href="https://merchant.razorpay.com/policy/RHjsekRLxMzas4/terms"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="block"
                  >
                    <h4 className="font-semibold text-[#4A5C3D] mb-2">
                      Terms and Conditions
                    </h4>
                    <p className="text-sm text-gray-600 mb-2">
                      Read our terms of service and user agreement
                    </p>
                    <span className="text-xs text-[#4A5C3D] font-medium">
                      View Terms →
                    </span>
                  </a>
                </div>

                {/* Cancellation and Refund Policy */}
                <div className="border border-gray-200 rounded-lg p-4 hover:border-[#4A5C3D] transition-colors">
                  <a
                    href="https://merchant.razorpay.com/policy/RHjsekRLxMzas4/refund"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="block"
                  >
                    <h4 className="font-semibold text-[#4A5C3D] mb-2">
                      Cancellation and Refund Policy
                    </h4>
                    <p className="text-sm text-gray-600 mb-2">
                      Learn about our refund and cancellation policies
                    </p>
                    <span className="text-xs text-[#4A5C3D] font-medium">
                      View Policy →
                    </span>
                  </a>
                </div>

                {/* Shipping and Delivery Policy */}
                <div className="border border-gray-200 rounded-lg p-4 hover:border-[#4A5C3D] transition-colors">
                  <a
                    href="https://merchant.razorpay.com/policy/RHjsekRLxMzas4/shipping"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="block"
                  >
                    <h4 className="font-semibold text-[#4A5C3D] mb-2">
                      Shipping and Delivery Policy
                    </h4>
                    <p className="text-sm text-gray-600 mb-2">
                      Information about shipping, delivery times, and charges
                    </p>
                    <span className="text-xs text-[#4A5C3D] font-medium">
                      View Policy →
                    </span>
                  </a>
                </div>
              </div>

              <div className="mt-6 pt-4 border-t border-gray-200">
                <button
                  onClick={() => setShowPolicyModal(false)}
                  className="w-full bg-[#4A5C3D] text-white py-3 rounded-lg font-semibold hover:bg-[#3a4a2f] transition-colors"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Address Form Modal */}
      {showAddressForm && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-2 sm:p-4 z-60">
          <div className="bg-white rounded-xl shadow-xl max-w-md w-full max-h-[95vh] sm:max-h-[90vh] overflow-y-auto">
            <div className="p-4 sm:p-6">
              <div className="flex items-center justify-between mb-4 sm:mb-6">
                <h3 className="text-base sm:text-lg font-semibold text-[#4A5C3D]">
                  {editingAddress ? "Edit Address" : "Add New Address"}
                </h3>
                <button
                  onClick={resetAddressForm}
                  className="text-gray-400 hover:text-gray-600 p-1"
                >
                  <X size={20} className="sm:w-6 sm:h-6" />
                </button>
              </div>

              <form
                onSubmit={handleAddressSubmit}
                className="space-y-3 sm:space-y-4"
              >
                <div>
                  <label className="block text-xs sm:text-sm font-medium text-gray-700 mb-1">
                    Full Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={addressFormData.name}
                    onChange={(e) =>
                      setAddressFormData({
                        ...addressFormData,
                        name: e.target.value,
                      })
                    }
                    className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#4A5C3D] focus:border-transparent"
                  />
                </div>

                <div>
                  <label className="block text-xs sm:text-sm font-medium text-gray-700 mb-1">
                    Phone Number *
                  </label>
                  <input
                    type="tel"
                    required
                    value={addressFormData.phone}
                    onChange={(e) =>
                      setAddressFormData({
                        ...addressFormData,
                        phone: e.target.value,
                      })
                    }
                    className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#4A5C3D] focus:border-transparent"
                  />
                </div>

                <div>
                  <label className="block text-xs sm:text-sm font-medium text-gray-700 mb-1">
                    Address Line 1 *
                  </label>
                  <input
                    type="text"
                    required
                    value={addressFormData.address_line_1}
                    onChange={(e) =>
                      setAddressFormData({
                        ...addressFormData,
                        address_line_1: e.target.value,
                      })
                    }
                    className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#4A5C3D] focus:border-transparent"
                    placeholder="Street address, P.O. box, etc."
                  />
                </div>

                <div>
                  <label className="block text-xs sm:text-sm font-medium text-gray-700 mb-1">
                    Address Line 2
                  </label>
                  <input
                    type="text"
                    value={addressFormData.address_line_2}
                    onChange={(e) =>
                      setAddressFormData({
                        ...addressFormData,
                        address_line_2: e.target.value,
                      })
                    }
                    className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#4A5C3D] focus:border-transparent"
                    placeholder="Apartment, suite, unit, building, floor, etc."
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                  <div>
                    <label className="block text-xs sm:text-sm font-medium text-gray-700 mb-1">
                      City *
                    </label>
                    <input
                      type="text"
                      required
                      value={addressFormData.city}
                      onChange={(e) =>
                        setAddressFormData({
                          ...addressFormData,
                          city: e.target.value,
                        })
                      }
                      className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#4A5C3D] focus:border-transparent"
                    />
                  </div>
                  <div>
                    <label className="block text-xs sm:text-sm font-medium text-gray-700 mb-1">
                      State *
                    </label>
                    <input
                      type="text"
                      required
                      value={addressFormData.state}
                      onChange={(e) =>
                        setAddressFormData({
                          ...addressFormData,
                          state: e.target.value,
                        })
                      }
                      className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#4A5C3D] focus:border-transparent"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                  <div>
                    <label className="block text-xs sm:text-sm font-medium text-gray-700 mb-1">
                      Postal Code *
                    </label>
                    <input
                      type="text"
                      required
                      value={addressFormData.postal_code}
                      onChange={(e) =>
                        setAddressFormData({
                          ...addressFormData,
                          postal_code: e.target.value,
                        })
                      }
                      className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#4A5C3D] focus:border-transparent"
                    />
                  </div>
                  <div>
                    <label className="block text-xs sm:text-sm font-medium text-gray-700 mb-1">
                      Country *
                    </label>
                    <select
                      required
                      value={addressFormData.country}
                      onChange={(e) =>
                        setAddressFormData({
                          ...addressFormData,
                          country: e.target.value,
                        })
                      }
                      className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#4A5C3D] focus:border-transparent"
                    >
                      <option value="India">India</option>
                      <option value="United States">United States</option>
                      <option value="United Kingdom">United Kingdom</option>
                      <option value="Canada">Canada</option>
                      <option value="Australia">Australia</option>
                    </select>
                  </div>
                </div>

                <div className="flex items-center">
                  <input
                    type="checkbox"
                    id="is_default"
                    checked={addressFormData.is_default}
                    onChange={(e) =>
                      setAddressFormData({
                        ...addressFormData,
                        is_default: e.target.checked,
                      })
                    }
                    className="h-4 w-4 text-[#4A5C3D] focus:ring-[#4A5C3D] border-gray-300 rounded"
                  />
                  <label
                    htmlFor="is_default"
                    className="ml-2 text-xs sm:text-sm text-gray-700"
                  >
                    Set as default address
                  </label>
                </div>

                <div className="flex flex-col sm:flex-row gap-2 sm:gap-3 pt-3 sm:pt-4">
                  <button
                    type="button"
                    onClick={resetAddressForm}
                    className="flex-1 px-4 py-2 text-sm border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50 transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="flex-1 px-4 py-2 text-sm bg-[#4A5C3D] text-white rounded-lg hover:bg-[#3a4a2f] transition-colors flex items-center justify-center gap-x-2"
                  >
                    <Check className="h-3 w-3 sm:h-4 sm:w-4" />
                    {editingAddress ? "Update Address" : "Add Address"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {showDeleteModal && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-2 sm:p-4 z-70">
          <div className="bg-white rounded-xl shadow-xl max-w-md w-full">
            <div className="p-4 sm:p-6">
              <div className="flex items-center justify-between mb-3 sm:mb-4">
                <h3 className="text-base sm:text-lg font-semibold text-red-600">
                  Delete Address
                </h3>
                <button
                  onClick={() => setShowDeleteModal(false)}
                  className="text-gray-400 hover:text-gray-600 p-1"
                >
                  <X size={20} className="sm:w-6 sm:h-6" />
                </button>
              </div>

              <p className="text-sm sm:text-base text-gray-600 mb-4 sm:mb-6">
                Are you sure you want to delete this address? This action cannot
                be undone.
              </p>

              <div className="flex flex-col sm:flex-row gap-2 sm:gap-3">
                <button
                  onClick={() => setShowDeleteModal(false)}
                  className="flex-1 px-4 py-2 text-sm border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50 transition-colors"
                >
                  Cancel
                </button>
                <button
                  onClick={confirmDeleteAddress}
                  className="flex-1 px-4 py-2 text-sm bg-red-600 text-white rounded-lg hover:bg-red-700 transition-colors"
                >
                  Delete
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default CheckoutModal;
