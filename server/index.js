const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const { createClient } = require('@supabase/supabase-js');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const Razorpay = require('razorpay');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 3001;

// Initialize Supabase with service role key for admin operations
const supabase = createClient(
    process.env.SUPABASE_URL,
    process.env.SUPABASE_SERVICE_ROLE_KEY
);

// Initialize Razorpay
const razorpay = new Razorpay({
    key_id: process.env.RAZORPAY_KEY_ID,
    key_secret: process.env.RAZORPAY_KEY_SECRET,
});

// Security middleware
app.use(helmet());
app.use(cors({
    origin: process.env.FRONTEND_URL || 'http://localhost:5173',
    credentials: true
}));

// Rate limiting
const limiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 100 // limit each IP to 100 requests per windowMs
});
app.use('/api/', limiter);

app.use(express.json({ limit: '10mb' }));

// JWT Secret (in production, use a secure random string)
const JWT_SECRET = process.env.JWT_SECRET || 'your-super-secret-jwt-key-change-in-production';

// Middleware to verify JWT token
const verifyToken = async (req, res, next) => {
    try {
        const authHeader = req.headers.authorization;
        if (!authHeader || !authHeader.startsWith('Bearer ')) {
            return res.status(401).json({ error: 'No token provided' });
        }

        const token = authHeader.substring(7);

        // Verify with Supabase
        const { data: { user }, error } = await supabase.auth.getUser(token);

        if (error || !user) {
            return res.status(401).json({ error: 'Invalid token' });
        }

        req.user = user;
        next();
    } catch (error) {
        console.error('Token verification error:', error);
        res.status(401).json({ error: 'Invalid token' });
    }
};

// Middleware to check admin privileges
const requireAdmin = async (req, res, next) => {
    try {
        const { data: userData, error } = await supabase
            .from('users')
            .select('is_admin, role')
            .eq('id', req.user.id)
            .single();

        if (error || !userData || !userData.is_admin) {
            return res.status(403).json({ error: 'Admin access required' });
        }

        req.userRole = userData.role;
        next();
    } catch (error) {
        console.error('Admin check error:', error);
        res.status(500).json({ error: 'Failed to verify admin status' });
    }
};

// Health check
app.get('/health', (req, res) => {
    res.json({
        status: 'ok',
        message: 'Devanagari Web API Server',
        timestamp: new Date().toISOString(),
        version: '1.0.0'
    });
});

// =====================================================
// AUTHENTICATION ROUTES
// =====================================================

// Get current user profile
app.get('/api/auth/profile', verifyToken, async (req, res) => {
    try {
        const { data: userData, error } = await supabase
            .from('users')
            .select('*')
            .eq('id', req.user.id)
            .single();

        if (error) {
            return res.status(404).json({ error: 'User not found' });
        }

        res.json({
            id: userData.id,
            email: userData.email,
            name: userData.name,
            full_name: userData.full_name,
            avatar_url: userData.avatar_url,
            phone: userData.phone,
            is_admin: userData.is_admin,
            role: userData.role,
            is_active: userData.is_active,
            last_login: userData.last_login,
            created_at: userData.created_at
        });
    } catch (error) {
        console.error('Profile fetch error:', error);
        res.status(500).json({ error: 'Failed to fetch profile' });
    }
});

// Update user profile
app.put('/api/auth/profile', verifyToken, async (req, res) => {
    try {
        const { name, full_name, phone, avatar_url } = req.body;

        const { data, error } = await supabase
            .from('users')
            .update({
                name,
                full_name,
                phone,
                avatar_url,
                updated_at: new Date().toISOString()
            })
            .eq('id', req.user.id)
            .select()
            .single();

        if (error) {
            return res.status(400).json({ error: error.message });
        }

        res.json(data);
    } catch (error) {
        console.error('Profile update error:', error);
        res.status(500).json({ error: 'Failed to update profile' });
    }
});

// =====================================================
// PRODUCT ROUTES
// =====================================================

// Get all products (public)
app.get('/api/products', async (req, res) => {
    try {
        const { data, error } = await supabase
            .from('products')
            .select('*')
            .eq('is_active', true)
            .order('created_at', { ascending: false });

        if (error) {
            return res.status(500).json({ error: 'Failed to fetch products' });
        }

        res.json(data || []);
    } catch (error) {
        console.error('Products fetch error:', error);
        res.status(500).json({ error: 'Failed to fetch products' });
    }
});

// Get single product (public)
app.get('/api/products/:id', async (req, res) => {
    try {
        const { data, error } = await supabase
            .from('products')
            .select('*')
            .eq('id', req.params.id)
            .eq('is_active', true)
            .single();

        if (error) {
            return res.status(404).json({ error: 'Product not found' });
        }

        res.json(data);
    } catch (error) {
        console.error('Product fetch error:', error);
        res.status(500).json({ error: 'Failed to fetch product' });
    }
});

// Admin: Create product
app.post('/api/admin/products', verifyToken, requireAdmin, async (req, res) => {
    try {
        const { name, description, price, image_url, stock, weight, category } = req.body;

        // Validate required fields
        if (!name || !price || !weight) {
            return res.status(400).json({ error: 'Name, price, and weight are required' });
        }

        const { data, error } = await supabase
            .from('products')
            .insert([{
                name,
                description,
                price: parseFloat(price),
                image_url,
                stock: parseInt(stock) || 0,
                weight: parseInt(weight),
                category: category || 'health_mix',
                is_active: true
            }])
            .select()
            .single();

        if (error) {
            return res.status(400).json({ error: error.message });
        }

        // Log admin action
        await supabase.from('admin_actions').insert([{
            admin_id: req.user.id,
            action_type: 'create',
            resource_type: 'product',
            resource_id: data.id,
            new_values: data,
            ip_address: req.ip,
            user_agent: req.get('User-Agent')
        }]);

        res.status(201).json(data);
    } catch (error) {
        console.error('Product creation error:', error);
        res.status(500).json({ error: 'Failed to create product' });
    }
});

