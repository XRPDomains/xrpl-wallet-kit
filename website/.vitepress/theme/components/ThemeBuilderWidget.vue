<template>
  <div class="tb-root">
    <!-- Topbar — overlays VitePress nav, provides its own back button -->
    <div class="tb-topbar">
      <button class="tb-back-btn" @click="goBack">← Back</button>
      <span class="tb-brand">XRPL Wallet Kit</span>
    </div>

    <div class="tb-inner">
      <!-- Header -->
      <header class="tb-header">
        <div class="tb-header-left">
          <h1 class="tb-title">Theme Builder</h1>
          <p class="tb-subtitle">Configure the wallet modal live — copy the generated config when you're done.</p>
        </div>
        <div class="tb-presets tb-presets-desktop">
          <span class="tb-presets-label">Presets</span>
          <button
            v-for="p in presets" :key="p.id"
            class="tb-preset-btn" :class="{ active: activePreset === p.id }"
            @click="applyPreset(p)"
          >{{ p.label }}</button>
        </div>
      </header>

      <!-- Main: accordion controls + preview -->
      <div class="tb-main">
        <aside class="tb-controls" @pointerdown.stop>

          <div class="tb-presets tb-presets-mobile">
            <label class="tb-presets-label" for="tb-mobile-preset">Preset</label>
            <select
              id="tb-mobile-preset"
              class="tb-select tb-preset-select"
              :value="activePreset"
              @change="applyPresetById(($event.target as HTMLSelectElement).value)"
            >
              <option v-if="activePreset === 'custom'" value="custom" disabled>Custom</option>
              <option v-for="p in presets" :key="p.id" :value="p.id">{{ p.label }}</option>
            </select>
          </div>

          <div class="tb-control-tabs" role="tablist" aria-label="Configuration sections">
            <button
              v-for="tab in mobileControlTabs"
              :key="tab.value"
              class="tb-control-tab"
              role="tab"
              :aria-selected="mobileControlTab === tab.value"
              :class="{ active: mobileControlTab === tab.value }"
              @click="mobileControlTab = tab.value"
            >{{ tab.label }}</button>
          </div>

          <!-- Group: Wallets -->
          <div v-show="!isCompactPage || mobileControlTab === 'wallets'" class="tb-group tb-group-wallets">
            <button class="tb-group-hd" @click="toggle('wallets')">
              <span>Wallets</span>
              <span class="tb-arrow" :class="{ open: !collapsed.wallets }">▾</span>
            </button>
            <div v-show="!collapsed.wallets" class="tb-group-bd">
              <div class="tb-section">
                <label class="tb-section-title" for="tb-chain">Chain</label>
                <select id="tb-chain" v-model="selectedChain" class="tb-select">
                  <option value="xrpl">XRPL</option>
                  <option value="xahau">Xahau</option>
                </select>
              </div>
              <div class="tb-section">
                <label class="tb-section-title" for="tb-network">Network</label>
                <select id="tb-network" v-model="selectedNetworkType" class="tb-select">
                  <option value="mainnet">Mainnet</option>
                  <option value="testnet">Testnet</option>
                </select>
              </div>
              <div class="tb-wallets-summary">
                <span>{{ selectedWalletIds.length }} of {{ walletOptions.length }} shown</span>
                <button
                  class="tb-text-btn"
                  :disabled="selectedWalletIds.length === walletOptions.length"
                  @click="selectAllWallets"
                >Select all</button>
              </div>
              <div class="tb-wallet-options">
                <label v-for="wallet in walletOptions" :key="wallet.id" class="tb-wallet-option">
                  <input
                    type="checkbox"
                    :checked="selectedWalletIds.includes(wallet.id)"
                    :disabled="selectedWalletIds.length === 1 && selectedWalletIds.includes(wallet.id)"
                    @change="toggleWallet(wallet.id)"
                  />
                  <span>{{ wallet.label }}</span>
                </label>
              </div>
            </div>
          </div>

          <!-- Group: Display -->
          <div v-show="!isCompactPage || mobileControlTab === 'display'" class="tb-group">
            <button class="tb-group-hd" @click="toggle('display')">
              <span>Display</span>
              <span class="tb-arrow" :class="{ open: !collapsed.display }">▾</span>
            </button>
            <div v-show="!collapsed.display" class="tb-group-bd">
              <div class="tb-section">
                <div class="tb-section-title">Layout</div>
                <select class="tb-select" :value="config.layout"
                  @change="setConfig('layout', ($event.target as HTMLSelectElement).value)">
                  <option v-for="opt in layouts" :key="opt.value" :value="opt.value">{{ opt.label }}</option>
                </select>
              </div>
              <div class="tb-section">
                <div class="tb-section-title">Mode</div>
                <div class="tb-chips">
                  <button v-for="opt in modes" :key="opt.value" class="tb-chip"
                    :class="{ active: config.mode === opt.value }"
                    @click="setConfig('mode', opt.value)">{{ opt.label }}</button>
                </div>
              </div>
              <div class="tb-section">
                <div class="tb-section-title">Modal Size</div>
                <div class="tb-chips">
                  <button v-for="opt in sizes" :key="opt.value" class="tb-chip"
                    :class="{ active: config.size === opt.value }"
                    @click="setConfig('size', opt.value)">{{ opt.label }}</button>
                </div>
              </div>
              <div class="tb-section">
                <div class="tb-section-title">Font</div>
                <select class="tb-select" :value="config.fontFamily"
                  @change="setConfig('fontFamily', ($event.target as HTMLSelectElement).value)">
                  <option v-for="opt in fontOptions" :key="opt.value" :value="opt.value">{{ opt.label }}</option>
                </select>
              </div>
            </div>
          </div>

          <!-- Group: Connect Button -->
          <div v-show="!isCompactPage || mobileControlTab === 'button'" class="tb-group">
            <button class="tb-group-hd" @click="toggle('button')">
              <span>Connect Button</span>
              <span class="tb-arrow" :class="{ open: !collapsed.button }">▾</span>
            </button>
            <div v-show="!collapsed.button" class="tb-group-bd">
              <div class="tb-section">
                <div class="tb-section-title">Style</div>
                <select class="tb-select" :value="config.btnVariant"
                  @change="setConfig('btnVariant', ($event.target as HTMLSelectElement).value)">
                  <option v-for="opt in btnVariants" :key="opt.value" :value="opt.value">{{ opt.label }}</option>
                </select>
              </div>
              <div class="tb-section">
                <div class="tb-section-title">Size</div>
                <div class="tb-chips">
                  <button v-for="opt in btnSizes" :key="opt.value" class="tb-chip"
                    :class="{ active: config.btnSize === opt.value }"
                    @click="setConfig('btnSize', opt.value)">{{ opt.label }}</button>
                </div>
              </div>
            </div>
          </div>

          <!-- Group: Colors -->
          <div v-show="!isCompactPage || mobileControlTab === 'colors'" class="tb-group tb-group-colors">
            <button class="tb-group-hd" @click="toggle('colors')">
              <span>Colors</span>
              <span class="tb-arrow" :class="{ open: !collapsed.colors }">▾</span>
            </button>
            <div v-show="!collapsed.colors" class="tb-group-bd">
              <div class="tb-section">
                <div class="tb-section-title">Accent</div>
                <div class="tb-swatches">
                  <button v-for="sw in swatches" :key="sw.value" class="tb-swatch"
                    :class="{ active: config.accent === sw.value }"
                    :style="{ background: sw.value }" :title="sw.label"
                    @click="setConfig('accent', sw.value)"></button>
                  <input type="color" class="tb-color-input" :value="config.accent"
                    @input="setConfig('accent', ($event.target as HTMLInputElement).value)" />
                </div>
              </div>
              <div class="tb-section">
                <div class="tb-section-title">Accent Text</div>
                <div class="tb-color-row">
                  <input type="color" class="tb-color-input" :value="config.accentText || '#ffffff'"
                    @input="setConfig('accentText', ($event.target as HTMLInputElement).value)" />
                  <input type="text" class="tb-color-text" :value="config.accentText" placeholder="default"
                    @input="setConfig('accentText', ($event.target as HTMLInputElement).value)" />
                  <button v-if="config.accentText" class="tb-reset-btn" @click="setConfig('accentText', '')">✕</button>
                </div>
              </div>
              <div class="tb-section">
                <div class="tb-section-title">Success</div>
                <div class="tb-color-row">
                  <input type="color" class="tb-color-input" :value="config.success || (config.mode === 'dark' ? '#34d399' : '#059669')"
                    @input="setConfig('success', ($event.target as HTMLInputElement).value)" />
                  <input type="text" class="tb-color-text" :value="config.success" placeholder="default"
                    @input="setConfig('success', ($event.target as HTMLInputElement).value)" />
                  <button v-if="config.success" class="tb-reset-btn" @click="setConfig('success', '')">✕</button>
                </div>
              </div>
              <div class="tb-section">
                <div class="tb-section-title">Error</div>
                <div class="tb-color-row">
                  <input type="color" class="tb-color-input" :value="config.error || (config.mode === 'dark' ? '#fbbf24' : '#b45309')"
                    @input="setConfig('error', ($event.target as HTMLInputElement).value)" />
                  <input type="text" class="tb-color-text" :value="config.error" placeholder="default"
                    @input="setConfig('error', ($event.target as HTMLInputElement).value)" />
                  <button v-if="config.error" class="tb-reset-btn" @click="setConfig('error', '')">✕</button>
                </div>
              </div>
              <div class="tb-section">
                <div class="tb-section-title">Background</div>
                <div class="tb-color-row">
                  <input type="color" class="tb-color-input"
                    :value="config.background || (config.mode === 'dark' ? '#111827' : '#ffffff')"
                    @input="setConfig('background', ($event.target as HTMLInputElement).value)" />
                  <input type="text" class="tb-color-text" :value="config.background" placeholder="default"
                    @input="setConfig('background', ($event.target as HTMLInputElement).value)" />
                  <button v-if="config.background" class="tb-reset-btn" @click="setConfig('background', '')">✕</button>
                </div>
              </div>
              <div class="tb-section">
                <div class="tb-section-title">Text</div>
                <div class="tb-color-row">
                  <input type="color" class="tb-color-input"
                    :value="config.foreground || (config.mode === 'dark' ? '#f8fafc' : '#111827')"
                    @input="setConfig('foreground', ($event.target as HTMLInputElement).value)" />
                  <input type="text" class="tb-color-text" :value="config.foreground" placeholder="default"
                    @input="setConfig('foreground', ($event.target as HTMLInputElement).value)" />
                  <button v-if="config.foreground" class="tb-reset-btn" @click="setConfig('foreground', '')">✕</button>
                </div>
              </div>
              <div class="tb-section">
                <div class="tb-section-title">Muted</div>
                <div class="tb-color-row">
                  <input type="color" class="tb-color-input" :value="config.muted || '#64748b'"
                    @input="setConfig('muted', ($event.target as HTMLInputElement).value)" />
                  <input type="text" class="tb-color-text" :value="config.muted" placeholder="default"
                    @input="setConfig('muted', ($event.target as HTMLInputElement).value)" />
                  <button v-if="config.muted" class="tb-reset-btn" @click="setConfig('muted', '')">✕</button>
                </div>
              </div>
              <div class="tb-section">
                <div class="tb-section-title">Surface</div>
                <div class="tb-color-row">
                  <input type="color" class="tb-color-input"
                    :value="config.surface || (config.mode === 'dark' ? '#1e293b' : '#f8fafc')"
                    @input="setConfig('surface', ($event.target as HTMLInputElement).value)" />
                  <input type="text" class="tb-color-text" :value="config.surface" placeholder="default"
                    @input="setConfig('surface', ($event.target as HTMLInputElement).value)" />
                  <button v-if="config.surface" class="tb-reset-btn" @click="setConfig('surface', '')">✕</button>
                </div>
              </div>
              <div class="tb-section">
                <div class="tb-section-title">Surface Hover</div>
                <div class="tb-color-row">
                  <input type="color" class="tb-color-input"
                    :value="config.surfaceHover || (config.mode === 'dark' ? '#263244' : '#f1f5f9')"
                    @input="setConfig('surfaceHover', ($event.target as HTMLInputElement).value)" />
                  <input type="text" class="tb-color-text" :value="config.surfaceHover" placeholder="default"
                    @input="setConfig('surfaceHover', ($event.target as HTMLInputElement).value)" />
                  <button v-if="config.surfaceHover" class="tb-reset-btn" @click="setConfig('surfaceHover', '')">✕</button>
                </div>
              </div>
              <div class="tb-section">
                <div class="tb-section-title">Border</div>
                <div class="tb-color-row">
                  <input type="color" class="tb-color-input" :value="config.border || '#e2e8f0'"
                    @input="setConfig('border', ($event.target as HTMLInputElement).value)" />
                  <input type="text" class="tb-color-text" :value="config.border" placeholder="default"
                    @input="setConfig('border', ($event.target as HTMLInputElement).value)" />
                  <button v-if="config.border" class="tb-reset-btn" @click="setConfig('border', '')">✕</button>
                </div>
              </div>
              <div class="tb-section">
                <div class="tb-section-title">Backdrop</div>
                <div class="tb-color-row">
                  <input type="color" class="tb-color-input" :value="config.overlay || '#00000080'"
                    @input="setConfig('overlay', ($event.target as HTMLInputElement).value)" />
                  <input type="text" class="tb-color-text" :value="config.overlay" placeholder="rgba(0,0,0,0.5)"
                    @input="setConfig('overlay', ($event.target as HTMLInputElement).value)" />
                  <button v-if="config.overlay" class="tb-reset-btn" @click="setConfig('overlay', '')">✕</button>
                </div>
              </div>
              <div class="tb-section">
                <div class="tb-section-title">Overlay Blur <span class="tb-value">{{ config.overlayBlur }}px</span></div>
                <input type="range" min="0" max="24" step="2" :value="config.overlayBlur"
                  @input="setNumberConfig('overlayBlur', Number(($event.target as HTMLInputElement).value))"
                  class="tb-range" />
              </div>
              <div class="tb-section">
                <div class="tb-section-title">Header Background</div>
                <div class="tb-color-row">
                  <input type="color" class="tb-color-input"
                    :value="config.headerBackground || (config.mode === 'dark' ? '#111827' : '#ffffff')"
                    @input="setConfig('headerBackground', ($event.target as HTMLInputElement).value)" />
                  <input type="text" class="tb-color-text" :value="config.headerBackground" placeholder="default"
                    @input="setConfig('headerBackground', ($event.target as HTMLInputElement).value)" />
                  <button v-if="config.headerBackground" class="tb-reset-btn" @click="setConfig('headerBackground', '')">✕</button>
                </div>
              </div>
              <div class="tb-section">
                <div class="tb-section-title">Spinner Trail</div>
                <div class="tb-color-row">
                  <input type="color" class="tb-color-input"
                    :value="config.spinnerTrail || (config.mode === 'dark' ? '#1f2937' : '#e5e7eb')"
                    @input="setConfig('spinnerTrail', ($event.target as HTMLInputElement).value)" />
                  <input type="text" class="tb-color-text" :value="config.spinnerTrail" placeholder="default"
                    @input="setConfig('spinnerTrail', ($event.target as HTMLInputElement).value)" />
                  <button v-if="config.spinnerTrail" class="tb-reset-btn" @click="setConfig('spinnerTrail', '')">✕</button>
                </div>
              </div>
            </div>
          </div>

          <!-- Group: Radius -->
          <div v-show="!isCompactPage || mobileControlTab === 'radius'" class="tb-group">
            <button class="tb-group-hd" @click="toggle('radius')">
              <span>Radius</span>
              <span class="tb-arrow" :class="{ open: !collapsed.radius }">▾</span>
            </button>
            <div v-show="!collapsed.radius" class="tb-group-bd">
              <div class="tb-section">
                <div class="tb-section-title">Modal <span class="tb-value">{{ config.radius }}</span></div>
                <input type="range" min="0" max="24" step="2" :value="parseInt(config.radius)"
                  @input="setConfig('radius', ($event.target as HTMLInputElement).value + 'px')"
                  class="tb-range" />
              </div>
              <div class="tb-section">
                <div class="tb-section-title">Item <span class="tb-value">{{ config.walletRadius }}</span></div>
                <input type="range" min="0" max="20" step="2" :value="parseInt(config.walletRadius)"
                  @input="setConfig('walletRadius', ($event.target as HTMLInputElement).value + 'px')"
                  class="tb-range" />
              </div>
            </div>
          </div>

        </aside>

        <!-- Preview column -->
        <div class="tb-preview-col">
          <p v-if="loadError" role="alert">{{ loadError }}</p>
          <p v-else-if="includesClasp && claspLoadFailed" role="alert">
            Clasp could not load in the preview. Reload the page to retry.
          </p>
          <div class="tb-preview-bar">
            <div class="tb-state-toggle" aria-label="Preview wallet state">
              <button
                v-for="state in previewStates"
                :key="state.value"
                class="tb-view-btn tb-state-btn"
                :class="{ active: previewState === state.value }"
                :data-theme-preview="state.value"
                @click="previewState = state.value"
              >
                {{ state.label }}
              </button>
            </div>
            <div class="tb-view-toggle" aria-label="Preview device">
              <button class="tb-view-btn" :class="{ active: previewDevice === 'desktop' }" @click="previewDevice = 'desktop'">Desktop</button>
              <button class="tb-view-btn" :class="{ active: previewDevice === 'mobile' }" @click="previewDevice = 'mobile'">Mobile</button>
            </div>
          </div>
          <div class="tb-preview-outer" :class="previewDevice === 'mobile' ? 'tb-mobile' : 'tb-desktop'">
            <!-- Phone bezel (mobile only) -->
            <template v-if="previewDevice === 'mobile' && !isCompactPage">
              <div class="tb-phone">
                <div class="tb-phone-screen">
                  <!-- Status bar: time | island | icons — all on one row -->
                  <div class="tb-phone-top" :class="config.mode === 'dark' ? 'tb-dark-bg' : 'tb-light-bg'">
                    <div class="tb-phone-sb">
                      <span class="tb-phone-time">9:41</span>
                      <div class="tb-phone-island"></div>
                      <div class="tb-phone-right">
                        <span class="tb-sig">
                          <span></span><span></span><span></span><span></span>
                        </span>
                        <svg class="tb-ico" viewBox="0 0 15 11" fill="currentColor" xmlns="http://www.w3.org/2000/svg">
                          <path d="M7.5 2C9.4 2 11.2 2.8 12.5 4.1L14 2.6C12.3 1 10 0 7.5 0S2.7 1 1 2.6L2.5 4.1C3.8 2.8 5.6 2 7.5 2ZM7.5 5C8.7 5 9.8 5.5 10.6 6.3L12.1 4.9C10.9 3.8 9.3 3.1 7.5 3.1S4.1 3.8 2.9 4.9L4.4 6.3C5.2 5.5 6.3 5 7.5 5ZM7.5 8C8.1 8 8.7 8.3 9.1 8.7L10.5 7.3C9.7 6.5 8.7 6 7.5 6S5.3 6.5 4.5 7.3L5.9 8.7C6.3 8.3 6.9 8 7.5 8ZM7.5 11L9 9.5C8.6 9.1 8.1 8.9 7.5 8.9S6.4 9.1 6 9.5L7.5 11Z"/>
                        </svg>
                        <span class="tb-batt"><span class="tb-batt-fill"></span></span>
                      </div>
                    </div>
                  </div>
                  <!-- Wallet content -->
                  <div class="tb-preview-frame" :class="config.mode === 'dark' ? 'tb-dark-bg' : 'tb-light-bg'">
                    <div ref="mountRef" class="tb-mount tb-preview-mobile" :style="previewThemeVars"></div>
                  </div>
                  <!-- Home indicator -->
                  <div class="tb-phone-btm" :class="config.mode === 'dark' ? 'tb-dark-bg' : 'tb-light-bg'">
                    <span class="tb-home-bar"></span>
                  </div>
                </div>
              </div>
            </template>
            <!-- Desktop: plain frame -->
            <template v-else>
              <div class="tb-preview-frame" :class="config.mode === 'dark' ? 'tb-dark-bg' : 'tb-light-bg'">
                <div
                  ref="mountRef"
                  class="tb-mount"
                  :style="previewThemeVars"
                  :class="{
                    'tb-preview-mobile': previewDevice === 'mobile' && !isCompactPage,
                    'tb-preview-compact': isCompactPage,
                  }"
                ></div>
              </div>
            </template>
          </div>
          <div class="tb-state-samples" :style="previewThemeVars" aria-label="Theme state samples">
            <div class="tb-state-sample">
              <span class="tb-state-dot tb-state-dot-accent"></span>
              <div>
                <strong>Signing</strong>
                <span>Waiting for wallet approval</span>
              </div>
            </div>
            <div class="tb-state-sample">
              <span class="tb-state-dot tb-state-dot-success"></span>
              <div>
                <strong>Confirmed</strong>
                <span>Transaction accepted</span>
              </div>
            </div>
            <div class="tb-state-sample tb-state-sample-error">
              <span class="tb-state-dot tb-state-dot-error"></span>
              <div>
                <strong>Error</strong>
                <span>Wallet request failed</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- Code panel -->
      <div class="tb-code-panel">
        <div class="tb-code-header">
          <span class="tb-code-label">Generated Config</span>
          <button class="tb-copy-btn" @click="copyCode">{{ copied ? '✓ Copied!' : 'Copy Code' }}</button>
        </div>
        <pre class="tb-code"><code>{{ codeSnippet }}</code></pre>
        <div class="tb-code-header">
          <label>Import theme <input type="file" accept=".json,application/json" @change="importTheme" /></label>
          <button class="tb-copy-btn" type="button" @click="exportTheme">Export Theme JSON</button>
        </div>
        <p v-if="themeFileMessage" role="status">{{ themeFileMessage }}</p>
      </div>
    </div><!-- /.tb-inner -->
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, computed, watch, nextTick, onMounted, onUnmounted } from 'vue'
import { loadWalletKit } from '../loadWalletKit'
import { loadClaspAdapterFactory } from '../loadClaspAdapter'
import { createThemeBuilderPrivyAdapter } from '../createThemeBuilderPrivyAdapter'
import { parseThemeFile, themeDefaults } from '../theme-file'

