const mongoose = require("mongoose");
const crypto = require("crypto");
const Order = require("../models/Order");
const Product = require("../models/Products");

const placeOrder = async (req, res) => {
    try {
        const {
            orderItems,
            shippingAddress,
            paymentMethod,
            razorpay_order_id,
            razorpay_payment_id,
            razorpay_signature,
        } = req.body;

        if (!orderItems || !Array.isArray(orderItems) || orderItems.length === 0) {
            return res.status(400).json({ message: "No order items provided" });
        }
        if (
            !shippingAddress ||
            !shippingAddress.address?.trim() ||
            !shippingAddress.city?.trim() ||
            !shippingAddress.postalCode?.trim() ||
            !shippingAddress.country?.trim()
        ) {
            return res.status(400).json({ message: "Complete shipping address is required" });
        }

        // Aggregate quantities by product ID so duplicate line items can't bypass stock checks
        const qtyByProductId = new Map();
        for (const item of orderItems) {
            const productId = String(item.product || item._id || "");
            const qty = Number(item.qty);

            if (!mongoose.isValidObjectId(productId)) {
                return res.status(400).json({ message: `Invalid product ID: ${item.name || productId}` });
            }
            if (!Number.isInteger(qty) || qty <= 0) {
                return res.status(400).json({ message: `Invalid quantity for ${item.name || "item"}` });
            }

            qtyByProductId.set(productId, (qtyByProductId.get(productId) || 0) + qty);
        }

        // 1. Validate stock AND fetch real prices from DB in a single pass
        const productDocs = [];
        for (const [productId, qty] of qtyByProductId.entries()) {
            const product = await Product.findById(productId);

            if (!product) {
                return res.status(404).json({
                    message: `Product not found`,
                });
            }
            if (product.countInStock <= 0) {
                return res.status(400).json({
                    message: `Product is out of stock: ${product.name}`,
                });
            }
            if (product.countInStock < qty) {
                return res.status(400).json({
                    message: `Not enough stock for ${product.name}. Available: ${product.countInStock}`,
                });
            }
            productDocs.push({ product, qty });
        }

        // 2. Recalculate totalPrice SERVER-SIDE from real DB prices (never trust client)
        const subtotal = productDocs.reduce(
            (acc, { product, qty }) => acc + product.price * qty,
            0
        );
        const shippingFee = subtotal > 999 || subtotal === 0 ? 0 : 99;
        const serverTotalPrice = subtotal + shippingFee;

        // 3. If online payment, cryptographically verify Razorpay signature
        let isPaid = false;
        let paidAt = null;

        if (paymentMethod === "Online") {
            if (!process.env.RAZORPAY_KEY_SECRET) {
                return res.status(500).json({
                    message: "Payment gateway is not configured on the server",
                });
            }
            if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
                return res.status(400).json({
                    message: "Payment verification details are missing",
                });
            }

            const hmac = crypto.createHmac("sha256", process.env.RAZORPAY_KEY_SECRET);
            hmac.update(razorpay_order_id + "|" + razorpay_payment_id);
            const generated_signature = hmac.digest("hex");

            const expectedBuf = Buffer.from(generated_signature, "hex");
            const receivedBuf = Buffer.from(String(razorpay_signature), "hex");
            const isValid =
                expectedBuf.length === receivedBuf.length &&
                crypto.timingSafeEqual(expectedBuf, receivedBuf);

            if (!isValid) {
                return res.status(400).json({
                    message: "Payment verification failed. Invalid signature.",
                });
            }

            isPaid = true;
            paidAt = Date.now();
        }

        // 4. Atomically decrement countInStock with conditional stock check & rollback on failure
        const decremented = [];
        try {
            for (const { product, qty } of productDocs) {
                const updated = await Product.findOneAndUpdate(
                    { _id: product._id, countInStock: { $gte: qty } },
                    { $inc: { countInStock: -qty } },
                    { new: true }
                );
                if (!updated) {
                    throw Object.assign(
                        new Error(`Not enough stock for ${product.name}`),
                        { statusCode: 400 }
                    );
                }
                decremented.push({ productId: product._id, qty });
            }

            // 5. Normalize orderItems using DB-verified data (real prices from DB)
            const normalizedOrderItems = productDocs.map(({ product, qty }) => ({
                name: product.name,
                qty,
                image: product.image,
                price: product.price,  // real DB price, NOT client-supplied
                product: product._id,
            }));

            const order = await Order.create({
                user: req.user._id,
                orderItems: normalizedOrderItems,
                shippingAddress: {
                    address: shippingAddress.address.trim(),
                    city: shippingAddress.city.trim(),
                    postalCode: shippingAddress.postalCode.trim(),
                    country: shippingAddress.country.trim(),
                },
                totalPrice: serverTotalPrice,  // server-calculated, never from req.body
                paymentMethod: paymentMethod || "COD",
                isPaid,
                paidAt,
            });

            return res.status(201).json({
                message: "Order Placed Successfully",
                order,
            });
        } catch (err) {
            // Roll back any stock decrements performed before the error
            for (const item of decremented) {
                await Product.findByIdAndUpdate(item.productId, {
                    $inc: { countInStock: item.qty },
                });
            }
            if (err.statusCode === 400) {
                return res.status(400).json({ message: err.message });
            }
            throw err;
        }
    } catch (error) {
        console.error("placeOrder error:", error);
        res.status(500).json({
            message: "Server Error",
        });
    }
};