// Admin: Update product
app.put('/api/admin/products/:id', verifyToken, requireAdmin, async (req, res) => {
    try {
        const { name, description, price, image_url, stock, weight, category, is_active } = req.body;

        // Get old values for logging
        const { data: oldData } = await supabase
            .from('products')
            .select('*')
            .eq('id', req.params.id)
            .single();

        const { data, error } = await supabase
            .from('products')
            .update({
                name,
                description,
                price: parseFloat(price),
                image_url,
                stock: parseInt(stock),
                weight: parseInt(weight),
                category,
                is_active,
                updated_at: new Date().toISOString()
            })
            .eq('id', req.params.id)
            .select()
            .single();

        if (error) {
            return res.status(400).json({ error: error.message });
        }

        // Log admin action
        await supabase.from('admin_actions').insert([{
            admin_id: req.user.id,
            action_type: 'update',
            resource_type: 'product',
            resource_id: req.params.id,
            old_values: oldData,
            new_values: data,
            ip_address: req.ip,
            user_agent: req.get('User-Agent')
        }]);

        res.json(data);
    } catch (error) {
        console.error('Product update error:', error);
        res.status(500).json({ error: 'Failed to update product' });
    }
});

// Admin: Delete product
app.delete('/api/admin/products/:id', verifyToken, requireAdmin, async (req, res) => {
    try {
        // Get old values for logging
        const { data: oldData } = await supabase
            .from('products')
            .select('*')
            .eq('id', req.params.id)
            .single();

        const { error } = await supabase
            .from('products')
            .delete()
            .eq('id', req.params.id);

        if (error) {
            return res.status(400).json({ error: error.message });
        }

        // Log admin action
        await supabase.from('admin_actions').insert([{
            admin_id: req.user.id,
            action_type: 'delete',
            resource_type: 'product',
            resource_id: req.params.id,
            old_values: oldData,
            ip_address: req.ip,
            user_agent: req.get('User-Agent')
        }]);

        res.json({ message: 'Product deleted successfully' });
    } catch (error) {
        console.error('Product deletion error:', error);
        res.status(500).json({ error: 'Failed to delete product' });
    }
});

// =====================================================
// CART ROUTES
// =====================================================

// Get user cart
app.get('/api/cart', verifyToken, async (req, res) => {
    try {
        const { data, error } = await supabase
            .from('cart_items')
            .select(`
        *,
        product:products(*)
      `)
            .eq('user_id', req.user.id)
            .order('created_at', { ascending: false });

        if (error) {
            return res.status(500).json({ error: 'Failed to fetch cart' });
        }

        res.json(data || []);
    } catch (error) {
        console.error('Cart fetch error:', error);
        res.status(500).json({ error: 'Failed to fetch cart' });
    }
});

// Add item to cart
app.post('/api/cart', verifyToken, async (req, res) => {
    try {
        const { product_id, quantity } = req.body;

        if (!product_id || !quantity || quantity < 1) {
            return res.status(400).json({ error: 'Product ID and valid quantity are required' });
        }

        // Check if product exists and is active
        const { data: product, error: productError } = await supabase
            .from('products')
            .select('*')
            .eq('id', product_id)
            .eq('is_active', true)
            .single();

        if (productError || !product) {
            return res.status(404).json({ error: 'Product not found or inactive' });
        }

        // Check stock availability
        if (product.stock < quantity) {
            return res.status(400).json({ error: 'Insufficient stock' });
        }

        // Check if item already exists in cart
        const { data: existingItem } = await supabase
            .from('cart_items')
            .select('*')
            .eq('user_id', req.user.id)
            .eq('product_id', product_id)
            .single();

        if (existingItem) {
            // Update quantity
            const newQuantity = existingItem.quantity + quantity;
            if (product.stock < newQuantity) {
                return res.status(400).json({ error: 'Insufficient stock' });
            }

            const { data, error } = await supabase
                .from('cart_items')
                .update({ quantity: newQuantity })
                .eq('id', existingItem.id)
                .select()
                .single();

            if (error) {
                return res.status(400).json({ error: error.message });
            }

            res.json(data);
        } else {
            // Add new item
            const { data, error } = await supabase
                .from('cart_items')
                .insert([{
                    user_id: req.user.id,
                    product_id,
                    quantity
                }])
                .select(`
          *,
          product:products(*)
        `)
                .single();

            if (error) {
                return res.status(400).json({ error: error.message });
            }

            res.status(201).json(data);
        }
    } catch (error) {
        console.error('Add to cart error:', error);
        res.status(500).json({ error: 'Failed to add item to cart' });
    }
});

// Update cart item quantity
app.put('/api/cart/:id', verifyToken, async (req, res) => {
    try {
        const { quantity } = req.body;

        if (!quantity || quantity < 1) {
            return res.status(400).json({ error: 'Valid quantity is required' });
        }

        // Get cart item with product info
        const { data: cartItem, error: cartError } = await supabase
            .from('cart_items')
            .select(`
        *,
        product:products(*)
      `)
            .eq('id', req.params.id)
            .eq('user_id', req.user.id)
            .single();

        if (cartError || !cartItem) {
            return res.status(404).json({ error: 'Cart item not found' });
        }

        // Check stock availability
        if (cartItem.product.stock < quantity) {
            return res.status(400).json({ error: 'Insufficient stock' });
        }

        const { data, error } = await supabase
            .from('cart_items')
            .update({ quantity })
            .eq('id', req.params.id)
            .select(`
        *,
        product:products(*)
      `)
            .single();

        if (error) {
            return res.status(400).json({ error: error.message });
        }

        res.json(data);
    } catch (error) {
        console.error('Update cart error:', error);
        res.status(500).json({ error: 'Failed to update cart item' });
    }
});

// Remove item from cart
app.delete('/api/cart/:id', verifyToken, async (req, res) => {
    try {
        const { error } = await supabase
            .from('cart_items')
            .delete()
            .eq('id', req.params.id)
            .eq('user_id', req.user.id);

        if (error) {
            return res.status(400).json({ error: error.message });
        }

        res.json({ message: 'Item removed from cart' });
    } catch (error) {
        console.error('Remove from cart error:', error);
        res.status(500).json({ error: 'Failed to remove item from cart' });
    }
});

// Clear cart
app.delete('/api/cart', verifyToken, async (req, res) => {
    try {
        const { error } = await supabase
            .from('cart_items')
            .delete()
            .eq('user_id', req.user.id);

        if (error) {
            return res.status(400).json({ error: error.message });
        }

        res.json({ message: 'Cart cleared successfully' });
    } catch (error) {
        console.error('Clear cart error:', error);
        res.status(500).json({ error: 'Failed to clear cart' });
    }
});

