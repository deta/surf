<script lang="ts">
  import { createEventDispatcher } from 'svelte'

  export let value: 'auto' | 'always_ask' | 'always_search' = 'auto'
  const dispatch = createEventDispatcher<{ update: string }>()

  const AVAILABLE_OPTIONS = [
    { key: 'auto', label: 'Otomatik (akıllı)', description: 'Sorgunun türüne göre seçer' },
    {
      key: 'always_ask',
      label: 'Her zaman Nitorel Surf’e sor',
      description: 'Varsayılan eylem: Nitorel Surf’e sor'
    },
    {
      key: 'always_search',
      label: 'Her zaman web’de ara',
      description: 'Varsayılan eylem: web araması'
    }
  ]
</script>

<div class="wrapper">
  <div class="header">
    <h3>Komut çubuğu varsayılan eylemi</h3>
    <p class="description">Komut çubuğunun eylemi varsayılan olarak nasıl seçeceği</p>
  </div>
  <select bind:value on:change={(e) => dispatch('update', e.target.value)}>
    {#each AVAILABLE_OPTIONS as option}
      <option value={option.key}>{option.label}</option>
    {/each}
  </select>
</div>

<style lang="scss">
  .wrapper {
    display: flex;
    align-items: center;
    justify-content: space-between;
    width: 100%;
    gap: 1rem;
  }

  .header {
    flex: 1;
  }

  h3 {
    line-height: 1;
    font-size: 1.2rem;
    font-weight: 500;
    color: light-dark(var(--color-text), var(--on-surface-dark, #d5d0c7));
    margin: 0 0 0.25rem 0;
  }

  .description {
    font-size: 0.9rem;
    color: light-dark(var(--color-text-muted), var(--text-subtle-dark, #ada8a0));
    margin: 0;
    line-height: 1.3;
  }

  select {
    font-size: 1.1rem;
    line-height: 1;
    padding: 0.5rem;
    border-radius: 8px;
    border: 1px solid light-dark(var(--color-border), rgba(94, 90, 83, 0.4));
    background: light-dark(var(--color-background), var(--surface-elevated-dark, #1d1914));
    color: light-dark(var(--color-text), var(--on-surface-dark, #d5d0c7));
    min-width: 24ch;
    flex-shrink: 0;
  }
</style>
