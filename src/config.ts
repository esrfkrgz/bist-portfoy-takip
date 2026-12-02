/// <reference types="vite/client" />

const API_BASE_STORAGE_KEY = 'bist_api_base';
const ENV_API_BASE = ((import.meta.env.VITE_API_BASE as string) || '').replace(/\/+$/, '');

export function getStoredApiBase(): string {
  try {
    return (localStorage.getItem(API_BASE_STORAGE_KEY) || '').trim().replace(/\/+$/, '');
  } catch {
    return '';
  }
}

export function setStoredApiBase(url: string): void {
  const cleaned = url.trim().replace(/\/+$/, '');
  try {
    if (cleaned) {
      localStorage.setItem(API_BASE_STORAGE_KEY, cleaned);
    } else {
      localStorage.removeItem(API_BASE_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export function getEffectiveApiBase(): string {
  return getStoredApiBase() || ENV_API_BASE;
}

export const API_BASE = ENV_API_BASE;

export function apiUrl(path: string): string {
  const base = getEffectiveApiBase();
  return `${base}${path}`;
}
