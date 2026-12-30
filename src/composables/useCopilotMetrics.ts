import { ref, computed } from 'vue'
import type {
  CopilotMetric,
  UserSummary,
  DailyMetrics,
  FeatureMetrics,
  IdeMetrics,
  LanguageMetrics,
  GlobalStats,
  AdoptionPhaseMetrics,
  CustomizationCatalog,
  CustomizationDetail,
  CustomizationEntry,
  CustomizationKind,
  CustomizationUserUsage
} from '@/types/copilot'

const STORAGE_KEY = 'copilot-metrics-data'
const AI_CREDIT_USD = 0.01

function loadFromStorage(): CopilotMetric[] {
  try {
    const stored = sessionStorage.getItem(STORAGE_KEY)
    if (stored) {
      return JSON.parse(stored) as CopilotMetric[]
    }
  } catch (e) {
    console.warn('Failed to load from sessionStorage:', e)
  }
  return []
}

function saveToStorage(data: CopilotMetric[]): void {
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(data))
  } catch (e) {
    console.warn('Failed to save to sessionStorage:', e)
  }
}

/** Prefer top-level LOC fields; fall back to summing nested IDE totals. */
function locFromMetric(metric: CopilotMetric): { added: number; suggested: number } {
  if (
    typeof metric.loc_added_sum === 'number' ||
    typeof metric.loc_suggested_to_add_sum === 'number'
  ) {
    return {
      added: metric.loc_added_sum ?? 0,
      suggested: metric.loc_suggested_to_add_sum ?? 0
    }
  }

  let added = 0
  let suggested = 0
  for (const ide of metric.totals_by_ide ?? []) {
    added += ide.loc_added_sum
    suggested += ide.loc_suggested_to_add_sum
  }
  return { added, suggested }
}

const storedMetrics = loadFromStorage()
const metrics = ref<CopilotMetric[]>(storedMetrics)
const loading = ref(false)
const error = ref<string | null>(null)
const isDataLoaded = ref(storedMetrics.length > 0)

