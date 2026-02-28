import { useMemo } from 'react';
import MiniSearch from 'minisearch';
import { commandRegistry } from './registry';
import type { CommandItem } from './types';
import type { UserRole } from '@/types/api';
import { useSettingsStore } from '@/stores/settings.store';
import { useAuthStore } from '@/stores/auth.store';
import { getUserRoles, hasAnyRole } from '@/utils/roles';

interface IndexedItem extends CommandItem {
  keywordsJoined: string;
}

/**
 * Builds a MiniSearch index from the command registry,
 * filtered by the current user's roles and enabled feature flags.
 */
export function useCommandIndex() {
  const { settings } = useSettingsStore();
  const { user } = useAuthStore();

  const { search, allItems } = useMemo(() => {
    const userRoles = user ? getUserRoles(user) : [];
    const isSuperAdmin = userRoles.includes('SUPER_ADMIN');

    // Feature flag resolution — matches logic in AppLayout.tsx
    const featureEnabled = (flag: string | undefined): boolean => {
      if (!flag) return true;
      if (!settings) return true; // show all when settings haven't loaded
      const value = (settings as unknown as Record<string, unknown>)[flag];
      // Flags that default to false — only show when explicitly enabled
      const defaultsOff = ['enablePayments', 'enableSms', 'enablePeople', 'enableSocial', 'enableChat', 'enableMeet'];
      if (defaultsOff.includes(flag)) return value === true;
      return value !== false;
    };

    // Filter registry by role + feature flags
    const filtered = commandRegistry.filter((item) => {
      if (!featureEnabled(item.featureFlag)) return false;
      if (item.requiredRoles && item.requiredRoles.length > 0) {
        // SUPER_ADMIN can see everything
        if (isSuperAdmin) return true;
        if (!hasAnyRole(user, item.requiredRoles as UserRole[])) return false;
      }
      return true;
    });

    // Build index
    const indexed: IndexedItem[] = filtered.map((item) => ({
      ...item,
      keywordsJoined: item.keywords.join(' '),
    }));

    const idx = new MiniSearch<IndexedItem>({
      fields: ['title', 'keywordsJoined', 'group'],
      storeFields: ['id'],
      idField: 'id',
      searchOptions: {
        boost: { title: 10, keywordsJoined: 3, group: 1 },
        prefix: true,
        fuzzy: 0.2,
      },
    });

    idx.addAll(indexed);

    // Create lookup map for fast retrieval
    const itemMap = new Map(filtered.map((item) => [item.id, item]));

    const searchFn = (query: string): CommandItem[] => {
      if (!query || query.length < 1) return [];
      const results = idx.search(query);
      return results
        .map((r) => itemMap.get(r.id as string))
        .filter((item): item is CommandItem => !!item);
    };

    return { search: searchFn, allItems: filtered };
  }, [settings, user]);

  return { search, allItems };
}