// =====================================================
// ORDER ROUTES
// =====================================================

// Get user orders
app.get('/api/orders', verifyToken, async (req, res) => {
    try {
        const { data, error } = await supabase
            .from('orders')
            .select(`
        *,
        order_items(
          *,
          product:products(*)
        )
      `)
            .eq('user_id', req.user.id)
            .order('created_at', { ascending: false });

        if (error) {
            return res.status(500).json({ error: 'Failed to fetch orders' });
        }

        res.json(data || []);
    } catch (error) {
        console.error('Orders fetch error:', error);
        res.status(500).json({ error: 'Failed to fetch orders' });
    }
});

// Get single order
app.get('/api/orders/:id', verifyToken, async (req, res) => {
    try {
        const { data, error } = await supabase
            .from('orders')
            .select(`
        *,
        order_items(
          *,
          product:products(*)
        )
      `)
            .eq('id', req.params.id)
            .eq('user_id', req.user.id)
            .single();

        if (error || !data) {
            return res.status(404).json({ error: 'Order not found' });
        }

        res.json(data);
    } catch (error) {
        console.error('Order fetch error:', error);
        res.status(500).json({ error: 'Failed to fetch order' });
    }
});

// Create order (after payment verification)
app.post('/api/orders', verifyToken, async (req, res) => {
    try {
        const { cart_items, payment_data, shipping_address } = req.body;

        if (!cart_items || !Array.isArray(cart_items) || cart_items.length === 0) {
            return res.status(400).json({ error: 'Cart items are required' });
        }

        if (!payment_data || !payment_data.razorpay_payment_id) {
            return res.status(400).json({ error: 'Payment data is required' });
        }

        // Verify payment with Razorpay
        console.log('Payment verification data:', payment_data);
        const paymentVerification = await verifyRazorpayPayment(payment_data);
        console.log('Payment verification result:', paymentVerification);
        if (!paymentVerification.isValid) {
            return res.status(400).json({
                error: 'Payment verification failed',
                details: paymentVerification.error
            });
        }

        // Calculate totals
        let subtotal = 0;
        const orderItems = [];

        for (const item of cart_items) {
            const { data: product, error: productError } = await supabase
                .from('products')
                .select('*')
                .eq('id', item.product_id)
                .single();

            if (productError || !product) {
                return res.status(400).json({ error: `Product ${item.product_id} not found` });
            }

            if (product.stock < item.quantity) {
                return res.status(400).json({ error: `Insufficient stock for ${product.name}` });
            }

            const itemTotal = product.price * item.quantity;
            subtotal += itemTotal;

            orderItems.push({
                product_id: item.product_id,
                product_name: product.name,
                product_price: product.price,
                quantity: item.quantity,
                total_price: itemTotal
            });
        }

        const shipping_amount = 99; // Fixed shipping
        const total = subtotal + shipping_amount;

        // Create order
        const { data: order, error: orderError } = await supabase
            .from('orders')
            .insert([{
                user_id: req.user.id,
                total,
                subtotal,
                shipping_amount,
                status: 'processing',
                payment_id: payment_data.payment_id,
                payment_order_id: payment_data.payment_order_id,
                payment_signature: payment_data.payment_signature,
                payment_status: 'paid',
                payment_method: 'razorpay',
                currency: 'INR',
                shipping_address: shipping_address
            }])
            .select()
            .single();

        if (orderError) {
            return res.status(400).json({ error: orderError.message });
        }

        // Create order items
        const orderItemsWithOrderId = orderItems.map(item => ({
            ...item,
            order_id: order.id
        }));

        const { error: itemsError } = await supabase
            .from('order_items')
            .insert(orderItemsWithOrderId);

        if (itemsError) {
            // Rollback order creation
            await supabase.from('orders').delete().eq('id', order.id);
            return res.status(400).json({ error: 'Failed to create order items' });
        }

        // Update product stock
        for (const item of orderItems) {
            await supabase.rpc('decrement_product_stock', {
                product_id: item.product_id,
                quantity: item.quantity
            });
        }

        // Clear user cart
        await supabase
            .from('cart_items')
            .delete()
            .eq('user_id', req.user.id);

        // Get complete order with items
        const { data: completeOrder } = await supabase
            .from('orders')
            .select(`
        *,
        order_items(
          *,
          product:products(*)
        )
      `)
            .eq('id', order.id)
            .single();

        res.status(201).json(completeOrder);
    } catch (error) {
        console.error('Order creation error:', error);
        res.status(500).json({ error: 'Failed to create order' });
    }
});

// Cancel order
app.put('/api/orders/:id/cancel', verifyToken, async (req, res) => {
    try {
        const orderId = req.params.id;
        const { refund_data } = req.body;

        // Get the order first
        const { data: order, error: orderError } = await supabase
            .from('orders')
            .select('*')
            .eq('id', orderId)
            .eq('user_id', req.user.id)
            .single();

        if (orderError || !order) {
            return res.status(404).json({ error: 'Order not found' });
        }

        // Check if order can be cancelled
        if (order.status === 'cancelled') {
            return res.status(400).json({ error: 'Order is already cancelled' });
        }

        if (order.status === 'delivered') {
            return res.status(400).json({ error: 'Cannot cancel delivered order' });
        }

        if (order.status === 'shipped') {
            return res.status(400).json({ error: 'Cannot cancel shipped order. Please contact support.' });
        }

        // Prepare update data
        const updateData = {
            status: 'cancelled',
            updated_at: new Date().toISOString()
        };

        // Add refund data if provided
        if (refund_data) {
            updateData.refund_id = refund_data.refund_id;
            updateData.refund_amount = refund_data.refund_amount;
            updateData.refund_reason = refund_data.refund_reason;
            updateData.refund_status = refund_data.refund_status;
            updateData.refunded_at = refund_data.refunded_at;
            updateData.payment_status = 'refunded';
        }

        // Update the order
        const { data: updatedOrder, error: updateError } = await supabase
            .from('orders')
            .update(updateData)
            .eq('id', orderId)
            .select()
            .single();

        if (updateError) {
            return res.status(400).json({ error: updateError.message });
        }

        // If order had items, restore stock
        if (order.status === 'processing' || order.status === 'pending') {
            const { data: orderItems } = await supabase
                .from('order_items')
                .select('product_id, quantity')
                .eq('order_id', orderId);

            if (orderItems) {
                for (const item of orderItems) {
                    await supabase.rpc('increment_product_stock', {
                        product_id: item.product_id,
                        quantity: item.quantity
                    });
                }
            }
        }

        res.json(updatedOrder);
    } catch (error) {
        console.error('Order cancellation error:', error);
        res.status(500).json({ error: 'Failed to cancel order' });
    }
});

