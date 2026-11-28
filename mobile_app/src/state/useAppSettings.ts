import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useState } from 'react';
import {
  DEFAULT_APP_SETTINGS,
  DEFAULT_BACKEND_URL,
  type AppSettings,
} from '../types/app';

const STORAGE_KEY = '@chromatap/settings/v2';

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
        const backendUrl =
          typeof parsed.backendUrl === 'string' &&
          parsed.backendUrl.trim() &&
          parsed.backendUrl.trim() !== 'https://aegis.example.com'
            ? parsed.backendUrl
            : DEFAULT_BACKEND_URL;

        setSettings((prev) => ({
          ...prev,
          ...parsed,
          backendUrl,
          keywords: Array.isArray(parsed.keywords)
            ? parsed.keywords
            : prev.keywords,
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
    updateBestScore,
  };
}
