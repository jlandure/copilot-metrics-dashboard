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

const COLOR_PROBE_SENTINEL = 'rgb(1, 2, 3)'

const LIGHT_FALLBACK: Omit<ChartTheme, 'fontFamily'> = {
  muted: '#656d76',
  text: '#1f2328',
  surface: '#f6f8fa',
  border: '#d0d7de',
  grid: 'rgba(208, 215, 222, 0.9)'
}

const DARK_FALLBACK: Omit<ChartTheme, 'fontFamily'> = {
  muted: '#8b949e',
  text: '#e6edf3',
  surface: '#161b22',
  border: '#30363d',
  grid: 'rgba(48, 54, 61, 0.5)'
}

/**
 * Chart.js paints on canvas, so it only accepts concrete colors such as
 * hex/rgb. `getPropertyValue()` often returns unresolved `light-dark(...)`
 * or `var(...)` strings; resolving through a probe yields a computed color.
 */
function resolveCssColor(cssValue: string, fallback: string): string {
  if (typeof document === 'undefined') return fallback

  const probe = document.createElement('span')
  probe.setAttribute('aria-hidden', 'true')
  probe.style.position = 'absolute'
  probe.style.pointerEvents = 'none'
  probe.style.visibility = 'hidden'
  probe.style.color = COLOR_PROBE_SENTINEL
  probe.style.color = cssValue
  document.documentElement.appendChild(probe)

  const resolved = getComputedStyle(probe).color.trim()
  probe.remove()

  if (!resolved || resolved === COLOR_PROBE_SENTINEL) {
    return fallback
  }
  return resolved
}

function readCssColor(name: string, fallback: string): string {
  if (typeof window === 'undefined') return fallback
  return resolveCssColor(`var(${name})`, fallback)
}

function schemeFallbacks(): Omit<ChartTheme, 'fontFamily'> {
  if (typeof document === 'undefined') return DARK_FALLBACK
  return document.documentElement.classList.contains('dark-mode')
    ? DARK_FALLBACK
    : LIGHT_FALLBACK
}

function readChartTheme(): ChartTheme {
  const fallback = schemeFallbacks()
  return {
    muted: readCssColor('--color-text-secondary', fallback.muted),
    text: readCssColor('--color-text-primary', fallback.text),
    surface: readCssColor('--color-bg-secondary', fallback.surface),
    border: readCssColor('--color-border', fallback.border),
    grid: readCssColor('--color-chart-grid', fallback.grid),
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
    bodyColor: theme.text,
    footerColor: theme.text,
    multiKeyBackground: theme.surface,
    labelTextColor: () => theme.text,
    padding: 12,
    cornerRadius: 8
  }
}
