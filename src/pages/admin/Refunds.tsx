import React, { useState, useEffect } from "react";
import {
  RefreshCw,
  DollarSign,
  Clock,
  CheckCircle,
  XCircle,
  AlertCircle,
  Search,
  Filter,
  Calendar,
  CreditCard,
  User,
  Package,
} from "lucide-react";
import { useAdmin } from "../../context/AdminContext";
import { useNotification } from "../../context/NotificationContext";
import apiService from "../../services/api";

interface Refund {
  id: string;
  refund_id: string;
  refund_amount: number;
  refund_status: "pending" | "processed" | "failed";
  refund_reason: string;
  refunded_at: string;
  order: {
    id: string;
    order_number?: string;
    total: number;
    payment_id: string;
    payment_status: string;
    user: {
      name: string;
      email: string;
    };
    order_items: Array<{
      product_name: string;
      quantity: number;
    }>;
  };
}

const Refunds: React.FC = () => {
  const { isAdmin } = useAdmin();
  const { showSuccess, showError, showInfo } = useNotification();
  const [refunds, setRefunds] = useState<Refund[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [dateFilter, setDateFilter] = useState<string>("all");

  useEffect(() => {
    if (isAdmin) {
      fetchRefunds();
    }
  }, [isAdmin]);

  const fetchRefunds = async () => {
    setLoading(true);
    try {
      console.log("🔄 Fetching admin orders for refunds...");

      // Fetch orders directly from API
      const response = await apiService.getAdminOrders();

      if (response.error) {
        console.error("Error fetching orders:", response.error);
        showError("Error", "Failed to fetch orders");
        setRefunds([]);
        return;
      }

      const orders = response.data || [];
      console.log("📦 Fetched orders:", orders.length);

      // Filter orders that have refund information
      const ordersWithRefunds = orders.filter(
        (order: any) => order.refund_id && order.refund_status
      );

      console.log("💸 Orders with refunds:", ordersWithRefunds.length);

      const refundsData = ordersWithRefunds.map((order: any) => ({
        id: order.id,
        refund_id: order.refund_id,
        refund_amount: order.refund_amount || 0,
        refund_status: order.refund_status,
        refund_reason: order.refund_reason || "Order cancelled",
        refunded_at: order.refunded_at || order.updated_at,
        order: {
          id: order.id,
          order_number: order.order_number,
          total: order.total,
          payment_id: order.payment_id || "",
          payment_status: order.payment_status || "paid",
          user: order.user || { name: "Unknown", email: "unknown@example.com" },
          order_items: order.order_items || [],
        },
      }));

      setRefunds(refundsData);
      console.log("✅ Processed refunds:", refundsData.length);
    } catch (error) {
      console.error("Error fetching refunds:", error);
      showError("Error", "Failed to fetch refunds");
      setRefunds([]);
    } finally {
      setLoading(false);
    }
  };

  const filteredRefunds = refunds.filter((refund) => {
    const matchesSearch =
      refund.refund_id.toLowerCase().includes(searchTerm.toLowerCase()) ||
      refund.order.user.email
        .toLowerCase()
        .includes(searchTerm.toLowerCase()) ||
      refund.order.user.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      refund.order.payment_id.toLowerCase().includes(searchTerm.toLowerCase());

    const matchesStatus =
      statusFilter === "all" || refund.refund_status === statusFilter;

    const matchesDate = (() => {
      if (dateFilter === "all") return true;
      const refundDate = new Date(refund.refunded_at);
      const now = new Date();
      const daysDiff = Math.floor(
        (now.getTime() - refundDate.getTime()) / (1000 * 60 * 60 * 24)
      );

      switch (dateFilter) {
        case "today":
          return daysDiff === 0;
        case "week":
          return daysDiff <= 7;
        case "month":
          return daysDiff <= 30;
        default:
          return true;
      }
    })();

    return matchesSearch && matchesStatus && matchesDate;
  });

  const getStatusIcon = (status: string) => {
    switch (status) {
      case "processed":
        return <CheckCircle className="w-5 h-5 text-green-500" />;
      case "pending":
        return <Clock className="w-5 h-5 text-yellow-500" />;
      case "failed":
        return <XCircle className="w-5 h-5 text-red-500" />;
      default:
        return <AlertCircle className="w-5 h-5 text-gray-500" />;
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case "processed":
        return "bg-green-100 text-green-800";
      case "pending":
        return "bg-yellow-100 text-yellow-800";
      case "failed":
        return "bg-red-100 text-red-800";
      default:
        return "bg-gray-100 text-gray-800";
    }
  };

  const getRefundStats = () => {
    const total = refunds.length;
    const processed = refunds.filter(
      (r) => r.refund_status === "processed"
    ).length;
    const pending = refunds.filter((r) => r.refund_status === "pending").length;
    const failed = refunds.filter((r) => r.refund_status === "failed").length;
    const totalAmount = refunds.reduce((sum, r) => sum + r.refund_amount, 0);

    return { total, processed, pending, failed, totalAmount };
  };

  const stats = getRefundStats();

  if (!isAdmin) {
    return (
      <div className="bg-[#FDFBF8] pt-16 min-h-screen flex items-center justify-center">
        <div className="text-center">
          <XCircle className="mx-auto h-16 w-16 text-red-500 mb-4" />
          <h1 className="text-2xl font-bold text-gray-900 mb-4">
            Access Denied
          </h1>
          <p className="text-gray-600">
            You don't have permission to view this page.
          </p>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="bg-[#FDFBF8] pt-16 min-h-screen flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-[#4A5C3D] mx-auto mb-4"></div>
          <p className="text-gray-600">Loading refunds...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-[#FDFBF8] pt-16 min-h-screen">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Header */}
        <div className="mb-8">
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-3xl font-bold text-[#4A5C3D]">Refunds</h1>
              <p className="text-gray-600 mt-1">
                Manage and track refund requests
              </p>
            </div>
            <button
              onClick={fetchRefunds}
              className="inline-flex items-center px-4 py-2 bg-[#4A5C3D] text-white rounded-lg hover:bg-[#3a4a2f] transition-colors"
            >
              <RefreshCw className="w-4 h-4 mr-2" />
              Refresh
            </button>
          </div>
        </div>

        {/* Stats Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-6 mb-8">
          <div className="bg-white rounded-xl shadow-lg p-6 border border-gray-100">
            <div className="flex items-center">
              <div className="p-2 bg-blue-100 rounded-lg">
                <DollarSign className="w-6 h-6 text-blue-600" />
              </div>
              <div className="ml-4">
                <p className="text-sm font-medium text-gray-600">
                  Total Refunds
                </p>
                <p className="text-2xl font-bold text-[#4A5C3D]">
                  {stats.total}
                </p>
              </div>
            </div>
          </div>

          <div className="bg-white rounded-xl shadow-lg p-6 border border-gray-100">
            <div className="flex items-center">
              <div className="p-2 bg-green-100 rounded-lg">
                <CheckCircle className="w-6 h-6 text-green-600" />
              </div>
              <div className="ml-4">
                <p className="text-sm font-medium text-gray-600">Processed</p>
                <p className="text-2xl font-bold text-green-600">
                  {stats.processed}
                </p>
              </div>
            </div>
          </div>

          <div className="bg-white rounded-xl shadow-lg p-6 border border-gray-100">
            <div className="flex items-center">
              <div className="p-2 bg-yellow-100 rounded-lg">
                <Clock className="w-6 h-6 text-yellow-600" />
              </div>
              <div className="ml-4">
                <p className="text-sm font-medium text-gray-600">Pending</p>
                <p className="text-2xl font-bold text-yellow-600">
                  {stats.pending}
                </p>
              </div>
            </div>
          </div>

          <div className="bg-white rounded-xl shadow-lg p-6 border border-gray-100">
            <div className="flex items-center">
              <div className="p-2 bg-red-100 rounded-lg">
                <XCircle className="w-6 h-6 text-red-600" />
              </div>
              <div className="ml-4">
                <p className="text-sm font-medium text-gray-600">Failed</p>
                <p className="text-2xl font-bold text-red-600">
                  {stats.failed}
                </p>
              </div>
            </div>
          </div>

          <div className="bg-white rounded-xl shadow-lg p-6 border border-gray-100">
            <div className="flex items-center">
              <div className="p-2 bg-purple-100 rounded-lg">
                <DollarSign className="w-6 h-6 text-purple-600" />
              </div>
              <div className="ml-4">
                <p className="text-sm font-medium text-gray-600">
                  Total Amount
                </p>
                <p className="text-2xl font-bold text-purple-600">
                  ₹{stats.totalAmount.toFixed(2)}
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Filters */}
        <div className="bg-white rounded-xl shadow-lg p-6 border border-gray-100 mb-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {/* Search */}
            <div className="relative">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-4 h-4" />
              <input
                type="text"
                placeholder="Search refunds..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#4A5C3D] focus:border-transparent"
              />
            </div>

            {/* Status Filter */}
            <div className="relative">
              <Filter className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-4 h-4" />
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#4A5C3D] focus:border-transparent appearance-none bg-white"
              >
                <option value="all">All Status</option>
                <option value="pending">Pending</option>
                <option value="processed">Processed</option>
                <option value="failed">Failed</option>
              </select>
            </div>

            {/* Date Filter */}
            <div className="relative">
              <Calendar className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-4 h-4" />
              <select
                value={dateFilter}
                onChange={(e) => setDateFilter(e.target.value)}
                className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#4A5C3D] focus:border-transparent appearance-none bg-white"
              >
                <option value="all">All Time</option>
                <option value="today">Today</option>
                <option value="week">This Week</option>
                <option value="month">This Month</option>
              </select>
            </div>
          </div>
        </div>

        {/* Refunds Table */}
        <div className="bg-white rounded-xl shadow-lg border border-gray-100 overflow-hidden">
          {filteredRefunds.length === 0 ? (
            <div className="text-center py-12">
              <Package className="mx-auto h-12 w-12 text-gray-400 mb-4" />
              <h3 className="text-lg font-medium text-gray-900 mb-2">
                No refunds found
              </h3>
              <p className="text-gray-500">
                {refunds.length === 0
                  ? "No refunds have been processed yet."
                  : "Try adjusting your search or filter criteria."}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-gray-200">
                <thead className="bg-gray-50">
                  <tr>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                      Refund Details
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                      Order Info
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                      Customer
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                      Amount
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                      Status
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                      Date
                    </th>
                  </tr>
                </thead>
                <tbody className="bg-white divide-y divide-gray-200">
                  {filteredRefunds.map((refund) => (
                    <tr key={refund.id} className="hover:bg-gray-50">
                      <td className="px-6 py-4 whitespace-nowrap">
                        <div>
                          <div className="flex items-center">
                            <CreditCard className="w-4 h-4 text-gray-400 mr-2" />
                            <span className="text-sm font-medium text-gray-900">
                              {refund.refund_id}
                            </span>
                          </div>
                          <div className="text-sm text-gray-500">
                            {refund.refund_reason}
                          </div>
                        </div>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        <div>
                          <div className="text-sm font-medium text-gray-900">
                            Order #
                            {refund.order.order_number ||
                              refund.order.id.slice(0, 8)}
                          </div>
                          <div className="text-sm text-gray-500">
                            Payment: {refund.order.payment_id.slice(0, 12)}...
                          </div>
                        </div>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        <div className="flex items-center">
                          <User className="w-4 h-4 text-gray-400 mr-2" />
                          <div>
                            <div className="text-sm font-medium text-gray-900">
                              {refund.order.user.name}
                            </div>
                            <div className="text-sm text-gray-500">
                              {refund.order.user.email}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        <div className="text-sm font-medium text-gray-900">
                          ₹{refund.refund_amount.toFixed(2)}
                        </div>
                        <div className="text-sm text-gray-500">
                          of ₹{refund.order.total.toFixed(2)}
                        </div>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        <div className="flex items-center">
                          {getStatusIcon(refund.refund_status)}
                          <span
                            className={`ml-2 inline-flex px-2 py-1 text-xs font-semibold rounded-full ${getStatusColor(
                              refund.refund_status
                            )}`}
                          >
                            {refund.refund_status}
                          </span>
                        </div>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                        {new Date(refund.refunded_at).toLocaleDateString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Summary */}
        {filteredRefunds.length > 0 && (
          <div className="mt-6 bg-white rounded-xl shadow-lg p-6 border border-gray-100">
            <h3 className="text-lg font-semibold text-[#4A5C3D] mb-4">
              Summary ({filteredRefunds.length} refunds)
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="text-center">
                <div className="text-2xl font-bold text-green-600">
                  ₹
                  {filteredRefunds
                    .filter((r) => r.refund_status === "processed")
                    .reduce((sum, r) => sum + r.refund_amount, 0)
                    .toFixed(2)}
                </div>
                <div className="text-sm text-gray-600">Processed Amount</div>
              </div>
              <div className="text-center">
                <div className="text-2xl font-bold text-yellow-600">
                  ₹
                  {filteredRefunds
                    .filter((r) => r.refund_status === "pending")
                    .reduce((sum, r) => sum + r.refund_amount, 0)
                    .toFixed(2)}
                </div>
                <div className="text-sm text-gray-600">Pending Amount</div>
              </div>
              <div className="text-center">
                <div className="text-2xl font-bold text-[#4A5C3D]">
                  ₹
                  {filteredRefunds
                    .reduce((sum, r) => sum + r.refund_amount, 0)
                    .toFixed(2)}
                </div>
                <div className="text-sm text-gray-600">Total Amount</div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default Refunds;
