import axios from 'axios';

const TOKEN_KEY = 'gmbk_token';

const rawApiBaseUrl = (
  import.meta.env.VITE_API_BASE_URL ||
  import.meta.env.VITE_API_URL ||
  '/api'
).trim();

const normalizedBaseUrl = rawApiBaseUrl.replace(/\/+$/, '');
const baseURL =
  normalizedBaseUrl.startsWith('http') && !normalizedBaseUrl.endsWith('/api')
    ? `${normalizedBaseUrl}/api`
    : normalizedBaseUrl;

const apiClient = axios.create({
  baseURL,
  timeout: 15000,
  headers: {
    'Content-Type': 'application/json',
  },
});

apiClient.interceptors.request.use((config) => {
  const token = localStorage.getItem(TOKEN_KEY);
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401 && !error.config?.url?.includes('/auth/login')) {
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem('gmbk_user');
      window.dispatchEvent(new Event('gmbk:unauthorized'));
    }
    return Promise.reject(error);
  }
);

export { TOKEN_KEY };
export default apiClient;
