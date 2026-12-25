const crypto = require("crypto");
const Razorpay = require("razorpay");

const createOrder = async (req, res) => {
    try {
        const keyId = process.env.RAZORPAY_KEY_ID;
        const keySecret = process.env.RAZORPAY_KEY_SECRET;

        if (!keyId || !keySecret) {
            return res.status(500).json({ message: "Payment gateway is not configured on the server" });
        }

        const razorpay = new Razorpay({
            key_id: keyId,
            key_secret: keySecret,
        });

        const numericAmount = Number(req.body.amount);

        if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
            return res.status(400).json({ message: "A valid positive amount is required" });
        }

        const options = {
            amount: Math.round(numericAmount * 100), // amount in paise (integer)
            currency: "INR",
            receipt: `receipt_order_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
        };

        const order = await razorpay.orders.create(options);

        if (!order) {
            return res.status(500).json({ message: "Failed to create payment order" });
        }

        res.json(order);
    } catch (error) {
        console.error("Razorpay createOrder error:", error.message || error);
        res.status(500).json({ message: "Payment gateway error. Please try again later." });
    }
};

const getKey = (req, res) => {
    if (!process.env.RAZORPAY_KEY_ID) {
        return res.status(500).json({ message: "Payment gateway is not configured on the server" });
    }
    res.status(200).json({ key: process.env.RAZORPAY_KEY_ID });
};

const verifyPayment = async (req, res) => {
    try {
        const keySecret = process.env.RAZORPAY_KEY_SECRET;
        if (!keySecret) {
            return res.status(500).json({ success: false, message: "Payment gateway is not configured" });
        }

        const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body;

        if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
            return res.status(400).json({ success: false, message: "Missing verification credentials" });
        }

        const hmac = crypto.createHmac("sha256", keySecret);
        hmac.update(razorpay_order_id + "|" + razorpay_payment_id);
        const generated_signature = hmac.digest("hex");

        const expectedBuf = Buffer.from(generated_signature, "hex");
        const receivedBuf = Buffer.from(String(razorpay_signature), "hex");
        const isValid =
            expectedBuf.length === receivedBuf.length &&
            crypto.timingSafeEqual(expectedBuf, receivedBuf);

        if (isValid) {
            res.status(200).json({ success: true, message: "Payment verified successfully" });
        } else {
            res.status(400).json({ success: false, message: "Invalid payment signature" });
        }
    } catch (error) {
        console.error("verifyPayment error:", error);
        res.status(500).json({ success: false, message: "Server Error" });
    }
};

module.exports = {
    createOrder,
    getKey,
    verifyPayment,
};

