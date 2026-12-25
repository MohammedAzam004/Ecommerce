const mongoose = require("mongoose");
const User = require("../models/User");
const bcrypt = require("bcryptjs");
const generateToken = require("../utils/generateToken");

// @desc    Get all users
// @route   GET /api/users/admin
// @access  Private/Admin
const getAllUsers = async (req, res) => {
    try {
        const users = await User.find({}).select("-password");
        res.status(200).json(users);
    } catch (error) {
        console.error("Error in getAllUsers:", error);
        res.status(500).json({
            message: "Server Error",
        });
    }
};

// @desc    Delete user
// @route   DELETE /api/users/:id
// @access  Private/Admin
const deleteUser = async (req, res) => {
    try {
        if (!mongoose.isValidObjectId(req.params.id)) {
            return res.status(404).json({
                message: "User Not Found",
            });
        }

        const user = await User.findById(req.params.id);

        if (!user) {
            return res.status(404).json({
                message: "User Not Found",
            });
        }

        // Prevent admin from deleting themselves
        if (user._id.toString() === req.user._id.toString()) {
            return res.status(400).json({
                message: "You cannot delete your own admin account",
            });
        }

        await User.findByIdAndDelete(req.params.id);
        res.status(200).json({
            message: "User Deleted Successfully",
        });
    } catch (error) {
        console.error("Error in deleteUser:", error);
        res.status(500).json({
            message: "Server Error",
        });
    }
};

// @desc    Update user profile
// @route   PUT /api/users/profile
// @access  Private
const updateUserProfile = async (req, res) => {
    try {
        const user = await User.findById(req.user._id);

        if (!user) {
            return res.status(404).json({
                message: "User Not Found",
            });
        }

        if (req.body.name !== undefined) {
            const trimmedName = String(req.body.name).trim();
            if (!trimmedName) {
                return res.status(400).json({ message: "Name cannot be empty" });
            }
            user.name = trimmedName;
        }

        if (req.body.email !== undefined) {
            const normalizedEmail = String(req.body.email).trim().toLowerCase();
            if (!normalizedEmail) {
                return res.status(400).json({ message: "Email cannot be empty" });
            }
            if (normalizedEmail !== user.email) {
                const emailTaken = await User.findOne({ email: normalizedEmail, _id: { $ne: user._id } });
                if (emailTaken) {
                    return res.status(400).json({ message: "Email is already in use" });
                }
            }
            user.email = normalizedEmail;
        }

        if (req.body.password) {
            if (req.body.password.length < 6) {
                return res.status(400).json({ message: "Password must be at least 6 characters" });
            }
            user.password = await bcrypt.hash(req.body.password, 10);
        }

        const updatedUser = await user.save();
        const token = generateToken(updatedUser._id);

        res.status(200).json({
            message: "Profile Updated Successfully",
            token,
            user: {
                id: updatedUser._id,
                name: updatedUser.name,
                email: updatedUser.email,
                role: updatedUser.role,
                isAdmin: updatedUser.isAdmin,
            },
        });
    } catch (error) {
        if (error.code === 11000) {
            return res.status(400).json({
                message: "Email is already in use",
            });
        }
        console.error("Error in updateUserProfile:", error);
        res.status(500).json({
            message: "Server Error",
        });
    }
};

module.exports = {
    getAllUsers,
    deleteUser,
    updateUserProfile,
};
