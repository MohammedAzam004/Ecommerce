import axios from "axios";
import { API_BASE_URL } from "../utils/config";

const API_URL = `${API_BASE_URL}/api/products`;

export const getProducts = async (
    keyword = "",
    category = "",
    min = "",
    max = "",
    pageNumber = "",
    random = "",
    limit = "",
    sort = ""
) => {
    const params = new URLSearchParams();
    if (keyword) params.set("keyword", keyword);
    if (category) params.set("category", category);
    if (min !== "" && min !== null && min !== undefined) params.set("minPrice", min);
    if (max !== "" && max !== null && max !== undefined) params.set("maxPrice", max);
    if (pageNumber) params.set("pageNumber", pageNumber);
    if (random) params.set("random", random);
    if (limit) params.set("limit", limit);
    if (sort && sort !== "default") params.set("sort", sort);

    const response = await axios.get(`${API_URL}?${params.toString()}`);

    return response.data;
};

export const getProductById = async (id) => {
    const response = await axios.get(
        `${API_BASE_URL}/api/products/${id}`
    );

    return response.data;
};