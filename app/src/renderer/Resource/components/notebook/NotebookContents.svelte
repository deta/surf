<svelte:options runes={true} />

<script module lang="ts">
  export function attachLoadMore(node: HTMLElement, loadMoreFn: () => void) {
    const observerOptions = {
      root: null,
      rootMargin: '100px',
      threshold: 0.1
    }

    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          loadMoreFn()
        }
      })
    }, observerOptions)

    observer.observe(node)

    return {
      destroy() {
        observer.disconnect()
      }
    }
  }
</script>

<script lang="ts">
  import { Icon } from '@deta/icons'
  import { Notebook, useNotebookManager } from '@deta/services/notebooks'
  import {
    Button,
    contextMenu,
    NotebookCover,
    openDialog,
    ResourceLoader,
    SearchInput,
    SourceCard,
    SurfLoader
  } from '@deta/ui'
  import {
    handleNotebookClick,
    determineClickOpenTarget,
    handleResourceClick,
    openResource
  } from '../../handlers/notebookOpenHandlers'
  import NotebookEditor from './NotebookEditor/NotebookEditor.svelte'
  import NotebookContentsSelf from './NotebookContents.svelte'
  import { conditionalArrayItem, SearchResourceTags, truncate } from '@deta/utils'
  import { type OpenTarget, type Option, ResourceTypes, SpaceEntryOrigin } from '@deta/types'
  import NotebookSidebarNoteName from './NotebookSidebarNoteName.svelte'
  import {
    useResourceManager,
    Resource,
    getResourceCtxItems,
    type ResourceSearchResult
  } from '@deta/services/resources'
  import { useMessagePortClient } from '@deta/services/messagePort'
  import { promptForFilesAndTurnIntoResources } from '@deta/services'

  let { notebookId }: { notebookId?: string } = $props()

  // Ana sayfada defter tıklanınca yeni sekme yerine pop-up açılır.
  // Ctrl/Cmd, Shift ya da orta tık eski davranışı (sekme / kenar çubuğu) korur.
  let popupNotebook = $state<{ id: string; name: string } | null>(null)

  const onNotebookClick = (notebook: { id: string; nameValue: string }, e: MouseEvent) => {
    if (notebookId === undefined && determineClickOpenTarget(e) === 'auto') {
      e.preventDefault()
      popupNotebook = { id: notebook.id, name: notebook.nameValue }
      return
    }
    handleNotebookClick(notebook.id, e)
  }

  const openPopupInTab = (e: MouseEvent) => {
    if (!popupNotebook) return
    const id = popupNotebook.id
    popupNotebook = null
    handleNotebookClick(id, e)
  }

  // Pop-up body'ye taşınır: üst öğelerden biri position: fixed'i sütuna hapsediyordu.
  const portal = (node: HTMLElement) => {
    document.body.appendChild(node)
    return { destroy: () => node.remove() }
  }

  const onPopupKey = (e: KeyboardEvent) => {
    if (popupNotebook && e.key === 'Escape') popupNotebook = null
  }

  let isCustomizingNotebook = $state(undefined) as Notebook | undefined | null
  let isNewNotebook = $state(undefined) as Notebook | undefined | null

  let searchQuery = $state('')
  let categoryScrollContainer = $state<HTMLElement>()

  let notesLoadMoreTrigger = $state<HTMLElement | null>(null)
  let sourcesLoadMoreTrigger = $state<HTMLElement | null>(null)

  // on index page, collapse notes and sources by default only showing notebooks
  // on within a notebook, collapse only sources by default
  let collapsedCategories = $derived<Set<string>>(
    notebookId ? new Set(['sources']) : new Set(['notes', 'sources'])
  )

  const notebookManager = useNotebookManager()
  const resourceManager = useResourceManager()

  // TODO: have a sane way to manage `Drafts` in the notebook manager itself
  const notebooksList = $derived(
    (() => {
      const draftsNotebook = {
        id: 'drafts',
        nameValue: 'Taslaklar',
        colorValue: [
          ['#5d5d62', '5d5d62'],
          ['#2e2f34', '#2e2f34'],
          ['#efefef', '#efefef']
        ]
      }

      const filtered = notebookManager.sortedNotebooks
        .filter((e) => {
          if (!searchQuery) return true
          return e.nameValue.toLowerCase().includes(searchQuery.toLowerCase())
        })
        .sort((a, b) => (b.data.pinned === true) - (a.data.pinned === true))

      if (!searchQuery) {
        return [draftsNotebook, ...filtered]
      } else {
        if (draftsNotebook.nameValue.toLowerCase().includes(searchQuery.toLowerCase())) {
          return [draftsNotebook, ...filtered]
        }
        return filtered
      }
    })()
  )

  const handleCreateNote = () => {
    useMessagePortClient().createNote.send({ isNewTabPage: true })
  }

  const handleCreateNotebook = async () => {
    try {
      const notebook = await notebookManager.createNotebook(
        {
          name: 'Adsız Defter'
        },
        true
      )
      isNewNotebook = notebook
    } catch (e) {
      console.error('Failed to create notebook', e)
    }
  }

  const handlePinNotebook = (notebookId: string) => {
    notebookManager.updateNotebookData(notebookId, { pinned: true })
  }
  const handleUnPinNotebook = (notebookId: string) => {
    notebookManager.updateNotebookData(notebookId, { pinned: false })
  }

  const handleDeleteNotebook = async (notebook: Notebook) => {
    const { closeType: confirmed } = await openDialog({
      title: `Sil: <i>${truncate(notebook.nameValue, 26)}</i>`,
      message: `Bu işlem geri alınamaz. <br>Kaynakların silinmeyecek.`,
      actions: [
        { title: 'İptal', type: 'reset' },
        { title: 'Sil', type: 'submit', kind: 'danger' }
      ]
    })
    if (!confirmed) return
    notebookManager.deleteNotebook(notebook.id, true)
  }

  const handleCancelNewNotebook = async (notebook: Notebook) => {
    notebookManager.deleteNotebook(notebook.id, true)
  }

  const onDeleteResource = async (resource: Resource) => {
    const { closeType: confirmed } = await openDialog({
      title: `Sil: <i>${truncate(resource.metadata.name, 26)}</i>`,
      message: `Bu işlem geri alınamaz.`,
      actions: [
        { title: 'İptal', type: 'reset' },
        { title: 'Sil', type: 'submit', kind: 'danger' }
      ]
    })
    if (!confirmed) return
    notebookManager.deleteResourcesFromSurf(resource.id, true)
  }

  const handleAddToNotebook = (notebookId: string, resourceId: string) => {
    notebookManager.addResourcesToNotebook(
      notebookId,
      [resourceId],
      SpaceEntryOrigin.ManuallyAdded,
      true
    )
  }
  const handleRemoveFromNotebook = (notebookId: string, resourceId: string) => {
    notebookManager.removeResourcesFromNotebook(notebookId, [resourceId], true)
  }

  const handleUploadFiles = async () => {
    await promptForFilesAndTurnIntoResources(resourceManager, notebookId)
  }

  const handleOpenAsFile = (resourceId: string) => {
    // @ts-ignore
    window.api.openResourceLocally(resourceId)
  }

  const handleExport = (resourceId: string) => {
    // @ts-ignore
    window.api.exportResource(resourceId)
  }

  const getSourceCardCtxItems = (resource: Resource, sourceNotebookId?: string) =>
    getResourceCtxItems({
      resource,
      sortedNotebooks: notebookManager.sortedNotebooks,
      onAddToNotebook: (notebookId) => handleAddToNotebook(notebookId, resource.id),
      onOpen: (target: OpenTarget) => openResource(resource.id, { target, offline: false }),
      onOpenOffline: (resourceId: string) =>
        openResource(resourceId, { offline: true, target: 'tab' }),
      onDeleteResource: () => onDeleteResource(resource),
      onOpenAsFile: () => handleOpenAsFile(resource.id),
      onExport: () => handleExport(resource.id),
      onRemove:
        !sourceNotebookId || sourceNotebookId === 'drafts'
          ? undefined
          : () => handleRemoveFromNotebook(sourceNotebookId, resource.id)
    })

  const categories = $derived([
    ...conditionalArrayItem(notebookId === undefined, {
      id: 'notebooks',
      label: 'Defterler',
      icon: {
        main: 'notebook',
        add: 'add'
      }
    }),
    // Ana sayfada Notlar yok: kısa notlar Dump’a, okumalar Marks’a gidiyor.
    ...conditionalArrayItem(notebookId !== undefined, {
      id: 'notes',
      label: 'Notlar',
      icon: {
        main: 'note',
        add: 'add'
      }
    }),
    {
      id: 'sources',
      label: 'Medya',
      icon: {
        main: 'link',
        add: 'folder.open'
      }
    }
  ])

  const getAddButtonAction = (categoryId: string) => {
    if (categoryId === 'notebooks') return handleCreateNotebook
    if (categoryId === 'notes') return handleCreateNote
    if (categoryId === 'sources') return handleUploadFiles
  }

  const getAddButtonTooltip = (categoryId: string) => {
    if (categoryId === 'notebooks') return 'Defter Oluştur'
    if (categoryId === 'notes') return 'Not Oluştur'
    if (categoryId === 'sources') return 'Medya İçe Aktar'
  }

  const toggleCategoryCollapse = (categoryId: string) => {
    const newCollapsed = new Set(collapsedCategories)
    if (newCollapsed.has(categoryId)) {
      newCollapsed.delete(categoryId)
    } else {
      newCollapsed.add(categoryId)
    }
    collapsedCategories = newCollapsed
  }

  const resetCollapsedCategories = () => {
    collapsedCategories = new Set()
  }

  const isCategoryCollapsed = (categoryId: string) => collapsedCategories.has(categoryId)

  $effect(() => {
    if (searchQuery.length > 0) {
      if (categoryScrollContainer) {
        categoryScrollContainer.scrollTo({ left: 0, behavior: 'smooth' })
      }
      resetCollapsedCategories()
    }
  })
