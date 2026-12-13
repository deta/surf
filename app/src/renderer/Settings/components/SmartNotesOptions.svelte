<script lang="ts">
  import { Switch } from '@deta/ui/legacy'
  import SettingsOption from './SettingsOption.svelte'
  import type { UserSettings } from '@deta/types'
  import { Icon } from '@deta/icons'
  import { createEventDispatcher } from 'svelte'
  import { openDialog } from '@deta/ui'

  export let userConfigSettings: UserSettings

  const dispatch = createEventDispatcher<{ update: boolean }>()

  let expanded = false
  let localUseSidebar = userConfigSettings.experimental_notes_chat_sidebar

  const handleToggleNotesSidebar = async (e: CustomEvent<boolean>) => {
    const value = e.detail

    const { closeType: confirmed } = await openDialog({
      icon: 'sidebar.right',
      title: value ? 'Not Kenar Çubuğunu Aç' : 'Not Kenar Çubuğunu Kapat',
      message: value
        ? 'Deneysel not kenar çubuğunu kullanmak için Nitorel Surf’ün yeniden başlaması gerekiyor.'
        : 'Sohbet kenar çubuğunu tekrar kullanmak için Nitorel Surf’ün yeniden başlaması gerekiyor.',
      actions: [
        { title: 'İptal', type: 'reset' },
        {
          title: value ? 'Aç ve Yeniden Başlat' : 'Kapat ve Yeniden Başlat',
          type: 'submit',
          kind: value ? 'submit' : 'danger'
        }
      ]
    })

    if (confirmed) {
      localUseSidebar = value
      userConfigSettings.experimental_notes_chat_sidebar = value
      dispatch('update', value)
    } else {
      localUseSidebar = userConfigSettings.experimental_notes_chat_sidebar
    }
  }

  $: localUseSidebar = userConfigSettings.experimental_notes_chat_sidebar
</script>

<SettingsOption icon="file-text-ai" title="Nitorel Surf Notları" on:update>
  <p slot="description">
    Otomatik tamamlama, kaynak gösterme ve daha fazlası gibi bağlama duyarlı Nitorel Surf AI
    özelliklerine Nitorel Surf notlarının içinden eriş. <a
      href="https://github.com/chaoticbrainst-stack/nitorel-surf/blob/main/docs/SMART_NOTES.md"
      target="_blank">Daha fazla bilgi</a
    >
  </p>

  <section class="section big-section">
    <div class="info">
      <div class="title">
        <Icon name="sidebar.right" size="20px" stroke-width="2" />
        <h3>Not Kenar Çubuğu</h3>
      </div>
      <p>Eski sohbet arayüzü yerine kenar çubuğunda Nitorel Surf notları oluştur ve görüntüle.</p>
    </div>

    <Switch color="#d07d85" bind:checked={localUseSidebar} on:update={handleToggleNotesSidebar} />
  </section>

  {#if userConfigSettings.experimental_notes_chat_sidebar}
    <section class="section big-section">
      <div class="info">
        <div class="title">
          <Icon name="chat" size="20px" stroke-width="2" />
          <h3>Kenar Çubuğu Sohbet Girişi (deneysel)</h3>
        </div>
        <p>Not kenar çubuğunda klasik bir sohbet girişi göster.</p>
      </div>

      <Switch
        color="#d07d85"
        bind:checked={userConfigSettings.experimental_notes_chat_input}
        on:update
      />
    </section>
  {/if}
</SettingsOption>

<style lang="scss">
  .big-section {
    margin-top: 0.25rem;
    margin-bottom: 0.75rem;
  }
  .title {
    display: flex;
    align-items: center;
    gap: 0.5rem;
  }

  h3 {
    font-size: 1.1rem;
    color: var(--color-text);
    font-weight: 500;
  }
</style>
