import { Navigate, Outlet } from "react-router-dom";
import { useEffect } from "react";
import { toast } from "react-toastify";
import { getStoredUserInfo } from "../utils/authStorage";

const AdminRoute = () => {
    const userInfo = getStoredUserInfo();
    const isAuthenticated = Boolean(userInfo?.token);
    const isAdmin = Boolean(userInfo?.user?.isAdmin);

    useEffect(() => {
        if (!isAuthenticated) {
            toast.warning("Please login to continue");
        } else if (!isAdmin) {
            toast.error("Unauthorized access");
        }
    }, [isAuthenticated, isAdmin]);

    return isAuthenticated && isAdmin ? (
        <Outlet />
    ) : isAuthenticated ? (
        <Navigate to="/" replace />
    ) : (
        <Navigate to="/login" replace />
    );
};

export default AdminRoute;
