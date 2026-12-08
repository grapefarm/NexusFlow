import axios from 'axios';
import i18n from '../i18n';

declare module 'axios' {
  export interface AxiosRequestConfig {
    meta?: {
      handled?: boolean;
    };
  }
}

export const api = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || '/api',
});

let unauthorizedHandler: (() => void) | null = null;
let apiErrorHandler: ((err: unknown) => void) | null = null;
let unauthorizedDispatched = false;

export const registerUnauthorizedHandler = (handler: (() => void) | null) => {
  unauthorizedHandler = handler;
};

export const registerApiErrorHandler = (handler: ((err: unknown) => void) | null) => {
  apiErrorHandler = handler;
};

export const resetUnauthorizedFlag = () => {
  unauthorizedDispatched = false;
};

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('nexusflow_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  config.headers['Accept-Language'] = i18n.language || 'en';
  return config;
});

api.interceptors.response.use(
  (res) => {
    unauthorizedDispatched = false;
    return res;
  },
  (err) => {
    const reqUrl = String(err.config?.url ?? '');
    const isLoginEndpoint = reqUrl.includes('/auth/login');
    const isHandled = Boolean(err.config?.meta?.handled);

    if (err.response?.status === 401) {
      if (!isLoginEndpoint && window.location.pathname !== '/login') {
        localStorage.removeItem('nexusflow_token');
        if (!unauthorizedDispatched) {
          unauthorizedDispatched = true;
          if (unauthorizedHandler) {
            unauthorizedHandler();
          } else {
            window.location.href = '/login';
          }
        }
      }
      return Promise.reject(err);
    }

    if (!isLoginEndpoint && !isHandled) {
      apiErrorHandler?.(err);
    }

    return Promise.reject(err);
  }
);
