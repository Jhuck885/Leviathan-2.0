'use client';

import { createContext, useContext } from 'react';
import type { SafetyLegendOverrides } from '@/lib/om-safety-legend';
import { followsLegendHintText } from '@/lib/om-safety';

/** The open manual's legend overrides, so alert editors show the text that prints. */
export const SafetyLegendContext = createContext<SafetyLegendOverrides | undefined>(undefined);

export function useSafetyLegend(): SafetyLegendOverrides | undefined {
  return useContext(SafetyLegendContext);
}

/** Saves the manual's legend overrides (undefined clears them); unset outside the builder. */
export const SetSafetyLegendContext = createContext<((next: SafetyLegendOverrides | undefined) => void) | undefined>(undefined);

export function useSetSafetyLegend(): ((next: SafetyLegendOverrides | undefined) => void) | undefined {
  return useContext(SetSafetyLegendContext);
}

/** Shown under an alert whose text comes from the legend; `labelOnly` when only the label does. */
export function FollowsLegendHint({ labelOnly = false }: { labelOnly?: boolean }) {
  return (
    <div className="px-2 pb-1 text-[10px] text-gray-500 italic">
      {followsLegendHintText(labelOnly)}
    </div>
  );
}
