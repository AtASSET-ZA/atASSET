'use client';

import { createContext, useContext } from 'react';

export type ListType = 'parts' | 'stock';
// Cross-list results can contain both part numbers and stock codes.
export const ListTypeContext = createContext<ListType | 'mixed'>('parts');
export const useStockList = () => useContext(ListTypeContext) === 'stock';

export function entryLabel(isStock: boolean, count: number | undefined) {
  return isStock ? (count === 1 ? 'item' : 'items') : (count === 1 ? 'part' : 'parts');
}

// Translate validation copy only, leaving any quoted identifier intact.
export function listError(message: string, isStock: boolean) {
  if (!isStock) return message;
  return message.replace(/^(.*?)([Pp]art number)(s?)(?=\b)/, (_, prefix, label, suffix) =>
    prefix + (label.startsWith('P') ? 'Stock code' : 'stock code') + suffix)
    .replace('Choose a part to edit.', 'Choose an item to edit.')
    .replace('This part is no longer in your list.', 'This item is no longer in your list.')
    .replace('reopen the part before saving.', 'reopen the item before saving.');
}
