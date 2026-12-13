<script lang="ts">
  import { onMount } from 'svelte'
  import { Icon } from '@deta/icons'
  import { addDays, format, isSameDay, startOfWeek } from 'date-fns'
  import { tr } from 'date-fns/locale'

  type Task = {
    id: string
    project_id: string
    project: string
    title: string
    due_date: string | null
    done: boolean
  }
  type Project = { id: string; title: string }
  type AgendaResult =
    | { ok: true; version: number; tasks: Task[]; projects: Project[] }
    | { ok: false; reason: 'signed-out' | 'disabled' | 'failed' }
  type DoneInput = { version: number; project_id: string; id: string; done: boolean }
  type CreateInput = { version: number; project_id: string; title: string; due_date: string | null }
  type WriteResult = 'ok' | 'conflict' | 'signed-out' | 'failed'
  type Api = {
    nitorelMarksAgenda?: () => Promise<AgendaResult>
    nitorelMarksTaskDone?: (input: DoneInput) => Promise<WriteResult>
    nitorelMarksTaskCreate?: (input: CreateInput) => Promise<WriteResult>
    nitorelOpenApp?: (app: 'dump' | 'marks' | 'day') => void
  }
  const api = () => window.api as unknown as Api

  const REFRESH_MS = 60_000

  // Son başarılı liste: ağ yokken (ya da Nitorel'e ulaşılamazken) bu gösterilir.
  // Oturum kapanınca ya da Marks kapatılınca silinir.
  const CACHE_KEY = 'nitorel-agenda-cache-v1'
  type AgendaCache = { savedAt: number; version: number; tasks: Task[]; projects: Project[] }
  const readCache = (): AgendaCache | null => {
    try {
      const c = JSON.parse(localStorage.getItem(CACHE_KEY) ?? 'null')
      return c && Array.isArray(c.tasks) && Array.isArray(c.projects) ? c : null
    } catch {
      return null
    }
  }
  const writeCache = (c: AgendaCache) => {
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify(c))
    } catch {}
  }
  const clearCache = () => localStorage.removeItem(CACHE_KEY)
  // Önbellekten gösterilirken son başarılı güncellemenin zamanı; çevrimiçiyken null.
  let offlineSince = $state<number | null>(null)

  let state = $state<'loading' | 'ready' | 'signed-out' | 'disabled' | 'failed'>('loading')
  let tasks = $state<Task[]>([])
  let version = 0
  let weekOffset = $state(0)
  let showUndated = $state(false)
  let busy = $state<Record<string, boolean>>({})
  let projects = $state<Project[]>([])

  // Hızlı ekleme: bir günün + düğmesi o güne satır içi bir giriş açar.
  const LAST_PROJECT_KEY = 'nitorel-agenda-last-project'
  const TITLE_MAX = 300
  let addingDay = $state<string | null>(null)
  let draftTitle = $state('')
  let draftProject = $state('')
  let adding = $state(false)
  let addError = $state('')

  const dayKey = (d: Date) => format(d, 'yyyy-MM-dd')
  // Kenar çubuğu günlerce açık kalabilir: "bugün" her yenilemede güncellenir.
  let now = $state(new Date())
  const today = $derived(now)
  const weekStart = $derived(addDays(startOfWeek(now, { weekStartsOn: 1 }), weekOffset * 7))
  const days = $derived(Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)))
  const weekLabel = $derived(
    `${format(days[0], 'd MMM', { locale: tr })} - ${format(days[6], 'd MMM', { locale: tr })}`
  )

  const byDay = $derived.by(() => {
    const map = new Map<string, Task[]>()
    for (const t of tasks) {
      if (!t.due_date) continue
      const list = map.get(t.due_date) ?? []
      list.push(t)
      map.set(t.due_date, list)
    }
    for (const list of map.values()) list.sort((a, b) => Number(a.done) - Number(b.done))
    return map
  })
  // Only on the current week: open tasks from before this week. Earlier days of this
  // week already list their own tasks, so they are not repeated here.
  const overdue = $derived(
    weekOffset === 0
      ? tasks.filter((t) => !t.done && t.due_date && t.due_date < dayKey(days[0]))
      : []
  )
  const undated = $derived(tasks.filter((t) => !t.done && !t.due_date))
  const openThisWeek = $derived(
    days.reduce((n, d) => n + (byDay.get(dayKey(d)) ?? []).filter((t) => !t.done).length, 0)
  )

  async function load(quiet = false) {
    const fetcher = api().nitorelMarksAgenda
    if (!fetcher) {
      state = 'failed'
      return
    }
    now = new Date()
    if (!quiet) state = 'loading'
    const result = await fetcher().catch(() => ({ ok: false, reason: 'failed' }) as AgendaResult)
    if (result.ok) {
      tasks = result.tasks
      projects = result.projects ?? []
      version = result.version
      offlineSince = null
      state = 'ready'
      writeCache({
        savedAt: Date.now(),
        version,
        tasks: $state.snapshot(tasks),
        projects: $state.snapshot(projects)
      })
      return
    }
    if (result.reason !== 'failed') {
      clearCache()
      offlineSince = null
      if (!quiet || state !== 'ready' || result.reason === 'signed-out') state = result.reason
      return
    }
    // Ulaşılamadı: ekranda liste varsa kalır, yoksa son kayıtlı liste gösterilir.
    if (state === 'ready') {
      offlineSince ??= readCache()?.savedAt ?? Date.now()
      return
    }
    const cache = readCache()
    if (cache) {
      tasks = cache.tasks
      projects = cache.projects
      version = cache.version
      offlineSince = cache.savedAt
      state = 'ready'
    } else {
      state = 'failed'
    }
  }

  const offline = $derived(offlineSince !== null)
  const offlineLabel = $derived(
    offlineSince === null
      ? ''
      : isSameDay(new Date(offlineSince), now)
        ? format(new Date(offlineSince), 'HH:mm')
        : format(new Date(offlineSince), 'd MMM HH:mm', { locale: tr })
  )

  async function toggle(task: Task) {
    const setter = api().nitorelMarksTaskDone
    if (!setter || busy[task.id] || offline) return
    const done = !task.done
    busy = { ...busy, [task.id]: true }
    task.done = done
    const send = () => setter({ version, project_id: task.project_id, id: task.id, done })
    let result = await send().catch(() => 'failed' as const)
    if (result === 'conflict') {
      // Another device changed Marks: read the new version, then try once more.
      await load(true)
      result = await send().catch(() => 'failed' as const)
    }
    if (result !== 'ok') task.done = !done
    if (result === 'signed-out') state = 'signed-out'
    busy = { ...busy, [task.id]: false }
    void load(true)
  }

  function startAdd(day: string) {
    addingDay = day
    draftTitle = ''
    addError = ''
    const last = localStorage.getItem(LAST_PROJECT_KEY)
    draftProject = projects.some((p) => p.id === last) ? last! : (projects[0]?.id ?? '')
  }

  function cancelAdd() {
    addingDay = null
    addError = ''
  }

  async function submitAdd() {
    const create = api().nitorelMarksTaskCreate
    const title = draftTitle.trim()
    const due = addingDay
    if (!create || adding || !due || !title || !draftProject) return
    adding = true
    addError = ''
    const send = () => create({ version, project_id: draftProject, title, due_date: due })
    let result = await send().catch(() => 'failed' as const)
    if (result === 'conflict') {
      // Başka bir cihaz Marks'ı değiştirdi: yeni sürümü oku, bir kez daha dene.
      await load(true)
      result = await send().catch(() => 'failed' as const)
    }
    adding = false
    if (result === 'ok') {
      localStorage.setItem(LAST_PROJECT_KEY, draftProject)
      addingDay = null
      void load(true)
    } else if (result === 'signed-out') {
      addingDay = null
      state = 'signed-out'
    } else {
      addError = 'Görev eklenemedi. Tekrar dene.'
    }
  }

  function onAddKey(e: KeyboardEvent) {
    if (e.key === 'Enter' && !e.isComposing) {
      e.preventDefault()
      void submitAdd()
    } else if (e.key === 'Escape') {
      e.stopPropagation()
      cancelAdd()
    }
  }

  const focusOnMount = (node: HTMLElement) => node.focus()

  const openMarks = () => api().nitorelOpenApp?.('marks')

  onMount(() => {
    void load()
    const timer = setInterval(() => void load(true), REFRESH_MS)
    const onFocus = () => void load(true)
    window.addEventListener('focus', onFocus)
    window.addEventListener('online', onFocus)
    return () => {
      clearInterval(timer)
      window.removeEventListener('focus', onFocus)
      window.removeEventListener('online', onFocus)
    }
  })