export function useCopilotMetrics() {
  // Load metrics from a URL
  const loadMetrics = async (filePath = '/data/metrics.ndjson') => {
    loading.value = true
    error.value = null

    try {
      const response = await fetch(filePath)
      if (!response.ok) {
        throw new Error(`Failed to fetch metrics: ${response.statusText}`)
      }

      const text = await response.text()
      parseMetricsFromText(text)
    } catch (e) {
      error.value = e instanceof Error ? e.message : 'Unknown error'
      console.error('Error loading metrics:', e)
    } finally {
      loading.value = false
    }
  }

  // Load metrics from raw text (for file upload)
  const loadMetricsFromText = (text: string) => {
    loading.value = true
    error.value = null

    try {
      parseMetricsFromText(text)
    } catch (e) {
      error.value = e instanceof Error ? e.message : 'Error parsing data'
      console.error('Error parsing metrics:', e)
    } finally {
      loading.value = false
    }
  }

  // Parse NDJSON text into metrics
  const parseMetricsFromText = (text: string) => {
    const lines = text.trim().split('\n').filter((line) => line.trim())

    if (lines.length === 0) {
      throw new Error('The file is empty')
    }

    const parsedMetrics = lines.map((line, index) => {
      try {
        return JSON.parse(line) as CopilotMetric
      } catch {
        throw new Error(`Parsing error at line ${index + 1}`)
      }
    })

    metrics.value = parsedMetrics
    isDataLoaded.value = true
    saveToStorage(parsedMetrics)
  }

  // Clear all data
  const clearMetrics = () => {
    metrics.value = []
    isDataLoaded.value = false
    error.value = null
  }

  // Aggregate metrics by user
  const usersSummary = computed<UserSummary[]>(() => {
    const userMap = new Map<
      string,
      UserSummary & { _phaseDay: string }
    >()

    for (const metric of metrics.value) {
      const loc = locFromMetric(metric)
      const credits = metric.ai_credits_used ?? 0
      const existing = userMap.get(metric.user_login)

      if (existing) {
        existing.total_interactions += metric.user_initiated_interaction_count
        existing.total_code_generated += metric.code_generation_activity_count
        existing.total_code_accepted += metric.code_acceptance_activity_count
        existing.active_days += 1
        existing.loc_added += loc.added
        existing.loc_suggested += loc.suggested
        existing.ai_credits += credits

        if (metric.day > existing.last_active_day) {
          existing.last_active_day = metric.day
        }

        // Keep the most recent known adoption phase
        if (
          metric.ai_adoption_phase &&
          metric.day >= existing._phaseDay
        ) {
          existing.adoption_phase = metric.ai_adoption_phase.phase
          existing.adoption_phase_number = metric.ai_adoption_phase.phase_number
          existing._phaseDay = metric.day
        }
      } else {
        const firstIde = metric.totals_by_ide[0]
        const primaryIde = firstIde ? firstIde.ide : 'unknown'
        const phase = metric.ai_adoption_phase

        userMap.set(metric.user_login, {
          user_login: metric.user_login,
          user_id: metric.user_id,
          total_interactions: metric.user_initiated_interaction_count,
          total_code_generated: metric.code_generation_activity_count,
          total_code_accepted: metric.code_acceptance_activity_count,
          acceptance_rate: 0,
          active_days: 1,
          last_active_day: metric.day,
          primary_ide: primaryIde,
          loc_added: loc.added,
          loc_suggested: loc.suggested,
          ai_credits: credits,
          adoption_phase: phase?.phase ?? null,
          adoption_phase_number: phase?.phase_number ?? null,
          _phaseDay: phase ? metric.day : ''
        })
      }
    }

    const users = Array.from(userMap.values()).map(({ _phaseDay: _, ...user }) => {
      user.acceptance_rate =
        user.total_code_generated > 0
          ? Math.round((user.total_code_accepted / user.total_code_generated) * 100)
          : 0
      return user
    })

    return users.sort((a, b) => b.total_interactions - a.total_interactions)
  })

  // Aggregate metrics by day
  const dailyMetrics = computed<DailyMetrics[]>(() => {
    const dayMap = new Map<
      string,
      {
        users: Set<string>
        interactions: number
        generated: number
        accepted: number
        aiCredits: number
        locAdded: number
        locSuggested: number
      }
    >()

    for (const metric of metrics.value) {
      const loc = locFromMetric(metric)
      const existing = dayMap.get(metric.day)

      if (existing) {
        existing.users.add(metric.user_login)
        existing.interactions += metric.user_initiated_interaction_count
        existing.generated += metric.code_generation_activity_count
        existing.accepted += metric.code_acceptance_activity_count
        existing.aiCredits += metric.ai_credits_used ?? 0
        existing.locAdded += loc.added
        existing.locSuggested += loc.suggested
      } else {
        dayMap.set(metric.day, {
          users: new Set([metric.user_login]),
          interactions: metric.user_initiated_interaction_count,
          generated: metric.code_generation_activity_count,
          accepted: metric.code_acceptance_activity_count,
          aiCredits: metric.ai_credits_used ?? 0,
          locAdded: loc.added,
          locSuggested: loc.suggested
        })
      }
    }

    return Array.from(dayMap.entries())
      .map(([day, data]) => ({
        day,
        active_users: data.users.size,
        total_interactions: data.interactions,
        total_code_generated: data.generated,
        total_code_accepted: data.accepted,
        acceptance_rate:
          data.generated > 0 ? Math.round((data.accepted / data.generated) * 100) : 0,
        ai_credits: data.aiCredits,
        loc_added: data.locAdded,
        loc_suggested: data.locSuggested
      }))
      .sort((a, b) => a.day.localeCompare(b.day))
  })

  // Aggregate by AI adoption phase (latest phase per user for user count)
  const adoptionMetrics = computed<AdoptionPhaseMetrics[]>(() => {
    const latestPhase = new Map<
      string,
      { phase: string; phase_number: number; day: string }
    >()
    const creditsByPhase = new Map<
      string,
      {
        phase_number: number
        ai_credits: number
        loc_added: number
        loc_suggested: number
        interactions: number
      }
    >()

    for (const metric of metrics.value) {
      const phase = metric.ai_adoption_phase
      const label = phase?.phase ?? 'Unknown'
      const phaseNumber = phase?.phase_number ?? -1
      const loc = locFromMetric(metric)

      const prev = latestPhase.get(metric.user_login)
      if (!prev || metric.day >= prev.day) {
        latestPhase.set(metric.user_login, {
          phase: label,
          phase_number: phaseNumber,
          day: metric.day
        })
      }

      const bucket = creditsByPhase.get(label) ?? {
        phase_number: phaseNumber,
        ai_credits: 0,
        loc_added: 0,
        loc_suggested: 0,
        interactions: 0
      }
      bucket.ai_credits += metric.ai_credits_used ?? 0
      bucket.loc_added += loc.added
      bucket.loc_suggested += loc.suggested
      bucket.interactions += metric.user_initiated_interaction_count
      creditsByPhase.set(label, bucket)
    }

    const usersByPhase = new Map<string, number>()
    for (const { phase } of latestPhase.values()) {
      usersByPhase.set(phase, (usersByPhase.get(phase) ?? 0) + 1)
    }

    return Array.from(creditsByPhase.entries())
      .map(([phase, data]) => ({
        phase,
        phase_number: data.phase_number,
        users: usersByPhase.get(phase) ?? 0,
        ai_credits: data.ai_credits,
        loc_added: data.loc_added,
        loc_suggested: data.loc_suggested,
        interactions: data.interactions
      }))
      .sort((a, b) => a.phase_number - b.phase_number)
  })

  // Aggregate metrics by feature
  const featureMetrics = computed<FeatureMetrics[]>(() => {
    const featureMap = new Map<
      string,
      { interactions: number; generated: number; accepted: number }
    >()

    for (const metric of metrics.value) {
      for (const feature of metric.totals_by_feature) {
        const existing = featureMap.get(feature.feature)

        if (existing) {
          existing.interactions += feature.user_initiated_interaction_count
          existing.generated += feature.code_generation_activity_count
          existing.accepted += feature.code_acceptance_activity_count
        } else {
          featureMap.set(feature.feature, {
            interactions: feature.user_initiated_interaction_count,
            generated: feature.code_generation_activity_count,
            accepted: feature.code_acceptance_activity_count
          })
        }
      }
    }

    return Array.from(featureMap.entries())
      .map(([feature, data]) => ({
        feature: formatFeatureName(feature),
        interactions: data.interactions,
        code_generated: data.generated,
        code_accepted: data.accepted,
        acceptance_rate:
          data.generated > 0 ? Math.round((data.accepted / data.generated) * 100) : 0
      }))
      .sort((a, b) => b.code_generated - a.code_generated)
  })

  // Aggregate metrics by IDE
  const ideMetrics = computed<IdeMetrics[]>(() => {
    const ideMap = new Map<
      string,
      { users: Set<string>; interactions: number; generated: number; accepted: number }
    >()

    for (const metric of metrics.value) {
      for (const ide of metric.totals_by_ide) {
        const existing = ideMap.get(ide.ide)

        if (existing) {
          existing.users.add(metric.user_login)
          existing.interactions += ide.user_initiated_interaction_count
          existing.generated += ide.code_generation_activity_count
          existing.accepted += ide.code_acceptance_activity_count
        } else {
          ideMap.set(ide.ide, {
            users: new Set([metric.user_login]),
            interactions: ide.user_initiated_interaction_count,
            generated: ide.code_generation_activity_count,
            accepted: ide.code_acceptance_activity_count
          })
        }
      }
    }

    return Array.from(ideMap.entries())
      .map(([ide, data]) => ({
        ide: formatIdeName(ide),
        users: data.users.size,
        interactions: data.interactions,
        code_generated: data.generated,
        code_accepted: data.accepted
      }))
      .sort((a, b) => b.users - a.users)
  })

  // Aggregate metrics by language
  const languageMetrics = computed<LanguageMetrics[]>(() => {
    const langMap = new Map<string, { generated: number; accepted: number }>()

    for (const metric of metrics.value) {
      for (const lang of metric.totals_by_language_feature) {
        const existing = langMap.get(lang.language)

        if (existing) {
          existing.generated += lang.code_generation_activity_count
          existing.accepted += lang.code_acceptance_activity_count
        } else {
          langMap.set(lang.language, {
            generated: lang.code_generation_activity_count,
            accepted: lang.code_acceptance_activity_count
          })
        }
      }
    }

    return Array.from(langMap.entries())
      .map(([language, data]) => ({
        language: language.charAt(0).toUpperCase() + language.slice(1),
        code_generated: data.generated,
        code_accepted: data.accepted,
        acceptance_rate:
          data.generated > 0 ? Math.round((data.accepted / data.generated) * 100) : 0
      }))
      .sort((a, b) => b.code_generated - a.code_generated)
  })

  // Global statistics
  const globalStats = computed<GlobalStats>(() => {
    const uniqueUsers = new Set(metrics.value.map((m) => m.user_login))

    let totalInteractions = 0
    let totalGenerated = 0
    let totalAccepted = 0
    let totalLocAdded = 0
    let totalLocSuggested = 0
    let totalAiCredits = 0
    let hasOfficial = false

    for (const metric of metrics.value) {
      totalInteractions += metric.user_initiated_interaction_count
      totalGenerated += metric.code_generation_activity_count
      totalAccepted += metric.code_acceptance_activity_count
      if (typeof metric.ai_credits_used === 'number') {
        hasOfficial = true
        totalAiCredits += metric.ai_credits_used
      }
      const loc = locFromMetric(metric)
      totalLocAdded += loc.added
      totalLocSuggested += loc.suggested
    }

    const firstMetric = metrics.value[0]

    return {
      total_users: uniqueUsers.size,
      total_interactions: totalInteractions,
      total_code_generated: totalGenerated,
      total_code_accepted: totalAccepted,
      average_acceptance_rate:
        totalGenerated > 0 ? Math.round((totalAccepted / totalGenerated) * 100) : 0,
      report_start_day: firstMetric?.report_start_day ?? '',
      report_end_day: firstMetric?.report_end_day ?? '',
      total_loc_added: totalLocAdded,
      total_loc_suggested: totalLocSuggested,
      loc_acceptance_rate:
        totalLocSuggested > 0
          ? Math.round((totalLocAdded / totalLocSuggested) * 100)
          : 0,
      total_ai_credits: totalAiCredits,
      total_ai_cost_usd: totalAiCredits * AI_CREDIT_USD,
      has_official_ai_credits: hasOfficial
    }
  })

  // Get metrics for a specific user
  const getUserMetrics = (userLogin: string) => {
    return computed(() => metrics.value.filter((m) => m.user_login === userLogin))
  }

  const customization = computed(() => aggregateCustomizations(metrics.value))

  const getCustomizationDetail = (
    kind: CustomizationKind,
    name: string
  ): CustomizationDetail | null => buildCustomizationDetail(metrics.value, kind, name)

  return {
    metrics,
    loading,
    error,
    isDataLoaded,
    loadMetrics,
    loadMetricsFromText,
    clearMetrics,
    usersSummary,
    dailyMetrics,
    adoptionMetrics,
    featureMetrics,
    ideMetrics,
    languageMetrics,
    globalStats,
    getUserMetrics,
    customizationCatalogs: computed(() => customization.value.org),
    customizationByUser: computed(() => customization.value.byUser),
    getCustomizationDetail
  }
}

