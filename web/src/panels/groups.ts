export interface SessionGroup { name: string; ids: string[] }

const storageKey = 'session-groups';

const isGroup = (value: unknown): value is SessionGroup => {
  const { name, ids } = (value ?? {}) as Partial<SessionGroup>;
  return typeof name === 'string' && !!name && Array.isArray(ids) && ids.every((id) => typeof id === 'string');
};

export function readGroups(): SessionGroup[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(storageKey) ?? '[]');
    return Array.isArray(saved) ? saved.filter(isGroup) : [];
  } catch {
    return [];
  }
}

export function saveGroups(groups: SessionGroup[]): void {
  localStorage.setItem(storageKey, JSON.stringify(groups));
}

export const isNear = (group: SessionGroup, near: string[]): boolean => group.ids.some((id) => near.includes(id));

export function move(groups: SessionGroup[], ids: string[], name: string, near: string[]): SessionGroup[] {
  const rest = groups.map((group) => ({ ...group, ids: group.ids.filter((id) => !ids.includes(id)) })).filter((group) => group.ids.length);
  if (!name) return rest;
  const same = rest.find((group) => group.name.toLowerCase() === name.toLowerCase() && isNear(group, near));
  if (!same) return [...rest, { name, ids }];
  same.ids.push(...ids);
  return rest;
}
