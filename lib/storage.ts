// Recent inputs are kept only in this browser (localStorage).
export function loadRecent<T>(key: string): T[] {
  if (typeof window === "undefined") return [];
  try {
    return JSON.parse(localStorage.getItem(key) ?? "[]") as T[];
  } catch {
    return [];
  }
}

export function saveRecent<T>(key: string, item: T, max = 5): T[] {
  const same = (a: T) => JSON.stringify(a) === JSON.stringify(item);
  const list = [item, ...loadRecent<T>(key).filter((a) => !same(a))].slice(0, max);
  localStorage.setItem(key, JSON.stringify(list));
  return list;
}

export function clearRecent(key: string) {
  localStorage.removeItem(key);
}
