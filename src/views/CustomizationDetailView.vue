<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { useCopilotMetrics } from '@/composables/useCopilotMetrics'
import { isCopilotDefault } from '@/constants/copilotDefaults'
import {
  CUSTOMIZATION_KIND_LABEL,
  CUSTOMIZATION_KIND_NOUN,
  isCustomizationKind
} from '@/constants/customizations'
import type { CustomizationKind, CustomizationUserUsage } from '@/types/copilot'

const route = useRoute()
const router = useRouter()
const { loading, isDataLoaded, getCustomizationDetail } = useCopilotMetrics()

type UserSortKey = 'user' | 'interactions' | 'activeDays' | 'firstActiveDay' | 'lastActiveDay' | 'share'
type DaySortKey = 'day' | 'users' | 'interactions'

const numberFormat = new Intl.NumberFormat('en-US')
const shareFormat = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1
})

const userFilter = ref('')
const userSortKey = ref<UserSortKey>('interactions')
const userSortDir = ref<'asc' | 'desc'>('desc')
const daySortKey = ref<DaySortKey>('day')
const daySortDir = ref<'asc' | 'desc'>('asc')
const selectedLogin = ref<string | null>(null)

const kindParam = computed(() => String(route.params.kind ?? ''))
const nameParam = computed(() => {
  const raw = route.query.name
  if (typeof raw === 'string') return raw
  if (Array.isArray(raw) && typeof raw[0] === 'string') return raw[0]
  return ''
})

const kind = computed<CustomizationKind | null>(() =>
  isCustomizationKind(kindParam.value) ? kindParam.value : null
)

watch(
  isDataLoaded,
  (loaded) => {
    if (!loaded) router.push('/')
  },
  { immediate: true }
)

watch([kindParam, nameParam], () => {
  userFilter.value = ''
  selectedLogin.value = null
  userSortKey.value = 'interactions'
  userSortDir.value = 'desc'
  daySortKey.value = 'day'
  daySortDir.value = 'asc'
})

const detail = computed(() => {
  if (!kind.value || !nameParam.value) return null
  return getCustomizationDetail(kind.value, nameParam.value)
})

const kindLabel = computed(() => (kind.value ? CUSTOMIZATION_KIND_LABEL[kind.value] : 'Customization'))
const kindNoun = computed(() =>
  kind.value ? CUSTOMIZATION_KIND_NOUN[kind.value][0] : 'item'
)

const isDefault = computed(() => {
  if (!detail.value || !kind.value) return false
  return isCopilotDefault(kind.value, detail.value)
})

const filteredUsers = computed(() => {
  const rows = detail.value?.userUsage ?? []
  const query = userFilter.value.trim().toLowerCase()
  const filtered = query
    ? rows.filter((row) => row.user_login.toLowerCase().includes(query))
    : rows.slice()

  const dir = userSortDir.value === 'asc' ? 1 : -1
  filtered.sort((a, b) => compareUsers(a, b, userSortKey.value) * dir)
  return filtered
})

const sortedDays = computed(() => {
  const rows = (detail.value?.daily ?? []).slice()
  const dir = daySortDir.value === 'asc' ? 1 : -1
  rows.sort((a, b) => {
    if (daySortKey.value === 'day') return a.day.localeCompare(b.day) * dir
    return (a[daySortKey.value] - b[daySortKey.value]) * dir || a.day.localeCompare(b.day)
  })
  return rows
})

const selectedUser = computed(() =>
  detail.value?.userUsage.find((row) => row.user_login === selectedLogin.value) ?? null
)

const maxDailyInteractions = computed(() =>
  (detail.value?.daily ?? []).reduce((peak, row) => Math.max(peak, row.interactions), 0)
)

const maxUserDailyInteractions = computed(() =>
  (selectedUser.value?.daily ?? []).reduce((peak, row) => Math.max(peak, row.interactions), 0)
)

function compareUsers(a: CustomizationUserUsage, b: CustomizationUserUsage, key: UserSortKey): number {
  if (key === 'user') return a.user_login.localeCompare(b.user_login)
  if (key === 'firstActiveDay' || key === 'lastActiveDay') return a[key].localeCompare(b[key])
  return a[key] - b[key] || a.user_login.localeCompare(b.user_login)
}

