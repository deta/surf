<script lang="ts">
  import { onMount } from 'svelte'

  /*
   * Ayarlar → Nitorel: same layout as nitorel.com/profil → Hesap (pkm-acc cards: a heading, a
   * grey sub line, checkboxes with a bold line and a small one). Clipper settings live in the main
   * process (`userData/nitorel-clipper.json`, see main/nitorelClipper.ts).
   */

  type Settings = {
    marks: boolean
    vault: boolean
    local: boolean
    localFolder: string
    frontmatter: boolean
    tags: string
  }
  type Account = { signedIn: false } | { signedIn: true; email: string; name: string }

  const api = () =>
    window.api as unknown as {
      nitorelAccount: () => Promise<Account>
      nitorelSignIn: () => Promise<Account | { error: string }>
      nitorelSignOut: () => Promise<Account>
      nitorelClipperSettings: () => Promise<Settings>
      nitorelClipperSettingsUpdate: (patch: Partial<Settings>) => Promise<Settings>
      nitorelClipPickFolder: () => Promise<Settings>
      nitorelClipOpenFolder: () => Promise<void>
      openURL: (url: string, active: boolean) => void
    }

  let settings = $state<Settings | null>(null)
  let account = $state<Account>({ signedIn: false })
  let busy = $state(false)
  let message = $state('')
  let tagsDraft = $state('')

  const initials = $derived.by(() => {
    if (!account.signedIn) return '?'
    const source = account.name || account.email.split('@')[0] || '?'
    const parts = source
      .trim()
      .split(/[\s._-]+/)
      .filter(Boolean)
    return ((parts[0]?.[0] ?? '?') + (parts[1]?.[0] ?? '')).toLocaleUpperCase('tr')
  })

  const preview = $derived.by(() => {
    if (!settings) return ''
    const tags = tagsDraft
      .split(',')
      .map((t) => t.trim().replace(/^#/, '').replace(/\s+/g, '-'))
      .filter(Boolean)
    const lines = settings.frontmatter
      ? [
          '---',
          'title: "Sayfanın başlığı"',
          'source: "https://ornek.com/yazi"',
          'author: "Yazar"',
          'published: "2026-12-01"',
          'created: "2026-12-12"',
          'description: "Sayfanın özeti"',
          ...(tags.length ? ['tags:', ...tags.map((t) => `  - "${t}"`)] : []),
          '---',
          ''
        ]
      : []
    return [...lines, '# Sayfanın başlığı', '', 'Ana içerik Markdown olarak…'].join('\n')
  })

  async function load() {
    const [s, a] = await Promise.all([api().nitorelClipperSettings(), api().nitorelAccount()])
    settings = s
    tagsDraft = s.tags
    account = a
  }

  async function update(patch: Partial<Settings>) {
    settings = await api().nitorelClipperSettingsUpdate(patch)
    message = 'Kaydedildi.'
    setTimeout(() => (message = ''), 1500)
  }

  async function signIn() {
    if (busy) return
    busy = true
    try {
      const result = await api().nitorelSignIn()
      if ('error' in result) message = `Giriş yapılamadı: ${result.error}`
      else account = result
    } finally {
      busy = false
    }
  }

  async function signOut() {
    account = await api().nitorelSignOut()
  }

  onMount(() => {
    load()
    const onFocus = () =>
      api()
        .nitorelAccount()
        .then((a) => (account = a))
    window.addEventListener('focus', onFocus)
    return () => window.removeEventListener('focus', onFocus)
  })
</script>

<div class="nt-acc">
  <section class="nt-card nt-head">
    <div class="nt-avatar" aria-hidden="true">{initials}</div>
    <div>
      {#if account.signedIn}
        <strong>{account.name || 'Nitorel hesabı'}</strong>
        <span>{account.email}</span>
      {:else}
        <strong>Nitorel hesabı bağlı değil</strong>
        <span>Kasaya .md yazmak ve not senkronu için giriş yap.</span>
      {/if}
    </div>
    {#if account.signedIn}
      <button class="nt-btn" onclick={signOut}>Çıkış yap</button>
    {:else}
      <button class="nt-btn nt-btn--accent" disabled={busy} onclick={signIn}>
        {busy ? 'Giriş bekleniyor…' : 'Nitorel ile giriş'}
      </button>
    {/if}
  </section>

  {#if settings}
    <section class="nt-card" aria-labelledby="nt-clip">
      <h3 id="nt-clip">Marks'a ekle</h3>
      <p class="nt-sub">
        Sayfanın ana içeriğini Defuddle ile bulur, reklam ve menüleri atar, Markdown (.md) olarak
        kaydeder. Üst çubuktaki <b>Marks'a ekle</b> düğmesi, avatar menüsü, sağ tık ya da
        <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>M</kbd>.
      </p>

      <label class="nt-toggle">
        <input
          type="checkbox"
          checked={settings.vault}
          onchange={(e) => update({ vault: e.currentTarget.checked })}
        />
        <span>
          <strong>Nitorel kasasına .md</strong>
          <small>
            <code>Marks/&lt;başlık&gt;.md</code> · Nitorel web ve Linux uygulamasında görünür. Nitorel
            Pro ve Surf'te giriş gerekir.
          </small>
        </span>
      </label>

      <label class="nt-toggle">
        <input
          type="checkbox"
          checked={settings.local}
          onchange={(e) => update({ local: e.currentTarget.checked })}
        />
        <span>
          <strong>Bilgisayara .md</strong>
          <small>Aşağıdaki klasöre; aynı adlı dosya varsa "(2)" eklenir, hiçbir şey ezilmez.</small>
        </span>
      </label>

      <label class="nt-toggle">
        <input
          type="checkbox"
          checked={settings.marks}
          onchange={(e) => update({ marks: e.currentTarget.checked })}
        />
        <span>
          <strong>Marks gelen kutusuna yer imi</strong>
          <small>Bağlantı + kısa özet + .md dosyasının adı. Aynı URL ikinci kez eklenmez.</small>
        </span>
      </label>

      <div class="nt-field">
        <span>Yerel klasör</span>
        <div class="nt-line">
          <input value={settings.localFolder} readonly title={settings.localFolder} />
          <button
            class="nt-btn"
            onclick={async () => (settings = await api().nitorelClipPickFolder())}
          >
            Değiştir
          </button>
          <button class="nt-btn" onclick={() => api().nitorelClipOpenFolder()}>Aç</button>
        </div>
      </div>
    </section>

    <section class="nt-card" aria-labelledby="nt-format">
      <h3 id="nt-format">Markdown biçimi</h3>
      <p class="nt-sub">Obsidian ve Nitorel kasasıyla uyumlu.</p>

      <label class="nt-toggle">
        <input
          type="checkbox"
          checked={settings.frontmatter}
          onchange={(e) => update({ frontmatter: e.currentTarget.checked })}
        />
        <span>
          <strong>Özellikler (frontmatter)</strong>
          <small>Başlık, kaynak, yazar, yayın ve kırpma tarihi, özet, etiketler</small>
        </span>
      </label>

      <label class="nt-field">
        <span>Etiketler <small>(virgülle ayır)</small></span>
        <input
          bind:value={tagsDraft}
          placeholder="clippings, okunacak"
          onchange={() => update({ tags: tagsDraft })}
        />
      </label>

      <pre class="nt-preview" aria-label="Önizleme">{preview}</pre>
    </section>
  {/if}

  <section class="nt-card" aria-labelledby="nt-keys">
    <h3 id="nt-keys">Kısayollar</h3>
    <ul class="nt-keys">
      <li><span><kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>M</kbd></span> Sayfayı Marks'a ekle (.md)</li>
      <li><span><kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>D</kbd></span> Seçimi Dump'a gönder</li>
      <li><span><kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>N</kbd></span> Nitorel Profil'i aç</li>
    </ul>
    <div class="nt-apps">
      <button onclick={() => api().openURL('https://marks.nitorel.com/app', true)}>Marks</button>
      <button onclick={() => api().openURL('https://nitorel.com/profil', true)}>Profil</button>
      <button onclick={() => api().openURL('https://nitorel.com/fiyatlandirma', true)}>
        Nitorel Pro
      </button>
    </div>
  </section>

  {#if message}
    <p class="nt-msg" role="status">{message}</p>
  {/if}
</div>

<style lang="scss">
  /* Mirrors nitorel.com's `.pkm-acc` panel: every colour derives from the text colour. */
  .nt-acc {
    --acc-sub: color-mix(in srgb, currentColor 68%, transparent);
    --acc-line: color-mix(in srgb, currentColor 18%, transparent);
    --acc-wash: color-mix(in srgb, currentColor 5%, transparent);
    display: grid;
    gap: 14px;
    width: 100%;
    max-width: 620px;
    color: var(--nt-ink, #1b1712);
    font-size: 15px;
    user-select: text;
  }

  .nt-card {
    display: grid;
    gap: 12px;
    padding: 16px;
    border: 1px solid var(--acc-line);
    border-radius: 14px;
    background: var(--nt-card, #fff);

    h3 {
      margin: 0;
      font-size: 1rem;
      font-weight: 650;
    }
  }

  .nt-sub {
    margin: 0;
    color: var(--acc-sub);
    font-size: 0.85rem;
    line-height: 1.55;
  }

  .nt-head {
    grid-template-columns: auto minmax(0, 1fr) auto;
    align-items: center;

    div {
      display: grid;
      gap: 2px;
      min-width: 0;
    }
    strong {
      font-size: 1.05rem;
      font-weight: 650;
    }
    span {
      color: var(--acc-sub);
      font-size: 0.88rem;
      overflow-wrap: anywhere;
    }
  }

  .nt-avatar {
    display: grid;
    place-items: center;
    width: 52px;
    height: 52px;
    border-radius: 50%;
    font-weight: 700;
    background: var(--nt-pink, #f0a9b0);
    color: #1b1712;
    border: 1.5px solid var(--nt-ink, #1b1712);
  }

  .nt-toggle {
    display: flex;
    align-items: flex-start;
    gap: 10px;
    cursor: pointer;

    input {
      width: 20px;
      height: 20px;
      margin: 2px 0 0;
      flex: none;
      accent-color: #c9853e;
    }
    span {
      display: grid;
      gap: 2px;
    }
    strong {
      font-size: 0.9rem;
      font-weight: 600;
    }
    small {
      color: var(--acc-sub);
      font-size: 0.8rem;
      line-height: 1.45;
    }
  }

  .nt-field {
    display: grid;
    gap: 6px;
    min-width: 0;

    > span {
      color: var(--acc-sub);
      font-size: 0.82rem;
      font-weight: 600;
    }
  }

  .nt-line {
    display: flex;
    gap: 8px;
    min-width: 0;

    input {
      flex: 1 1 auto;
      min-width: 0;
    }
  }

  input:not([type='checkbox']) {
    width: 100%;
    min-height: 40px;
    padding: 8px 12px;
    border-radius: 10px;
    font: inherit;
    font-size: 0.9rem;
    border: 1px solid var(--acc-line);
    background: transparent;
    color: inherit;

    &:focus-visible {
      outline: 2px solid #c9853e;
      outline-offset: 1px;
    }
    &[readonly] {
      color: var(--acc-sub);
      text-overflow: ellipsis;
    }
  }

  .nt-btn {
    flex: none;
    min-height: 40px;
    padding: 0 16px;
    border-radius: 10px;
    border: 1px solid var(--acc-line);
    background: transparent;
    color: inherit;
    font: inherit;
    font-size: 0.88rem;
    font-weight: 600;
    cursor: pointer;

    &:hover:not(:disabled) {
      background: var(--acc-wash);
      border-color: currentColor;
    }
    &:disabled {
      opacity: 0.5;
      cursor: default;
    }
  }

  .nt-btn--accent {
    background: var(--nt-peach, #f2c48d);
    color: #1b1712;
    border: 1.5px solid var(--nt-ink, #1b1712);

    &:hover:not(:disabled) {
      background: var(--nt-peach, #f2c48d);
      box-shadow: 0 2px 0 var(--nt-ink, #1b1712);
    }
  }

  .nt-preview {
    margin: 0;
    padding: 12px;
    border-radius: 10px;
    background: var(--acc-wash);
    border: 1px dashed var(--acc-line);
    font:
      0.78rem/1.55 ui-monospace,
      'JetBrains Mono',
      monospace;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }

  code,
  kbd {
    font:
      0.78rem ui-monospace,
      monospace;
    padding: 1px 5px;
    border-radius: 5px;
    background: var(--acc-wash);
    border: 1px solid var(--acc-line);
  }

  .nt-keys {
    display: grid;
    gap: 8px;
    margin: 0;
    padding: 0;
    list-style: none;
    font-size: 0.88rem;

    li {
      display: flex;
      gap: 10px;
      align-items: center;
    }
    li > span {
      min-width: 150px;
    }
  }

  .nt-apps {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;

    button {
      padding: 5px 12px;
      border: 1px solid var(--acc-line);
      border-radius: 999px;
      background: transparent;
      color: inherit;
      font: inherit;
      font-size: 0.85rem;
      cursor: pointer;

      &:hover {
        background: var(--acc-wash);
      }
    }
  }

  .nt-msg {
    margin: 0;
    font-size: 0.85rem;
    font-weight: 600;
    color: #534f48;
  }
</style>