// ── Config state ──────────────────────────────────────────────
const config = reactive({ ...themeDefaults })
const themeFileMessage = ref('')
let themeImportVersion = 0

async function importTheme(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  const version = ++themeImportVersion
  themeFileMessage.value = ''
  try {
    if (file.size > 16_384) throw new Error('Theme JSON exceeds 16 KB.')
    const theme = parseThemeFile(await file.text())
    if (version !== themeImportVersion) return
    activePreset.value = 'custom'
    Object.assign(config, theme)
    themeFileMessage.value = 'Theme imported.'
  } catch (error) {
    if (version === themeImportVersion) themeFileMessage.value = error instanceof Error ? error.message : 'Theme import failed.'
  }
}

function exportTheme() {
  const text = JSON.stringify({ version: 1, theme: { ...config } }, null, 2)
  try {
    parseThemeFile(text)
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }))
    const link = document.createElement('a')
    link.href = url
    link.download = 'wallet-kit.theme.json'
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    themeFileMessage.value = 'Theme exported.'
  } catch (error) {
    themeFileMessage.value = error instanceof Error ? error.message : 'Theme export failed.'
  }
}

// ── Accordion collapsed state ─────────────────────────────────
const collapsed = reactive({
  wallets: false,
  display: false,
  button:  false,
  colors:  false,
  radius:  false,
})

