'use client';

import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import type { ComponentProps } from 'react';
import { disposedNavigation } from '../lib/workspace-navigation';

export function useDisposedNavigation() {
  return disposedNavigation(usePathname(), useSearchParams());
}

export default function AccountLink({ href, ...props }: ComponentProps<typeof Link>) {
  const workspace = useDisposedNavigation();
  const scoped = workspace && typeof href === 'string' && /^\/account(?:\/[\w-]+)*$/.test(href);
  return <Link {...props} href={scoped ? href + workspace.accountQuery : href} />;
}
