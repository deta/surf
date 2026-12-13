<script lang="ts">
  import { onMount, onDestroy, tick } from 'svelte'
  import { writable } from 'svelte/store'
  import { Icon } from '@deta/icons'

  import appIcon from '../assets/icon_512.png'

  import { isMac, useDebounce } from '@deta/utils'
  import {
    type EditablePrompt,
    type SettingsWindowTab,
    type UserConfig,
    type UserSettings
  } from '@deta/types'
  import SettingsOption from './components/SettingsOption.svelte'
  import DefaultSearchEnginePicker from './components/DefaultSearchEnginePicker.svelte'
  import TeletypeDefaultActionPicker from './components/TeletypeDefaultActionPicker.svelte'
  import AppStylePicker from './components/AppStylePicker.svelte'
  import ModelSettings, { type ModelUpdate } from './components/ModelSettings.svelte'
  import { BUILT_IN_MODELS, DEFAULT_AI_MODEL, Provider, type Model } from '@deta/types/src/ai.types'
  import { openDialog, prepareContextMenu } from '@deta/ui'
  import SmartNotesOptions from './components/SmartNotesOptions.svelte'
  import LayoutPicker from '../components/LayoutPicker.svelte'
  import NitorelSettings from './components/NitorelSettings.svelte'

  // let error = ''
  // let loading = false

  const isDev = import.meta.env.DEV

  let version = ''
  let prompts: EditablePrompt[] = []
  let migrationOutput: HTMLParagraphElement
  let migrating = false
  let userConfig: UserConfig | undefined = undefined
  let userConfigSettings: UserSettings | undefined = undefined
  let currentNotesSidebarValue: boolean = false
  let checkInterval: NodeJS.Timeout
  let showLicenses = false
  let showMiscInfo = false
  let licenses: string
  let isDarkMode = false

  const tabParam = new URLSearchParams(window.location.search).get(
    'tab'
  ) as SettingsWindowTab | null

  const isDefaultBrowser = writable(false)
  const activeTab = writable<SettingsWindowTab>(
    tabParam && tabParam !== 'ai' ? tabParam : 'nitorel'
  )
  const models = writable<Model[]>([])
  const selectedModel = writable<string>('')

  const getAppInfo = async () => {
    // @ts-ignore
    const info = await window.api.getAppInfo()
    version = info.version
  }

  const handleMigration = async () => {
    migrating = true
    try {
      // @ts-ignore
      await window.backend.sffs.js__backend_run_migration()
      migrationOutput.innerText = 'Taşıma tamamlandı!'
    } catch (error) {
      console.error(error)
      migrationOutput.innerText = error
    }
    migrating = false
  }

  const handleSettingsUpdate = async () => {
    // @ts-ignore
    await window.api.updateUserConfigSettings(userConfigSettings)
  }

  const handleDarkModeToggle = (e: CustomEvent<boolean>) => {
    if (!userConfigSettings) return
    isDarkMode = e.detail
    userConfigSettings.app_style = isDarkMode ? 'dark' : 'light'
    handleSettingsUpdate()

    // Apply immediately to settings window
    document.documentElement.dataset.colorScheme = userConfigSettings.app_style
    document.documentElement.style.colorScheme = userConfigSettings.app_style
  }

  const handleSelectModel = (e: CustomEvent<string>) => {
    selectedModel.set(e.detail)
    userConfigSettings.selected_model = e.detail
    handleSettingsUpdate()
  }

  const handleUpdateModel = async (e: CustomEvent<ModelUpdate>) => {
    let { id, updates } = e.detail

    const updateModel = (model: Model, updates: Partial<Model>) => {
      if (model.provider === Provider.Custom) {
        updates = { ...updates, skip_append_open_ai_suffix: true }
      }

      return { ...model, ...updates }
    }

    models.update((models) => {
      const index = models.findIndex((model) => model.id === id)
      if (index === -1) {
        const model = BUILT_IN_MODELS.find((model) => model.id === id)
        if (!model) {
          return models
        }

        models.push(updateModel(model, updates))

        return models
      }

      models[index] = updateModel(models[index], updates)
      return models
    })

    await tick()

    userConfigSettings.model_settings = $models
    handleSettingsUpdate()
  }

  const handleCreatedModel = async (e: CustomEvent<Model>) => {
    models.update((models) => [...models, e.detail])
    await tick()

    userConfigSettings.model_settings = $models

    handleSettingsUpdate()
  }

  const handleDeleteModel = async (e: CustomEvent<string>) => {
    const id = e.detail

    if (id === $selectedModel) {
      selectedModel.set(DEFAULT_AI_MODEL)
      userConfigSettings.selected_model = DEFAULT_AI_MODEL
    }

    models.update((models) => models.filter((model) => model.id !== id))
    await tick()

    userConfigSettings.model_settings = $models
    handleSettingsUpdate()
  }

  const helpUsImproveSurf = async () => {
    window.api.deanonymizeUser()

    const { closeType: confirmed } = await openDialog({
      title: 'E-postanı bizimle paylaş',
      message:
        'Kabul edersen e-postanı bizimle paylaşır ve Nitorel Surf kullanımına göre seninle iletişime geçmemize izin verirsin. Spam yok, söz.<br><br> (Kabul ettikten sonra Nitorel Surf yeniden başlar)',
      actions: [
        { title: 'İptal', type: 'reset' },
        { title: 'Kabul Et', type: 'submit' }
      ]
    })
    if (confirmed) {
      window.api.restartApp()
    }
  }

  // const handleStart = () => {
  //   // @ts-expect-error
  //   window.api.restartApp()
  // }

  const fetchLicenses = async () => {
    // @ts-ignore
    const data = await fetch(
      window.api.SettingsWindowEntrypoint.replace('/Settings/settings.html', '') +
        '/assets/dependencies.txt'
    )
    const text = await data.text()
    if (text) {
      licenses = text
    }
  }

  const handleResetBackgroundImage = () => {
    // @ts-ignore
    window.api.resetBackgroundImage()
  }

  onMount(prepareContextMenu)
  onMount(async () => {
    userConfig = await window.api.getUserConfig()
    userConfigSettings = userConfig.settings
    currentNotesSidebarValue = userConfigSettings.experimental_notes_chat_sidebar
    // @ts-ignore
    isDefaultBrowser.set(await window.api.isDefaultBrowser())

    // Initialize dark mode state from settings
    isDarkMode = userConfigSettings.app_style === 'dark'
    // Apply color scheme immediately
    document.documentElement.dataset.colorScheme = userConfigSettings.app_style || 'light'
    document.documentElement.style.colorScheme = userConfigSettings.app_style || 'light'

    models.set(userConfigSettings.model_settings)
    selectedModel.set(userConfigSettings.selected_model)

    getAppInfo()

    // @ts-ignore
    window.api.onSetPrompts((data: EditablePrompt[]) => {
      prompts = data
    })

    // @ts-ignore
    window.api.getPrompts()

    window.api.onUserConfigSettingsChange((settings: UserSettings) => {
      userConfigSettings = settings
      models.set(userConfigSettings.model_settings)
      selectedModel.set(userConfigSettings.selected_model)
    })

    if (!isDev) {
      fetchLicenses()
    }
  })

  onDestroy(() => {
    clearInterval(checkInterval)
  })
