import { computed, type ComputedRef } from 'vue'
import { useColorScheme } from './useColorScheme'

export interface ChartTheme {
  muted: string
  text: string
  surface: string
  border: string
  grid: string
  fontFamily: string
}

function readCssVar(name: string, fallback: string): string {
  if (typeof window === 'undefined') return fallback
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim()
  return value || fallback
}

function readChartTheme(): ChartTheme {
  return {
    muted: readCssVar('--color-text-secondary', '#8b949e'),
    text: readCssVar('--color-text-primary', '#e6edf3'),
    surface: readCssVar('--color-bg-secondary', '#161b22'),
    border: readCssVar('--color-border', '#30363d'),
    grid: readCssVar('--color-chart-grid', 'rgba(48, 54, 61, 0.5)'),
    fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"
  }
}

/** Chart.js chrome colors that follow the active light/dark scheme. */
export function useChartTheme(): ComputedRef<ChartTheme> {
  const { revision } = useColorScheme()
  return computed(() => {
    void revision.value
    return readChartTheme()
  })
}

export function chartTooltipTheme(theme: ChartTheme) {
  return {
    backgroundColor: theme.surface,
    borderColor: theme.border,
    borderWidth: 1,
    titleColor: theme.text,
    bodyColor: theme.muted,
    padding: 12,
    cornerRadius: 8
  }
}