function formatNumber(value: number): string {
  return numberFormat.format(value)
}

function formatShare(value: number): string {
  return `${shareFormat.format(value)}%`
}

function formatDay(day: string): string {
  const date = new Date(`${day}T00:00:00`)
  if (Number.isNaN(date.getTime())) return day
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}

function toggleUserSort(key: UserSortKey) {
  if (userSortKey.value === key) {
    userSortDir.value = userSortDir.value === 'desc' ? 'asc' : 'desc'
  } else {
    userSortKey.value = key
    userSortDir.value = key === 'user' || key === 'firstActiveDay' ? 'asc' : 'desc'
  }
}

function toggleDaySort(key: DaySortKey) {
  if (daySortKey.value === key) {
    daySortDir.value = daySortDir.value === 'desc' ? 'asc' : 'desc'
  } else {
    daySortKey.value = key
    daySortDir.value = key === 'day' ? 'asc' : 'desc'
  }
}

function ariaSort(active: boolean, dir: 'asc' | 'desc'): 'ascending' | 'descending' | undefined {
  if (!active) return undefined
  return dir === 'asc' ? 'ascending' : 'descending'
}

function barWidth(value: number, max: number): string {
  if (max <= 0) return '0%'
  return `${Math.max(4, Math.round((value / max) * 100))}%`
}

function selectUser(login: string) {
  selectedLogin.value = selectedLogin.value === login ? null : login
}

watch(
  detail,
  (value) => {
    document.title = value
      ? `${value.name} · ${kindLabel.value} | Copilot Metrics`
      : 'Copilot Metrics Dashboard'
  },
  { immediate: true }
)

onUnmounted(() => {
  document.title = 'Copilot Metrics Dashboard'
})
</script>

