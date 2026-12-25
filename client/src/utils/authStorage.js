export const getStoredUserInfo = () => {
    try {
        const raw = localStorage.getItem("userInfo");
        return raw ? JSON.parse(raw) : null;
    } catch {
        localStorage.removeItem("userInfo");
        return null;
    }
};

export const getStoredCartItems = () => {
    try {
        const raw = localStorage.getItem("cartItems");
        const parsed = raw ? JSON.parse(raw) : [];
        return Array.isArray(parsed) ? parsed : [];
    } catch {
        localStorage.removeItem("cartItems");
        return [];
    }
};