// =====================================================
// RAZORPAY ROUTES
// =====================================================

// Refund Payment
app.post('/api/razorpay/payment/:paymentId/refund', async (req, res) => {
    try {
        const { paymentId } = req.params;
        const { amount, speed = 'normal', notes = {}, receipt } = req.body;

        const refundData = {
            payment_id: paymentId,
            notes: {
                ...notes,
                refund_reason: notes.refund_reason || 'Customer request',
                created_at: new Date().toISOString()
            }
        };

        if (amount) refundData.amount = amount;
        if (speed) refundData.speed = speed;
        if (receipt) refundData.receipt = receipt;

        const refund = await razorpay.payments.refund(paymentId, refundData);

        console.log('💸 Refund processed:', {
            id: refund.id,
            payment_id: refund.payment_id,
            amount: refund.amount,
            status: refund.status
        });

        res.json({
            id: refund.id,
            entity: refund.entity,
            amount: refund.amount,
            currency: refund.currency,
            payment_id: refund.payment_id,
            status: refund.status,
            speed_processed: refund.speed_processed,
            speed_requested: refund.speed_requested,
            receipt: refund.receipt,
            notes: refund.notes,
            created_at: refund.created_at
        });
    } catch (error) {
        console.error('❌ Error processing refund:', error);

        if (error.statusCode) {
            return res.status(error.statusCode).json({
                error: error.error?.description || 'Failed to process refund',
                code: error.error?.code
            });
        }

        res.status(500).json({ error: 'Failed to process refund' });
    }
});

// Create Razorpay order
app.post('/api/razorpay/create-order', async (req, res) => {
    try {
        const { amount, currency = 'INR', receipt, notes = {} } = req.body;

        if (!amount || amount < 1) {
            return res.status(400).json({ error: 'Invalid amount' });
        }

        const options = {
            amount: Math.round(amount),
            currency,
            receipt: receipt || `receipt_${Date.now()}`,
            notes: {
                ...notes,
                created_at: new Date().toISOString(),
                source: 'devanagari_web'
            }
        };

        const order = await razorpay.orders.create(options);

        res.json({
            id: order.id,
            amount: order.amount,
            currency: order.currency,
            receipt: order.receipt,
            status: order.status
        });
    } catch (error) {
        console.error('Razorpay order creation error:', error);
        res.status(500).json({ error: 'Failed to create order' });
    }
});

// Verify Razorpay payment
app.post('/api/razorpay/verify-payment', async (req, res) => {
    try {
        const { razorpay_payment_id, razorpay_order_id, razorpay_signature } = req.body;

        if (!razorpay_payment_id || !razorpay_order_id || !razorpay_signature) {
            return res.status(400).json({ error: 'Missing payment details' });
        }

        const verification = await verifyRazorpayPayment({
            razorpay_payment_id,
            razorpay_order_id,
            razorpay_signature
        });

        res.json(verification);
    } catch (error) {
        console.error('Payment verification error:', error);
        res.status(500).json({ error: 'Failed to verify payment' });
    }
});

// Helper function to verify Razorpay payment
async function verifyRazorpayPayment(paymentData) {
    try {
        const { razorpay_payment_id, razorpay_order_id, razorpay_signature } = paymentData;

        // For development/testing, allow test payments
        if (process.env.NODE_ENV === 'development' &&
            (razorpay_payment_id.includes('test') || razorpay_payment_id === 'test')) {
            console.log('Development mode: Allowing test payment');
            return {
                isValid: true,
                payment_id: razorpay_payment_id,
                order_id: razorpay_order_id,
                payment_details: { status: 'authorized', amount: 0 }
            };
        }

        const body = razorpay_order_id + "|" + razorpay_payment_id;
        const expectedSignature = crypto
            .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
            .update(body.toString())
            .digest('hex');

        const isValid = expectedSignature === razorpay_signature;

        if (isValid) {
            const payment = await razorpay.payments.fetch(razorpay_payment_id);
            return {
                isValid: true,
                payment_id: razorpay_payment_id,
                order_id: razorpay_order_id,
                payment_details: payment
            };
        } else {
            return {
                isValid: false,
                error: 'Invalid payment signature'
            };
        }
    } catch (error) {
        console.error('Payment verification error:', error);
        return {
            isValid: false,
            error: 'Payment verification failed'
        };
    }
}

// =====================================================
// ADMIN ROUTES
// =====================================================

// Get all users (admin only)
app.get('/api/admin/users', verifyToken, requireAdmin, async (req, res) => {
    try {
        const { data, error } = await supabase
            .from('users')
            .select('*')
            .order('created_at', { ascending: false });

        if (error) {
            return res.status(500).json({ error: 'Failed to fetch users' });
        }

        res.json(data || []);
    } catch (error) {
        console.error('Users fetch error:', error);
        res.status(500).json({ error: 'Failed to fetch users' });
    }
});

// Update user role (admin only)
app.put('/api/admin/users/:id/role', verifyToken, requireAdmin, async (req, res) => {
    try {
        const { role, is_admin } = req.body;

        if (!['user', 'admin', 'super_admin'].includes(role)) {
            return res.status(400).json({ error: 'Invalid role' });
        }

        // Get old values for logging
        const { data: oldData } = await supabase
            .from('users')
            .select('*')
            .eq('id', req.params.id)
            .single();

        const { data, error } = await supabase
            .from('users')
            .update({
                role,
                is_admin: is_admin || false,
                updated_at: new Date().toISOString()
            })
            .eq('id', req.params.id)
            .select()
            .single();

        if (error) {
            return res.status(400).json({ error: error.message });
        }

        // Log admin action
        await supabase.from('admin_actions').insert([{
            admin_id: req.user.id,
            action_type: 'update',
            resource_type: 'user',
            resource_id: req.params.id,
            old_values: oldData,
            new_values: data,
            ip_address: req.ip,
            user_agent: req.get('User-Agent')
        }]);

        res.json(data);
    } catch (error) {
        console.error('User role update error:', error);
        res.status(500).json({ error: 'Failed to update user role' });
    }
});

