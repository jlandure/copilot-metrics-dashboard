import { computed, ref, type ComputedRef, type Ref } from 'vue'

export type ColorSchemePreference = 'light' | 'dark' | 'light dark'
export type ResolvedColorScheme = 'light' | 'dark'

const STORAGE_KEY = 'color-scheme'
const META_SELECTOR = 'meta[name="color-scheme"]'

const preference = ref<ColorSchemePreference>('light dark')
const resolvedScheme = ref<ResolvedColorScheme>('light')
const revision = ref(0)

let initialized = false

function getMeta(): HTMLMetaElement | null {
  return document.querySelector(META_SELECTOR)
}

function readStoredPreference(): ColorSchemePreference {
  try {
    const stored = localStorage.getItem(STORAGE_KEY)
    if (stored === 'light' || stored === 'dark') return stored
  } catch {
    // Site data may be blocked; fall back to the system preference.
  }
  return 'light dark'
}

function getSystemScheme(): ResolvedColorScheme {
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

function resolveScheme(pref: ColorSchemePreference): ResolvedColorScheme {
  if (pref === 'light' || pref === 'dark') return pref
  return getSystemScheme()
}

function applyPreference(pref: ColorSchemePreference): void {
  const meta = getMeta()
  if (meta) meta.content = pref

  const resolved = resolveScheme(pref)
  document.documentElement.classList.toggle('dark-mode', resolved === 'dark')

  preference.value = pref
  resolvedScheme.value = resolved
  revision.value += 1
}

function persistPreference(pref: ColorSchemePreference): void {
  try {
    if (pref === 'light dark') {
      localStorage.removeItem(STORAGE_KEY)
    } else {
      localStorage.setItem(STORAGE_KEY, pref)
    }
  } catch {
    // Keep the in-memory override even if it cannot be persisted.
  }
}

function syncFromEnvironment(): void {
  applyPreference(readStoredPreference())
}

/**
 * Apply the stored color-scheme override (if any) and keep PrimeVue,
 * charts, and native UI in sync with system changes and other tabs.
 */
export function initColorScheme(): void {
  if (initialized || typeof window === 'undefined') return
  initialized = true

  syncFromEnvironment()

  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if (preference.value === 'light dark') {
      applyPreference('light dark')
    }
  })

  window.addEventListener('storage', (event: StorageEvent) => {
    if (event.key === STORAGE_KEY || event.key === null) {
      syncFromEnvironment()
    }
  })
}

/**
 * Two-state header toggle: switch to the opposite of the currently rendered
 * scheme. If that target matches the system preference, clear the override
 * so the page follows the OS again.
 */
export function toggleColorScheme(): void {
  const target: ResolvedColorScheme = resolvedScheme.value === 'dark' ? 'light' : 'dark'
  const next: ColorSchemePreference = target === getSystemScheme() ? 'light dark' : target
  persistPreference(next)
  applyPreference(next)
}

export function useColorScheme(): {
  preference: Ref<ColorSchemePreference>
  resolvedScheme: Ref<ResolvedColorScheme>
  revision: Ref<number>
  isDark: ComputedRef<boolean>
  toggleColorScheme: () => void
} {
  if (!initialized && typeof window !== 'undefined') {
    initColorScheme()
  }

  return {
    preference,
    resolvedScheme,
    revision,
    isDark: computed(() => resolvedScheme.value === 'dark'),
    toggleColorScheme
  }
}