</script>

{#snippet taskRow(task: Task, showDate = false)}
  <li class="task" class:done={task.done}>
    <button
      class="check"
      aria-label={task.done ? 'Yapılmadı olarak işaretle' : 'Yapıldı olarak işaretle'}
      aria-pressed={task.done}
      disabled={busy[task.id] || offline}
      title={offline ? 'Çevrimdışı: bağlantı gelince işaretleyebilirsin' : undefined}
      onclick={() => toggle(task)}
    >
      {#if task.done}<Icon name="check" size="0.8rem" />{/if}
    </button>
    <div class="task-text">
      <span class="title">{task.title}</span>
      <span class="meta">
        {task.project}{#if showDate && task.due_date}
          · {format(new Date(task.due_date + 'T00:00'), 'd MMM', { locale: tr })}{/if}
      </span>
    </div>
  </li>
{/snippet}

<section class="agenda">
  <header>
    <div class="heading">
      <h2>Haftalık ajanda</h2>
      <span class="sub">Marks görevleri</span>
    </div>
    <div class="actions">
      <button class="icon" aria-label="Yenile" onclick={() => load()}>
        <Icon name="reload" size="0.95rem" />
      </button>
      <button class="link" onclick={openMarks}>Marks'ı aç</button>
    </div>
  </header>

  <nav class="week">
    <button class="icon" aria-label="Önceki hafta" onclick={() => (weekOffset -= 1)}>
      <Icon name="chevron.left" size="1rem" />
    </button>
    <button class="week-label" onclick={() => (weekOffset = 0)} title="Bu haftaya dön">
      {weekOffset === 0 ? 'Bu hafta' : weekLabel}
      {#if state === 'ready'}<span class="count">{openThisWeek} açık</span>{/if}
    </button>
    <button class="icon" aria-label="Sonraki hafta" onclick={() => (weekOffset += 1)}>
      <Icon name="chevron.right" size="1rem" />
    </button>
  </nav>

  <div class="body">
    {#if state === 'loading'}
      <p class="empty">Görevler yükleniyor…</p>
    {:else if state === 'signed-out'}
      <div class="notice">
        <p>Görevlerini görmek için Nitorel hesabına giriş yap.</p>
        <button class="primary" onclick={openMarks}>Giriş yap</button>
      </div>
    {:else if state === 'disabled'}
      <div class="notice">
        <p>Marks projeleri hesabında açık değil.</p>
        <button class="primary" onclick={openMarks}>Marks'ı aç</button>
      </div>
    {:else if state === 'failed'}
      <div class="notice">
        <p>Görevler alınamadı.</p>
        <button class="primary" onclick={() => load()}>Tekrar dene</button>
      </div>
    {:else}
      {#if offline}
        <div class="offline">
          <span>Çevrimdışı · son güncelleme {offlineLabel}</span>
          <button class="link" onclick={() => load(true)}>Tekrar dene</button>
        </div>
      {/if}
      {#if overdue.length}
        <div class="day overdue">
          <h3>Gecikmiş <span>{overdue.length}</span></h3>
          <ul>
            {#each overdue as task (task.id)}{@render taskRow(task, true)}{/each}
          </ul>
        </div>
      {/if}

      {#each days as day (dayKey(day))}
        {@const key = dayKey(day)}
        {@const list = byDay.get(key) ?? []}
        <div class="day" class:today={isSameDay(day, today)}>
          <h3>
            {format(day, 'EEEE', { locale: tr })}
            <span>{format(day, 'd MMMM', { locale: tr })}</span>
            {#if projects.length && addingDay !== key && !offline}
              <button
                class="add"
                aria-label={`${format(day, 'd MMMM', { locale: tr })} için görev ekle`}
                title="Görev ekle"
                onclick={() => startAdd(key)}
              >
                <Icon name="add" size="0.85rem" />
              </button>
            {/if}
          </h3>
          {#if addingDay === key}
            <div class="quick-add">
              <input
                type="text"
                placeholder="Yeni görev"
                maxlength={TITLE_MAX}
                bind:value={draftTitle}
                onkeydown={onAddKey}
                disabled={adding}
                use:focusOnMount
              />
              <div class="quick-add-row">
                <select bind:value={draftProject} disabled={adding} aria-label="Proje">
                  {#each projects as p (p.id)}
                    <option value={p.id}>{p.title}</option>
                  {/each}
                </select>
                <button class="primary" onclick={submitAdd} disabled={adding || !draftTitle.trim()}>
                  {adding ? 'Ekleniyor…' : 'Ekle'}
                </button>
                <button class="link" onclick={cancelAdd} disabled={adding}>Vazgeç</button>
              </div>
              {#if addError}<p class="add-error">{addError}</p>{/if}
            </div>
          {/if}
          {#if list.length}
            <ul>
              {#each list as task (task.id)}{@render taskRow(task)}{/each}
            </ul>
          {:else if addingDay !== key}
            <p class="none">Görev yok</p>
          {/if}
        </div>
      {/each}

      {#if undated.length}
        <div class="day undated">
          <button class="toggle" onclick={() => (showUndated = !showUndated)}>
            <Icon name={showUndated ? 'chevron.down' : 'chevron.right'} size="0.9rem" />
            Tarihsiz <span>{undated.length}</span>
          </button>
          {#if showUndated}
            <ul>
              {#each undated as task (task.id)}{@render taskRow(task)}{/each}
            </ul>
          {/if}
        </div>
      {/if}
    {/if}
  </div>
</section>

<style lang="scss">
  .agenda {
    display: flex;
    flex-direction: column;
    height: 100%;
    min-height: 0;
    color: light-dark(#1b1712, #ebe6dd);
    background: light-dark(#fbf6ec, #1d1914);
    border-radius: 12px;
    overflow: hidden;
  }

  header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 0.75rem;
    padding: 1rem 1rem 0.5rem;

    h2 {
      margin: 0;
      font-size: 1.1rem;
      font-weight: 600;
    }
    .sub {
      font-size: 0.8rem;
      opacity: 0.6;
    }
  }

  .actions {
    display: flex;
    align-items: center;
    gap: 0.4rem;
  }

  button {
    font: inherit;
    color: inherit;
    background: transparent;
    border: none;
    cursor: pointer;
  }

  .icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 1.8rem;
    height: 1.8rem;
    border-radius: 8px;

    &:hover {
      background: light-dark(rgba(27, 23, 18, 0.07), rgba(255, 255, 255, 0.07));
    }
  }

  .link,
  .primary {
    padding: 0.3rem 0.65rem;
    border-radius: 8px;
    border: 1px solid light-dark(rgba(27, 23, 18, 0.25), rgba(255, 255, 255, 0.18));
    font-size: 0.82rem;

    &:hover {
      background: light-dark(rgba(27, 23, 18, 0.06), rgba(255, 255, 255, 0.06));
    }
  }

  .offline {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    margin-bottom: 0.5rem;
    padding: 0.45rem 0.6rem;
    border-radius: 8px;
    font-size: 0.78rem;
    background: light-dark(#f9eedc, rgba(231, 187, 135, 0.14));
    border: 1px solid light-dark(rgba(201, 133, 62, 0.35), rgba(231, 187, 135, 0.3));
  }

  .week {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0.25rem 0.75rem 0.5rem;
    border-bottom: 1px solid light-dark(rgba(27, 23, 18, 0.1), rgba(255, 255, 255, 0.08));
  }

  .week-label {
    display: inline-flex;
    align-items: baseline;
    gap: 0.5rem;
    font-weight: 600;
    font-size: 0.9rem;

    .count {
      font-weight: 400;
      font-size: 0.78rem;
      opacity: 0.6;
    }
  }

  .body {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    padding: 0.5rem 0.75rem 1.5rem;
  }

  .day {
    padding: 0.55rem 0.25rem;
    border-bottom: 1px dashed light-dark(rgba(27, 23, 18, 0.1), rgba(255, 255, 255, 0.07));

    h3 {
      display: flex;
      align-items: baseline;
      gap: 0.5rem;
      margin: 0 0 0.3rem;
      font-size: 0.85rem;
      font-weight: 600;
      text-transform: capitalize;

      span {
        font-weight: 400;
        font-size: 0.78rem;
        opacity: 0.55;
      }
    }

    &.today h3 {
      color: light-dark(#9c6833, #d49d63);
    }

    &.overdue h3 {
      color: light-dark(#b91c1c, #f87171);
    }
  }

  .add {
    margin-left: auto;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 1.4rem;
    height: 1.4rem;
    border-radius: 6px;
    opacity: 0.45;

    &:hover,
    &:focus-visible {
      opacity: 1;
      background: light-dark(rgba(27, 23, 18, 0.07), rgba(255, 255, 255, 0.07));
    }
  }

  .quick-add {
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
    margin: 0.2rem 0 0.4rem;

    input,
    select {
      font: inherit;
      font-size: 0.85rem;
      color: inherit;
      background: light-dark(#fff, rgba(255, 255, 255, 0.05));
      border: 1px solid light-dark(rgba(27, 23, 18, 0.25), rgba(255, 255, 255, 0.18));
      border-radius: 8px;
      padding: 0.35rem 0.5rem;
    }

    input:focus,
    select:focus {
      outline: 2px solid light-dark(#9c6833, #d49d63);
      outline-offset: -1px;
    }
  }

  .quick-add-row {
    display: flex;
    align-items: center;
    gap: 0.4rem;

    select {
      flex: 1;
      min-width: 0;
    }

    button:disabled {
      opacity: 0.5;
      cursor: default;
    }
  }

  .add-error {
    margin: 0;
    font-size: 0.78rem;
    color: light-dark(#b91c1c, #f87171);
  }

  .toggle {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    font-size: 0.85rem;
    font-weight: 600;

    span {
      font-weight: 400;
      opacity: 0.55;
    }
  }

  ul {
    list-style: none;
    margin: 0;
    padding: 0;
  }

  .task {
    display: flex;
    align-items: flex-start;
    gap: 0.55rem;
    padding: 0.3rem 0.25rem;
    border-radius: 8px;

    &:hover {
      background: light-dark(rgba(27, 23, 18, 0.04), rgba(255, 255, 255, 0.04));
    }

    &.done .title {
      text-decoration: line-through;
      opacity: 0.5;
    }
  }

  .check {
    flex-shrink: 0;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 1.05rem;
    height: 1.05rem;
    margin-top: 0.1rem;
    border-radius: 5px;
    border: 1.5px solid light-dark(rgba(27, 23, 18, 0.5), rgba(255, 255, 255, 0.4));

    .done & {
      background: light-dark(#1b1712, #ebe6dd);
      color: light-dark(#fbf6ec, #1d1914);
      border-color: transparent;
    }

    &:disabled {
      opacity: 0.5;
      cursor: progress;
    }
  }

  .task-text {
    display: flex;
    flex-direction: column;
    min-width: 0;

    .title {
      font-size: 0.88rem;
      line-height: 1.3;
      overflow-wrap: anywhere;
    }
    .meta {
      font-size: 0.74rem;
      opacity: 0.55;
    }
  }

  .none,
  .empty {
    margin: 0;
    font-size: 0.8rem;
    opacity: 0.45;
  }

  .notice {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 0.6rem;
    padding: 1rem 0.25rem;

    p {
      margin: 0;
      font-size: 0.88rem;
    }
  }
</style>