// Get all orders (admin only)
app.get('/api/admin/orders', verifyToken, requireAdmin, async (req, res) => {
    try {
        const { data, error } = await supabase
            .from('orders')
            .select(`
        *,
        user:users(name, email),
        order_items(
          *,
          product:products(name, image_url)
        )
      `)
            .order('created_at', { ascending: false });

        if (error) {
            return res.status(500).json({ error: 'Failed to fetch orders' });
        }

        res.json(data || []);
    } catch (error) {
        console.error('Orders fetch error:', error);
        res.status(500).json({ error: 'Failed to fetch orders' });
    }
});

// Update order status (admin only)
app.put('/api/admin/orders/:id/status', verifyToken, requireAdmin, async (req, res) => {
    try {
        const { status } = req.body;

        if (!['pending', 'processing', 'shipped', 'delivered', 'cancelled', 'refunded'].includes(status)) {
            return res.status(400).json({ error: 'Invalid status' });
        }

        // Get old values for logging
        const { data: oldData } = await supabase
            .from('orders')
            .select('*')
            .eq('id', req.params.id)
            .single();

        const { data, error } = await supabase
            .from('orders')
            .update({
                status,
                updated_at: new Date().toISOString()
            })
            .eq('id', req.params.id)
            .select()
            .single();

        if (error) {
            return res.status(400).json({ error: error.message });
        }

        // Log admin action
        await supabase.from('admin_actions').insert([{
            admin_id: req.user.id,
            action_type: 'update',
            resource_type: 'order',
            resource_id: req.params.id,
            old_values: oldData,
            new_values: data,
            ip_address: req.ip,
            user_agent: req.get('User-Agent')
        }]);

        res.json(data);
    } catch (error) {
        console.error('Order status update error:', error);
        res.status(500).json({ error: 'Failed to update order status' });
    }
});

// Update order refund status (webhook handler)
app.put('/api/orders/:id/refund-status', async (req, res) => {
    try {
        const orderId = req.params.id;
        const { refund_id, refund_status, refund_amount } = req.body;

        // Update order with refund status
        const { data: updatedOrder, error: updateError } = await supabase
            .from('orders')
            .update({
                refund_id,
                refund_status,
                refund_amount,
                updated_at: new Date().toISOString()
            })
            .eq('id', orderId)
            .select()
            .single();

        if (updateError) {
            return res.status(400).json({ error: updateError.message });
        }

        res.json(updatedOrder);
    } catch (error) {
        console.error('Refund status update error:', error);
        res.status(500).json({ error: 'Failed to update refund status' });
    }
});

// Cancel order (admin only)
app.put('/api/admin/orders/:id/cancel', verifyToken, requireAdmin, async (req, res) => {
    try {
        const orderId = req.params.id;
        const { refund_data, reason } = req.body;

        // Get the order first
        const { data: order, error: orderError } = await supabase
            .from('orders')
            .select('*')
            .eq('id', orderId)
            .single();

        if (orderError || !order) {
            return res.status(404).json({ error: 'Order not found' });
        }

        // Check if order can be cancelled
        if (order.status === 'cancelled') {
            return res.status(400).json({ error: 'Order is already cancelled' });
        }

        if (order.status === 'delivered') {
            return res.status(400).json({ error: 'Cannot cancel delivered order' });
        }

        // Prepare update data
        const updateData = {
            status: 'cancelled',
            admin_notes: reason || 'Cancelled by admin',
            updated_at: new Date().toISOString()
        };

        // Add refund data if provided
        if (refund_data) {
            updateData.refund_id = refund_data.refund_id;
            updateData.refund_amount = refund_data.refund_amount;
            updateData.refund_reason = refund_data.refund_reason;
            updateData.refund_status = refund_data.refund_status;
            updateData.refunded_at = refund_data.refunded_at;
            updateData.payment_status = 'refunded';
        }

        // Update the order
        const { data: updatedOrder, error: updateError } = await supabase
            .from('orders')
            .update(updateData)
            .eq('id', orderId)
            .select()
            .single();

        if (updateError) {
            return res.status(400).json({ error: updateError.message });
        }

        // If order had items, restore stock
        if (order.status === 'processing' || order.status === 'pending') {
            const { data: orderItems } = await supabase
                .from('order_items')
                .select('product_id, quantity')
                .eq('order_id', orderId);

            if (orderItems) {
                for (const item of orderItems) {
                    await supabase.rpc('increment_product_stock', {
                        product_id: item.product_id,
                        quantity: item.quantity
                    });
                }
            }
        }

        // Log admin action
        await supabase.from('admin_actions').insert([{
            admin_id: req.user.id,
            action_type: 'cancel',
            resource_type: 'order',
            resource_id: orderId,
            old_values: order,
            new_values: updatedOrder,
            ip_address: req.ip,
            user_agent: req.get('User-Agent')
        }]);

        res.json(updatedOrder);
    } catch (error) {
        console.error('Admin order cancellation error:', error);
        res.status(500).json({ error: 'Failed to cancel order' });
    }
});

// Get admin actions (admin only)
app.get('/api/admin/actions', verifyToken, requireAdmin, async (req, res) => {
    try {
        const { data, error } = await supabase
            .from('admin_actions')
            .select('*')
            .order('created_at', { ascending: false })
            .limit(100);

        if (error) {
            return res.status(500).json({ error: 'Failed to fetch admin actions' });
        }

        res.json(data || []);
    } catch (error) {
        console.error('Admin actions fetch error:', error);
        res.status(500).json({ error: 'Failed to fetch admin actions' });
    }
});