// Helper functions
function formatFeatureName(feature: string): string {
  const names: Record<string, string> = {
    chat_panel_ask_mode: 'Chat - Ask Mode',
    chat_panel_agent_mode: 'Chat - Agent Mode',
    chat_panel_edit_mode: 'Chat - Edit Mode',
    code_completion: 'Code Completion',
    inline_chat: 'Inline Chat'
  }
  return names[feature] || feature.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
}

const CUSTOMIZATION_KINDS: readonly CustomizationKind[] = [
  'skill',
  'mcp',
  'custom_agent',
  'plugin',
  'slash_cmd'
]

const BUCKET_NAMES = new Set(['other', 'custom', 'unknown'])

interface NameAccumulator {
  interactions: number
  users: Set<string>
  days: Set<string>
}

function namedItem(
  name: string | undefined,
  interactions: number | undefined
): { name: string; interactions: number } | null {
  if (typeof name !== 'string' || name.trim() === '') return null
  if (typeof interactions !== 'number' || !Number.isFinite(interactions)) return null
  return { name, interactions }
}

function readNamedItems(
  metric: CopilotMetric,
  kind: CustomizationKind
): { name: string; interactions: number }[] {
  const items: { name: string; interactions: number }[] = []
  const push = (item: { name: string; interactions: number } | null) => {
    if (item) items.push(item)
  }

  switch (kind) {
    case 'skill':
      for (const row of metric.totals_by_skill ?? []) push(namedItem(row.skill, row.interaction_count))
      break
    case 'mcp':
      for (const row of metric.totals_by_mcp ?? []) push(namedItem(row.mcp, row.interaction_count))
      break
    case 'custom_agent':
      for (const row of metric.totals_by_custom_agent ?? []) {
        push(namedItem(row.custom_agent, row.interaction_count))
      }
      break
    case 'plugin':
      for (const row of metric.totals_by_plugin ?? []) push(namedItem(row.plugin, row.interaction_count))
      break
    case 'slash_cmd':
      for (const row of metric.totals_by_slash_cmd ?? []) {
        push(namedItem(row.slash_cmd, row.interaction_count))
      }
      break
  }

  return items
}