function toggle(key: keyof typeof collapsed) {
  collapsed[key] = !collapsed[key]
}

function goBack() {
  if (window.history.length > 1) {
    window.history.back()
  } else {
    window.location.href = './playground.html'
  }
}

const previewDevice = ref<'desktop' | 'mobile'>('desktop')
const isCompactPage = ref(false)
type MobileControlTab = 'wallets' | 'display' | 'button' | 'colors' | 'radius'
const mobileControlTab = ref<MobileControlTab>('wallets')
const mobileControlTabs: Array<{ value: MobileControlTab; label: string }> = [
  { value: 'wallets', label: 'Wallets' },
  { value: 'display', label: 'Display' },
  { value: 'button', label: 'Button' },
  { value: 'colors', label: 'Colors' },
  { value: 'radius', label: 'Radius' },
]
type PreviewState = 'wallets' | 'connecting' | 'error' | 'otp' | 'payment'
const previewState = ref<PreviewState>('wallets')
const activePreset  = ref<string>('default')
const copied        = ref(false)
const kitLoaded     = ref(false)
const loadError     = ref('')
const mountRef      = ref<HTMLElement | null>(null)

let modalInstance:  any = null
let buttonInstance: any = null
let kitBundle:      any = null
let inlineObserver: MutationObserver | null = null
let inlineObserverCleanup: (() => void) | null = null
let previewManager: any = null
let interactionPreviewManager: any = null
let previewManagerKey = ''
const previewFrames = new Set<number>()
let previewUpdateFrame: number | null = null

function schedulePreviewFrame(callback: () => void) {
  const id = window.requestAnimationFrame(() => {
    previewFrames.delete(id)
    callback()
  })
  previewFrames.add(id)
}

function cancelPreviewFrames() {
  previewFrames.forEach(id => window.cancelAnimationFrame(id))
  previewFrames.clear()
  previewUpdateFrame = null
}

function queuePreview() {
  if (!kitLoaded.value || previewUpdateFrame !== null) return
  previewUpdateFrame = window.requestAnimationFrame(() => {
    if (previewUpdateFrame !== null) previewFrames.delete(previewUpdateFrame)
    previewUpdateFrame = null
    renderPreview()
  })
  previewFrames.add(previewUpdateFrame)
}
let compactPageQuery: MediaQueryList | null = null

function syncCompactPage(event: MediaQueryListEvent | MediaQueryList) {
  const wasCompact = isCompactPage.value
  isCompactPage.value = event.matches
  if (event.matches) {
    previewDevice.value = 'mobile'
    Object.assign(collapsed, { wallets: false, display: false, button: false, colors: false, radius: false })
  }
  if (wasCompact !== event.matches && kitLoaded.value) {
    nextTick(renderPreview)
  }
}

// ── Options ───────────────────────────────────────────────────
const layouts = [
  { value: 'auto', label: 'Auto' },
  { value: 'list', label: 'List' },
  { value: 'card', label: 'Card' },
  { value: 'icon', label: 'Icon' },
]
const modes = [
  { value: 'light', label: 'Light' },
  { value: 'dark',  label: 'Dark'  },
  { value: 'auto',  label: 'Auto'  },
]
const sizes = [
  { value: 'compact', label: 'Compact' },
  { value: 'default', label: 'Default' },
  { value: 'wide',    label: 'Wide'    },
]
const btnVariants = [
  { value: 'default', label: 'Default' },
  { value: 'pill',    label: 'Pill'    },
  { value: 'minimal', label: 'Minimal' },
  { value: 'outline', label: 'Outline' },
]
const btnSizes = [
  { value: 'sm', label: 'SM' },
  { value: 'md', label: 'MD' },
  { value: 'lg', label: 'LG' },
]
type WalletOptionId = 'xaman' | 'gemwallet' | 'crossmark' | 'dropfi' | 'xrplsnap' | 'walletconnect' | 'ghostsig' | 'xyra' | 'ledger' | 'joey-wallet' | 'clasp' | 'privy'
const selectedChain = ref<'xrpl' | 'xahau'>('xrpl')
const selectedNetworkType = ref<'mainnet' | 'testnet'>('mainnet')
const selectedNetwork = computed(() => selectedChain.value === 'xahau'
  ? `xahau-${selectedNetworkType.value}` : selectedNetworkType.value)
const allWalletOptions: Array<{ id: WalletOptionId; label: string }> = [
  { id: 'xaman', label: 'Xaman' },
  { id: 'gemwallet', label: 'GemWallet' },
  { id: 'joey-wallet', label: 'Joey Wallet' },
  { id: 'crossmark', label: 'Crossmark' },
  { id: 'dropfi', label: 'DropFi' },
  { id: 'xrplsnap', label: 'MetaMask' },
  { id: 'walletconnect', label: 'WalletConnect' },
  { id: 'ghostsig', label: 'GhostSig' },
  { id: 'xyra', label: 'Xyra' },
  { id: 'clasp', label: 'Clasp' },
  { id: 'privy', label: 'Privy' },
  { id: 'ledger', label: 'Ledger' },
]
const xahauWalletIds: WalletOptionId[] = ['xaman', 'gemwallet', 'xyra', 'ledger']
const walletOptions = computed(() => selectedChain.value === 'xahau'
  ? allWalletOptions.filter(wallet => xahauWalletIds.includes(wallet.id)) : allWalletOptions)
const chainWallets = reactive<Record<'xrpl' | 'xahau', WalletOptionId[]>>({
  xrpl: allWalletOptions.map(wallet => wallet.id),
  xahau: [...xahauWalletIds],
})
const selectedWalletIds = computed({
  get: () => chainWallets[selectedChain.value],
  set: (ids: WalletOptionId[]) => { chainWallets[selectedChain.value] = ids },
})
const includesClasp = computed(() => selectedWalletIds.value.includes('clasp'))
const includesPrivy = computed(() => selectedWalletIds.value.includes('privy'))
const privyPreviewAppId = 'cmwub5vek01cq0hl6iyhpyin4'
const privyPreviewNetworkKey = 'xwk.theme-builder.privy-network'

const builtInWalletIds = computed(() => selectedWalletIds.value.filter(id => id !== 'clasp' && id !== 'privy'))
const claspLoadFailed = ref(false)

function toggleWallet(id: WalletOptionId) {
  const selected = selectedWalletIds.value
  if (selected.includes(id)) {
    if (selected.length === 1) return
    selectedWalletIds.value = selected.filter((walletId) => walletId !== id)
  } else {
    selectedWalletIds.value = walletOptions.value
      .map((wallet) => wallet.id)
      .filter((walletId) => walletId === id || selected.includes(walletId))
  }
}

function selectAllWallets() {
  selectedWalletIds.value = walletOptions.value.map((wallet) => wallet.id)
}
const previewStates: Array<{ value: PreviewState; label: string }> = [
  { value: 'wallets',     label: 'Wallets' },
  { value: 'connecting',  label: 'Connecting' },
  { value: 'error',       label: 'Error' },
  { value: 'otp',         label: 'OTP' },
  { value: 'payment',     label: 'Payment review' },
]
const swatches = [
  { value: '#0078ae', label: 'XRPL Blue' },
  { value: '#2563eb', label: 'Blue'      },
  { value: '#7c3aed', label: 'Violet'    },
  { value: '#059669', label: 'Emerald'   },
  { value: '#dc2626', label: 'Red'       },
  { value: '#0891b2', label: 'Cyan'      },
  { value: '#d97706', label: 'Amber'     },
  { value: '#6b7280', label: 'Slate'     },
]
const fontOptions = [
  { value: '',                                                    label: 'System (default)' },
  { value: 'Inter, sans-serif',                                   label: 'Inter' },
  { value: 'Roboto, sans-serif',                                  label: 'Roboto' },
  { value: '"Open Sans", sans-serif',                             label: 'Open Sans' },
  { value: 'Lato, sans-serif',                                    label: 'Lato' },
  { value: 'Poppins, sans-serif',                                 label: 'Poppins' },
  { value: 'Montserrat, sans-serif',                              label: 'Montserrat' },
  { value: 'Nunito, sans-serif',                                  label: 'Nunito' },
  { value: '"DM Sans", sans-serif',                               label: 'DM Sans' },
  { value: '"Plus Jakarta Sans", sans-serif',                     label: 'Plus Jakarta Sans' },
  { value: 'Outfit, sans-serif',                                  label: 'Outfit' },
  { value: 'Geist, sans-serif',                                   label: 'Geist' },
  { value: '"IBM Plex Sans", sans-serif',                         label: 'IBM Plex Sans' },
  { value: '"Source Sans 3", sans-serif',                         label: 'Source Sans 3' },
  { value: '"Noto Sans", sans-serif',                             label: 'Noto Sans' },
  { value: 'Raleway, sans-serif',                                 label: 'Raleway' },
  { value: 'Rubik, sans-serif',                                   label: 'Rubik' },
  { value: 'Manrope, sans-serif',                                 label: 'Manrope' },
  { value: 'Figtree, sans-serif',                                 label: 'Figtree' },
  { value: '"Space Grotesk", sans-serif',                         label: 'Space Grotesk' },
  { value: 'Sora, sans-serif',                                    label: 'Sora' },
  { value: '"Bricolage Grotesque", sans-serif',                   label: 'Bricolage Grotesque' },
  { value: '"Josefin Sans", sans-serif',                          label: 'Josefin Sans' },
  { value: 'Urbanist, sans-serif',                                label: 'Urbanist' },
  { value: '"ui-monospace", "Cascadia Code", Consolas, monospace', label: 'Monospace' },
  { value: '"JetBrains Mono", monospace',                         label: 'JetBrains Mono' },
  { value: '"Fira Code", monospace',                              label: 'Fira Code' },
]

// ── Presets ───────────────────────────────────────────────────
const BLANK = {
  accentText: '',
  success: '',
  error: '',
  background: '',
  foreground: '',
  muted: '',
  surface: '',
  surfaceHover: '',
  border: '',
  overlay: '',
  overlayBlur: 0,
  spinnerTrail: '',
  headerBackground: '',
  fontFamily: '',
}

