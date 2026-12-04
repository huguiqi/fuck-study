<template>
  <div class="page">
    <header class="page-head">
      <div>
        <p class="page-eyebrow">{{ t.nav.settings }}</p>
        <h1 class="page-title">{{ t.settings.title }}</h1>
        <p class="page-desc">{{ t.settings.desc }}</p>
      </div>
    </header>

    <section class="paper-card panel">
      <div class="section-head">
        <div>
          <h2 class="section-title">{{ t.settings.aiSection }}</h2>
          <p class="muted small">{{ t.settings.aiSectionDesc }}</p>
          <p class="muted tiny">{{ t.settings.storageNote }}</p>
        </div>
        <span class="status-pill" :class="{ ok: view?.configured, bad: view && !view.configured }">
          {{ view?.configured ? t.settings.statusOk : t.settings.statusBad }}
        </span>
      </div>

      <p v-if="view?.hint" class="hint-line">{{ view.hint }}</p>

      <label class="field">
        <span>{{ t.settings.provider }}</span>
        <Select
          v-model="providerId"
          :options="providerOptions"
          option-label="label"
          option-value="value"
          :loading="loading"
          size="small"
          @change="onProviderChange"
        />
      </label>

      <template v-if="selectedMeta">
        <p v-if="selectedMeta.authKind === 'oauth'" class="muted small">{{ t.settings.oauthHint }}</p>
        <p v-else-if="selectedMeta.authKind === 'unsupported'" class="warn small">
          {{ t.settings.unsupportedHint }}
        </p>

        <div v-if="selectedMeta.authKind === 'oauth'" class="oauth-box">
          <div class="oauth-head">
            <strong>{{ selectedMeta.name }}</strong>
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
          <div class="row gap">
            <Button
              v-if="!mmStatus?.loggedIn"
              :label="mmPolling ? t.wrongbook.minimaxPolling : t.wrongbook.minimaxLogin"
              size="small"
              outlined
              :loading="mmPolling"
              @click="startMiniMaxLogin"
            />
            <template v-else>
              <Button
                :label="t.wrongbook.minimaxCheckin"
                size="small"
                outlined
                :loading="mmChecking"
                @click="manualCheckin"
              />
              <Button :label="t.wrongbook.minimaxLogout" size="small" text @click="doLogout" />
            </template>
          </div>
        </div>

        <label v-if="showField('apiKey')" class="field">
          <span>{{ t.settings.apiKey }}</span>
          <InputText
            v-model="form.apiKey"
            type="password"
            size="small"
            :placeholder="view?.hasApiKey ? t.settings.apiKeySaved : t.settings.apiKeyPlaceholder"
            autocomplete="off"
          />
          <button v-if="view?.hasApiKey" type="button" class="linkish" @click="clearKey = true">
            {{ t.settings.clearApiKey }}
          </button>
        </label>

        <label v-if="showField('baseUrl')" class="field">
          <span>{{ t.settings.baseUrl }}</span>
          <InputText v-model="form.baseUrl" size="small" :placeholder="selectedMeta.defaultBaseUrl" />
        </label>

        <label v-if="showField('endpoint')" class="field">
          <span>{{ t.settings.endpoint }}</span>
          <InputText v-model="form.endpoint" size="small" placeholder="https://xxx.openai.azure.com" />
        </label>

        <label v-if="showField('deployment')" class="field">
          <span>{{ t.settings.deployment }}</span>
          <InputText v-model="form.deployment" size="small" />
        </label>

        <label v-if="showField('apiVersion')" class="field">
          <span>{{ t.settings.apiVersion }}</span>
          <InputText v-model="form.apiVersion" size="small" placeholder="2024-06-01" />
        </label>

        <label v-if="showField('model')" class="field">
          <span>{{ t.settings.model }}</span>
          <InputText v-model="form.model" size="small" :placeholder="selectedMeta.defaultModel" />
        </label>

        <div class="row actions">
          <Button
            v-if="selectedMeta.consoleUrl"
            :label="t.settings.console"
            size="small"
            text
            icon="pi pi-external-link"
            @click="openConsole"
          />
          <div class="spacer" />
          <Button
            :label="t.settings.save"
            size="small"
            icon="pi pi-check"
            :loading="saving"
            @click="save"
          />
        </div>
      </template>
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, reactive, ref, watch } from 'vue'
import Button from 'primevue/button'
import InputText from 'primevue/inputtext'
import Select from 'primevue/select'
import { useToast } from 'primevue/usetoast'
import { aiApi, wrongApi } from '@/api'
import { useAuthStore } from '@/stores/auth.store'
import { t } from '@/i18n'
import type { AiProviderListItem, UserAiProviderView } from '@shared/types'