function bumpName(
  map: Map<string, NameAccumulator>,
  name: string,
  interactions: number,
  user: string,
  day: string
) {
  let acc = map.get(name)
  if (!acc) {
    acc = { interactions: 0, users: new Set(), days: new Set() }
    map.set(name, acc)
  }
  acc.interactions += interactions
  acc.users.add(user)
  acc.days.add(day)
}

function toCatalog(kind: CustomizationKind, map: Map<string, NameAccumulator>): CustomizationCatalog {
  const entries: CustomizationEntry[] = []
  let namedInteractions = 0
  let bucketInteractions = 0
  const namedUsers = new Set<string>()
  const bucketUsers = new Set<string>()

  for (const [name, acc] of map) {
    const bucket = BUCKET_NAMES.has(name.trim().toLowerCase())
    entries.push({
      name,
      interactions: acc.interactions,
      users: acc.users.size,
      activeDays: acc.days.size,
      bucket
    })
    if (bucket) {
      bucketInteractions += acc.interactions
      for (const user of acc.users) bucketUsers.add(user)
    } else {
      namedInteractions += acc.interactions
      for (const user of acc.users) namedUsers.add(user)
    }
  }

  entries.sort(
    (a, b) => b.interactions - a.interactions || b.users - a.users || a.name.localeCompare(b.name)
  )

  return {
    kind,
    entries,
    namedInteractions,
    namedUserCount: namedUsers.size,
    bucketInteractions,
    bucketUserCount: bucketUsers.size
  }
}