const presets = [
  { id: 'default',  label: 'Default',  config: { layout: 'auto', mode: 'light', themeName: 'default', size: 'default', btnVariant: 'default', btnSize: 'md', accent: '#0078ae', radius: '14px', walletRadius: '10px', ...BLANK } },
  { id: 'dark',     label: 'Dark',     config: { layout: 'list', mode: 'dark',  themeName: 'dark',    size: 'default', btnVariant: 'default', btnSize: 'md', accent: '#4aa3ff', radius: '14px', walletRadius: '10px', ...BLANK } },
  { id: 'xrpl',     label: 'XRPL',     config: { layout: 'list', mode: 'light', themeName: 'xrpl',    size: 'default', btnVariant: 'default', btnSize: 'md', accent: '#0078ae', radius: '12px', walletRadius: '10px', ...BLANK } },
  { id: 'minimal',  label: 'Minimal',  config: { layout: 'list', mode: 'light', themeName: 'minimal', size: 'compact', btnVariant: 'minimal', btnSize: 'sm', accent: '#0078ae', radius: '8px',  walletRadius: '8px',  ...BLANK } },
  { id: 'midnight', label: 'Midnight', config: { layout: 'list', mode: 'dark',  themeName: 'midnight', size: 'default', btnVariant: 'pill',    btnSize: 'md', accent: '#3b82f6', radius: '16px', walletRadius: '12px', ...BLANK, overlayBlur: 12 } },
  { id: 'glass',    label: 'Glass',    config: { layout: 'card', mode: 'light', themeName: 'glass',   size: 'default', btnVariant: 'pill',    btnSize: 'md', accent: '#6366f1', radius: '20px', walletRadius: '14px', ...BLANK, overlayBlur: 20 } },
  { id: 'rounded',  label: 'Rounded',  config: { layout: 'card', mode: 'light', themeName: 'rounded', size: 'default', btnVariant: 'pill',    btnSize: 'lg', accent: '#7c3aed', radius: '24px', walletRadius: '16px', ...BLANK } },
  { id: 'crisp',    label: 'Crisp',    config: { layout: 'list', mode: 'light', themeName: 'crisp',   size: 'default', btnVariant: 'outline', btnSize: 'md', accent: '#111827', radius: '4px',  walletRadius: '4px',  ...BLANK } },
  { id: 'soft',     label: 'Soft',     config: { layout: 'card', mode: 'light', themeName: 'soft',    size: 'default', btnVariant: 'default', btnSize: 'md', accent: '#7c3aed', radius: '16px', walletRadius: '12px', ...BLANK } },
]

const PRESET_THEME_TOKENS: Record<string, Record<string, string | number>> = {
  default: {
    accent: '#0078ae',
    accentText: '#ffffff',
    background: '#fbfcff',
    foreground: '#111827',
    muted: '#64748b',
    border: 'rgba(17,24,39,.08)',
    surface: '#f3f7fb',
    surfaceHover: '#edf3f8',
    success: '#059669',
    error: '#b45309',
  },
  light: {
    accent: '#0078ae',
    accentText: '#ffffff',
    background: '#fbfcff',
    foreground: '#111827',
    muted: '#64748b',
    border: 'rgba(17,24,39,.08)',
    surface: '#f3f7fb',
    surfaceHover: '#edf3f8',
    success: '#059669',
    error: '#b45309',
  },
  dark: {
    accent: '#4aa3ff',
    accentText: '#ffffff',
    background: '#111827',
    foreground: '#f8fafc',
    muted: '#94a3b8',
    border: 'rgba(248,250,252,.10)',
    surface: '#1f2937',
    surfaceHover: '#263244',
    success: '#34d399',
    error: '#fbbf24',
  },
  xrpl: {
    accent: '#0078ae',
    accentText: '#ffffff',
    background: '#fbfcff',
    foreground: '#111827',
    muted: '#64748b',
    border: 'rgba(17,24,39,.08)',
    surface: '#f3f7fb',
    surfaceHover: '#edf3f8',
    success: '#059669',
    error: '#b45309',
  },
  minimal: {
    accent: '#0078ae',
    accentText: '#ffffff',
    background: '#fbfcff',
    foreground: '#111827',
    muted: '#64748b',
    border: '#d7dee8',
    surface: '#fbfcff',
    surfaceHover: '#edf3f8',
    success: '#059669',
    error: '#b45309',
  },
  midnight: {
    accent: '#3b82f6',
    accentText: '#ffffff',
    background: '#0f1629',
    foreground: '#e2e8f0',
    muted: '#64748b',
    border: '#1e2d4a',
    surface: '#1a2540',
    surfaceHover: '#1e2d4a',
    success: '#34d399',
    error: '#f87171',
  },
  glass: {
    accent: '#6366f1',
    accentText: '#ffffff',
    background: 'rgba(255,255,255,.72)',
    foreground: '#1e293b',
    muted: '#64748b',
    border: 'rgba(255,255,255,.50)',
    surface: 'rgba(255,255,255,.52)',
    surfaceHover: 'rgba(255,255,255,.66)',
    success: '#10b981',
    error: '#ef4444',
  },
  rounded: {
    accent: '#7c3aed',
    accentText: '#ffffff',
    background: '#fbfcff',
    foreground: '#111827',
    muted: '#64748b',
    border: '#f3e8ff',
    surface: '#faf5ff',
    surfaceHover: '#f5f0ff',
    success: '#059669',
    error: '#b45309',
  },
  crisp: {
    accent: '#111827',
    accentText: '#ffffff',
    background: '#fbfcff',
    foreground: '#111827',
    muted: '#64748b',
    border: '#111827',
    surface: '#f9fafb',
    surfaceHover: '#f3f4f6',
    success: '#16a34a',
    error: '#b45309',
  },
  soft: {
    accent: '#7c3aed',
    accentText: '#ffffff',
    background: '#faf5ff',
    foreground: '#111827',
    muted: '#64748b',
    border: '#e9d5ff',
    surface: '#f3e8ff',
    surfaceHover: '#ede9fe',
    success: '#059669',
    error: '#b45309',
  },
}

