<template>
  <div class="ai-status-wrap">
    <div class="status" :class="{ ok: status?.configured, bad: status && !status.configured }">
      <template v-if="statusLoading"><i class="pi pi-spin pi-spinner" /> {{ t.common.status.loading }}</template>
      <template v-else-if="status">
        <span>{{ status.provider }}{{ status.model ? ` · ${status.model}` : '' }}</span>
        <span v-if="!status.configured" class="msg">{{ status.hint || t.wrongbook.aiNotConfigured }}</span>
      </template>
    </div>

    <div class="minimax-box">
      <div class="minimax-head">
        <strong>{{ t.wrongbook.minimaxCode }}</strong>
        <span class="muted small">
          {{ mmStatus?.autoCheckin ? t.wrongbook.minimaxAutoCheckinOn : t.wrongbook.minimaxAutoCheckinOff }}
        </span>
      </div>
      <p v-if="mmStatus?.loggedIn" class="muted small">
        {{ t.wrongbook.minimaxLoggedIn }}
        <template v-if="mmStatus.name || mmStatus.email"> · {{ mmStatus.name || mmStatus.email }}</template>
        <template v-if="mmStatus.lastCheckin">
          · {{ mmStatus.lastCheckin.date }} {{ mmStatus.lastCheckin.status }}
        </template>
      </p>
      <div class="minimax-actions">
        <Button
          v-if="!mmStatus?.loggedIn"
          :label="mmPolling ? t.wrongbook.minimaxPolling : t.wrongbook.minimaxLogin"
          size="small"
          outlined
          :loading="mmPolling"
          @click="emit('login')"
        />
        <template v-else>
          <Button
            :label="t.wrongbook.minimaxCheckin"
            size="small"
            outlined
            :loading="mmChecking"
            @click="emit('checkin')"
          />
          <Button :label="t.wrongbook.minimaxLogout" size="small" text @click="emit('logout')" />
        </template>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import Button from 'primevue/button'
import { t } from '@/i18n'
import type { WrongBookAiStatus } from '@shared/types'

defineProps<{
  status: WrongBookAiStatus | null
  statusLoading: boolean
  mmStatus: {
    loggedIn: boolean
    autoCheckin: boolean
    name: string | null
    email: string | null
    lastCheckin: { date: string; status: string } | null
  } | null
  mmPolling: boolean
  mmChecking: boolean
}>()

const emit = defineEmits<{
  login: []
  checkin: []
  logout: []
}>()
</script>

<style scoped>
.status {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-bottom: 10px;
  padding: 8px 10px;
  border-radius: 8px;
  font-size: 12px;
  background: var(--bg-sunken);
}

.status.ok { color: var(--ink-soft); }
.status.bad { color: #a14a3a; }
.status .msg { line-height: 1.5; }

.minimax-box {
  margin-bottom: 4px;
  padding: 10px 12px;
  border-radius: 10px;
  background: var(--bg-sunken);
}

.minimax-head {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 6px;
  font-size: 13px;
}

.minimax-actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 8px; }

.muted { color: var(--ink-faint); }
.small { font-size: 12px; }
</style>
