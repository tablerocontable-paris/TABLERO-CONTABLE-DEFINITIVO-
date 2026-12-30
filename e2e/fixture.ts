import { test as base } from '@playwright/test'
export interface Opciones { area: string; equipo: string }
export const test = base.extend<Opciones>({
  area: ['Chromium', { option: true }],
  equipo: ['notebook', { option: true }],
})
export { expect } from '@playwright/test'