function resolvePreviewMode() {
  if (config.mode !== 'auto') return config.mode
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

const resolvedPreviewTheme = computed(() => {
  const mode = resolvePreviewMode()
  const preset = PRESET_THEME_TOKENS[config.themeName] ?? PRESET_THEME_TOKENS[mode] ?? PRESET_THEME_TOKENS.default
  return {
    ...preset,
    accent:       config.accent || preset.accent,
    accentText:   config.accentText || preset.accentText,
    background:   config.background || preset.background,
    foreground:   config.foreground || preset.foreground,
    muted:        config.muted || preset.muted,
    border:       config.border || preset.border,
    surface:      config.surface || preset.surface,
    surfaceHover: config.surfaceHover || preset.surfaceHover,
    success:      config.success || preset.success,
    error:        config.error || preset.error,
    radius:       config.radius,
    walletRadius: config.walletRadius,
    fontFamily:   config.fontFamily || 'Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
  }
})

const previewThemeVars = computed(() => {
  const theme = resolvedPreviewTheme.value
  return {
    '--tb-kit-accent': theme.accent,
    '--tb-kit-accent-text': theme.accentText,
    '--tb-kit-bg': theme.background,
    '--tb-kit-text': theme.foreground,
    '--tb-kit-muted': theme.muted,
    '--tb-kit-border': theme.border,
    '--tb-kit-surface': theme.surface,
    '--tb-kit-surface-hover': theme.surfaceHover,
    '--tb-kit-success': theme.success,
    '--tb-kit-error': theme.error,
    '--tb-kit-radius': theme.walletRadius,
    '--tb-kit-modal-radius': theme.radius,
    '--tb-kit-font': theme.fontFamily,
  } as Record<string, string | number>
})

function applyPreset(p: (typeof presets)[0]) {
  activePreset.value = p.id
  Object.assign(config, p.config)
}

function applyPresetById(id: string) {
  const preset = presets.find((item) => item.id === id)
  if (preset) applyPreset(preset)
}

function setConfig(key: keyof typeof config, value: string) {
  activePreset.value = 'custom'
  if (key === 'mode') {
    config.themeName = value === 'dark' ? 'dark' : 'default'
  }
  ;(config as any)[key] = value
}

function setNumberConfig(key: keyof typeof config, value: number) {
  activePreset.value = 'custom'
  ;(config as any)[key] = value
}

// ── Code snippet ──────────────────────────────────────────────
const codeSnippet = computed(() => {
  const sdkThemeName = getSdkThemeName()
  const themeLines: string[] = []
  const showThemeOverrides = activePreset.value === 'custom' ||
    config.themeName === 'default' ||
    config.themeName === 'light'
  if (showThemeOverrides) {
    if (config.accent       !== '#0078ae') themeLines.push(`    accent: "${config.accent}",`)
    if (config.accentText)                 themeLines.push(`    accentText: "${config.accentText}",`)
    if (config.success)                    themeLines.push(`    success: "${config.success}",`)
    if (config.error)                      themeLines.push(`    error: "${config.error}",`)
    if (config.radius       !== '14px')    themeLines.push(`    radius: "${config.radius}",`)
    if (config.walletRadius !== '10px')    themeLines.push(`    walletRadius: "${config.walletRadius}",`)
    if (config.background)                 themeLines.push(`    background: "${config.background}",`)
    if (config.foreground)                 themeLines.push(`    foreground: "${config.foreground}",`)
    if (config.muted)                      themeLines.push(`    muted: "${config.muted}",`)
    if (config.surface)                    themeLines.push(`    surface: "${config.surface}",`)
    if (config.surfaceHover)               themeLines.push(`    surfaceHover: "${config.surfaceHover}",`)
    if (config.border)                     themeLines.push(`    border: "${config.border}",`)
    if (config.overlay)                    themeLines.push(`    overlay: "${config.overlay}",`)
    if (config.overlayBlur)                themeLines.push(`    overlayBlur: ${config.overlayBlur},`)
    if (config.spinnerTrail)               themeLines.push(`    spinnerTrail: "${config.spinnerTrail}",`)
    if (config.headerBackground)           themeLines.push(`    headerBackground: "${config.headerBackground}",`)
    if (config.fontFamily)                 themeLines.push(`    fontFamily: ${JSON.stringify(config.fontFamily)},`)
  }

  const themeModeLine = config.mode   !== 'light'   ? `\n  themeMode: "${config.mode}",`   : ''
  const themeNameLine = sdkThemeName ? `\n  themeName: "${sdkThemeName}",` : ''
  const layoutLine    = config.layout !== 'list'    ? `\n  layout: "${config.layout}",`    : ''
  const sizeLine      = config.size   !== 'default' ? `\n  size: "${config.size}",`        : ''
  const themePart     = themeLines.length ? `\n  theme: {\n${themeLines.join('\n')}\n  },` : ''

  const walletLines = builtInWalletIds.value.map((id) => `    "${id}",`).join('\n')
  const credentialLines: string[] = []
  if (selectedWalletIds.value.includes('xaman')) {
    credentialLines.push('  xamanClientId: "YOUR_XAMAN_CLIENT_ID",')
  }
  if (selectedWalletIds.value.includes('walletconnect')) {
    credentialLines.push('  walletConnectProjectId: "YOUR_WALLETCONNECT_PROJECT_ID",')
  }
  const credentials = credentialLines.length ? `\n${credentialLines.join('\n')}` : ''
  const feeConfig = selectedChain.value === 'xahau' ? '\n  preflight: { maxFeeDrops: "50000" },' : ''
  const adapterImports: string[] = []
  const adapterRegistrations: string[] = []
  if (includesClasp.value) {
    adapterImports.push('import { createClaspAdapter } from "@xrpl-wallet-kit/adapter-clasp"')
    adapterRegistrations.push('manager.register(createClaspAdapter())')
  }
  if (includesPrivy.value) {
    adapterImports.push('import { createPrivyAdapter } from "@xrpl-wallet-kit/adapter-privy"')
    adapterRegistrations.push([
      'manager.register(createPrivyAdapter({',
      '  appId: "YOUR_PUBLIC_PRIVY_APP_ID",',
      '  redirectUri: new URL("/wallet/privy", window.location.origin).href,',
      '}))',
    ].join('\n'))
  }
  const imports = adapterImports.length ? adapterImports.join('\n') + '\n\n' : ''
  const registrations = adapterRegistrations.length ? '\n' + adapterRegistrations.join('\n') : ''
  const managerSnippet = `${imports}const manager = createWalletClient({\n  network: "${selectedNetwork.value}",\n  wallets: [\n${walletLines}\n  ],${credentials}${feeConfig}\n})${registrations}`
  const modalSnippet = `const modal = new WalletModal({\n  manager,${themeModeLine}${themeNameLine}${layoutLine}${sizeLine}${themePart}\n})`

  const btnLines: string[] = []
  if (config.mode !== 'light') btnLines.push(`  themeMode: "${config.mode}",`)
  if (sdkThemeName) btnLines.push(`  themeName: "${sdkThemeName}",`)
  if (config.btnVariant !== 'default') btnLines.push(`  variant: "${config.btnVariant}",`)
  if (config.btnSize    !== 'md')      btnLines.push(`  size: "${config.btnSize}",`)

  const btnSnippet = btnLines.length
    ? `\n\nconst button = new WalletButtonController({\n  manager,\n  modal,\n${btnLines.join('\n')}\n})\nbutton.mount('#connect-btn')`
    : ''

  return managerSnippet + '\n\n' + modalSnippet + btnSnippet
})

async function copyCode() {
  try {
    await navigator.clipboard.writeText(codeSnippet.value)
    copied.value = true
    setTimeout(() => { copied.value = false }, 2000)
  } catch {}
}

// ── IIFE loader ───────────────────────────────────────────────
async function loadKit(): Promise<void> {
  kitBundle = await loadWalletKit()
  kitLoaded.value = true
}

let createPreviewClaspAdapter: Awaited<ReturnType<typeof loadClaspAdapterFactory>> | undefined

function buildMockManager() {
  if (!kitBundle) return null
  const claspFactory = includesClasp.value ? createPreviewClaspAdapter : undefined
  const key = `${selectedNetwork.value}:${selectedWalletIds.value.join(',')}:${Boolean(claspFactory)}`
  if (previewManager && key === previewManagerKey) return previewManager
  if (previewManager) {
    void previewManager.disconnect().catch((error: unknown) => {
      console.warn('Theme Builder: failed to disconnect previous preview', error)
    })
    previewManager.destroy()
    previewManager = null
  }
  previewManager = kitBundle.createWalletClient({
    network: selectedNetwork.value,
    wallets: builtInWalletIds.value,
    xamanClientId: '1c7dfba7-aadd-4b03-bafb-ca5c8f84bb4f',
    walletConnectProjectId: '7e0944cf9202885569eb41182016baed',
    preflight: { maxFeeDrops: '50000' },
    storage: 'memory',
    autoReconnect: includesPrivy.value,
  })
  if (claspFactory) {
    previewManager.register(claspFactory())
  }
  if (includesPrivy.value) {
    const manager = previewManager
    manager.register(createThemeBuilderPrivyAdapter(kitBundle, {
      appId: privyPreviewAppId,
      redirectUri: new URL(import.meta.env.BASE_URL + 'docs/theme-builder', location.origin).href,
      onDisconnected: () => manager.emitDisconnected('privy'),
    }))
  }
  previewManagerKey = key
  return previewManager
}

function handlePrivyPreviewClick(event: MouseEvent) {
  if (!(event.target instanceof Element) || !event.target.closest('button[data-wallet-id="privy"]')) return
  try { sessionStorage.setItem(privyPreviewNetworkKey, selectedNetworkType.value) } catch {}
}
function getSdkThemeName(): string | undefined {
  return config.themeName === 'default' || config.themeName === 'light'
    ? undefined
    : config.themeName
}

function renderPreview() {
  if (!kitBundle || !mountRef.value) return

  cancelPreviewFrames()
  inlineObserverCleanup?.()
  inlineObserverCleanup = null
  if (inlineObserver) { inlineObserver.disconnect(); inlineObserver = null }
  if (buttonInstance) { try { buttonInstance.destroy() } catch {}; buttonInstance = null }
  if (modalInstance)  { try { modalInstance.destroy()  } catch {}; modalInstance  = null }

  const mount = mountRef.value
  mount.removeEventListener('click', handlePrivyPreviewClick, true)
  mount.addEventListener('click', handlePrivyPreviewClick, true)
  mount.classList.toggle('tb-layout-auto', config.layout === 'auto')
  mount.innerHTML = ''
  mount.style.position = 'relative'

  const { WalletModal, WalletButtonController } = kitBundle
  void interactionPreviewManager?.destroy()
  interactionPreviewManager = null
  const state = previewState.value
  const manager = state === 'otp' || state === 'payment'
    ? (interactionPreviewManager = createInteractionPreview(state))
    : buildMockManager()
  if (!manager) return
  const sdkThemeName = getSdkThemeName()

  const btnWrap = document.createElement('div')
  btnWrap.className = 'tb-connect-slot'
  btnWrap.style.cssText = isCompactPage.value
    ? 'display:flex;align-items:center;justify-content:center;padding:12px 16px 10px;'
    : 'display:flex;align-items:center;justify-content:center;padding:32px 24px 16px;'
  mount.appendChild(btnWrap)

  const themeObj: Record<string, string | number> = {
    accent:       config.accent,
    radius:       config.radius,
    walletRadius: config.walletRadius,
  }
  if (config.accentText) themeObj.accentText = config.accentText
  if (config.success)    themeObj.success    = config.success
  if (config.error)      themeObj.error      = config.error
  if (config.background) themeObj.background = config.background
  if (config.foreground) themeObj.foreground = config.foreground
  if (config.muted)      themeObj.muted      = config.muted
  if (config.surface)    themeObj.surface     = config.surface
  if (config.surfaceHover) themeObj.surfaceHover = config.surfaceHover
  if (config.border)     themeObj.border      = config.border
  if (config.overlay)    themeObj.overlay     = config.overlay
  if (config.overlayBlur) themeObj.overlayBlur = config.overlayBlur
  if (config.spinnerTrail) themeObj.spinnerTrail = config.spinnerTrail
  if (config.headerBackground) themeObj.headerBackground = config.headerBackground
  if (config.fontFamily) themeObj.fontFamily  = config.fontFamily

  modalInstance = new WalletModal({
    manager,
    layout:    config.layout as any,
    size:      config.size   as any,
    themeName: sdkThemeName as any,
    themeMode: config.mode   as any,
    theme:     themeObj,
    mount,
  })

  // Persistent observer: moves every overlay SDK creates (incl. internal nav) into preview frame
  const isMobile = previewDevice.value === 'mobile' && !isCompactPage.value
  inlineObserver = setupInlineObserver(mount, isMobile)

  buttonInstance = new WalletButtonController({
    manager,
    modal:     modalInstance,
    accountPanelMount: mount,
    themeName: sdkThemeName as any,
    themeMode: config.mode     as any,
    variant:   config.btnVariant as any,
    size:      config.btnSize  as any,
    theme: themeObj,
  })
  buttonInstance.mount(btnWrap)

  // Auto-open the modal for unconnected previews; preserve connected sessions
  // across theme/layout changes so controls can be tuned in the real account state.
  schedulePreviewFrame(() => {
    try {
      if (manager.getSession?.()) return
      modalInstance?.open()
      schedulePreviewFrame(() => replayModalState(manager))
    } catch {}
  })
}

function replayModalState(manager: any) {
  if (!modalInstance || !manager) return
  const adapterId = selectedWalletIds.value[0]
  try {
    if (previewState.value === 'otp' || previewState.value === 'payment') {
      manager.emit?.('connecting', { adapterId: 'theme-preview', recovering: false })
    } else if (previewState.value === 'connecting') {
      manager.emit?.('connecting', { adapterId, recovering: false })
    } else if (previewState.value === 'error') {
      manager.emit?.('connecting', { adapterId, recovering: false })
      schedulePreviewFrame(() => {
        manager.emit?.('error', {
          adapterId,
          error: { message: 'Wallet request failed. Please check the wallet and try again.' },
        })
      })
    }
  } catch {}
}

function createInteractionPreview(state: 'otp' | 'payment') {
  const noop = () => {}
  const interaction = state === 'otp' ? {
    kind: 'code', title: 'Enter confirmation code', submitLabel: 'Verify code',
    fields: [{ name: 'code', label: 'Confirmation code', type: 'text', autocomplete: 'one-time-code', inputMode: 'numeric', codeLength: 6 }],
    submit: noop, cancel: noop,
  } : {
    kind: 'review', title: 'Review payment', submitLabel: 'Confirm payment',
    details: [
      { label: 'Network', value: 'XRPL Testnet' },
      { label: 'Amount', value: '1.25 XRP' },
      { label: 'Destination', value: 'rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh' },
      { label: 'Network fee', value: '0.000012 XRP' },
    ],
    submit: noop, cancel: noop,
  }
  return kitBundle.createWalletClient({
    network: 'testnet', storage: 'memory',
    adapters: [{
      adapterApiVersion: '1.2',
      metadata: { id: 'theme-preview', name: state === 'otp' ? 'Privy' : 'Payment preview', type: 'embedded' },
      capabilities: { connect: true },
      async connect() { throw new Error('This preview uses sample data.') },
      onInteraction(listener: (value: typeof interaction) => void) { listener(interaction); return noop },
    }],
  })
}

// ── Inline containment (persistent: catches every internal SDK mount() call) ──

/** WalletModal overlay — class: xwk-overlay, inner: .xwk-modal */
function applyOverlayContainment(overlay: HTMLElement, container: HTMLElement, isMobile: boolean) {
  if (overlay.parentElement !== container) container.appendChild(overlay)

  Object.assign(overlay.style, {
    position:        'relative',
    inset:           'unset',
    zIndex:          '1',
    backgroundColor: 'transparent',
    width:           '100%',
  })

  if (isMobile) {
    // flex:1 fills remaining height in mount (after btnWrap) — not height:100% which would overflow
    Object.assign(overlay.style, {
      display:        'flex',
      flexDirection:  'column',
      justifyContent: 'flex-end',
      alignItems:     'stretch',
      flex:           '1',
      height:         'unset',
      minHeight:      'unset',
      padding:        '0',
      overflowY:      'hidden',
    })
    const applyModal = () => {
      const modal = overlay.querySelector('.xwk-modal') as HTMLElement | null
      if (!overlay.isConnected) return
      if (!modal) return
      Object.assign(modal.style, {
        width:                   '100%',
        maxWidth:                'none',
        // Let SDK height logic control vertical size, but cap at container
        maxHeight:               '100%',
        borderBottomLeftRadius:  '0',
        borderBottomRightRadius: '0',
        borderBottom:            'none',
        borderLeft:              'none',
        borderRight:             'none',
        transform:               'none',
      })
    }
    schedulePreviewFrame(applyModal)
  } else {
    Object.assign(overlay.style, {
      display:    'grid',
      placeItems: 'start center',
      minHeight:  '520px',
      padding:    '32px 16px 24px',
    })
  }
}

/** WalletButton account panel portal — class: xwk-account-portal
 *  Structure: xwk-account-portal > xwk-account-overlay (position:fixed) > xwk-account-panel-modal
 *  Always appended to document.body. Must fix ALL 3 layers.
 *  Called on initial containment AND re-called on every portal re-render (QR view, back button). */
function applyPortalInnerStyles(
  portal:   HTMLElement,
  backdrop: HTMLElement,
  panel:    HTMLElement,
  isMobile: boolean,
) {
  // Always: un-fix backdrop + clear overlay tint
  Object.assign(backdrop.style, {
    position:   'relative',
    inset:      'unset',
    background: 'transparent',
  })

  if (isMobile) {
    // flex:1 fills remaining height in mount (after btnWrap)
    Object.assign(portal.style, {
      flex:          '1',
      height:        'unset',
      minHeight:     'unset',
      display:       'flex',
      flexDirection: 'column',
    })
    // Backdrop fills portal → align-items:flex-end pushes panel to bottom
    Object.assign(backdrop.style, {
      width:          '100%',
      flex:           '1',
      height:         'unset',
      display:        'flex',
      alignItems:     'flex-end',
      justifyContent: 'stretch',
      padding:        '0',
    })
    // Panel: full-width bottom sheet, no border-radius at bottom
    Object.assign(panel.style, {
      width:                   '100%',
      maxWidth:                'none',
      maxHeight:               '100%',
      borderBottomLeftRadius:  '0',
      borderBottomRightRadius: '0',
      borderBottom:            'none',
      borderLeft:              'none',
      borderRight:             'none',
      transform:               'none',
    })
  } else {
    // Desktop: portal as grid, backdrop transparent pass-through
    Object.assign(portal.style, {
      minHeight:  '520px',
      display:    'grid',
      placeItems: 'start center',
      padding:    '32px 16px 24px',
    })
    Object.assign(backdrop.style, { display: 'contents' })
  }
}

function applyPortalContainment(portal: HTMLElement, container: HTMLElement, isMobile: boolean) {
  if (portal.parentElement !== container) container.appendChild(portal)

  Object.assign(portal.style, {
    position: 'relative',
    inset:    'unset',
    zIndex:   '1',
    width:    '100%',
  })

  const applyInner = () => {
    const backdrop = portal.querySelector('.xwk-account-overlay') as HTMLElement | null
    const panel    = portal.querySelector('.xwk-account-panel-modal') as HTMLElement | null
    if (!portal.isConnected || !backdrop || !panel) return
    applyPortalInnerStyles(portal, backdrop, panel, isMobile)
  }
  schedulePreviewFrame(applyInner)
}

function setupInlineObserver(container: HTMLElement, isMobile: boolean): MutationObserver {
  // Older CDN bundles portal to body. Only contain a portal opened by this preview.
  let previewInteraction = false
  const onPreviewClick = () => {
    previewInteraction = true
    schedulePreviewFrame(() => { previewInteraction = false })
  }
  container.addEventListener('click', onPreviewClick, true)
  inlineObserverCleanup = () => container.removeEventListener('click', onPreviewClick, true)
  // Watch BOTH container and document.body:
  // - WalletModal overlay (.xwk-overlay): SDK → appends to options.mount (container) ✓
  // - WalletButton account portal (.xwk-account-portal): always goes to document.body
  // - Portal inner refresh (.xwk-account-overlay): portal.innerHTML replaced on QR/back →
  //   new overlay added to portal childList — caught by per-portal observe below
  const mo = new MutationObserver((mutations) => {
    for (const mut of mutations) {
      for (const node of Array.from(mut.addedNodes)) {
        if (!(node instanceof HTMLElement)) continue

        if (node.classList.contains('xwk-overlay') && container.contains(node)) {
          applyOverlayContainment(node, container, isMobile)

        } else if (node.classList.contains('xwk-account-portal') && (container.contains(node) || previewInteraction)) {
          applyPortalContainment(node, container, isMobile)
          // Also watch this portal's direct children so QR/back re-renders are caught
          mo.observe(node, { childList: true })

        } else if (node.classList.contains('xwk-account-overlay')) {
          // Portal innerHTML was replaced (QR view, back button) — re-apply inner styles
          const portal = node.parentElement
          if (portal?.classList.contains('xwk-account-portal') && container.contains(portal)) {
            const panel = node.querySelector('.xwk-account-panel-modal') as HTMLElement | null
            if (panel) {
              applyPortalInnerStyles(portal, node, panel, isMobile)
            } else {
              // panel not yet in DOM — rAF fallback
              schedulePreviewFrame(() => {
                const p = node.querySelector('.xwk-account-panel-modal') as HTMLElement | null
                if (p) applyPortalInnerStyles(portal, node, p, isMobile)
              })
            }
          }
        }
      }
    }
  })
  mo.observe(container, { childList: true })
  mo.observe(document.body, { childList: true })

  // Catch elements already in DOM at observer start (auto-open, leftover from previous render)
  for (const el of Array.from(container.querySelectorAll('.xwk-overlay')) as HTMLElement[]) {
    applyOverlayContainment(el, container, isMobile)
  }
  for (const el of Array.from(container.querySelectorAll('.xwk-account-portal')) as HTMLElement[]) {
    applyPortalContainment(el, container, isMobile)
    mo.observe(el, { childList: true })
  }

  return mo
}

watch(config, () => { if (kitLoaded.value) queuePreview() }, { deep: true })
watch(() => kitLoaded.value && includesClasp.value, async (shouldLoad, _, onCleanup) => {
  if (!shouldLoad || createPreviewClaspAdapter) return
  let active = true
  onCleanup(() => { active = false })
  claspLoadFailed.value = false
  try {
    const factory = await loadClaspAdapterFactory(kitBundle)
    if (!active) return
    createPreviewClaspAdapter = factory
    queuePreview()
  } catch (error) {
    if (!active) return
    claspLoadFailed.value = true
    console.warn('Theme Builder: Clasp preview adapter not available', error)
  }
})
watch(selectedWalletIds, () => { if (kitLoaded.value) queuePreview() }, { deep: true })
watch(selectedNetwork, () => { if (kitLoaded.value) queuePreview() })
watch(previewState, () => { if (kitLoaded.value) queuePreview() })
watch(previewDevice, async () => {
  if (kitLoaded.value) {
    await nextTick()   // wait for phone/plain frame DOM swap
    renderPreview()
  }
})

onMounted(async () => {
  try {
    const network = sessionStorage.getItem(privyPreviewNetworkKey)
    if (network === 'mainnet' || network === 'testnet') selectedNetworkType.value = network
  } catch {}
  const params = new URLSearchParams(window.location.search)
  const chain = params.get('chain')
  if (chain === 'xrpl' || chain === 'xahau') selectedChain.value = chain
  try {
    compactPageQuery = window.matchMedia('(max-width: 900px)')
    syncCompactPage(compactPageQuery)
    compactPageQuery.addEventListener('change', syncCompactPage)
    await loadKit()
    renderPreview()
    if (params.has('privy_oauth_code') || params.has('privy_oauth_error')) {
      const privy = previewManager?.getAdapter?.('privy')
      if (await privy?.canRecoverSession?.()) await previewManager?.autoReconnect?.()
    }
  } catch (e) {
    loadError.value = 'Wallet preview could not load. Please reload the page.'
    console.warn('Theme Builder: XRPL Wallet Kit not available', e)
  }
})

onUnmounted(() => {
  mountRef.value?.removeEventListener('click', handlePrivyPreviewClick, true)
  compactPageQuery?.removeEventListener('change', syncCompactPage)
  compactPageQuery = null
  cancelPreviewFrames()
  inlineObserverCleanup?.()
  inlineObserverCleanup = null
  previewManager?.destroy()
  previewManager = null
  void interactionPreviewManager?.destroy()
  interactionPreviewManager = null
  if (inlineObserver) { inlineObserver.disconnect(); inlineObserver = null }
  if (buttonInstance) { try { buttonInstance.destroy() } catch {} }
  if (modalInstance)  { try { modalInstance.destroy()  } catch {} }
})
</script>

<style scoped>
/* ── Root: full-screen overlay (covers VitePress nav + sidebar) ── */
.tb-root {
  position: fixed;
  inset: 0;
  z-index: 100;
  overflow-y: auto;
  background: var(--vp-c-bg);
  font-family: var(--vp-font-family-base);
}

/* ── Topbar ──────────────────────────────────────────────────── */
.tb-topbar {
  position: sticky;
  top: 0;
  z-index: 10;
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 0 24px;
  height: 48px;
  background: var(--vp-c-bg);
  border-bottom: 1px solid var(--vp-c-border);
}

.tb-back-btn {
  font-size: 13px;
  font-weight: 500;
  color: var(--vp-c-brand-1);
  background: none;
  border: none;
  cursor: pointer;
  padding: 4px 8px;
  border-radius: 6px;
  transition: background 0.15s;
}
.tb-back-btn:hover { background: var(--vp-c-brand-soft); }

.tb-brand {
  font-size: 13px;
  font-weight: 600;
  color: var(--vp-c-text-2);
}

/* ── Inner scrollable content ────────────────────────────────── */
.tb-inner {
  max-width: 1400px;
  margin: 0 auto;
  padding: 32px 24px 80px;
}

/* ── Header ──────────────────────────────────────────────────── */
.tb-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 16px;
  margin-bottom: 28px;
}

