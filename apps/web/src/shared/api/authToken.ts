const KEY = 'kpi_token';
let _token: string | null = localStorage.getItem(KEY);

export function getToken(): string | null {
  return _token;
}
export function setToken(t: string): void {
  _token = t;
  localStorage.setItem(KEY, t);
}
export function clearToken(): void {
  _token = null;
  localStorage.removeItem(KEY);
}