function aggregateCustomizations(rows: CopilotMetric[]): {
  org: CustomizationCatalog[]
  byUser: Record<string, CustomizationCatalog[]>
} {
  const orgMaps = new Map<CustomizationKind, Map<string, NameAccumulator>>()
  const userMaps = new Map<string, Map<CustomizationKind, Map<string, NameAccumulator>>>()

  for (const kind of CUSTOMIZATION_KINDS) {
    orgMaps.set(kind, new Map())
  }

  for (const metric of rows) {
    let kindsForUser = userMaps.get(metric.user_login)
    if (!kindsForUser) {
      kindsForUser = new Map()
      userMaps.set(metric.user_login, kindsForUser)
    }

    for (const kind of CUSTOMIZATION_KINDS) {
      const items = readNamedItems(metric, kind)
      if (items.length === 0) continue

      const orgMap = orgMaps.get(kind)!
      let userMap = kindsForUser.get(kind)
      if (!userMap) {
        userMap = new Map()
        kindsForUser.set(kind, userMap)
      }

      for (const item of items) {
        bumpName(orgMap, item.name, item.interactions, metric.user_login, metric.day)
        bumpName(userMap, item.name, item.interactions, metric.user_login, metric.day)
      }
    }
  }

  const org = CUSTOMIZATION_KINDS.map((kind) => toCatalog(kind, orgMaps.get(kind)!))

  const byUser: Record<string, CustomizationCatalog[]> = {}
  for (const [login, kinds] of userMaps) {
    byUser[login] = CUSTOMIZATION_KINDS.map((kind) => toCatalog(kind, kinds.get(kind) ?? new Map()))
  }

  return { org, byUser }
}

