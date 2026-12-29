export type RegisterKind = 'business' | 'client';

type Register = { isPrimary: boolean; registerKind?: RegisterKind | null };

export function kindOf(register: Register): RegisterKind {
  return register.registerKind ?? (register.isPrimary ? 'business' : 'client');
}

export function parseRegisterKind(value: unknown): RegisterKind | undefined {
  return value === 'business' || value === 'client' ? value : undefined;
}

export function groupRegisters<T extends Register>(registers: T[]) {
  const groups: Record<RegisterKind, T[]> = { business: [], client: [] };
  for (const register of registers) groups[kindOf(register)].push(register);
  return groups;
}

export function registerCountLabel(count: number) {
  return count === 1 ? '1 register' : `${count} registers`;
}