</script>

{#snippet loadingSnippet()}
  <div class="loading-more">
    <Icon name="spinner" />
  </div>
{/snippet}

{#snippet noResultsSnippet(categoryLabel: string)}
  <section class="empty">
    <p>"{searchQuery}" için {categoryLabel} bulunamadı</p>
  </section>
{/snippet}

{#snippet notesList({ resources, searchResults, pagination, loadMore })}
  {#if searchQuery && searchResults?.length === 0}
    {@render noResultsSnippet('not')}
  {:else if resources.length <= 0}
    {#if searchQuery.length > 0}
      {@render noResultsSnippet('not')}
    {:else}
      <div class="px py">
        <section class="empty">
          <h1>Nitorel Surf Notları nedir?</h1>

          <p style="max-width: 50ch;">
            Nitorel Surf notları, bu deftere yazdığın zengin metin belgeleridir.
          </p>

          <p style="max-width: 48ch;">Yeni bir not için yukarıdaki + düğmesini kullan.</p>
        </section>
      </div>
    {/if}
  {:else}
    <div class="sources-grid">
      {#each searchResults ?? resources as resource, i (typeof resource === 'string' ? resource : resource.id + i)}
        <ResourceLoader {resource}>
          {#snippet children(resource: Resource)}
            <NotebookSidebarNoteName {resource} sourceNotebookId={notebookId} />
          {/snippet}
        </ResourceLoader>
      {/each}
    </div>

    {#if pagination.hasMore && !searchQuery}
      <div
        class="load-more-trigger"
        bind:this={notesLoadMoreTrigger}
        data-load-more="notes"
        use:attachLoadMore={loadMore}
      >
        {#if pagination.isLoadingMore}
          {@render loadingSnippet()}
        {/if}
      </div>
    {/if}
  {/if}
{/snippet}

{#snippet sourcesList({ resources, searchResults, pagination, loadMore })}
  {#if searchQuery && searchResults?.length === 0}
    {@render noResultsSnippet('medya')}
  {:else if resources.length === 0}
    <div class="px py">
      <div class="empty">
        <h1>Nitorel Surf Medyası</h1>

        <p style="max-width: 55ch;">
          Web’den ya da bilgisayarından defterine medya ekle ve Nitorel Surf Notlarıyla birlikte
          kullanarak harika bir şeye dönüştür.
        </p>

        <p style="max-width: 57ch;">
          Gezinirken "Kaydet" düğmesiyle web sayfalarını kaydet, yerel dosyaları içe aktar ya da
          diğer defterlerdeki medyaya sağ tıklayarak ekle.
        </p>
      </div>
    </div>
  {:else}
    <div class="sources-grid">
      {#each searchResults ?? resources as resource, i (typeof resource === 'string' ? resource : resource.id + i)}
        <ResourceLoader {resource}>
          {#snippet children(resource: Resource)}
            <div class="source-tile">
              <SourceCard
                --width={'34px'}
                --height={'41px'}
                --max-width={''}
                {resource}
                text
                {onDeleteResource}
                onclick={(e) => handleResourceClick(resource.id, e)}
                {@attach contextMenu({
                  canOpen: true,
                  items: getSourceCardCtxItems(resource, notebookId)
                })}
              />
            </div>
          {/snippet}
        </ResourceLoader>
      {/each}
    </div>

    {#if pagination.hasMore && !searchQuery}
      <div
        class="load-more-trigger"
        bind:this={sourcesLoadMoreTrigger}
        data-load-more="sources"
        use:attachLoadMore={loadMore}
      >
        {#if pagination.isLoadingMore}
          {@render loadingSnippet()}
        {/if}
      </div>
    {/if}
  {/if}
{/snippet}

{#if isCustomizingNotebook}
  <NotebookEditor bind:notebook={isCustomizingNotebook} />
{:else if isCustomizingNotebook === null}
  <NotebookEditor />
{/if}

{#if isNewNotebook}
  <NotebookEditor
    bind:notebook={isNewNotebook}
    mode="create"
    oncreate={() => {
      handlePinNotebook(isNewNotebook!.id)
      isNewNotebook = null
    }}
    oncancel={() => {
      handleCancelNewNotebook(isNewNotebook!)
      isNewNotebook = null
    }}
  />
{/if}

<svelte:window onkeydown={onPopupKey} />

{#if popupNotebook}
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
  <div class="notebook-popup-backdrop" use:portal onclick={() => (popupNotebook = null)}>
    <div
      class="notebook-popup"
      role="dialog"
      tabindex="-1"
      aria-modal="true"
      aria-label={popupNotebook.name}
      onclick={(e) => e.stopPropagation()}
    >
      <header class="notebook-popup-head">
        <h2>{popupNotebook.name}</h2>
        <div class="notebook-popup-actions">
          <button onclick={openPopupInTab}>Sekmede aç</button>
          <button class="close" aria-label="Kapat" onclick={() => (popupNotebook = null)}>
            <Icon name="close" size="1rem" />
          </button>
        </div>
      </header>
      <div class="notebook-popup-body">
        {#key popupNotebook.id}
          <NotebookContentsSelf notebookId={popupNotebook.id} />
        {/key}
      </div>
    </div>
  </div>
{/if}

<div class="library-container">
  <header class="library-header">
    <h3 class="library-title">
      {notebookId ? 'Defterin' : 'Kitaplığın'}
    </h3>
    <SearchInput bind:value={searchQuery} />
  </header>
  <div class="categories-scroll-container" bind:this={categoryScrollContainer}>
    <div class="categories-scroll-content">
      {#each categories as category}
        <div class="category-section">
          <div class="category-header">
            <button class="category-tab" onclick={() => toggleCategoryCollapse(category.id)}>
              <Icon name={category.icon.main} />
              <span>{category.label}</span>
              <Icon
                name={isCategoryCollapsed(category.id) ? 'chevron.down' : 'chevron.up'}
                style="margin-left: auto; font-size: 0.8rem; opacity: 0.5;"
              />
            </button>
            {#if !isCategoryCollapsed(category.id)}
              <Button
                size="sm"
                tooltip={getAddButtonTooltip(category.id)}
                onclick={getAddButtonAction(category.id)}
                class="category-add-btn"
              >
                <Icon name={category.icon.add} />
              </Button>
            {/if}
          </div>

          {#if !isCategoryCollapsed(category.id)}
            <div class={'category-content'}>
              {#if category.id === 'notebooks'}
                {#if notebooksList.length <= 0 && searchQuery.length > 0}
                  {@render noResultsSnippet('defter')}
                {/if}
                <div class="notebook-grid">
                  {#each notebooksList as notebook, i (notebook.id + i)}
                    <div
                      class="notebook-wrapper"
                      style="width: 100%;max-width: 11.25ch;"
                      style:--delay={100 + i * 10 + 'ms'}
                    >
                      <NotebookCover
                        {notebook}
                        height="17.25ch"
                        fontSize="0.85rem"
                        onclick={(e) => onNotebookClick(notebook, e)}
                        canPin={notebook.id !== 'drafts'}
                        onpin={() => handlePinNotebook(notebook.id)}
                        onunpin={() => handleUnPinNotebook(notebook.id)}
                        {@attach contextMenu({
                          canOpen: notebook.id !== 'drafts',
                          items: [
                            !notebook.data?.pinned
                              ? {
                                  type: 'action',
                                  text: 'Favorilere Ekle',
                                  icon: 'heart',
                                  action: () => handlePinNotebook(notebook.id)
                                }
                              : {
                                  type: 'action',
                                  text: 'Favorilerden Çıkar',
                                  icon: 'heart.off',
                                  action: () => handleUnPinNotebook(notebook.id)
                                },
                            {
                              type: 'action',
                              text: 'Özelleştir',
                              icon: 'edit',
                              action: () => (isCustomizingNotebook = notebook)
                            },
                            {
                              type: 'action',
                              kind: 'danger',
                              text: 'Sil',
                              icon: 'trash',
                              action: () => handleDeleteNotebook(notebook)
                            }
                          ]
                        })}
                      />
                    </div>
                  {/each}
                </div>
              {:else if category.id === 'notes'}
                <ul>
                  <SurfLoader
                    pageSize={20}
                    {notebookId}
                    tags={[
                      SearchResourceTags.ResourceType(ResourceTypes.DOCUMENT_SPACE_NOTE, 'eq')
                    ]}
                    search={{
                      query: searchQuery,
                      tags: [
                        SearchResourceTags.ResourceType(ResourceTypes.DOCUMENT_SPACE_NOTE, 'eq')
                      ],
                      parameters: {
                        semanticSearch: false
                      }
                    }}
                  >
                    {#snippet children(loaderData)}
                      {@render notesList(loaderData)}
                    {/snippet}
                    {#snippet loading()}
                      {@render loadingSnippet()}
                    {/snippet}
                  </SurfLoader>
                </ul>
              {:else if category.id === 'sources'}
                <SurfLoader
                  pageSize={20}
                  {notebookId}
                  tags={[SearchResourceTags.ResourceType(ResourceTypes.DOCUMENT_SPACE_NOTE, 'ne')]}
                  search={{
                    query: searchQuery,
                    tags: [
                      SearchResourceTags.ResourceType(ResourceTypes.DOCUMENT_SPACE_NOTE, 'ne')
                    ],
                    parameters: {
                      semanticSearch: false
                    }
                  }}
                >
                  {#snippet children(loaderData)}
                    {@render sourcesList(loaderData)}
                  {/snippet}
                  {#snippet loading()}
                    {@render loadingSnippet()}
                  {/snippet}
                </SurfLoader>
              {/if}
            </div>
          {/if}
        </div>
      {/each}
    </div>
  </div>
</div>

<style lang="scss">
  .library-container {
    display: flex;
    flex-direction: column;
    height: 100%;
    padding-right: 10px !important;
  }

  .library-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding-bottom: 1rem;
    margin-bottom: 1rem;
    gap: 0.75rem;

    :global(input) {
      transition: all 0.2s ease;
    }
  }

  .library-title-button {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    padding: 0.25rem;
    background: none;
    border: none;
    border-radius: 8px;
    cursor: pointer;
    transition: all 0.2s ease;

    &:hover {
      background: light-dark(rgba(27, 23, 18, 0.05), rgba(255, 255, 255, 0.05));
    }

    :global([data-icon]) {
      transition: transform 0.2s ease;
    }
  }

  .library-title {
    color: var(--nt-ink, #1b1712);
    font-family: 'Fraunces', 'Gambarino', Georgia, serif;
    font-size: 1.4rem;
    font-weight: 700;
    margin: 0;
  }

  .categories-scroll-container {
    overflow-x: auto;
    overflow-y: hidden;
    scrollbar-width: thin;
    scrollbar-color: light-dark(rgba(27, 23, 18, 0.2), rgba(255, 255, 255, 0.2)) transparent;
    scroll-behavior: smooth;

    &::-webkit-scrollbar {
      height: 8px;
    }

    &::-webkit-scrollbar-track {
      background: transparent;
    }

    &::-webkit-scrollbar-thumb {
      background-color: light-dark(rgba(27, 23, 18, 0.2), rgba(255, 255, 255, 0.2));
      border-radius: 4px;
      transition: background-color 0.2s ease;
    }

    &::-webkit-scrollbar-thumb:hover {
      background-color: light-dark(rgba(27, 23, 18, 0.3), rgba(255, 255, 255, 0.3));
    }
  }

  .categories-scroll-content {
    display: flex;
    flex-direction: column;
    gap: 1.5rem;
    padding-bottom: 1rem;
  }

  .category-section {
    flex-shrink: 0;
  }

  .category-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 1rem;
    gap: 0.5rem;
  }

  .category-tab {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    padding: 0.25rem;
    background: none;
    border: none;
    border-radius: 8px;
    font-size: 0.95rem;
    font-weight: 600;
    color: var(--nt-ink, #1b1712);
    cursor: pointer;
    transition: all 0.2s ease;

    &:hover {
      background: light-dark(rgba(27, 23, 18, 0.05), rgba(255, 255, 255, 0.05));
    }

    :global([data-icon]) {
      transition: transform 0.2s ease;
    }
  }

  :global(.category-add-btn[data-button-root]) {
    padding: 0.35rem 0.5rem;
    opacity: 0.6;
    flex-shrink: 0;

    &:hover {
      opacity: 1;
    }
  }

  .category-content {
    max-height: min(360px, 40vh);
    overflow-y: auto;
    transform-origin: top;
    scroll-behavior: smooth;
    scrollbar-width: thin;
    scrollbar-color: light-dark(rgba(27, 23, 18, 0.15), rgba(255, 255, 255, 0.15)) transparent;

    &::-webkit-scrollbar {
      width: 6px;
    }

    &::-webkit-scrollbar-track {
      background: transparent;
    }

    &::-webkit-scrollbar-thumb {
      background-color: light-dark(rgba(27, 23, 18, 0.15), rgba(255, 255, 255, 0.15));
      border-radius: 3px;
      transition: background-color 0.2s ease;
    }

    &::-webkit-scrollbar-thumb:hover {
      background-color: light-dark(rgba(27, 23, 18, 0.25), rgba(255, 255, 255, 0.25));
    }

    @media screen and (min-width: 1440px) {
      max-height: 50vh;
    }

    @media screen and (min-width: 1920px) {
      max-height: 60vh;
    }
  }

  .notebook-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(11.3ch, 1fr));
    gap: 0.5rem;
  }

  .sources-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.6rem;
    grid-auto-rows: 64px;
    padding: 2px 6px 6px 2px;
  }

  // Nitorel card: ink outline, offset shadow on hover.
  .source-tile {
    display: flex;
    align-items: center;
    min-width: 0;
    padding: 0 0.5rem;
    border-radius: 12px;
    border: 2px solid var(--nt-line, #1b1712);
    background: light-dark(#fff, var(--nt-card, #26221c));
    transition:
      transform 120ms ease-out,
      box-shadow 120ms ease-out;

    > :global(*) {
      flex: 1;
      min-width: 0;
    }

    &:hover {
      transform: translate(-1px, -1px);
      box-shadow: 3px 3px 0 var(--nt-shadow, #1b1712);
    }
  }

  .load-more-trigger {
    text-align: center;
    width: 100%;
    margin-top: 1rem;
    padding: 0.5rem;
  }

  .loading-more {
    display: flex;
    justify-content: center;
    align-items: center;
    gap: 0.5rem;
    color: light-dark(rgba(27, 23, 18, 0.5), rgba(255, 255, 255, 0.5));
  }

  .empty {
    width: 100%;
    border: 2px dashed light-dark(rgba(27, 23, 18, 0.35), rgba(251, 246, 236, 0.3));
    padding: 0.75rem 0.75rem;
    border-radius: 12px;
    gap: 0.5rem;
    color: light-dark(rgba(27, 23, 18, 0.25), rgba(255, 255, 255, 0.3));
    text-align: center;
    text-wrap: pretty;
    display: flex;
    flex-direction: column;
    justify-content: center;
    align-items: center;

    h3 {
      color: light-dark(rgba(27, 23, 18, 0.75), rgba(255, 255, 255, 0.8));
    }

    p {
      font-size: var(--title-sm-fontSize);
      line-height: var(--title-sm-lineHeight);
      letter-spacing: 0.015em;
      font-weight: 400;
      color: light-dark(rgba(27, 23, 18, 0.5), rgba(255, 255, 255, 0.5));
      max-width: 60ch;
    }
  }

  .notebook-popup-backdrop {
    position: fixed;
    inset: 0;
    z-index: 1000;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 4vh 4vw;
    background: rgba(27, 23, 18, 0.28);
    backdrop-filter: blur(2px);
  }

  .notebook-popup {
    width: min(64rem, 100%);
    max-height: 100%;
    display: flex;
    flex-direction: column;
    background: light-dark(#fbf6ec, #1d1914);
    border: 1.5px solid light-dark(#1b1712, #433f39);
    border-radius: 16px;
    box-shadow: 6px 6px 0 light-dark(#1b1712, #1b1712);
    overflow: hidden;
  }

  .notebook-popup-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    padding: 0.9rem 1.1rem;
    border-bottom: 1px solid light-dark(rgba(27, 23, 18, 0.12), rgba(255, 255, 255, 0.08));

    h2 {
      margin: 0;
      font-size: 1.15rem;
      font-weight: 600;
    }
  }

  .notebook-popup-actions {
    display: flex;
    align-items: center;
    gap: 0.5rem;

    button {
      display: inline-flex;
      align-items: center;
      gap: 0.3rem;
      padding: 0.35rem 0.7rem;
      border-radius: 8px;
      border: 1px solid light-dark(rgba(27, 23, 18, 0.25), rgba(255, 255, 255, 0.15));
      background: transparent;
      font-size: 0.85rem;
      cursor: pointer;

      &:hover {
        background: light-dark(rgba(27, 23, 18, 0.06), rgba(255, 255, 255, 0.06));
      }
    }
  }

  .notebook-popup-body {
    overflow-y: auto;
    padding: 0.5rem 0.5rem 1.5rem;
  }
</style>