const auth = useAuthStore()
const toast = useToast()

const loading = ref(false)
const saving = ref(false)
const providers = ref<AiProviderListItem[]>([])
const providerId = ref('')
const view = ref<UserAiProviderView | null>(null)
const clearKey = ref(false)
const form = reactive({
  apiKey: '',
  baseUrl: '',
  model: '',
  endpoint: '',
  deployment: '',
  apiVersion: ''
})

const mmStatus = ref<Awaited<ReturnType<typeof wrongApi.minimaxCodeStatus>> | null>(null)
const mmPolling = ref(false)
const mmChecking = ref(false)
let pollTimer: ReturnType<typeof setInterval> | null = null

const providerOptions = computed(() =>
  providers.value.map((p) => ({
    label: p.isDefault ? `${p.name}（${t.settings.defaultBadge}）` : p.name,
    value: p.id
  }))
)

const selectedMeta = computed(() => providers.value.find((p) => p.id === providerId.value) ?? null)

const minimaxSite = computed<'cn' | 'global'>(() =>
  providerId.value === 'minimax-code-global' ? 'global' : 'cn'
)

function showField(name: string): boolean {
  return Boolean(selectedMeta.value?.fields?.includes(name))
}

function applyView(next: UserAiProviderView): void {
  view.value = next
  providerId.value = next.provider
  form.apiKey = ''
  form.baseUrl = next.override.baseUrl || ''
  form.model = next.override.model || ''
  form.endpoint = next.override.endpoint || ''
  form.deployment = next.override.deployment || ''
  form.apiVersion = next.override.apiVersion || ''
  clearKey.value = false
}

async function load(): Promise<void> {
  if (!auth.currentUser) return
  loading.value = true
  try {
    providers.value = await aiApi.listProviders()
    const current = await aiApi.getUserProvider(auth.currentUser.id)
    applyView(current)
    if (current.provider === 'minimax-code' || current.provider === 'minimax-code-global') {
      await refreshMiniMax()
    }
  } catch (error) {
    toast.add({
      severity: 'error',
      summary: t.common.status.error,
      detail: error instanceof Error ? error.message : String(error),
      life: 3500
    })
  } finally {
    loading.value = false
  }
}

async function onProviderChange(): Promise<void> {
  if (!auth.currentUser || !providerId.value) return
  try {
    const next = await aiApi.getUserProvider(auth.currentUser.id, providerId.value)
    applyView(next)
    if (next.provider === 'minimax-code' || next.provider === 'minimax-code-global') {
      await refreshMiniMax()
    } else {
      mmStatus.value = null
    }
  } catch (error) {
    toast.add({
      severity: 'error',
      summary: t.common.status.error,
      detail: error instanceof Error ? error.message : String(error),
      life: 3500
    })
  }
}

async function save(): Promise<void> {
  if (!auth.currentUser || !providerId.value) return
  saving.value = true
  try {
    const override: Record<string, string> = {}
    if (form.apiKey.trim()) override.apiKey = form.apiKey.trim()
    if (form.baseUrl.trim()) override.baseUrl = form.baseUrl.trim()
    if (form.model.trim()) override.model = form.model.trim()
    if (form.endpoint.trim()) override.endpoint = form.endpoint.trim()
    if (form.deployment.trim()) override.deployment = form.deployment.trim()
    if (form.apiVersion.trim()) override.apiVersion = form.apiVersion.trim()

    const next = await aiApi.setUserProvider({
      userId: auth.currentUser.id,
      provider: providerId.value,
      override,
      clearApiKey: clearKey.value || undefined
    })
    applyView(next)
    toast.add({ severity: 'success', summary: t.settings.saved, life: 1800 })
  } catch (error) {
    toast.add({
      severity: 'error',
      summary: t.common.status.error,
      detail: error instanceof Error ? error.message : String(error),
      life: 3500
    })
  } finally {
    saving.value = false
  }
}

function openConsole(): void {
  const url = selectedMeta.value?.consoleUrl
  if (!url) return
  window.open(url, '_blank', 'noopener,noreferrer')
}

async function refreshMiniMax(): Promise<void> {
  mmStatus.value = await wrongApi.minimaxCodeStatus(minimaxSite.value)
}

function stopPoll(): void {
  if (pollTimer) {
    clearInterval(pollTimer)
    pollTimer = null
  }
  mmPolling.value = false
}

