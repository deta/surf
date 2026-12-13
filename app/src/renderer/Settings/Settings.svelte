<script lang="ts">
  import { onMount } from 'svelte'
  import { writable } from 'svelte/store'
  import { Icon } from '@deta/icons'
  import { isMac } from '@deta/utils'
  import { SEARCH_ENGINES } from '@deta/utils/browser'
  import { type SettingsWindowTab, type UserSettings } from '@deta/types'
  import { prepareContextMenu } from '@deta/ui'

  import appIcon from '../assets/icon_512.png'
  import NitorelSettings from './components/NitorelSettings.svelte'

  type License = { name: string; version: string; license: string; text: string }

  const REPO_URL = 'https://github.com/chaoticbrainst-stack/nitorel-surf'
  const SITE_URL = 'https://surf.nitorel.com'

  const SEARCH_ENGINE_KEYS = ['google', 'duckduckgo', 'ecosia', 'brave', 'perplexity', 'kagi']
  const searchEngines = SEARCH_ENGINE_KEYS.map((key) =>
    SEARCH_ENGINES.find((e) => e.key === key)
  ).filter(Boolean)
  const engineLabel = (key: string) =>
    key === 'duckduckgo' ? 'DuckDuckGo' : key.charAt(0).toUpperCase() + key.slice(1)

  let version = ''
  let settings: UserSettings | undefined
  let isDarkMode = false

  let showLicenses = false
  let licenses: License[] | null = null
  let licenseState: 'idle' | 'loading' | 'ready' | 'failed' = 'idle'
  let licenseQuery = ''

  const tabParam = new URLSearchParams(window.location.search).get(
    'tab'
  ) as SettingsWindowTab | null
  const activeTab = writable<'nitorel' | 'general'>(tabParam === 'general' ? 'general' : 'nitorel')

  const tabs = [
    { id: 'nitorel', label: 'Nitorel', icon: 'bookmark' },
    { id: 'general', label: 'Genel', icon: 'settings' }
  ] as const

  const save = () => {
    if (settings) window.api.updateUserConfigSettings(settings)
  }

  const applyColorScheme = (scheme: string) => {
    document.documentElement.dataset.colorScheme = scheme
    document.documentElement.style.colorScheme = scheme
  }

  const setDarkMode = (dark: boolean) => {
    if (!settings) return
    isDarkMode = dark
    settings.app_style = dark ? 'dark' : 'light'
    applyColorScheme(settings.app_style)
    save()
  }

  const setMemorySaver = (on: boolean) => {
    if (!settings) return
    settings.memory_saver = on
    save()
  }

  const setSearchEngine = (key: string) => {
    if (!settings) return
    settings.search_engine = key
    save()
  }

  /*
   * The bundled list is ~3 MB with ~1400 entries, repeated per bundle (main, preload,
   * renderer). Rendering it as one <pre> froze the window; parse it once, drop duplicates
   * and show only the names until a single entry is opened.
   */
  const parseLicenses = (raw: string): License[] => {
    const seen = new Map<string, License>()
    for (const block of raw.split(/\n-{3,}\n/)) {
      const name = block.match(/^Name:\s*(.+)$/m)?.[1]?.trim()
      if (!name) continue
      const version = block.match(/^Version:\s*(.+)$/m)?.[1]?.trim() ?? ''
      const key = `${name}@${version}`
      if (seen.has(key)) continue
      const license = block.match(/^License:\s*(.+)$/m)?.[1]?.trim() ?? ''
      const text = block
        .split(/\n={3,}\n/)
        .slice(1)
        .join('\n')
        .trim()
      seen.set(key, { name, version, license, text })
    }
    return [...seen.values()].sort((a, b) => a.name.localeCompare(b.name))
  }

  const loadLicenses = async () => {
    if (licenseState === 'loading' || licenseState === 'ready') return
    licenseState = 'loading'
    try {
      const base = window.api.SettingsWindowEntrypoint.replace(/\/Settings\/settings\.html.*$/, '')
      const res = await fetch(`${base}/assets/dependencies.txt`)
      if (!res.ok) throw new Error(String(res.status))
      licenses = parseLicenses(await res.text())
      licenseState = licenses.length ? 'ready' : 'failed'
    } catch (err) {
      console.error('Could not load licenses', err)
      licenseState = 'failed'
    }
  }

  const toggleLicenses = () => {
    showLicenses = !showLicenses
    if (showLicenses) loadLicenses()
  }

  $: filteredLicenses = (licenses ?? []).filter((l) => {
    const q = licenseQuery.trim().toLowerCase()
    return !q || l.name.toLowerCase().includes(q) || l.license.toLowerCase().includes(q)
  })

  const openExternal = (url: string) => window.open(url, '_blank')

  onMount(prepareContextMenu)
  onMount(async () => {
    const config = await window.api.getUserConfig()
    settings = config.settings
    isDarkMode = settings.app_style === 'dark'
    applyColorScheme(settings.app_style || 'light')

    window.api.onUserConfigSettingsChange((next: UserSettings) => {
      settings = next
      isDarkMode = next.app_style === 'dark'
    })

    const info = await window.api.getAppInfo()
    version = info?.version ?? ''
  })
