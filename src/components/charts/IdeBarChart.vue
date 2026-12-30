<script setup lang="ts">
import { computed } from 'vue'
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  BarElement,
  Title,
  Tooltip,
  Legend
} from 'chart.js'
import { Bar } from 'vue-chartjs'
import type { IdeMetrics } from '@/types/copilot'
import { chartTooltipTheme, useChartTheme } from '@/composables/useChartTheme'

const chartTheme = useChartTheme()

ChartJS.register(CategoryScale, LinearScale, BarElement, Title, Tooltip, Legend)

const props = defineProps<{
  ideMetrics: IdeMetrics[]
}>()

const chartData = computed(() => ({
  labels: props.ideMetrics.map((i) => i.ide),
  datasets: [
    {
      label: 'Users',
      data: props.ideMetrics.map((i) => i.users),
      backgroundColor: '#238636',
      borderRadius: 6,
      barThickness: 32
    },
    {
      label: 'Code Generated (×100)',
      data: props.ideMetrics.map((i) => Math.round(i.code_generated / 100)),
      backgroundColor: '#1f6feb',
      borderRadius: 6,
      barThickness: 32
    }
  ]
}))

const chartOptions = computed(() => {
  const theme = chartTheme.value
  return {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: {
        position: 'top' as const,
        labels: {
          color: theme.muted,
          font: { family: theme.fontFamily },
          usePointStyle: true,
          padding: 20
        }
      },
      tooltip: chartTooltipTheme(theme)
    },
    scales: {
      x: {
        grid: { display: false },
        ticks: { color: theme.muted }
      },
      y: {
        grid: { color: theme.grid },
        ticks: { color: theme.muted },
        beginAtZero: true
      }
    }
  }
})
</script>

<template>
  <div class="chart-wrapper">
    <Bar :data="chartData" :options="chartOptions" />
  </div>
</template>

<style scoped>
.chart-wrapper {
  height: 100%;
  width: 100%;
  position: relative;
}
</style>
