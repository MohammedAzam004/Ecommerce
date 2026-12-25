/* eslint-disable react-refresh/only-export-components */
import {
    createContext,
    useEffect,
    useState,
} from "react";
import { getStoredCartItems } from "../utils/authStorage";

export const CartContext =
    createContext();

const CartProvider = ({ children }) => {
    const [cartItems, setCartItems] =
        useState(() => getStoredCartItems());

    useEffect(() => {
        localStorage.setItem(
            "cartItems",
            JSON.stringify(cartItems)
        );
    }, [cartItems]);

    return (
        <CartContext.Provider
            value={{
                cartItems,
                setCartItems,
            }}
        >
            {children}
        </CartContext.Provider>
    );
};

export default CartProvider;