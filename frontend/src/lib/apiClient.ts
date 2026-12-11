import axios from "axios";

export const API_BASE_URL: string = import.meta.env.VITE_API_BASE_URL;

export const publicApi = axios.create({
  baseURL: API_BASE_URL,
});

export const adminApi = axios.create({
  baseURL: API_BASE_URL,
});

adminApi.interceptors.request.use((config) => {
  const token = localStorage.getItem("admin_token");
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});
