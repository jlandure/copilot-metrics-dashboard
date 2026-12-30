import type { CustomizationKind } from '@/types/copilot'

export const CUSTOMIZATION_KINDS: readonly CustomizationKind[] = [
  'mcp',
  'skill',
  'custom_agent',
  'plugin',
  'slash_cmd'
]

export const CUSTOMIZATION_KIND_LABEL: Record<CustomizationKind, string> = {
  mcp: 'MCP servers',
  skill: 'Skills',
  custom_agent: 'Custom agents',
  plugin: 'Plugins',
  slash_cmd: 'Slash commands'
}

export const CUSTOMIZATION_KIND_NOUN: Record<CustomizationKind, readonly [string, string]> = {
  mcp: ['MCP server', 'MCP servers'],
  skill: ['skill', 'skills'],
  custom_agent: ['custom agent', 'custom agents'],
  plugin: ['plugin', 'plugins'],
  slash_cmd: ['slash command', 'slash commands']
}

export function isCustomizationKind(value: string): value is CustomizationKind {
  return (CUSTOMIZATION_KINDS as readonly string[]).includes(value)
}

export function customizationDetailLocation(kind: CustomizationKind, name: string) {
  return {
    name: 'customization-detail' as const,
    params: { kind },
    query: { name }
  }
}