<template>
  <div class="customization-detail">
    <nav class="breadcrumb" aria-label="Breadcrumb">
      <RouterLink to="/">Dashboard</RouterLink>
      <span class="breadcrumb-separator">/</span>
      <span>{{ kindLabel }}</span>
      <span class="breadcrumb-separator">/</span>
      <span>{{ nameParam || 'Unknown' }}</span>
    </nav>

    <div v-if="loading" class="loading-container">
      <div class="loading-spinner"></div>
      <p>Loading data...</p>
    </div>

    <div v-else-if="!kind || !nameParam || !detail" class="empty-state">
      <p>This {{ kindNoun }} was not found in the loaded export.</p>
      <RouterLink to="/" class="back-link">Back to Dashboard</RouterLink>
    </div>

    <template v-else>
      <header class="detail-header">
        <div>
          <p class="detail-kicker">{{ kindLabel }}</p>
          <h1 class="detail-title">
            <span class="detail-name">{{ detail.name }}</span>
            <span v-if="detail.bucket" class="bucket-tag">Grouped</span>
            <span v-else-if="isDefault" class="default-tag">By default</span>
          </h1>
          <p class="detail-subtitle">
            {{ formatNumber(detail.users) }} {{ detail.users === 1 ? 'user' : 'users' }}
            · {{ formatNumber(detail.interactions) }} interactions
            · {{ formatDay(detail.firstActiveDay) }} to {{ formatDay(detail.lastActiveDay) }}
          </p>
        </div>
      </header>

      <div class="stats-grid">
        <div class="stat-card">
          <span class="stat-card-label">Users</span>
          <span class="stat-card-value blue">{{ formatNumber(detail.users) }}</span>
        </div>
        <div class="stat-card">
          <span class="stat-card-label">Interactions</span>
          <span class="stat-card-value">{{ formatNumber(detail.interactions) }}</span>
        </div>
        <div class="stat-card">
          <span class="stat-card-label">Active days</span>
          <span class="stat-card-value">{{ formatNumber(detail.activeDays) }}</span>
        </div>
        <div class="stat-card">
          <span class="stat-card-label">Avg. per user</span>
          <span class="stat-card-value purple">
            {{ formatNumber(detail.users > 0 ? Math.round(detail.interactions / detail.users) : 0) }}
          </span>
        </div>
      </div>

      <section class="detail-card" aria-labelledby="users-heading">
        <div class="detail-card-header">
          <div>
            <h2 id="users-heading">Users</h2>
            <p>Who used this {{ kindNoun }}, and how much. Open a user for their full profile, or show daily usage.</p>
          </div>
          <label class="filter">
            <span>Filter</span>
            <input v-model="userFilter" type="search" placeholder="User" autocomplete="off" />
          </label>
        </div>

        <p class="table-count" role="status">
          {{ formatNumber(filteredUsers.length) }} of {{ formatNumber(detail.userUsage.length) }} users
        </p>

        <p v-if="filteredUsers.length === 0" class="empty-note">No matching users.</p>
        <div
          v-else
          class="table-wrap"
          tabindex="0"
          role="region"
          aria-labelledby="users-caption"
        >
          <table>
            <caption id="users-caption">Users of {{ detail.name }}</caption>
            <thead>
              <tr>
                <th scope="col" :aria-sort="ariaSort(userSortKey === 'user', userSortDir)">
                  <button type="button" aria-description="Sortable" @click="toggleUserSort('user')">User</button>
                </th>
                <th scope="col" :aria-sort="ariaSort(userSortKey === 'interactions', userSortDir)">
                  <button type="button" aria-description="Sortable" @click="toggleUserSort('interactions')">Interactions</button>
                </th>
                <th scope="col" :aria-sort="ariaSort(userSortKey === 'activeDays', userSortDir)">
                  <button type="button" aria-description="Sortable" @click="toggleUserSort('activeDays')">Active days</button>
                </th>
                <th scope="col" :aria-sort="ariaSort(userSortKey === 'firstActiveDay', userSortDir)">
                  <button type="button" aria-description="Sortable" @click="toggleUserSort('firstActiveDay')">First used</button>
                </th>
                <th scope="col" :aria-sort="ariaSort(userSortKey === 'lastActiveDay', userSortDir)">
                  <button type="button" aria-description="Sortable" @click="toggleUserSort('lastActiveDay')">Last used</button>
                </th>
                <th scope="col" :aria-sort="ariaSort(userSortKey === 'share', userSortDir)">
                  <button type="button" aria-description="Sortable" @click="toggleUserSort('share')">Share</button>
                </th>
                <th scope="col">Daily usage</th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="row in filteredUsers"
                :key="row.user_login"
                :class="{ 'is-selected': selectedLogin === row.user_login }"
              >
                <th scope="row">
                  <RouterLink
                    class="user-link"
                    :to="{ name: 'user-detail', params: { userLogin: row.user_login } }"
                  >
                    {{ row.user_login }}
                  </RouterLink>
                </th>
                <td data-label="Interactions">{{ formatNumber(row.interactions) }}</td>
                <td data-label="Active days">{{ formatNumber(row.activeDays) }}</td>
                <td data-label="First used">{{ formatDay(row.firstActiveDay) }}</td>
                <td data-label="Last used">{{ formatDay(row.lastActiveDay) }}</td>
                <td data-label="Share">{{ formatShare(row.share) }}</td>
                <td data-label="Daily usage">
                  <button
                    type="button"
                    class="daily-btn"
                    :aria-pressed="selectedLogin === row.user_login"
                    @click="selectUser(row.user_login)"
                  >
                    {{ selectedLogin === row.user_login ? 'Hide days' : 'Show days' }}
                  </button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section v-if="selectedUser" class="detail-card" aria-labelledby="user-daily-heading">
        <div class="detail-card-header">
          <div>
            <h2 id="user-daily-heading">Daily usage · {{ selectedUser.user_login }}</h2>
            <p>
              {{ formatNumber(selectedUser.interactions) }} interactions over
              {{ formatNumber(selectedUser.activeDays) }}
              {{ selectedUser.activeDays === 1 ? 'day' : 'days' }}.
            </p>
          </div>
          <RouterLink
            class="back-link"
            :to="{ name: 'user-detail', params: { userLogin: selectedUser.user_login } }"
          >
            Open user profile
          </RouterLink>
        </div>
        <ol class="day-list">
          <li v-for="point in selectedUser.daily" :key="point.day">
            <span class="day-label">{{ formatDay(point.day) }}</span>
            <span class="day-track" aria-hidden="true">
              <span class="day-fill" :style="{ width: barWidth(point.interactions, maxUserDailyInteractions) }"></span>
            </span>
            <span class="day-value">{{ formatNumber(point.interactions) }}</span>
          </li>
        </ol>
      </section>

      <section class="detail-card" aria-labelledby="daily-heading">
        <div class="detail-card-header">
          <div>
            <h2 id="daily-heading">Daily totals</h2>
            <p>Combined usage of this {{ kindNoun }} across all users.</p>
          </div>
        </div>
        <div class="table-wrap" tabindex="0" role="region" aria-labelledby="daily-caption">
          <table>
            <caption id="daily-caption">Daily totals for {{ detail.name }}</caption>
            <thead>
              <tr>
                <th scope="col" :aria-sort="ariaSort(daySortKey === 'day', daySortDir)">
                  <button type="button" aria-description="Sortable" @click="toggleDaySort('day')">Day</button>
                </th>
                <th scope="col" :aria-sort="ariaSort(daySortKey === 'users', daySortDir)">
                  <button type="button" aria-description="Sortable" @click="toggleDaySort('users')">Users</button>
                </th>
                <th scope="col" :aria-sort="ariaSort(daySortKey === 'interactions', daySortDir)">
                  <button type="button" aria-description="Sortable" @click="toggleDaySort('interactions')">Interactions</button>
                </th>
                <th scope="col">Volume</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="row in sortedDays" :key="row.day">
                <th scope="row">{{ formatDay(row.day) }}</th>
                <td data-label="Users">{{ formatNumber(row.users) }}</td>
                <td data-label="Interactions">{{ formatNumber(row.interactions) }}</td>
                <td data-label="Volume">
                  <span class="day-track table-track" aria-hidden="true">
                    <span class="day-fill" :style="{ width: barWidth(row.interactions, maxDailyInteractions) }"></span>
                  </span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </template>
  </div>
