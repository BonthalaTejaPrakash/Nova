import axios from "axios";

const api = axios.create({
  baseURL: `${process.env.REACT_APP_BACKEND_URL}/api`,
  withCredentials: true,
});

const NO_RETRY = ["/auth/login", "/auth/register", "/auth/refresh", "/auth/session", "/auth/logout"];

api.interceptors.response.use(
  (r) => r,
  async (error) => {
    const original = error.config;
    const skip = NO_RETRY.some((p) => original?.url?.includes(p));
    if (error.response?.status === 401 && original && !original._retry && !skip) {
      original._retry = true;
      try {
        await api.post("/auth/refresh");
        return api(original);
      } catch (e) {
        // refresh failed, fall through
      }
    }
    return Promise.reject(error);
  }
);

export default api;