async function startMiniMaxLogin(): Promise<void> {
  stopPoll()
  try {
    const login = await wrongApi.minimaxCodeLoginStart(minimaxSite.value)
    mmPolling.value = true
    pollTimer = setInterval(() => {
      void (async () => {
        try {
          const result = await wrongApi.minimaxCodeLoginPoll(minimaxSite.value)
          if (result.status === 'ok') {
            stopPoll()
            await refreshMiniMax()
            if (auth.currentUser) {
              applyView(await aiApi.getUserProvider(auth.currentUser.id, providerId.value))
            }
            toast.add({
              severity: 'success',
              summary: t.wrongbook.minimaxCode,
              detail: t.wrongbook.minimaxLoggedIn,
              life: 2200
            })
          } else if (result.status === 'expired' || result.status === 'denied') {
            stopPoll()
            toast.add({
              severity: 'warn',
              summary: t.wrongbook.minimaxCode,
              detail: result.status,
              life: 3000
            })
          }
        } catch (error) {
          stopPoll()
          toast.add({
            severity: 'error',
            summary: t.common.status.error,
            detail: error instanceof Error ? error.message : String(error),
            life: 3500
          })
        }
      })()
    }, Math.max(2000, login.intervalMs || 3000))
  } catch (error) {
    toast.add({
      severity: 'error',
      summary: t.common.status.error,
      detail: error instanceof Error ? error.message : String(error),
      life: 3500
    })
  }
}

async function manualCheckin(): Promise<void> {
  mmChecking.value = true
  try {
    const record = await wrongApi.minimaxCodeCheckin(minimaxSite.value)
    await refreshMiniMax()
    toast.add({
      severity: record.status === 'failed' ? 'error' : 'success',
      summary: t.wrongbook.minimaxCheckin,
      detail:
        record.status === 'failed'
          ? record.error || record.status
          : `${record.status}${record.points != null ? ` · ${record.points}` : ''}`,
      life: 2800
    })
  } catch (error) {
    toast.add({
      severity: 'error',
      summary: t.common.status.error,
      detail: error instanceof Error ? error.message : String(error),
      life: 3500
    })
  } finally {
    mmChecking.value = false
  }
}

async function doLogout(): Promise<void> {
  await wrongApi.minimaxCodeLogout(minimaxSite.value)
  await refreshMiniMax()
  if (auth.currentUser) {
    applyView(await aiApi.getUserProvider(auth.currentUser.id, providerId.value))
  }
}

watch(
  () => auth.currentUser?.id,
  () => {
    void load()
  }
)

onMounted(() => {
  void load()
})

onUnmounted(() => {
  stopPoll()
})
</script>

<style scoped>
.page {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.page-head {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  align-items: flex-start;
}

.panel {
  padding: 18px 20px 20px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.section-head {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  align-items: flex-start;
}

.section-title {
  margin: 0 0 4px;
  font-size: 15px;
}

.status-pill {
  flex-shrink: 0;
  font-size: 11px;
  padding: 4px 8px;
  border-radius: 999px;
  background: var(--bg-sunken);
  color: var(--ink-faint);
}

.status-pill.ok {
  color: #2f6b4f;
  background: color-mix(in srgb, #2f6b4f 12%, transparent);
}

.status-pill.bad {
  color: #a14a3a;
  background: color-mix(in srgb, #a14a3a 12%, transparent);
}

.hint-line {
  margin: 0;
  font-size: 12.5px;
  color: #a14a3a;
  line-height: 1.5;
}

.field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: 13px;
  color: var(--ink-soft);
}

.field :deep(.p-select),
.field :deep(.p-inputtext) {
  width: 100%;
}

.oauth-box {
  padding: 12px;
  border-radius: 10px;
  background: var(--bg-sunken);
}

.oauth-head {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 6px;
  font-size: 13px;
}

.row {
  display: flex;
  align-items: center;
}

.row.gap {
  gap: 8px;
  flex-wrap: wrap;
  margin-top: 8px;
}

.row.actions {
  margin-top: 4px;
  gap: 8px;
}

.spacer {
  flex: 1;
}

.linkish {
  align-self: flex-start;
  border: none;
  background: none;
  padding: 0;
  color: var(--accent);
  cursor: pointer;
  font-size: 12px;
}

.muted {
  color: var(--ink-faint);
}

.warn {
  color: #a14a3a;
}

.small {
  font-size: 12.5px;
  line-height: 1.55;
  margin: 0;
}

.tiny {
  font-size: 11px;
  margin: 4px 0 0;
  opacity: 0.9;
}
</style>