</template>

<style scoped>
.customization-detail {
  animation: fadeIn 0.3s ease-out;
}

@keyframes fadeIn {
  from {
    opacity: 0;
    transform: translateY(8px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

.detail-header {
  margin-bottom: 1.25rem;
  padding: 1.25rem 1.5rem;
  background: var(--color-bg-secondary);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
}

.detail-kicker {
  font-size: 0.75rem;
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--color-text-muted);
}

.detail-title {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.5rem;
  margin-top: 0.35rem;
  font-size: 1.5rem;
}

.detail-name {
  font-family: var(--font-mono);
  overflow-wrap: anywhere;
}

.detail-subtitle {
  margin-top: 0.4rem;
  color: var(--color-text-secondary);
  font-size: 0.875rem;
}

.detail-card {
  margin-bottom: 1.25rem;
  padding: 1.15rem 1.15rem 1.2rem;
  background: var(--color-bg-secondary);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
}

.detail-card-header {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 1rem;
  flex-wrap: wrap;
  margin-bottom: 0.75rem;
}

.detail-card-header h2 {
  font-size: 1.05rem;
}

.detail-card-header p {
  margin-top: 0.2rem;
  max-width: 40rem;
  font-size: 0.8125rem;
  color: var(--color-text-muted);
}

.filter {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  font-size: 0.8125rem;
  color: var(--color-text-secondary);
}

.filter input {
  width: min(16rem, 70vw);
  padding: 0.4rem 0.65rem;
  background: var(--color-bg-primary);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-sm);
  color: var(--color-text-primary);
  font: inherit;
  font-size: 0.875rem;
}

.filter input:focus-visible,
.daily-btn:focus-visible,
.user-link:focus-visible,
.back-link:focus-visible,
thead button:focus-visible {
  outline: 2px solid var(--color-link);
  outline-offset: 2px;
}

.table-count,
.empty-note {
  margin-bottom: 0.7rem;
  font-size: 0.75rem;
  color: var(--color-text-muted);
}

.table-wrap {
  overflow: auto;
  max-inline-size: 100%;
  max-block-size: min(32rem, 70vh);
  container-type: inline-size;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
}

.table-wrap:focus-visible {
  outline: 2px solid var(--color-accent-blue);
  outline-offset: 2px;
}

table {
  width: 100%;
  border-collapse: separate;
  border-spacing: 0;
  font-size: 0.875rem;
}

caption {
  caption-side: top;
  text-align: left;
  padding: 0.65rem 0.85rem 0.35rem;
  font-size: 0.75rem;
  font-weight: 600;
  color: var(--color-text-secondary);
}

thead {
  position: sticky;
  inset-block-start: 0;
  z-index: 2;
}

th,
td {
  padding: 0.6rem 0.85rem;
  border-bottom: 1px solid var(--color-border);
  text-align: left;
  vertical-align: middle;
}

thead th {
  background: var(--color-bg-tertiary);
}

thead button {
  min-block-size: 24px;
  border: 0;
  background: transparent;
  color: var(--color-text-secondary);
  font: inherit;
  font-size: 0.75rem;
  font-weight: 600;
  cursor: pointer;
  padding: 0.15rem 0;
}

thead th[aria-sort='ascending'] button::after,
thead th[aria-sort='descending'] button::after {
  margin-left: 0.35rem;
  color: var(--color-text-primary);
}

thead th[aria-sort='descending'] button::after {
  content: '↓';
}

thead th[aria-sort='ascending'] button::after {
  content: '↑';
}

tbody th {
  position: sticky;
  inset-inline-start: 0;
  z-index: 1;
  background: var(--color-bg-secondary);
  font-weight: 500;
}

td {
  font-family: var(--font-mono);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.is-selected th,
.is-selected td {
  background: rgba(31, 111, 235, 0.08);
}

.user-link,
.back-link {
  color: var(--color-link);
  text-decoration: underline;
  text-underline-offset: 0.15em;
  font-family: var(--font-mono);
  font-size: 0.8125rem;
}

.user-link:hover,
.back-link:hover {
  text-decoration-thickness: 2px;
}

.daily-btn {
  min-block-size: 24px;
  padding: 0.25rem 0.55rem;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-sm);
  background: var(--color-bg-tertiary);
  color: var(--color-text-secondary);
  font: inherit;
  font-size: 0.75rem;
  font-weight: 600;
  cursor: pointer;
}

.daily-btn[aria-pressed='true'] {
  border-color: var(--color-accent-blue);
  color: var(--color-text-primary);
}

.day-list {
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
}

.day-list li {
  display: grid;
  grid-template-columns: 8.5rem minmax(0, 1fr) 4.5rem;
  gap: 0.75rem;
  align-items: center;
}

.day-label,
.day-value {
  font-size: 0.8125rem;
}

.day-value {
  font-family: var(--font-mono);
  text-align: right;
  font-variant-numeric: tabular-nums;
}

.day-track {
  display: block;
  height: 6px;
  background: var(--color-bg-tertiary);
  border-radius: 999px;
  overflow: hidden;
}

.table-track {
  min-width: 6rem;
}

.day-fill {
  display: block;
  height: 100%;
  background: var(--color-accent-blue);
}

.bucket-tag,
.default-tag {
  display: inline-block;
  padding: 0.05rem 0.4rem;
  border-radius: var(--radius-sm);
  font-size: 0.6875rem;
  font-weight: 600;
}

.bucket-tag {
  background: rgba(210, 153, 34, 0.16);
  color: var(--color-accent-yellow);
}

.default-tag {
  background: var(--color-bg-tertiary);
  color: var(--color-text-secondary);
}

.empty-state {
  padding: 2rem 0;
  color: var(--color-text-muted);
}

@container (width < 720px) {
  table,
  thead,
  tbody,
  tr,
  th,
  td {
    display: block;
  }

  thead {
    display: none;
  }

  tbody tr {
    padding: 0.35rem 0 0.5rem;
    border-bottom: 1px solid var(--color-border);
  }

  tbody th,
  td {
    border-bottom: 0;
    background: transparent;
    position: static;
  }

  td {
    padding-top: 0.15rem;
    padding-bottom: 0.15rem;
  }

  td::before {
    content: attr(data-label) ': ';
    color: var(--color-text-muted);
    font-family: var(--font-family);
    font-size: 0.75rem;
  }
}

@media (max-width: 700px) {
  .day-list li {
    grid-template-columns: 1fr auto;
  }

  .day-track {
    grid-column: 1 / -1;
  }
}
</style>