</script>

<main class:mac={isMac()}>
  <nav class="rail">
    <div class="rail-brand">
      <img src={appIcon} alt="" />
      <div>
        <strong>Nitorel Surf</strong>
        <span>Ayarlar</span>
      </div>
    </div>

    <div class="rail-tabs" role="tablist" aria-orientation="vertical">
      {#each tabs as tab (tab.id)}
        <button
          role="tab"
          class="tab"
          aria-selected={$activeTab === tab.id}
          class:active={$activeTab === tab.id}
          on:click={() => activeTab.set(tab.id)}
        >
          <Icon name={tab.icon} size="18" />
          <span>{tab.label}</span>
        </button>
      {/each}
    </div>

    {#if version}
      <div class="rail-foot">Sürüm {version}</div>
    {/if}
  </nav>

  <div class="content">
    {#if $activeTab === 'nitorel'}
      <article class="page">
        <header class="page-head">
          <h2>Nitorel</h2>
          <p>Hesap, Marks'a ekle ve Markdown kaydı.</p>
        </header>
        <NitorelSettings />
      </article>
    {:else}
      <article class="page">
        <header class="page-head">
          <h2>Genel</h2>
          <p>Görünüm, performans ve arama.</p>
        </header>

        {#if settings}
          <section class="card">
            <h3>Görünüm ve performans</h3>

            <label class="row">
              <span class="row-text">
                <strong>Koyu tema</strong>
                <small>Uygulamayı koyu görünümde kullan.</small>
              </span>
              <input
                type="checkbox"
                class="switch"
                checked={isDarkMode}
                on:change={(e) => setDarkMode(e.currentTarget.checked)}
              />
            </label>

            <label class="row">
              <span class="row-text">
                <strong>Bellek tasarrufu</strong>
                <small>
                  Yeni sekme ve defterleri yalnız gerektiğinde hazırla, etkin olmayan sekme
                  önizlemelerini bırak. Açık sekmeler yüklü kalır; yeni sekmeler biraz geç
                  açılabilir.
                </small>
              </span>
              <input
                type="checkbox"
                class="switch"
                checked={!!settings.memory_saver}
                on:change={(e) => setMemorySaver(e.currentTarget.checked)}
              />
            </label>
          </section>

          <section class="card">
            <h3>Arama</h3>
            <label class="row">
              <span class="row-text">
                <strong>Varsayılan arama motoru</strong>
                <small>Adres çubuğuna yazılan aramalar bu motorla açılır.</small>
              </span>
              <select
                value={settings.search_engine}
                on:change={(e) => setSearchEngine(e.currentTarget.value)}
              >
                {#each searchEngines as engine (engine.key)}
                  <option value={engine.key}>{engineLabel(engine.key)}</option>
                {/each}
              </select>
            </label>
          </section>
        {/if}

        <section class="card">
          <h3>Hakkında</h3>
          <div class="about">
            <img src={appIcon} alt="" />
            <div>
              <strong>Nitorel Surf</strong>
              {#if version}<span class="version-pill">{version}</span>{/if}
              <small>Okuyan, vurgulayan ve Nitorel'e gönderen PKM tarayıcısı.</small>
            </div>
          </div>
          <div class="links">
            <button class="btn" on:click={() => openExternal(SITE_URL)}>Web sitesi</button>
            <button class="btn" on:click={() => openExternal(REPO_URL)}>Kaynak kodu</button>
          </div>

          <div class="disclosure">
            <button
              class="disclosure-trigger"
              aria-expanded={showLicenses}
              on:click={toggleLicenses}
            >
              <span class="chevron" class:open={showLicenses}>
                <Icon name="chevron.right" size="14" />
              </span>
              Açık kaynak lisansları
              {#if licenses}<span class="count">{licenses.length}</span>{/if}
            </button>

            {#if showLicenses}
              <div class="licenses">
                {#if licenseState === 'loading'}
                  <p class="muted">Lisanslar yükleniyor…</p>
                {:else if licenseState === 'failed'}
                  <p class="muted">
                    Lisans listesi bu derlemede bulunamadı. Kaynak koddaki lisans dosyalarına
                    bakabilirsin.
                  </p>
                {:else if licenses}
                  <input
                    class="search"
                    type="search"
                    placeholder="Paket ya da lisans ara"
                    bind:value={licenseQuery}
                  />
                  <ul>
                    {#each filteredLicenses as l (l.name + '@' + l.version)}
                      <li>
                        <details>
                          <summary>
                            <span class="pkg">{l.name}</span>
                            <span class="ver">{l.version}</span>
                            <span class="lic">{l.license || '—'}</span>
                          </summary>
                          {#if l.text}<pre>{l.text}</pre>{/if}
                        </details>
                      </li>
                    {:else}
                      <li class="muted">Eşleşen paket yok.</li>
                    {/each}
                  </ul>
                {/if}
              </div>
            {/if}
          </div>
        </section>
      </article>
    {/if}
  </div>
</main>

<style lang="scss">
  :global(*) {
    box-sizing: border-box;
  }

  :global(html),
  :global(body),
  :global(#app) {
    width: 100%;
    height: 100%;
    margin: 0;
    overflow: hidden;
  }

  main {
    --sub: color-mix(in srgb, currentColor 64%, transparent);
    --line: color-mix(in srgb, currentColor 16%, transparent);
    --accent: #c9853e;

    position: fixed;
    inset: 0;
    display: flex;
    color: var(--nt-ink, #1b1712);
    background: var(--nt-paper, #fbf6ec);
    font-family: var(--default, Inter, system-ui, sans-serif);
    font-size: 15px;
  }

  /* ---------- rail ---------- */
  .rail {
    flex: none;
    width: 220px;
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 20px 12px 16px;
    background-color: var(--nt-paper-2, #efe4cf);
    background-image: radial-gradient(var(--nt-dot, #d9cfbd) 1px, transparent 1.2px);
    background-size: 14px 14px;
    border-right: 1.5px solid var(--nt-line, #1b1712);
    -webkit-app-region: drag;
    user-select: none;
  }

  /* Room for the macOS traffic lights. */
  main.mac .rail {
    padding-top: 56px;
  }

  .rail-brand {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 0 6px 14px;
    border-bottom: 1px dashed var(--line);

    img {
      width: 34px;
      height: 34px;
    }
    div {
      display: grid;
      line-height: 1.25;
    }
    strong {
      font-size: 0.95rem;
      font-weight: 700;
    }
    span {
      font-size: 0.78rem;
      color: var(--sub);
    }
  }

  .rail-tabs {
    display: grid;
    gap: 4px;
  }

  .tab {
    -webkit-app-region: no-drag;
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    padding: 8px 12px;
    border-radius: 10px;
    border: 1.5px solid transparent;
    background: transparent;
    color: var(--sub);
    font: inherit;
    font-size: 13.5px;
    font-weight: 600;
    text-align: left;
    cursor: pointer;

    &:hover {
      color: var(--nt-ink, #1b1712);
      background: color-mix(in srgb, var(--nt-card, #fff) 70%, transparent);
    }

    &:focus-visible {
      outline: 2px solid var(--accent);
      outline-offset: 1px;
    }

    &.active {
      color: var(--nt-ink, #1b1712);
      background: var(--nt-card, #fff);
      border-color: var(--nt-line, #1b1712);
      box-shadow: 0 2px 0 var(--nt-shadow, #1b1712);
    }
  }

  .rail-foot {
    margin-top: auto;
    padding: 0 8px;
    font-size: 0.75rem;
    color: var(--sub);
  }

  /* ---------- content ---------- */
  .content {
    flex: 1;
    min-width: 0;
    overflow-y: auto;
    padding: 40px 32px 56px;
  }

  .page {
    display: grid;
    gap: 14px;
    width: 100%;
    max-width: 620px;
    margin: 0 auto;
  }

  .page-head {
    margin-bottom: 4px;

    h2 {
      margin: 0;
      font-family: var(--font-serif, 'Gambarino', Georgia, serif);
      font-size: 2rem;
      font-weight: 400;
    }
    p {
      margin: 4px 0 0;
      color: var(--sub);
      font-size: 0.92rem;
    }
  }

  .card {
    display: grid;
    gap: 14px;
    padding: 16px;
    border: 1px solid var(--line);
    border-radius: 14px;
    background: var(--nt-card, #fff);

    h3 {
      margin: 0;
      font-size: 1rem;
      font-weight: 650;
    }
  }

  .row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    cursor: pointer;

    & + .row {
      padding-top: 14px;
      border-top: 1px solid var(--line);
    }
  }

  .row-text {
    display: grid;
    gap: 3px;
    min-width: 0;

    strong {
      font-size: 0.92rem;
      font-weight: 600;
    }
    small {
      color: var(--sub);
      font-size: 0.8rem;
      line-height: 1.45;
    }
  }

  .switch {
    appearance: none;
    flex: none;
    position: relative;
    width: 38px;
    height: 22px;
    margin: 0;
    border-radius: 999px;
    border: 1.5px solid var(--nt-line, #1b1712);
    background: color-mix(in srgb, currentColor 12%, transparent);
    cursor: pointer;
    transition: background-color 120ms ease-out;

    &::after {
      content: '';
      position: absolute;
      top: 2px;
      left: 2px;
      width: 15px;
      height: 15px;
      border-radius: 50%;
      background: var(--nt-card, #fff);
      border: 1.5px solid var(--nt-line, #1b1712);
      transition: transform 140ms ease-out;
    }

    &:checked {
      background: var(--nt-peach, #f2c48d);
    }
    &:checked::after {
      transform: translateX(16px);
    }
    &:focus-visible {
      outline: 2px solid var(--accent);
      outline-offset: 2px;
    }
  }

  select {
    flex: none;
    min-width: 160px;
    min-height: 38px;
    padding: 6px 10px;
    border-radius: 10px;
    border: 1px solid var(--line);
    background: transparent;
    color: inherit;
    font: inherit;
    font-size: 0.9rem;
    cursor: pointer;

    &:focus-visible {
      outline: 2px solid var(--accent);
      outline-offset: 1px;
    }

    option {
      background: var(--nt-card, #fff);
      color: var(--nt-ink, #1b1712);
    }
  }

  .about {
    display: flex;
    align-items: center;
    gap: 14px;

    img {
      width: 52px;
      height: 52px;
      flex: none;
    }
    div {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 4px 8px;
    }
    strong {
      font-size: 1.05rem;
      font-weight: 650;
    }
    small {
      flex-basis: 100%;
      color: var(--sub);
      font-size: 0.85rem;
    }
  }

  .version-pill {
    font-size: 0.75rem;
    font-weight: 600;
    padding: 2px 8px;
    border-radius: 999px;
    background: var(--nt-peach, #f2c48d);
    color: #1b1712;
    border: 1.5px solid var(--nt-line, #1b1712);
  }

  .links {
    display: flex;
    gap: 8px;
  }

  .btn {
    min-height: 36px;
    padding: 0 14px;
    border-radius: 10px;
    border: 1px solid var(--line);
    background: transparent;
    color: inherit;
    font: inherit;
    font-size: 0.85rem;
    font-weight: 600;
    cursor: pointer;

    &:hover {
      background: color-mix(in srgb, currentColor 6%, transparent);
    }
  }

  .disclosure {
    padding-top: 12px;
    border-top: 1px solid var(--line);
  }

  .disclosure-trigger {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 4px 0;
    border: none;
    background: none;
    color: inherit;
    font: inherit;
    font-size: 0.9rem;
    font-weight: 600;
    cursor: pointer;

    &:hover {
      color: var(--accent);
    }

    .count {
      font-size: 0.75rem;
      font-weight: 500;
      color: var(--sub);
    }
  }

  .chevron {
    display: inline-flex;
    transition: transform 140ms ease-out;

    &.open {
      transform: rotate(90deg);
    }
  }

  .licenses {
    display: grid;
    gap: 8px;
    margin-top: 8px;

    ul {
      max-height: 320px;
      overflow-y: auto;
      margin: 0;
      padding: 0;
      list-style: none;
      border: 1px solid var(--line);
      border-radius: 10px;
    }

    li + li {
      border-top: 1px solid var(--line);
    }

    li.muted {
      padding: 10px 12px;
    }

    summary {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto auto;
      gap: 10px;
      padding: 7px 12px;
      font-size: 0.82rem;
      cursor: pointer;
      list-style: none;

      &::-webkit-details-marker {
        display: none;
      }
      &:hover {
        background: color-mix(in srgb, currentColor 5%, transparent);
      }
    }

    .pkg {
      font-weight: 600;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .ver,
    .lic {
      color: var(--sub);
      white-space: nowrap;
    }

    pre {
      margin: 0;
      padding: 10px 12px 12px;
      max-height: 240px;
      overflow: auto;
      font-size: 0.75rem;
      line-height: 1.5;
      white-space: pre-wrap;
      user-select: text;
      background: color-mix(in srgb, currentColor 4%, transparent);
    }
  }

  .search {
    width: 100%;
    min-height: 36px;
    padding: 6px 12px;
    border-radius: 10px;
    border: 1px solid var(--line);
    background: transparent;
    color: inherit;
    font: inherit;
    font-size: 0.85rem;

    &:focus-visible {
      outline: 2px solid var(--accent);
      outline-offset: 1px;
    }
  }

  .muted {
    margin: 0;
    color: var(--sub);
    font-size: 0.85rem;
  }
</style>