.tb-title {
  font-size: 28px;
  font-weight: 700;
  color: var(--vp-c-text-1);
  margin: 0 0 4px;
}

.tb-subtitle {
  font-size: 14px;
  color: var(--vp-c-text-2);
  margin: 0;
}

.tb-presets {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.tb-presets-mobile { display: none; }

.tb-control-tabs { display: none; }

.tb-presets-label {
  font-size: 11px;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: var(--vp-c-text-3);
}

.tb-preset-btn {
  padding: 6px 14px;
  border-radius: 8px;
  border: 1px solid var(--vp-c-border);
  background: var(--vp-c-bg);
  color: var(--vp-c-text-1);
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.15s;
}
.tb-preset-btn:hover,
.tb-preset-btn.active {
  background: var(--vp-c-brand-soft);
  border-color: var(--vp-c-brand-1);
  color: var(--vp-c-brand-1);
  font-weight: 600;
}

/* ── Main 2-column ───────────────────────────────────────────── */
.tb-main {
  display: grid;
  grid-template-columns: 260px minmax(0, 1fr);
  gap: 24px;
  align-items: start;
}

@media (max-width: 900px) {
  .tb-inner { padding: 24px 16px 56px; }
  .tb-header { margin-bottom: 20px; }
  .tb-presets-desktop { display: none; }
  .tb-main { grid-template-columns: minmax(0, 1fr); gap: 18px; }
  .tb-preview-col { order: -1; gap: 10px; }
  .tb-controls {
    position: static;
    max-height: none;
    overflow: visible;
  }
  .tb-presets-mobile {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    align-items: center;
    gap: 10px;
    padding: 8px 10px;
    border-bottom: 1px solid var(--vp-c-border);
  }
  .tb-preset-select {
    min-height: 34px;
    padding-block: 5px;
  }
  .tb-control-tabs {
    display: grid;
    grid-template-columns: repeat(5, minmax(0, 1fr));
    gap: 4px;
    padding: 6px;
    border-bottom: 1px solid var(--vp-c-border);
    background: var(--vp-c-bg-mute);
  }
  .tb-control-tab {
    min-width: 0;
    min-height: 36px;
    padding: 6px 4px;
    border: 0;
    border-radius: 6px;
    background: transparent;
    color: var(--vp-c-text-2);
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
  }
  .tb-control-tab.active {
    background: var(--vp-c-bg);
    color: var(--vp-c-brand-1);
    box-shadow: 0 0 0 1px var(--vp-c-border);
  }
  .tb-control-tab:focus-visible {
    outline: 2px solid var(--vp-c-brand-1);
    outline-offset: 1px;
  }
  .tb-controls > .tb-group .tb-group-hd { display: none; }
  .tb-controls > .tb-group .tb-group-bd { padding: 14px; }
  .tb-group-colors .tb-group-bd {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 12px 10px;
  }
  .tb-group-colors .tb-section:first-child { grid-column: 1 / -1; }
  .tb-view-toggle { display: none; }
  .tb-preview-col .tb-preview-bar { display: none; }
  .tb-preview-col .tb-state-samples { display: none; }
  .tb-preview-outer { justify-content: stretch; }
  .tb-preview-outer.tb-mobile .tb-preview-frame { width: 100%; }
  .tb-preview-col .tb-preview-frame {
    min-height: 0;
    overflow: visible;
    border: 0;
    border-radius: 0;
    background: transparent;
    isolation: auto;
    transform: none;
  }
  .tb-code-panel { margin-top: 18px; }
}

@media (max-width: 420px) {
  .tb-topbar { padding: 0 12px; }
  .tb-inner { padding-inline: 12px; }
  .tb-title { font-size: 25px; }
  .tb-state-toggle {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    width: 100%;
  }
  .tb-state-btn { min-width: 0; padding-inline: 8px; }
  .tb-preset-btn { padding-inline: 11px; }
  .tb-control-tabs { grid-template-columns: repeat(3, minmax(0, 1fr)); }
}

/* ── Controls sidebar ────────────────────────────────────────── */
.tb-controls {
  container: theme-controls / inline-size;
  background: var(--vp-c-bg-soft);
  border: 1px solid var(--vp-c-border);
  border-radius: 12px;
  overflow: hidden;
  position: sticky;
  top: 64px;
  max-height: calc(100vh - 80px);
  overflow-y: auto;
}

/* ── Accordion group ─────────────────────────────────────────── */
.tb-group {
  border-bottom: 1px solid var(--vp-c-border);
}
.tb-group:last-child { border-bottom: none; }

.tb-group-hd {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 6px 14px;
  background: none;
  border: none;
  cursor: pointer;
  font-size: 11px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: var(--vp-c-text-1);
  text-align: left;
  transition: background 0.15s;
}
.tb-group-hd:hover { background: var(--vp-c-bg-mute); }

.tb-arrow {
  font-size: 12px;
  transition: transform 0.2s;
  display: inline-block;
  color: var(--vp-c-text-3);
}
.tb-arrow.open { transform: rotate(0deg); }
.tb-arrow:not(.open) { transform: rotate(-90deg); }

.tb-group-bd {
  padding: 0 14px 10px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

/* ── Section ─────────────────────────────────────────────────── */
.tb-section {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.tb-section-title {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 10px;
  font-weight: 500;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--vp-c-text-3);
}

.tb-value {
  font-size: 11px;
  font-weight: 500;
  color: var(--vp-c-brand-1);
  font-family: var(--vp-font-family-mono);
  text-transform: none;
  letter-spacing: 0;
}

/* ── Chips ───────────────────────────────────────────────────── */
.tb-chips { display: flex; flex-wrap: wrap; gap: 6px; }

.tb-chip {
  padding: 3px 9px;
  border-radius: 5px;
  border: 1px solid var(--vp-c-border);
  background: var(--vp-c-bg);
  color: var(--vp-c-text-1);
  font-size: 11px;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.15s;
}
.tb-chip:hover { border-color: var(--vp-c-brand-1); color: var(--vp-c-brand-1); }
.tb-chip.active {
  background: var(--vp-c-brand-soft);
  border-color: var(--vp-c-brand-1);
  color: var(--vp-c-brand-1);
  font-weight: 600;
}

/* ── Swatches ────────────────────────────────────────────────── */
.tb-swatches { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; }

.tb-swatch {
  width: 18px; height: 18px;
  border-radius: 50%;
  border: 2px solid transparent;
  cursor: pointer;
  transition: transform 0.15s, border-color 0.15s;
}
.tb-swatch:hover { transform: scale(1.15); }
.tb-swatch.active { border-color: var(--vp-c-text-1); transform: scale(1.15); }

.tb-color-input {
  width: 22px; height: 22px;
  border-radius: 50%;
  border: 1px solid var(--vp-c-border);
  padding: 1px; cursor: pointer; background: none;
}

/* ── Range ───────────────────────────────────────────────────── */
.tb-range { width: 100%; accent-color: var(--vp-c-brand-1); }

/* ── Color row (picker + text + reset) ───────────────────────── */
.tb-color-row { display: flex; align-items: center; gap: 6px; }

.tb-color-text {
  flex: 1; min-width: 0;
  font-size: 11px;
  font-family: var(--vp-font-family-mono);
  color: var(--vp-c-text-1);
  background: var(--vp-c-bg);
  border: 1px solid var(--vp-c-border);
  border-radius: 5px;
  padding: 3px 6px;
  outline: none;
}
.tb-color-text::placeholder { color: var(--vp-c-text-3); }

.tb-reset-btn {
  flex-shrink: 0;
  width: 18px; height: 18px;
  border-radius: 50%;
  border: 1px solid var(--vp-c-border);
  background: var(--vp-c-bg-mute);
  color: var(--vp-c-text-3);
  font-size: 9px;
  cursor: pointer;
  display: flex; align-items: center; justify-content: center;
  padding: 0; transition: all 0.15s;
}
.tb-reset-btn:hover { border-color: #dc2626; color: #dc2626; }

/* ── Preview column ──────────────────────────────────────────── */
.tb-preview-col { display: flex; flex-direction: column; gap: 16px; }

.tb-preview-bar {
  display: flex;
  justify-content: space-between;
  gap: 10px;
  align-items: center;
  flex-wrap: wrap;
}

.tb-view-toggle,
.tb-state-toggle {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}

.tb-view-btn {
  min-height: 32px;
  padding: 5px 14px;
  border-radius: 8px;
  border: 1px solid var(--vp-c-border);
  background: var(--vp-c-bg);
  color: var(--vp-c-text-2);
  font-size: 12px;
  cursor: pointer;
  transition: all 0.15s;
}
.tb-view-btn.active,
.tb-view-btn:hover {
  border-color: var(--vp-c-brand-1);
  color: var(--vp-c-brand-1);
  background: var(--vp-c-brand-soft);
}

.tb-state-btn {
  min-width: 78px;
}

.tb-preview-outer { display: flex; justify-content: center; }
.tb-preview-outer.tb-desktop .tb-preview-frame { width: 100%; }
.tb-preview-outer.tb-mobile  .tb-preview-frame { width: 390px; max-width: 100%; }

.tb-preview-frame {
  border: 1px solid var(--vp-c-border);
  border-radius: 14px;
  overflow: hidden;
  min-height: 540px;
  transition: width 0.25s ease;
  isolation: isolate;
  transform: translateZ(0);
}

.tb-dark-bg  { background: #111827; }
.tb-light-bg { background: #f8fafc; }

.tb-mount { position: relative; min-height: 540px; }

.tb-state-samples {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
  font-family: var(--tb-kit-font);
}

.tb-state-sample {
  display: grid;
  grid-template-columns: 28px minmax(0, 1fr);
  align-items: center;
  gap: 10px;
  min-height: 58px;
  padding: 10px 12px;
  border: 1px solid var(--tb-kit-border);
  border-radius: var(--tb-kit-radius);
  background: var(--tb-kit-surface);
  color: var(--tb-kit-text);
  transition: background-color .16s ease, border-color .16s ease;
}

.tb-state-sample:hover {
  background: var(--tb-kit-surface-hover);
}

.tb-state-sample strong,
.tb-state-sample span {
  display: block;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.tb-state-sample strong {
  font-size: 13px;
  font-weight: 650;
  line-height: 1.2;
}

.tb-state-sample span {
  color: var(--tb-kit-muted);
  font-size: 12px;
  line-height: 1.35;
}

.tb-state-sample-error {
  border-color: color-mix(in srgb, var(--tb-kit-error) 28%, var(--tb-kit-border));
}

.tb-state-dot {
  align-items: center;
  border-radius: 999px;
  box-sizing: border-box;
  display: inline-flex;
  height: 28px;
  justify-content: center;
  position: relative;
  width: 28px;
}

.tb-state-dot::before {
  border-radius: inherit;
  content: "";
  height: 10px;
  width: 10px;
}

.tb-state-dot-accent {
  background: color-mix(in srgb, var(--tb-kit-accent) 14%, var(--tb-kit-bg));
}

.tb-state-dot-accent::before {
  background: var(--tb-kit-accent);
}

.tb-state-dot-accent::after {
  animation: tb-state-pulse 1.4s ease-out infinite;
  border: 1px solid var(--tb-kit-accent);
  border-radius: inherit;
  content: "";
  inset: 6px;
  opacity: .42;
  position: absolute;
}

.tb-state-dot-success {
  background: color-mix(in srgb, var(--tb-kit-success) 14%, var(--tb-kit-bg));
}

.tb-state-dot-success::before {
  background: var(--tb-kit-success);
}

.tb-state-dot-error {
  background: color-mix(in srgb, var(--tb-kit-error) 14%, var(--tb-kit-bg));
}

.tb-state-dot-error::before {
  background: var(--tb-kit-error);
}

@keyframes tb-state-pulse {
  0% { opacity: .42; transform: scale(.8); }
  80%, 100% { opacity: 0; transform: scale(1.75); }
}

/* ── Code panel ──────────────────────────────────────────────── */
.tb-code-panel {
  margin-top: 28px;
  border: 1px solid var(--vp-c-border);
  border-radius: 12px;
  overflow: hidden;
  background: var(--vp-c-bg-soft);
}

.tb-code-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 16px;
  background: var(--vp-c-bg-mute);
  border-bottom: 1px solid var(--vp-c-border);
}

.tb-code-label {
  font-size: 11px;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: var(--vp-c-text-2);
}

.tb-copy-btn {
  font-size: 12px;
  font-weight: 600;
  padding: 4px 18px;
  border-radius: 6px;
  border: 1px solid var(--vp-c-brand-1);
  background: var(--vp-c-brand-1);
  color: #fff;
  cursor: pointer;
  transition: opacity 0.15s;
}
.tb-copy-btn:hover { opacity: 0.85; }

.tb-code {
  margin: 0;
  padding: 20px;
  font-size: 13px;
  line-height: 1.7;
  font-family: var(--vp-font-family-mono);
  color: var(--vp-c-text-1);
  white-space: pre;
  overflow-x: auto;
}

/* ── Select / dropdown ───────────────────────────────────────── */
.tb-select {
  width: 100%;
  padding: 4px 26px 4px 8px;
  border-radius: 6px;
  border: 1px solid var(--vp-c-border);
  background: var(--vp-c-bg);
  color: var(--vp-c-text-1);
  font-size: 12px;
  font-family: var(--vp-font-family-base);
  cursor: pointer;
  outline: none;
  appearance: none;
  -webkit-appearance: none;
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='6' viewBox='0 0 10 6'%3E%3Cpath fill='%236b7280' d='M0 0l5 6 5-6z'/%3E%3C/svg%3E");
  background-repeat: no-repeat;
  background-position: right 9px center;
  transition: border-color 0.15s;
}
.tb-controls :is(button, select, input, summary):focus-visible {
  outline: 2px solid var(--vp-c-text-1);
  outline-offset: -2px;
}
.tb-controls select:focus:not(:focus-visible) { outline: none; }
@container theme-controls (max-width: 380px) {
  .tb-control-tabs { grid-template-columns: repeat(3, minmax(0, 1fr)); }
}
@media (any-pointer: coarse) {
  .tb-control-tab, .tb-controls select, .tb-controls .tb-text-btn { min-height: 44px; }
}
.tb-select:hover { border-color: var(--vp-c-brand-1); }

/* ── Phone bezel (mobile preview) ───────────────────────────── */
.tb-phone {
  width: 390px;
  max-width: 100%;
  background: #4a4a50;
  border-radius: 46px;
  padding: 10px;
  box-shadow:
    inset 0 0 0 1px rgba(255,255,255,0.13),
    0 0 0 1px rgba(0,0,0,0.55),
    0 18px 60px rgba(0,0,0,0.22),
    0 4px 12px rgba(0,0,0,0.16);
  position: relative;
}

/* Side buttons (decorative) */
.tb-phone::before {
  content: '';
  position: absolute;
  left: -2px;
  top: 90px;
  width: 2px;
  height: 26px;
  background: #5a5a60;
  border-radius: 2px 0 0 2px;
  box-shadow: 0 36px 0 #5a5a60, 0 70px 0 #5a5a60;
}
.tb-phone::after {
  content: '';
  position: absolute;
  right: -2px;
  top: 112px;
  width: 2px;
  height: 56px;
  background: #5a5a60;
  border-radius: 0 2px 2px 0;
}

.tb-phone-screen {
  border-radius: 37px;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  /* Fixed height so the phone frame never jumps with content changes */
  height: 760px;
}

/* ── Status bar (inline: time | island | icons) ── */
.tb-phone-top {
  flex-shrink: 0;
  padding: 5px 20px 4px;
  display: flex;
  align-items: center;
}

.tb-phone-sb {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 4px;
  width: 100%;
  height: 22px; /* fixed row height so island clips exactly to row */
}

/* Island sits in the center between time and icons */
.tb-phone-island {
  width: 68px;
  height: 20px;
  background: #000;
  border-radius: 12px;
  flex-shrink: 0;
}

.tb-phone-time {
  font-size: 11px;
  font-weight: 700;
  line-height: 1;
  color: var(--vp-c-text-1);
  font-variant-numeric: tabular-nums;
  min-width: 28px;
}

.tb-phone-right {
  display: flex;
  align-items: center;
  gap: 4px;
  min-width: 28px;
  justify-content: flex-end;
}

/* Signal bars */
.tb-sig {
  display: inline-flex;
  align-items: flex-end;
  gap: 1.5px;
}
.tb-sig span {
  display: block;
  width: 2px;
  background: var(--vp-c-text-1);
  border-radius: 1px;
}
.tb-sig span:nth-child(1) { height: 3px; }
.tb-sig span:nth-child(2) { height: 5px; }
.tb-sig span:nth-child(3) { height: 7px; }
.tb-sig span:nth-child(4) { height: 9px; }

/* WiFi icon */
.tb-ico {
  width: 11px;
  height: 9px;
  color: var(--vp-c-text-1);
  display: block;
}

/* Battery */
.tb-batt {
  display: inline-flex;
  align-items: center;
  width: 18px;
  height: 10px;
  border: 1px solid var(--vp-c-text-1);
  border-radius: 2px;
  padding: 1px;
  position: relative;
}
.tb-batt::after {
  content: '';
  position: absolute;
  right: -4px;
  top: 50%;
  transform: translateY(-50%);
  width: 2px;
  height: 5px;
  background: var(--vp-c-text-1);
  border-radius: 0 1px 1px 0;
}
.tb-batt-fill {
  display: block;
  width: 75%;
  height: 100%;
  background: #34c759;
  border-radius: 1px;
}

/* ── Content & home bar ── */
.tb-phone-btm {
  flex-shrink: 0;
  padding: 8px 0 10px;
  display: flex;
  justify-content: center;
}

.tb-home-bar {
  display: block;
  width: 90px;
  height: 3px;
  background: var(--vp-c-text-1);
  border-radius: 2px;
  opacity: 0.3;
}

/* Override: preview-frame inside phone needs no border-radius/border of its own */
.tb-phone .tb-preview-frame {
  border-radius: 0;
  border: none;
  border-top: 1px solid var(--vp-c-border);
  border-bottom: 1px solid var(--vp-c-border);
  flex: 1;          /* fill remaining height between status bar and home bar */
  min-height: 0;    /* allow shrinking below content size */
  overflow: hidden;
}

/* Mount inside phone fills the frame exactly — flex column so overlay takes remaining space */
.tb-phone .tb-mount {
  height: 100%;
  min-height: 0;
  overflow: hidden;
  display: flex;
  flex-direction: column;
}

/* Mobile outer: center the phone */
.tb-preview-outer.tb-mobile {
  justify-content: center;
}

/* ── Status bar & home bar adapt to kit mode (not VitePress page theme) ── */
/* Dark kit mode → white icons/text */
.tb-dark-bg .tb-phone-time  { color: rgba(255,255,255,0.92); }
.tb-dark-bg .tb-sig span    { background: rgba(255,255,255,0.92); }
.tb-dark-bg .tb-ico         { color: rgba(255,255,255,0.92); }
.tb-dark-bg .tb-batt        { border-color: rgba(255,255,255,0.88); }
.tb-dark-bg .tb-batt::after { background: rgba(255,255,255,0.88); }
.tb-dark-bg .tb-home-bar    { background: rgba(255,255,255,0.8); }

/* Light kit mode → dark icons/text */
.tb-light-bg .tb-phone-time  { color: #111; }
.tb-light-bg .tb-sig span    { background: #111; }
.tb-light-bg .tb-ico         { color: #111; }
.tb-light-bg .tb-batt        { border-color: #111; }
.tb-light-bg .tb-batt::after { background: #111; }
.tb-light-bg .tb-home-bar    { background: #111; }

/* Separator line between status bar and modal content adapts too */
.tb-phone .tb-preview-frame.tb-dark-bg  { border-color: rgba(255,255,255,0.1); }
.tb-phone .tb-preview-frame.tb-light-bg { border-color: rgba(0,0,0,0.1); }

/* ── Inline overlay containment (replaces JS openInlineWorkaround) ─────────
   The SDK always mounts to options.mount (.tb-mount). These CSS rules ensure
   EVERY overlay the SDK creates — including from internal back/nav calls —
   stays contained inside the preview frame, regardless of JS patching. */

/* Base: desktop centered layout */
.tb-mount :deep(.xwk-overlay) {
  position: relative !important;
  inset: unset !important;
  z-index: 1 !important;
  background: transparent !important;
  display: flex !important;
  flex-direction: column !important;
  align-items: center !important;
  justify-content: flex-start !important;
  padding: 0 16px 24px !important;
  min-height: 520px;
  width: 100%;
}

/* Mobile: bottom-sheet layout — mirrors SDK @media(max-width:640px) via class */
.tb-mount.tb-preview-mobile :deep(.xwk-overlay) {
  align-items: flex-end !important;
  justify-content: stretch !important;
  padding: 0 !important;
  min-height: 480px;
}
.tb-mount.tb-preview-mobile :deep(.xwk-modal) {
  width: 100% !important;
  max-width: none !important;
  border-bottom-left-radius: 0 !important;
  border-bottom-right-radius: 0 !important;
  border-bottom: none !important;
  border-left: none !important;
  border-right: none !important;
  transform: none !important;
}

/* ── Wallet selection ────────────────────────────────────────── */
.tb-wallets-summary {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  color: var(--vp-c-text-3);
  font-size: 11px;
}

.tb-text-btn {
  padding: 2px 0;
  border: 0;
  background: transparent;
  color: var(--vp-c-brand-1);
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
}
.tb-text-btn:disabled { color: var(--vp-c-text-3); cursor: default; }
.tb-text-btn:focus-visible { outline: 2px solid var(--vp-c-brand-1); outline-offset: 2px; }

.tb-wallet-options {
  display: grid;
  gap: 0;
}

.tb-wallet-option {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 30px;
  border-top: 1px solid var(--vp-c-border);
  color: var(--vp-c-text-1);
  font-size: 12px;
  cursor: pointer;
}
.tb-wallet-option input {
  width: 15px;
  height: 15px;
  margin: 0;
  accent-color: var(--vp-c-brand-1);
}
.tb-wallet-option:has(input:disabled) { cursor: default; }

@media (max-width: 900px) {
  .tb-group-wallets .tb-group-bd { gap: 10px; }
  .tb-wallet-options { grid-template-columns: repeat(2, minmax(0, 1fr)); column-gap: 14px; }
}

/* On an actual narrow page, show the wallet list as a normal preview block.
   Bottom-sheet positioning remains available in the desktop device simulator. */
.tb-mount.tb-preview-compact {
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-height: 0;
  height: auto;
  overflow: visible;
}

.tb-mount.tb-preview-compact > :deep(.tb-connect-slot) {
  padding: 6px 0 2px !important;
}

.tb-mount.tb-preview-compact :deep(.xwk-overlay) {
  display: block !important;
  min-height: 0 !important;
  padding: 0 6px 14px !important;
}

.tb-mount.tb-preview-compact :deep(.xwk-modal) {
  width: min(100%, 480px) !important;
  max-width: 480px !important;
  max-height: none !important;
  margin: 0 auto !important;
  border: 1px solid var(--tb-kit-border) !important;
  border-radius: var(--tb-kit-modal-radius) !important;
  border-bottom-left-radius: var(--tb-kit-modal-radius) !important;
  border-bottom-right-radius: var(--tb-kit-modal-radius) !important;
  box-shadow: 0 10px 30px rgba(15, 23, 42, 0.10) !important;
  overflow: hidden !important;
  transform: none !important;
}

.tb-dark-bg .tb-mount.tb-preview-compact :deep(.xwk-modal) {
  box-shadow: 0 12px 32px rgba(0, 0, 0, 0.28) !important;
}

.tb-mount.tb-preview-compact :deep(.xwk-header) {
  grid-template-columns: 38px minmax(0, 1fr) 38px;
  padding: 4px 12px;
}

.tb-mount.tb-preview-compact :deep(.xwk-close),
.tb-mount.tb-preview-compact :deep(.xwk-back) {
  height: 38px;
  width: 38px;
}

.tb-mount.tb-preview-compact :deep(.xwk-body) {
  max-height: none;
  padding: 8px 12px 10px;
}

.tb-mount.tb-preview-compact.tb-layout-auto :deep(.xwk-body) {
  max-height: min(480px, calc(100dvh - 220px));
}

.tb-mount.tb-preview-compact :deep(.xwk-grid) { gap: 6px; }

.tb-mount.tb-preview-compact :deep(.xwk-wallet) {
  min-height: 48px;
  padding: 8px 10px;
}

.tb-mount.tb-preview-compact :deep(.xwk-wallet img:not(.xwk-mini-icon)),
.tb-mount.tb-preview-compact :deep(.xwk-icon-fallback) {
  height: 36px;
  width: 36px;
}

.tb-mount.tb-preview-compact :deep(.xwk-footer) { padding: 7px 12px 9px; }
</style>
