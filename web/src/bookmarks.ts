export interface Bookmark { id: string; session: string; title: string; text: string; time: number }

const key = 'bookmarks';

export function bookmarks(): Bookmark[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(key) ?? '[]');
    return Array.isArray(saved) ? saved : [];
  } catch {
    return [];
  }
}

export function dropBookmarks(sessions: string[]): void {
  localStorage.setItem(key, JSON.stringify(bookmarks().filter((b) => !sessions.includes(b.session))));
}

export const isBookmarked = (id: string): boolean => bookmarks().some((b) => b.id === id);

export function toggleBookmark(bookmark: Bookmark): boolean {
  const others = bookmarks().filter((b) => b.id !== bookmark.id);
  const add = !isBookmarked(bookmark.id);
  localStorage.setItem(key, JSON.stringify(add ? [bookmark, ...others].slice(0, 200) : others));
  return add;
}
