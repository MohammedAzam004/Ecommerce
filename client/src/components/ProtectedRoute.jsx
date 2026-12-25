import { Navigate, Outlet } from "react-router-dom";
import { useEffect } from "react";
import { toast } from "react-toastify";
import { getStoredUserInfo } from "../utils/authStorage";

const ProtectedRoute = () => {
    const userInfo = getStoredUserInfo();
    const isAuthenticated = Boolean(userInfo?.token);

    useEffect(() => {
        if (!isAuthenticated) {
            toast.warning("Please login to continue");
        }
    }, [isAuthenticated]);

    return isAuthenticated ? <Outlet /> : <Navigate to="/login" replace />;
};

export default ProtectedRoute;