// Get dashboard stats (admin only)
app.get('/api/admin/stats', verifyToken, requireAdmin, async (req, res) => {
    try {
        const [productsResult, ordersResult, usersResult] = await Promise.all([
            supabase.from('products').select('*', { count: 'exact', head: true }),
            supabase.from('orders').select('*', { count: 'exact', head: true }),
            supabase.from('users').select('*', { count: 'exact', head: true })
        ]);

        const totalProducts = productsResult.count || 0;
        const totalOrders = ordersResult.count || 0;
        const totalUsers = usersResult.count || 0;

        // Calculate revenue from delivered orders
        const { data: revenueData } = await supabase
            .from('orders')
            .select('total')
            .eq('status', 'delivered')
            .eq('payment_status', 'paid');

        const totalRevenue = revenueData?.reduce((sum, order) => sum + order.total, 0) || 0;

        res.json({
            totalProducts,
            totalOrders,
            totalUsers,
            totalRevenue
        });
    } catch (error) {
        console.error('Stats fetch error:', error);
        res.status(500).json({ error: 'Failed to fetch stats' });
    }
});

// =====================================================
// PROMO CODE ROUTES
// =====================================================

// Get all promo codes (public)
app.get('/api/promo-codes', async (req, res) => {
    try {
        const { data, error } = await supabase
            .from('promo_codes')
            .select('*')
            .eq('is_active', true)
            .gte('valid_from', new Date().toISOString())
            .lte('valid_until', new Date().toISOString())
            .order('created_at', { ascending: false });

        if (error) {
            return res.status(500).json({ error: 'Failed to fetch promo codes' });
        }

        res.json(data || []);
    } catch (error) {
        console.error('Promo codes fetch error:', error);
        res.status(500).json({ error: 'Failed to fetch promo codes' });
    }
});

// Validate promo code
app.post('/api/promo/validate', async (req, res) => {
    try {
        const { code, subtotal } = req.body;

        if (!code || !subtotal) {
            return res.status(400).json({ error: 'Code and subtotal are required' });
        }

        const { data: promoCode, error } = await supabase
            .from('promo_codes')
            .select('*')
            .eq('code', code.toUpperCase())
            .eq('is_active', true)
            .single();

        if (error || !promoCode) {
            return res.status(404).json({ error: 'Invalid promo code' });
        }

        // Check if promo code is valid
        const now = new Date();
        const validFrom = new Date(promoCode.valid_from);
        const validUntil = promoCode.valid_until ? new Date(promoCode.valid_until) : null;

        if (now < validFrom) {
            return res.status(400).json({ error: 'Promo code is not yet valid' });
        }

        if (validUntil && now > validUntil) {
            return res.status(400).json({ error: 'Promo code has expired' });
        }

        // Check minimum order amount
        if (subtotal < promoCode.min_order_amount) {
            return res.status(400).json({
                error: `Minimum order amount of ₹${promoCode.min_order_amount} required`
            });
        }

        // Check usage limit
        if (promoCode.usage_limit && promoCode.used_count >= promoCode.usage_limit) {
            return res.status(400).json({ error: 'Promo code usage limit exceeded' });
        }

        // Calculate discount
        let discountAmount = 0;
        switch (promoCode.discount_type) {
            case 'percentage':
                discountAmount = Math.round(subtotal * (promoCode.discount_value / 100));
                if (promoCode.max_discount_amount) {
                    discountAmount = Math.min(discountAmount, promoCode.max_discount_amount);
                }
                break;
            case 'fixed':
                discountAmount = promoCode.discount_value;
                break;
            case 'shipping':
                discountAmount = 0; // Free shipping
                break;
            default:
                return res.status(400).json({ error: 'Invalid discount type' });
        }

        res.json({
            valid: true,
            code: promoCode.code,
            description: promoCode.description,
            discount_type: promoCode.discount_type,
            discount_value: promoCode.discount_value,
            discountAmount: discountAmount,
            min_order_amount: promoCode.min_order_amount,
            max_discount_amount: promoCode.max_discount_amount
        });
    } catch (error) {
        console.error('Promo code validation error:', error);
        res.status(500).json({ error: 'Failed to validate promo code' });
    }
});

// Apply promo code (for order creation)
app.post('/api/promo/apply', verifyToken, async (req, res) => {
    try {
        const { code, subtotal } = req.body;

        if (!code || !subtotal) {
            return res.status(400).json({ error: 'Code and subtotal are required' });
        }

        const { data: promoCode, error } = await supabase
            .from('promo_codes')
            .select('*')
            .eq('code', code.toUpperCase())
            .eq('is_active', true)
            .single();

        if (error || !promoCode) {
            return res.status(404).json({ error: 'Invalid promo code' });
        }

        // Check if promo code is valid
        const now = new Date();
        const validFrom = new Date(promoCode.valid_from);
        const validUntil = promoCode.valid_until ? new Date(promoCode.valid_until) : null;

        if (now < validFrom || (validUntil && now > validUntil)) {
            return res.status(400).json({ error: 'Promo code is not valid' });
        }

        // Check minimum order amount
        if (subtotal < promoCode.min_order_amount) {
            return res.status(400).json({
                error: `Minimum order amount of ₹${promoCode.min_order_amount} required`
            });
        }

        // Check usage limit
        if (promoCode.usage_limit && promoCode.used_count >= promoCode.usage_limit) {
            return res.status(400).json({ error: 'Promo code usage limit exceeded' });
        }

        // Calculate discount
        let discountAmount = 0;
        switch (promoCode.discount_type) {
            case 'percentage':
                discountAmount = Math.round(subtotal * (promoCode.discount_value / 100));
                if (promoCode.max_discount_amount) {
                    discountAmount = Math.min(discountAmount, promoCode.max_discount_amount);
                }
                break;
            case 'fixed':
                discountAmount = promoCode.discount_value;
                break;
            case 'shipping':
                discountAmount = 0; // Free shipping
                break;
            default:
                return res.status(400).json({ error: 'Invalid discount type' });
        }

        // Increment usage count
        const { error: updateError } = await supabase
            .from('promo_codes')
            .update({
                used_count: promoCode.used_count + 1,
                updated_at: new Date().toISOString()
            })
            .eq('id', promoCode.id);

        if (updateError) {
            console.error('Error updating promo code usage:', updateError);
            // Don't fail the request, just log the error
        }

        res.json({
            valid: true,
            code: promoCode.code,
            description: promoCode.description,
            discount_type: promoCode.discount_type,
            discount_value: promoCode.discount_value,
            discountAmount: discountAmount,
            min_order_amount: promoCode.min_order_amount,
            max_discount_amount: promoCode.max_discount_amount
        });
    } catch (error) {
        console.error('Promo code application error:', error);
        res.status(500).json({ error: 'Failed to apply promo code' });
    }
});