function buildCustomizationDetail(
  rows: CopilotMetric[],
  kind: CustomizationKind,
  name: string
): CustomizationDetail | null {
  const users = new Map<
    string,
    { interactions: number; days: Map<string, number> }
  >()
  const daily = new Map<string, { interactions: number; users: Set<string> }>()
  let interactions = 0

  for (const metric of rows) {
    for (const item of readNamedItems(metric, kind)) {
      if (item.name !== name) continue

      interactions += item.interactions

      let user = users.get(metric.user_login)
      if (!user) {
        user = { interactions: 0, days: new Map() }
        users.set(metric.user_login, user)
      }
      user.interactions += item.interactions
      user.days.set(metric.day, (user.days.get(metric.day) ?? 0) + item.interactions)

      let day = daily.get(metric.day)
      if (!day) {
        day = { interactions: 0, users: new Set() }
        daily.set(metric.day, day)
      }
      day.interactions += item.interactions
      day.users.add(metric.user_login)
    }
  }

  if (users.size === 0) return null

  const userUsage: CustomizationUserUsage[] = Array.from(users.entries())
    .map(([user_login, acc]) => {
      const days = Array.from(acc.days.entries())
        .map(([day, count]) => ({ day, interactions: count }))
        .sort((a, b) => a.day.localeCompare(b.day))
      return {
        user_login,
        interactions: acc.interactions,
        activeDays: days.length,
        firstActiveDay: days[0]?.day ?? '',
        lastActiveDay: days[days.length - 1]?.day ?? '',
        share: interactions > 0 ? (acc.interactions / interactions) * 100 : 0,
        daily: days
      }
    })
    .sort(
      (a, b) =>
        b.interactions - a.interactions ||
        b.activeDays - a.activeDays ||
        a.user_login.localeCompare(b.user_login)
    )

  const dailyUsage = Array.from(daily.entries())
    .map(([day, acc]) => ({
      day,
      interactions: acc.interactions,
      users: acc.users.size
    }))
    .sort((a, b) => a.day.localeCompare(b.day))

  return {
    kind,
    name,
    bucket: BUCKET_NAMES.has(name.trim().toLowerCase()),
    interactions,
    users: users.size,
    activeDays: dailyUsage.length,
    firstActiveDay: dailyUsage[0]?.day ?? '',
    lastActiveDay: dailyUsage[dailyUsage.length - 1]?.day ?? '',
    userUsage,
    daily: dailyUsage
  }
}

function formatIdeName(ide: string): string {
  const names: Record<string, string> = {
    vscode: 'VS Code',
    intellij: 'IntelliJ IDEA',
    neovim: 'Neovim',
    vim: 'Vim',
    jetbrains: 'JetBrains'
  }
  return names[ide] || ide.charAt(0).toUpperCase() + ide.slice(1)
}
