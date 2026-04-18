import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  ReactNode,
} from 'react';
import type { OutfitSummary, Event, Style } from '@/types';

export type GenerationRequest = {
  photoUrl: string;
  event: Event;
  style: Style;
};

export type GenerationResult = {
  requestId: string;
  outfits: OutfitSummary[];
  request: GenerationRequest;
  generatedAt: number;
};

type GenerationContextValue = {
  latest: GenerationResult | null;
  setLatest: (result: GenerationResult | null) => void;
  clear: () => void;
};

const GenerationContext = createContext<GenerationContextValue | undefined>(
  undefined,
);

export function GenerationProvider({ children }: { children: ReactNode }) {
  const [latest, setLatest] = useState<GenerationResult | null>(null);
  const clear = useCallback(() => setLatest(null), []);
  const value = useMemo(
    () => ({ latest, setLatest, clear }),
    [latest, clear],
  );
  return (
    <GenerationContext.Provider value={value}>
      {children}
    </GenerationContext.Provider>
  );
}

export function useGeneration() {
  const ctx = useContext(GenerationContext);
  if (!ctx)
    throw new Error('useGeneration must be used inside GenerationProvider');
  return ctx;
}