</script>

<!-- svelte-ignore a11y-click-events-have-key-events -->
<main>
  <div class="tabs drag">
    <div class="rail-brand">
      <img src={appIcon} alt="" />
      <div>
        <strong>Nitorel Surf</strong>
        <span>Ayarlar</span>
      </div>
    </div>

    <div
      on:click={() => activeTab.set('nitorel')}
      role="tab"
      tabindex="0"
      class="tab no-drag"
      class:active={$activeTab === 'nitorel'}
    >
      <Icon name="bookmark" size="20" />
      <h1>Nitorel</h1>
    </div>

    <div
      on:click={() => activeTab.set('general')}
      role="tab"
      tabindex="0"
      class="tab no-drag"
      class:active={$activeTab === 'general'}
    >
      <Icon name="settings" size="20" />
      <h1>Genel</h1>
    </div>

    <!-- <div
      on:click={() => activeTab.set('appearance')}
      role="tab"
      tabindex="0"
      class="tab no-drag"
      class:active={$activeTab === 'appearance'}
    >
      <Icon name="sidebar.left" size="24" />
      <h1>Appearance</h1>
    </div> -->

    <!-- <div
      on:click={() => activeTab.set('advanced')}
      role="tab"
      tabindex="0"
      class="tab no-drag"
      class:active={$activeTab === 'advanced'}
    >
      <Icon name="adjustments.horizontal" size="24" />
      <h1>Advanced</h1>
    </div>

    -->
  </div>

  <div class="content-wrapper">
    {#if $activeTab === 'nitorel'}
      <article class="general">
        <header class="page-head">
          <h2>Nitorel</h2>
          <p>Hesap, Marks'a ekle ve Markdown kaydı.</p>
        </header>
        <NitorelSettings />
      </article>
    {:else if $activeTab === 'general'}
      <article class="general">
        <img class="app-icon" src={appIcon} alt="" />
        <div class="app-id">
          <h1>Nitorel Surf</h1>

          <span class="version-pill">{version}</span>
        </div>

        {#if isDev}
          <div class="dev-wrapper">
            <h3>Taşıma</h3>
            <button on:click={handleMigration} disabled={migrating}>Taşımayı Çalıştır</button>
            {#if migrating}
              <Icon name="spinner" size="22px" />
            {/if}
          </div>
        {/if}
        <div class="migration-output">
          <p bind:this={migrationOutput}></p>
        </div>
        {#if userConfigSettings}
          <div class="dark-mode-wrapper">
            <SettingsOption
              icon="moon"
              title="Koyu tema"
              description="Uygulamayı koyu görünümde kullan."
              bind:value={isDarkMode}
              on:update={handleDarkModeToggle}
            />
          </div>

          <SettingsOption
            title="Bellek tasarrufu"
            description="Yeni sekme ve defterleri yalnız gerektiğinde hazırla, etkin olmayan sekme önizlemelerini bırak. Açık sekmeler yüklü kalır; yeni sekmeler biraz geç açılabilir."
            bind:value={userConfigSettings.memory_saver}
            on:update={handleSettingsUpdate}
          />

          <div class="search-wrapper">
            <DefaultSearchEnginePicker
              bind:value={userConfigSettings.search_engine}
              on:update={() => handleSettingsUpdate()}
            />
          </div>

          <div class="teletype-wrapper">
            <TeletypeDefaultActionPicker
              bind:value={userConfigSettings.teletype_default_action}
              on:update={() => handleSettingsUpdate()}
            />
          </div>
        {/if}

        {#if licenses}
          <div class="license-wrapper">
            <!-- svelte-ignore a11y-no-static-element-interactions -->
            <div class="license-trigger" on:click={() => (showLicenses = !showLicenses)}>
              <div class="license-icon" class:open={showLicenses}>
                <Icon name="chevron.down" />
              </div>
              Açık kaynak lisansları
            </div>

            {#if showLicenses}
              <div class="license-output">
                <pre>{licenses}</pre>
              </div>
            {/if}
          </div>
        {/if}

        <div class="license-wrapper">
          <!-- svelte-ignore a11y-no-static-element-interactions -->
          <div class="license-trigger" on:click={() => (showMiscInfo = !showMiscInfo)}>
            <div class="license-icon" class:open={showMiscInfo}>
              <Icon name="chevron.down" />
            </div>
            Diğer
          </div>
        </div>
      </article>
      <!-- {:else if $activeTab === 'appearance'}
      <article class="general">
        <LayoutPicker
          bind:orientation={userConfigSettings.tabs_orientation}
          on:update={handleSettingsUpdate}
        />
        <AppStylePicker
          bind:style={userConfigSettings.app_style}
          on:update={handleSettingsUpdate}
        />
        <div style="width: 100%;   max-width: 62ch;">
          <SettingsOption
            icon="unmute"
            title="Turntable Favicons"
            description="Tabs will have their favicons spinning to indicate media playing."
            bind:value={userConfigSettings.turntable_favicons}
            on:update={handleSettingsUpdate}
          />
        </div>
      </article> -->
      <!-- {:else if $activeTab === 'advanced'}
      <article class="list">
        {#if userConfigSettings}
          <div class="box">
            <div class="box-icon">
              <Icon name="info" size="25px" />
            </div>

            <p>
              Some of the following features are still under development and may not work as
              expected. Feel free to try them out and give us feedback. <a
                href="https://github.com/chaoticbrainst-stack/nitorel-surf/blob/main/docs/SMART_NOTES.md"
                target="_blank">More info in our docs ↗</a
              >
            </p>
          </div>

          <SmartNotesOptions on:update={handleSettingsUpdate} bind:userConfigSettings />

          <SettingsOption
            icon="chat.square.heart"
            title="Custom Prompts"
            description="Save custom prompts inside notes for quick re-use."
            bind:value={userConfigSettings.enable_custom_prompts}
            on:update={handleSettingsUpdate}
          />

          <SettingsOption
            icon="save"
            title="Save to Active Context"
            description="If enabled clicking the save button on a tab or chat message or downloading something will save it to the currently active context instead of the inbox."
            bind:value={userConfigSettings.save_to_active_context}
            on:update={handleSettingsUpdate}
          />

          <SettingsOption
            icon="download"
            title="Save Downloads to System Downloads Folder"
            description="If enabled, a copy of the files you download with Nitorel Surf will be saved to your system's default downloads folder in addition to your stuff in Nitorel Surf."
            bind:value={userConfigSettings.save_to_user_downloads}
            on:update={handleSettingsUpdate}
          />

          {#if !isMac()}
            <SettingsOption
              icon="picture-in-picture"
              title="Automatic Picture-in-Picture"
              description="Switching away from the active tab while a video is playing, it will continue playing the video inside a floating window."
              bind:value={userConfigSettings.auto_toggle_pip}
              on:update={handleSettingsUpdate}
            />
          {/if}

          <SettingsOption
            icon="sparkles"
            title="Automatic Filename Cleanup"
            description="Automatically clean up filenames when saving resources."
            bind:value={userConfigSettings.cleanup_filenames}
            on:update={handleSettingsUpdate}
          />

          <SettingsOption
            icon="message"
            title="Auto Generate Chat Prompts"
            description="Let Nitorel Surf generate chat prompts for you based on the page content and metadata. The prompts will be shown directly in the chat sidebar."
            bind:value={userConfigSettings.automatic_chat_prompt_generation}
            on:update={handleSettingsUpdate}
          />

          <SettingsOption
            icon="rectangle"
            title="Auto Tag Images with AI"
            description="Use AI vision to automatically detect and tag the content of your saved images for better organization."
            bind:value={userConfigSettings.vision_image_tagging}
            on:update={handleSettingsUpdate}
          />
        {/if}
      </article> -->
    {/if}
  </div>
</main>

<style lang="scss">
  * {
    user-select: none;
  }
  :global(:root) {
    /* Import design tokens */
    --color-text: var(--on-app-background, #221e19);
    --color-text-muted: var(--on-surface, #5e5a53);
    --color-text-light: var(--white, #ffffff);
    --color-brand: var(--accent, #4982a5);
    --color-brand-dark: var(--on-surface-accent, #4a4640);
    --color-brand-light: var(--accent-background, #e2eded);
    --color-link: var(--accent, #4982a5);
    --color-link-dark: var(--on-surface-accent, #4a4640);
    --color-background: var(--app-background, #ebe6dd);
    --color-background-dark: var(--accent-muted, rgba(94, 90, 83, 0.45));
    --color-background-light: var(--app-background-light, #fdfaf4);
    --color-border-dark: var(--on-surface-muted, #433f39);
    --color-border: var(--white-40, rgba(255, 255, 255, 0.4));
  }

  :global(*) {
    box-sizing: border-box;
  }

  article {
    position: relative;
    top: 0;
  }

  main {
    height: 100vh;
    width: calc(100vw - (100vw - 100%));
    color: light-dark(var(--color-text), var(--on-surface-dark, #d5d0c7));
    background-color: light-dark(var(--color-background), var(--app-background-dark, #221e19));
    display: flex;
    flex-direction: row;
    overflow: hidden;
  }

  .drag {
    -webkit-app-region: drag;
  }

  .no-drag {
    -webkit-app-region: no-drag;
  }

  :global(a) {
    color: var(--color-link);
    text-decoration: none;

    &:hover {
      color: var(--color-link-dark);
    }
  }

  img {
    width: 100px;
    height: 100px;
  }

  .tabs {
    flex-shrink: 0;
    display: flex;
    flex-direction: column;
    gap: var(--t-1, 0.25rem);
    justify-content: flex-start;
    align-items: stretch;
    padding: var(--t-4, 1rem);
    padding-top: var(--t-10, 4rem); /* Space for macOS traffic lights */
    border-right: 0.5px solid light-dark(var(--color-border), rgba(94, 90, 83, 0.4));
    width: 200px;
    z-index: 10;

    background: radial-gradient(
      453.65% 343.29% at 50.04% 0%,
      rgb(247, 242, 232) 0%,
      rgb(235, 230, 221) 69.23%,
      rgb(229, 224, 214) 93.37%
    );

    @media (prefers-color-scheme: dark) {
      background: radial-gradient(
        453.65% 343.29% at 50.04% 0%,
        rgba(29, 25, 20, 0.95) 0%,
        rgba(27, 23, 18, 0.98) 69.23%,
        rgba(27, 23, 18, 1) 93.37%
      );
    }
  }

  .tab {
    display: flex;
    gap: var(--t-2, 0.5rem);
    align-items: center;
    padding: var(--t-2, 0.5rem) var(--t-3, 0.75rem);
    border-radius: var(--t-11, 11px);
    color: light-dark(var(--color-text-muted), var(--text-subtle-dark, #ada8a0));
    width: 100%;
    justify-content: flex-start;
    border: 0.5px solid transparent;
    cursor: pointer;
    user-select: none;

    transition:
      background-color 90ms ease-out,
      border-color 90ms ease-out,
      box-shadow 90ms ease-out;

    &:hover {
      background: light-dark(rgba(255, 255, 255, 0.6), rgba(29, 25, 20, 0.5));
      box-shadow:
        inset 0 0 0 0.75px light-dark(rgba(255, 255, 255, 0.1), rgba(126, 121, 114, 0.1)),
        inset 0 0.5px 0 1px light-dark(rgba(255, 255, 255, 0.2), rgba(173, 168, 160, 0.1)),
        inset 0 -0.75px 0 1px light-dark(rgba(27, 23, 18, 0.01), rgba(27, 23, 18, 0.3));
    }

    &.active {
      border: 0.5px solid light-dark(var(--white, #fff), rgba(94, 90, 83, 0.6));
      background: radial-gradient(
        290.88% 100% at 50% 0%,
        rgba(253, 250, 244, 0.96) 0%,
        rgba(253, 250, 244, 0.93) 100%
      );
      box-shadow:
        0 -0.5px 1px 0 rgba(73, 130, 165, 0.15) inset,
        0 1px 1px 0 #fff inset,
        0 3px 3px 0 rgba(76, 72, 66, 0.02),
        0 1px 2px 0 rgba(76, 72, 66, 0.02),
        0 0 1px 0 rgba(27, 23, 18, 0.09);
      color: light-dark(var(--color-brand-dark), var(--accent-dark, #9cd5f1));

      @media (prefers-color-scheme: dark) {
        background: radial-gradient(
          290.88% 100% at 50% 0%,
          rgba(29, 25, 20, 0.96) 0%,
          rgba(27, 23, 18, 0.93) 100%
        );
        box-shadow:
          0 -0.5px 1px 0 rgba(156, 213, 241, 0.15) inset,
          0 1px 1px 0 rgba(94, 90, 83, 0.3) inset,
          0 3px 3px 0 rgba(27, 23, 18, 0.3),
          0 1px 2px 0 rgba(27, 23, 18, 0.2),
          0 0 1px 0 rgba(27, 23, 18, 0.5);
      }
    }

    h1 {
      font-family: var(--tab-title-fontFamily, var(--default, Inter, sans-serif));
      font-weight: var(--tab-title-fontWeight, var(--semimedium, 420));
      font-size: var(--tab-title-fontSize, var(--t-12-6, 12.6px));
      line-height: var(--tab-title-lineHeight, normal);
      letter-spacing: var(--tab-title-letterSpacing, var(--loosen, 0.0125em));
      margin: 0;
      text-overflow: ellipsis;
      overflow: hidden;
      white-space: nowrap;
      flex: 1;
      min-width: 0;
      -webkit-font-smoothing: subpixel-antialiased;
      text-rendering: optimizeLegibility;
    }
  }

  .content-wrapper {
    position: relative;
    flex-grow: 1;
    overflow: auto;
    display: flex;
    justify-content: center;
    padding: 3rem;
    background-color: light-dark(#f7f2e8, var(--surface-elevated-dark, #1d1914));

    box-shadow:
      -0.5px 0 1px 0 light-dark(rgb(235, 230, 221), rgba(27, 23, 18, 0.8)) inset,
      0px 0 1px 0 light-dark(#fff, rgba(94, 90, 83, 0.3)) inset,
      -3px 0 1px 0 light-dark(rgba(27, 23, 18, 0.025), rgba(27, 23, 18, 0.3)),
      -2px 0 1px 0 light-dark(rgba(27, 23, 18, 0.01), rgba(27, 23, 18, 0.2)),
      -1px 0 1px 0 light-dark(rgba(27, 23, 18, 0.03), rgba(27, 23, 18, 0.25));

    // display: flex;
    // flex-direction: column;
    // flex: 1;
    // overflow: auto;
    // padding: 3rem;
    // padding-top: 5rem;
    // height: fit-content;
    // width: 100%;
    // justify-content: center;
    // align-items: center;
    // background-color: var(--color-background);
    // z-index: 0;
  }

  .general {
    height: fit-content;
    width: 100%;
    max-width: 45rem;
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    align-items: center;
    position: unset;

    .app-id {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 0.5rem;
      h1 {
        font-size: 2rem;
        font-weight: 700;
      }

      .version-pill {
        font-size: 1rem;
        line-height: 0.85;
        padding: 0.5rem;
        border-radius: 0.5rem;
        background: light-dark(#e2eded, rgba(156, 213, 241, 0.2));
        color: light-dark(#86c1e0, var(--accent-dark, #9cd5f1));
      }
    }

    button {
      padding: 0.75rem 1rem;
      border: none;
      outline: none;
      border-radius: 0.5rem;
      background: none;
      color: light-dark(var(--color-link), var(--accent-dark, #9cd5f1));

      transition: color 0.2s;
      font-size: 1.1rem;

      &:hover {
        color: light-dark(var(--color-link-dark), var(--accent, #4982a5));
      }
      &:disabled {
        cursor: not-allowed;
        color: light-dark(var(--color-text-muted), var(--text-subtle-dark, #ada8a0));
      }
    }
  }

  .default-wrapper {
    display: flex;
    align-items: center;
    justify-content: space-between;
    background-color: light-dark(
      var(--color-background-light),
      var(--surface-elevated-dark, #1d1914)
    );
    border-bottom: 1px solid light-dark(var(--color-border), rgba(94, 90, 83, 0.4));
    border-radius: 1.25rem;
    padding: 1rem 1.25rem;
    text-align: center;
    width: 100%;
    gap: 1rem;
    margin-bottom: 1.5rem;
    color: light-dark(var(--color-text), var(--on-surface-dark, #d5d0c7));

    button {
      padding: 8px 16px;
      color: var(--color-text-light);
      border: none;
      border-radius: 0.75rem;
      font-size: 0.9rem;
      font-weight: 500;

      transition: all 0.3s ease;
      background: radial-gradient(
        circle at 50% -50%,
        rgba(214, 143, 149, 1) 0%,
        rgba(76, 135, 174, 1) 35%,
        rgba(87, 163, 212, 1) 100%
      );
      box-shadow: 0 4px 15px rgba(27, 23, 18, 0.1);
      text-transform: uppercase;
      letter-spacing: 1px;
      position: relative;
      overflow: hidden;

      &::before {
        content: '';
        position: absolute;
        top: 0;
        left: -100%;
        width: 100%;
        height: 100%;
        background: linear-gradient(120deg, transparent, rgba(255, 255, 255, 0.3), transparent);
        transition: all 0.5s;
      }

      &:hover {
        box-shadow: 0 6px 20px rgba(27, 23, 18, 0.15);
        color: rgb(244, 239, 229);

        &::before {
          left: 100%;
        }
      }

      &:active {
        transform: translateY(1px);
      }
    }
  }

  .dev-wrapper,
  .search-wrapper,
  .teletype-wrapper,
  .dark-mode-wrapper {
    width: 100%;
    display: flex;
    align-items: center;
    justify-content: space-between;
    background: radial-gradient(
      290.88% 100% at 50% 0%,
      rgba(253, 250, 244, 0.96) 0%,
      rgba(253, 250, 244, 0.93) 100%
    );
    border: 0.5px solid rgba(255, 255, 255, 0.8);
    border-radius: 11px;
    padding: 1rem;
    margin: 1rem 0;
    box-shadow:
      0 -0.5px 1px 0 rgba(73, 130, 165, 0.15) inset,
      0 1px 1px 0 #fff inset,
      0 3px 3px 0 rgba(76, 72, 66, 0.02),
      0 1px 2px 0 rgba(76, 72, 66, 0.02),
      0 1px 1px 0 rgba(27, 23, 18, 0.05),
      0 0 1px 0 rgba(27, 23, 18, 0.09);
    transition:
      background-color 90ms ease-out,
      box-shadow 90ms ease-out;

    @media (prefers-color-scheme: dark) {
      background: radial-gradient(
        290.88% 100% at 50% 0%,
        rgba(29, 25, 20, 0.96) 0%,
        rgba(27, 23, 18, 0.93) 100%
      );
      border: 0.5px solid rgba(94, 90, 83, 0.6);
      box-shadow:
        0 -0.5px 1px 0 rgba(156, 213, 241, 0.15) inset,
        0 1px 1px 0 rgba(94, 90, 83, 0.3) inset,
        0 3px 3px 0 rgba(27, 23, 18, 0.3),
        0 1px 2px 0 rgba(27, 23, 18, 0.2),
        0 1px 1px 0 rgba(27, 23, 18, 0.4),
        0 0 1px 0 rgba(27, 23, 18, 0.5);
    }
  }

  .box {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 1rem;
    padding: 0.5rem;
    border-radius: 0.5rem;
    color: var(--color-text);
    text-align: left;
    margin-bottom: 1rem;

    .box-icon {
      flex-shrink: 0;
    }

    p {
      font-size: 1.1rem;
      color: light-dark(var(--color-text-muted), var(--text-subtle-dark, #ada8a0));
    }
  }

  .list {
    display: flex;
    flex-direction: column;
    gap: 1rem;
    max-width: 45rem;
    height: fit-content;
  }

  .license-wrapper {
    width: 100%;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 1rem;
  }

  .license-trigger {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    color: light-dark(var(--color-text), var(--on-surface-dark, #d5d0c7));

    transition: color 0.2s;

    &:hover {
      color: light-dark(var(--color-link), var(--accent-dark, #9cd5f1));
    }
  }

  .license-icon {
    display: flex;
    align-items: center;
    justify-content: center;
    transition: transform 0.2s ease-in-out;

    &.open {
      transform: rotate(180deg);
    }
  }

  .license-output {
    height: 300px;
    overflow: auto;
    width: 100%;
    padding: 1rem;
    border: 1px solid light-dark(var(--color-border), rgba(94, 90, 83, 0.4));
    border-radius: 8px;
    background: light-dark(var(--color-background-light), var(--surface-elevated-dark, #1d1914));
    color: light-dark(var(--color-text), var(--on-surface-dark, #d5d0c7));
    outline: none;
    font-size: 1rem;
    font-family: inherit;

    &:focus {
      border-color: light-dark(var(--color-brand-light), var(--accent-dark, #9cd5f1));
    }
  }

  .links-wrapper {
    margin-bottom: 2rem;
  }
  /* ---------- Nitorel look (paper, ink, peach), like nitorel.com/profil ---------- */
  main {
    color: var(--nt-ink, #1b1712);
    background-color: var(--nt-paper, #fbf6ec);
    font-family: var(--default, Inter, system-ui, sans-serif);
  }

  .tabs {
    width: 220px;
    gap: 4px;
    background: var(--nt-paper-2, #efe4cf);
    background-image: radial-gradient(var(--nt-dot, #d9cfbd) 1px, transparent 1.2px);
    background-size: 14px 14px;
    border-right: 1.5px solid var(--nt-line, #1b1712);

    @media (prefers-color-scheme: dark) {
      background: var(--nt-paper-2, #24201a);
      background-image: radial-gradient(var(--nt-dot, #3a342b) 1px, transparent 1.2px);
      background-size: 14px 14px;
    }
  }

  .rail-brand {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 0 6px 14px;
    margin-bottom: 6px;
    border-bottom: 1px dashed color-mix(in srgb, currentColor 25%, transparent);

    img {
      width: 34px;
      height: 34px;
    }
    div {
      display: grid;
      line-height: 1.2;
    }
    strong {
      font-size: 0.95rem;
      font-weight: 700;
    }
    span {
      font-size: 0.78rem;
      color: var(--nt-ink-soft, #5b544a);
    }
  }

  .tab {
    border-radius: 10px;
    color: var(--nt-ink-soft, #5b544a);
    border: 1.5px solid transparent;

    &:hover {
      background: color-mix(in srgb, var(--nt-card, #fff) 70%, transparent);
      box-shadow: none;
    }

    &.active,
    &.active:hover {
      color: var(--nt-ink, #1b1712);
      background: var(--nt-card, #fff);
      border: 1.5px solid var(--nt-line, #1b1712);
      box-shadow: 0 2px 0 var(--nt-shadow, #1b1712);

      @media (prefers-color-scheme: dark) {
        background: var(--nt-card, #26221c);
        box-shadow: 0 2px 0 var(--nt-shadow, #1b1712);
      }
    }

    h1 {
      font-size: 13.5px;
      font-weight: 600;
    }
  }

  .content-wrapper {
    background-color: var(--nt-paper, #fbf6ec);
    box-shadow: none;
    padding: 2.5rem 2rem;
  }

  .page-head {
    width: 100%;
    max-width: 620px;
    margin-bottom: 0.5rem;

    h2 {
      margin: 0;
      font-family: var(--font-serif, 'Gambarino', Georgia, serif);
      font-size: 2rem;
      font-weight: 400;
    }
    p {
      margin: 4px 0 0;
      color: var(--nt-ink-soft, #5b544a);
      font-size: 0.92rem;
    }
  }

  .general {
    .app-icon {
      width: 72px;
      height: 72px;
    }

    .app-id {
      h1 {
        font-family: var(--font-serif, 'Gambarino', Georgia, serif);
        font-weight: 400;
      }
      .version-pill {
        font-size: 0.8rem;
        padding: 4px 9px;
        border-radius: 999px;
        background: var(--nt-peach, #f2c48d);
        color: #1b1712;
        border: 1.5px solid var(--nt-ink, #1b1712);
      }
    }
  }

  .dev-wrapper,
  .search-wrapper,
  .teletype-wrapper,
  .dark-mode-wrapper {
    max-width: 620px;
    background: var(--nt-card, #fff);
    border: 1px solid color-mix(in srgb, currentColor 18%, transparent);
    border-radius: 14px;
    box-shadow: none;
    margin: 0.4rem 0;

    @media (prefers-color-scheme: dark) {
      background: var(--nt-card, #26221c);
      border: 1px solid color-mix(in srgb, currentColor 18%, transparent);
      box-shadow: none;
    }
  }
</style>