const getMyOrders = async (req, res) => {
    try {
        const orders = await Order.find({ user: req.user._id });
        res.status(200).json(orders);
    } catch (error) {
        res.status(500).json({
            message: "Server Error",
        });
    }
};

const getAllOrders =
    async (req, res) => {
        try {
            const orders =
                await Order.find({})
                    .populate(
                        "user",
                        "name email"
                    );

            res.json(orders);
        } catch (error) {
            console.error("Error in getAllOrders:", error);
            res.status(500).json({
                message: "Server Error",
            });
        }
    };

const deliverOrder = async (req, res) => {
    try {
        if (!mongoose.isValidObjectId(req.params.id)) {
            return res.status(404).json({
                message: "Order Not Found",
            });
        }

        const order = await Order.findById(req.params.id);

        if (!order) {
            return res.status(404).json({
                message: "Order Not Found",
            });
        }

        if (order.isCancelled) {
            return res.status(400).json({
                message: "Cancelled orders cannot be marked as delivered",
            });
        }

        order.isDelivered = true;
        order.deliveredAt = Date.now();

        const updatedOrder = await order.save();
        res.status(200).json(updatedOrder);
    } catch (error) {
        console.error("Error in deliverOrder:", error);
        res.status(500).json({
            message: "Server Error",
        });
    }
};

const getOrderById = async (req, res) => {
    try {
        if (!mongoose.isValidObjectId(req.params.id)) {
            return res.status(404).json({
                message: "Order Not Found",
            });
        }

        const order = await Order.findById(req.params.id).populate(
            "user",
            "name email"
        );

        if (!order) {
            return res.status(404).json({
                message: "Order Not Found",
            });
        }

        // Only allow the order owner or an admin to view order details
        const orderUserId = order.user?._id ? order.user._id.toString() : String(order.user || "");
        if (!req.user.isAdmin && orderUserId !== req.user._id.toString()) {
            return res.status(403).json({
                message: "Not authorized to view this order",
            });
        }

        res.status(200).json(order);
    } catch (error) {
        console.error("Error in getOrderById:", error);
        res.status(500).json({
            message: "Server Error",
        });
    }
};

const cancelOrder = async (req, res) => {
    try {
        if (!mongoose.isValidObjectId(req.params.id)) {
            return res.status(404).json({
                message: "Order Not Found",
            });
        }

        const order = await Order.findById(req.params.id);

        if (!order) {
            return res.status(404).json({
                message: "Order Not Found",
            });
        }

        // Restrict cancellation to admin or owner of the order
        if (!req.user.isAdmin && order.user.toString() !== req.user._id.toString()) {
            return res.status(403).json({
                message: "Not authorized to cancel this order",
            });
        }

        if (order.isCancelled) {
            return res.status(400).json({
                message: "Order is already cancelled",
            });
        }

        // Restrict cancellation if order is already delivered
        if (order.isDelivered) {
            return res.status(400).json({
                message: "Delivered orders cannot be cancelled",
            });
        }

        // Restore stock
        for (const item of order.orderItems) {
            if (item.product && item.qty > 0) {
                await Product.findByIdAndUpdate(
                    item.product,
                    { $inc: { countInStock: item.qty } }
                );
            }
        }

        order.isCancelled = true;
        order.cancelledAt = Date.now();

        const updatedOrder = await order.save();
        res.status(200).json(updatedOrder);
    } catch (error) {
        console.error("Error in cancelOrder:", error);
        res.status(500).json({
            message: "Server Error",
        });
    }
};

const deleteOrder = async (req, res) => {
    try {
        if (!mongoose.isValidObjectId(req.params.id)) {
            return res.status(404).json({
                message: "Order Not Found",
            });
        }

        const order = await Order.findById(req.params.id);

        if (!order) {
            return res.status(404).json({
                message: "Order Not Found",
            });
        }

        // Restore stock if deleting an active unfulfilled order
        if (!order.isCancelled && !order.isDelivered) {
            for (const item of order.orderItems) {
                if (item.product && item.qty > 0) {
                    await Product.findByIdAndUpdate(
                        item.product,
                        { $inc: { countInStock: item.qty } }
                    );
                }
            }
        }

        await Order.findByIdAndDelete(req.params.id);
        res.status(200).json({
            message: "Order Deleted Successfully",
        });
    } catch (error) {
        console.error("Error in deleteOrder:", error);
        res.status(500).json({
            message: "Server Error",
        });
    }
};

module.exports = {
    placeOrder,
    getMyOrders,
    getAllOrders,
    deliverOrder,
    getOrderById,
    cancelOrder,
    deleteOrder,
};