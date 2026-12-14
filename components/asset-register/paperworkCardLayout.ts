'use client';

import {createContext} from 'react';

// Choice dialogs are portalled outside the paperwork panel.
export const PaperworkCardContext = createContext(false);

// Register paperwork overviews place their live guidance in the asset modal header.
export const PaperworkHeaderContext = createContext<HTMLDivElement | null>(null);
