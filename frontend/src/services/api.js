import axios from "axios";

let authToken = null;
let expiryTimer;
export function setAuthToken(token, expiresIn) {
  authToken = token;
  window.clearTimeout(expiryTimer);
  if (token && expiresIn > 0) expiryTimer = window.setTimeout(() => {
    authToken = null;
    window.dispatchEvent(new Event("auth-expired"));
  }, expiresIn * 1000);
}

const api = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || "/api",
  headers: {
    "Content-Type": "application/json",
  },
});

api.interceptors.request.use(config => {
  if (authToken) config.headers.Authorization = `Bearer ${authToken}`;
  return config;
});
api.interceptors.response.use(response => response, error => {
  if (authToken && error.response?.status === 401 && error.config?.headers?.Authorization === `Bearer ${authToken}`) {
    setAuthToken(null);
    window.dispatchEvent(new Event("auth-expired"));
  }
  return Promise.reject(error);
});

export default api;