// Admin: Get all promo codes
app.get('/api/admin/promo-codes', verifyToken, requireAdmin, async (req, res) => {
    try {
        const { data, error } = await supabase
            .from('promo_codes')
            .select('*')
            .order('created_at', { ascending: false });

        if (error) {
            return res.status(500).json({ error: 'Failed to fetch promo codes' });
        }

        res.json(data || []);
    } catch (error) {
        console.error('Admin promo codes fetch error:', error);
        res.status(500).json({ error: 'Failed to fetch promo codes' });
    }
});

// Admin: Create promo code
app.post('/api/admin/promo-codes', verifyToken, requireAdmin, async (req, res) => {
    try {
        const {
            code,
            description,
            discount_type,
            discount_value,
            min_order_amount,
            max_discount_amount,
            usage_limit,
            is_active,
            valid_from,
            valid_until
        } = req.body;

        if (!code || !description || !discount_type || !discount_value || !min_order_amount) {
            return res.status(400).json({ error: 'Required fields are missing' });
        }

        const { data, error } = await supabase
            .from('promo_codes')
            .insert([{
                code: code.toUpperCase(),
                description,
                discount_type,
                discount_value: parseFloat(discount_value),
                min_order_amount: parseFloat(min_order_amount),
                max_discount_amount: max_discount_amount ? parseFloat(max_discount_amount) : null,
                usage_limit: usage_limit ? parseInt(usage_limit) : null,
                is_active: is_active || true,
                valid_from: valid_from || new Date().toISOString(),
                valid_until: valid_until || null,
                used_count: 0
            }])
            .select()
            .single();

        if (error) {
            return res.status(400).json({ error: error.message });
        }

        // Log admin action
        await supabase.from('admin_actions').insert([{
            admin_id: req.user.id,
            action_type: 'create',
            resource_type: 'promo_code',
            resource_id: data.id,
            new_values: data,
            ip_address: req.ip,
            user_agent: req.get('User-Agent')
        }]);

        res.status(201).json(data);
    } catch (error) {
        console.error('Promo code creation error:', error);
        res.status(500).json({ error: 'Failed to create promo code' });
    }
});

// Admin: Update promo code
app.put('/api/admin/promo-codes/:id', verifyToken, requireAdmin, async (req, res) => {
    try {
        const {
            code,
            description,
            discount_type,
            discount_value,
            min_order_amount,
            max_discount_amount,
            usage_limit,
            is_active,
            valid_from,
            valid_until
        } = req.body;

        // Get old values for logging
        const { data: oldData } = await supabase
            .from('promo_codes')
            .select('*')
            .eq('id', req.params.id)
            .single();

        const { data, error } = await supabase
            .from('promo_codes')
            .update({
                code: code ? code.toUpperCase() : undefined,
                description,
                discount_type,
                discount_value: discount_value ? parseFloat(discount_value) : undefined,
                min_order_amount: min_order_amount ? parseFloat(min_order_amount) : undefined,
                max_discount_amount: max_discount_amount ? parseFloat(max_discount_amount) : null,
                usage_limit: usage_limit ? parseInt(usage_limit) : null,
                is_active,
                valid_from,
                valid_until,
                updated_at: new Date().toISOString()
            })
            .eq('id', req.params.id)
            .select()
            .single();

        if (error) {
            return res.status(400).json({ error: error.message });
        }

        // Log admin action
        await supabase.from('admin_actions').insert([{
            admin_id: req.user.id,
            action_type: 'update',
            resource_type: 'promo_code',
            resource_id: req.params.id,
            old_values: oldData,
            new_values: data,
            ip_address: req.ip,
            user_agent: req.get('User-Agent')
        }]);

        res.json(data);
    } catch (error) {
        console.error('Promo code update error:', error);
        res.status(500).json({ error: 'Failed to update promo code' });
    }
});

// Admin: Delete promo code
app.delete('/api/admin/promo-codes/:id', verifyToken, requireAdmin, async (req, res) => {
    try {
        // Get old values for logging
        const { data: oldData } = await supabase
            .from('promo_codes')
            .select('*')
            .eq('id', req.params.id)
            .single();

        const { error } = await supabase
            .from('promo_codes')
            .delete()
            .eq('id', req.params.id);

        if (error) {
            return res.status(400).json({ error: error.message });
        }

        // Log admin action
        await supabase.from('admin_actions').insert([{
            admin_id: req.user.id,
            action_type: 'delete',
            resource_type: 'promo_code',
            resource_id: req.params.id,
            old_values: oldData,
            ip_address: req.ip,
            user_agent: req.get('User-Agent')
        }]);

        res.json({ message: 'Promo code deleted successfully' });
    } catch (error) {
        console.error('Promo code deletion error:', error);
        res.status(500).json({ error: 'Failed to delete promo code' });
    }
});

// =====================================================
// ADDRESS ROUTES
// =====================================================

// Get user addresses
app.get('/api/addresses', verifyToken, async (req, res) => {
    try {
        const { data, error } = await supabase
            .from('user_addresses')
            .select('*')
            .eq('user_id', req.user.id)
            .order('is_default', { ascending: false })
            .order('created_at', { ascending: false });

        if (error) {
            return res.status(500).json({ error: 'Failed to fetch addresses' });
        }

        res.json(data || []);
    } catch (error) {
        console.error('Addresses fetch error:', error);
        res.status(500).json({ error: 'Failed to fetch addresses' });
    }
});

// Create address
app.post('/api/addresses', verifyToken, async (req, res) => {
    try {
        const { name, phone, address_line_1, address_line_2, city, state, postal_code, country, is_default } = req.body;

        if (!name || !phone || !address_line_1 || !city || !state || !postal_code) {
            return res.status(400).json({ error: 'Required address fields are missing' });
        }

        const { data, error } = await supabase
            .from('user_addresses')
            .insert([{
                user_id: req.user.id,
                name,
                phone,
                address_line_1,
                address_line_2,
                city,
                state,
                postal_code,
                country: country || 'India',
                is_default: is_default || false
            }])
            .select()
            .single();

        if (error) {
            return res.status(400).json({ error: error.message });
        }

        res.status(201).json(data);
    } catch (error) {
        console.error('Address creation error:', error);
        res.status(500).json({ error: 'Failed to create address' });
    }
});

