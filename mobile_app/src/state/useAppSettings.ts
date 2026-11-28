import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useState } from 'react';
import {
  DEFAULT_APP_SETTINGS,
  type AppSettings,
  type EmergencyContact,
} from '../types/app';

const STORAGE_KEY = '@chromatap/settings/v1';

export function useAppSettings() {
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_APP_SETTINGS);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(STORAGE_KEY)
      .then((raw) => {
        if (!active || !raw) {
          return;
        }
        const parsed = JSON.parse(raw) as Partial<AppSettings>;
        setSettings((prev) => ({
          ...prev,
          ...parsed,
          keywords: Array.isArray(parsed.keywords)
            ? parsed.keywords
            : prev.keywords,
          contacts: Array.isArray(parsed.contacts)
            ? parsed.contacts
            : prev.contacts,
        }));
      })
      .catch(() => {
        // Ignore corrupt or unavailable storage; defaults remain active.
      })
      .finally(() => {
        if (active) {
          setHydrated(true);
        }
      });

    return () => {
      active = false;
    };
  }, []);

  const persist = useCallback((next: AppSettings) => {
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next)).catch(() => {
      // Storage failure should never disrupt the game UI.
    });
  }, []);

  const updateSettings = useCallback(
    (patch: Partial<AppSettings>) => {
      setSettings((prev) => {
        const next: AppSettings = { ...prev, ...patch };
        persist(next);
        return next;
      });
    },
    [persist]
  );

  const addKeyword = useCallback(
    (rawWord: string) => {
      const normalized = rawWord.trim();
      if (!normalized) {
        return false;
      }
      setSettings((prev) => {
        const exists = prev.keywords.some(
          (item) => item.toLowerCase() === normalized.toLowerCase()
        );
        if (exists) {
          return prev;
        }
        const next: AppSettings = {
          ...prev,
          keywords: [...prev.keywords, normalized],
        };
        persist(next);
        return next;
      });
      return true;
    },
    [persist]
  );

  const removeKeyword = useCallback(
    (word: string) => {
      setSettings((prev) => {
        const next: AppSettings = {
          ...prev,
          keywords: prev.keywords.filter((item) => item !== word),
        };
        persist(next);
        return next;
      });
    },
    [persist]
  );

  const addContact = useCallback(
    (contact: Omit<EmergencyContact, 'id'>) => {
      const name = contact.name.trim();
      const phone = contact.phone.trim();
      if (!name || !phone) {
        return false;
      }
      const newContact: EmergencyContact = {
        id: `c-${Date.now()}`,
        name,
        phone,
        telegramChatId: contact.telegramChatId?.trim() || undefined,
      };
      setSettings((prev) => {
        const next: AppSettings = {
          ...prev,
          contacts: [...prev.contacts, newContact],
        };
        persist(next);
        return next;
      });
      return true;
    },
    [persist]
  );

  const removeContact = useCallback(
    (id: string) => {
      setSettings((prev) => {
        const next: AppSettings = {
          ...prev,
          contacts: prev.contacts.filter((item) => item.id !== id),
        };
        persist(next);
        return next;
      });
    },
    [persist]
  );

  const updateBestScore = useCallback(
    (score: number) => {
      setSettings((prev) => {
        if (score <= prev.bestScore) {
          return prev;
        }
        const next: AppSettings = { ...prev, bestScore: score };
        persist(next);
        return next;
      });
    },
    [persist]
  );

  return {
    settings,
    hydrated,
    updateSettings,
    addKeyword,
    removeKeyword,
    addContact,
    removeContact,
    updateBestScore,
  };
}
