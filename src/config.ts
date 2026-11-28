/// <reference types="vite/client" />
// API base URL — dev modunda boş (relative), Android/Capacitor build'de
// VITE_API_BASE env var'ı ile ayarlanır (örn. https://api.example.com).
export const API_BASE = (import.meta.env.VITE_API_BASE as string) || '';
export function apiUrl(path: string): string {
  return `${API_BASE}${path}`;
}