// Update address
app.put('/api/addresses/:id', verifyToken, async (req, res) => {
    try {
        const { name, phone, address_line_1, address_line_2, city, state, postal_code, country, is_default } = req.body;

        const { data, error } = await supabase
            .from('user_addresses')
            .update({
                name,
                phone,
                address_line_1,
                address_line_2,
                city,
                state,
                postal_code,
                country,
                is_default,
                updated_at: new Date().toISOString()
            })
            .eq('id', req.params.id)
            .eq('user_id', req.user.id)
            .select()
            .single();

        if (error) {
            return res.status(400).json({ error: error.message });
        }

        res.json(data);
    } catch (error) {
        console.error('Address update error:', error);
        res.status(500).json({ error: 'Failed to update address' });
    }
});

// Delete address
app.delete('/api/addresses/:id', verifyToken, async (req, res) => {
    try {
        const { error } = await supabase
            .from('user_addresses')
            .delete()
            .eq('id', req.params.id)
            .eq('user_id', req.user.id);

        if (error) {
            return res.status(400).json({ error: error.message });
        }

        res.json({ message: 'Address deleted successfully' });
    } catch (error) {
        console.error('Address deletion error:', error);
        res.status(500).json({ error: 'Failed to delete address' });
    }
});

// =====================================================
// ERROR HANDLING
// =====================================================

app.use((error, req, res, next) => {
    console.error('Unhandled error:', error);
    res.status(500).json({
        error: 'Internal server error',
        message: process.env.NODE_ENV === 'development' ? error.message : 'Something went wrong'
    });
});

// 404 handler
app.use((req, res) => {
    res.status(404).json({ error: 'Endpoint not found' });
});

// Razorpay Webhook Handler
app.post('/api/webhooks/razorpay', async (req, res) => {
    try {
        const webhookSignature = req.headers['x-razorpay-signature'];
        const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;

        if (!webhookSecret) {
            console.warn('⚠️ Webhook secret not configured');
            return res.status(400).json({ error: 'Webhook secret not configured' });
        }

        // Verify webhook signature
        const body = JSON.stringify(req.body);
        const expectedSignature = crypto
            .createHmac('sha256', webhookSecret)
            .update(body)
            .digest('hex');

        if (webhookSignature !== expectedSignature) {
            console.error('❌ Invalid webhook signature');
            return res.status(401).json({ error: 'Invalid webhook signature' });
        }

        const event = req.body.event;
        const payload = req.body.payload;

        console.log('🔗 Razorpay webhook received:', {
            event,
            account_id: req.body.account_id,
            created_at: req.body.created_at
        });

        // Process webhook events
        switch (event) {
            case 'payment.captured':
                const capturedPayment = payload.payment.entity;
                console.log('✅ Payment captured:', {
                    id: capturedPayment.id,
                    order_id: capturedPayment.order_id,
                    amount: capturedPayment.amount,
                    method: capturedPayment.method
                });
                // TODO: Update order status in your database
                break;

            case 'payment.failed':
                const failedPayment = payload.payment.entity;
                console.log('❌ Payment failed:', {
                    id: failedPayment.id,
                    order_id: failedPayment.order_id,
                    error_code: failedPayment.error_code,
                    error_description: failedPayment.error_description
                });
                // TODO: Update order status in your database
                break;

            case 'order.paid':
                const paidOrder = payload.order.entity;
                console.log('💰 Order paid:', {
                    id: paidOrder.id,
                    amount: paidOrder.amount,
                    amount_paid: paidOrder.amount_paid
                });
                // TODO: Update order status in your database
                break;

            case 'refund.created':
                const refund = payload.refund.entity;
                console.log('💸 Refund created:', {
                    id: refund.id,
                    payment_id: refund.payment_id,
                    amount: refund.amount,
                    status: refund.status
                });

                // Find order by payment_id and update refund status
                const { data: order } = await supabase
                    .from('orders')
                    .select('id')
                    .eq('payment_id', refund.payment_id)
                    .single();

                if (order) {
                    await supabase
                        .from('orders')
                        .update({
                            refund_id: refund.id,
                            refund_amount: refund.amount / 100, // Convert from paise to INR
                            refund_status: 'pending',
                            refunded_at: new Date(refund.created_at * 1000).toISOString()
                        })
                        .eq('id', order.id);

                    console.log('✅ Updated order refund status:', order.id);
                }
                break;

            case 'refund.processed':
                const processedRefund = payload.refund.entity;
                console.log('✅ Refund processed:', {
                    id: processedRefund.id,
                    payment_id: processedRefund.payment_id,
                    amount: processedRefund.amount
                });

                // Find order by payment_id and update refund status
                const { data: orderForProcessed } = await supabase
                    .from('orders')
                    .select('id')
                    .eq('payment_id', processedRefund.payment_id)
                    .single();

                if (orderForProcessed) {
                    await supabase
                        .from('orders')
                        .update({
                            refund_id: processedRefund.id,
                            refund_amount: processedRefund.amount / 100, // Convert from paise to INR
                            refund_status: 'processed',
                            refunded_at: new Date(processedRefund.created_at * 1000).toISOString()
                        })
                        .eq('id', orderForProcessed.id);

                    console.log('✅ Updated order refund status to processed:', orderForProcessed.id);
                }
                break;

            default:
                console.log('ℹ️ Unhandled webhook event:', event);
        }

        res.json({ status: 'ok' });
    } catch (error) {
        console.error('❌ Webhook processing error:', error);
        res.status(500).json({ error: 'Webhook processing failed' });
    }
});

// Start server
app.listen(PORT, () => {
    console.log(`🚀 Devanagari Web API Server running on port ${PORT}`);
    console.log(`🔧 Environment: ${process.env.NODE_ENV || 'development'}`);
    console.log(`🔑 Supabase configured: ${!!(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY)}`);
    console.log(`💳 Razorpay configured: ${!!(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET)}`);
});

// Graceful shutdown
process.on('SIGTERM', () => {
    console.log('🛑 Received SIGTERM. Shutting down gracefully...');
    process.exit(0);
});

process.on('SIGINT', () => {
    console.log('🛑 Received SIGINT. Shutting down gracefully...');
    process.exit(0);
});
