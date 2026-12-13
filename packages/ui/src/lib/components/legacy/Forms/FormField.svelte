<script lang="ts">
  import { Switch } from '../Switch'
  import { Icon } from '@deta/icons'
  import { tooltip, useDebounce } from '@deta/utils'

  import { createEventDispatcher } from 'svelte'

  export let label: string
  export let value: string | number | boolean
  export let placeholder: string = ''
  export let infoText: string | undefined = undefined
  export let infoLink: string | undefined = undefined
  export let type: 'text' | 'number' | 'password' | 'checkbox' = 'text'

  const dispatch = createEventDispatcher<{ change: string; save: string | boolean }>()

  const debouncedSave = useDebounce((value: string | boolean) => {
    dispatch('save', value)
  }, 500)

  const handleChange = (e: CustomEvent<boolean>) => {
    const value = e.detail

    debouncedSave(value)
  }

  const handleInput = (event: Event) => {
    const target = event.target as HTMLInputElement
    const value = target.value

    debouncedSave(value)
  }
</script>

<div class="form-field">
  <!-- svelte-ignore a11y-label-has-associated-control -->
  <div class="form-label">
    <label>{label}</label>

    {#if infoLink}
      <a href={infoLink} target="_blank" rel="noopener noreferrer" class="info">
        {#if infoText}
          <div>{infoText}</div>
        {/if}

        <Icon name="link.external" size="16px" />
      </a>
    {:else if infoText}
      <div class="info" use:tooltip={{ text: infoText }}>
        <Icon name="info" size="16px" />
      </div>
    {/if}
  </div>

  {#if type === 'text'}
    <input type="text" {placeholder} bind:value class="input" on:input={handleInput} on:blur />
  {:else if type === 'number'}
    <input type="number" {placeholder} bind:value class="input" on:input={handleInput} on:blur />
  {:else if type === 'password'}
    <input type="password" {placeholder} bind:value class="input" on:input={handleInput} on:blur />
  {:else if type === 'checkbox' && typeof value === 'boolean'}
    <Switch color="#d07d85" fontSize={14} bind:checked={value} on:update={handleChange} />
  {/if}
</div>

<style lang="scss">
  .form-field {
    display: grid;
    grid-template-columns: 200px 1fr;
    align-items: center;
    gap: 1rem;

    .form-label {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      flex-shrink: 0;
    }

    .info {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 0.25rem;

      transition: opacity 0.2s ease-in-out;
      opacity: 0.75;

      &:hover {
        opacity: 1;
      }
    }

    label {
      font-size: 1rem;
      color: light-dark(var(--color-text), var(--on-surface-dark, #d5d0c7));
      white-space: nowrap;
    }

    input {
      width: 100%;
      padding: 0.5rem;
      border: 1px solid light-dark(var(--color-border), rgba(94, 90, 83, 0.4));
      border-radius: 8px;
      background: light-dark(var(--color-background-light), var(--surface-elevated-dark, #1d1914));
      color: light-dark(var(--color-text), var(--on-surface-dark, #d5d0c7));
      outline: none;
      font-size: 1rem;
      font-family: inherit;
      resize: vertical;

      &:focus {
        border-color: light-dark(var(--color-brand-light), var(--accent-dark, #9cd5f1));
      }

      &::placeholder {
        color: light-dark(#ada8a0, #7b7770);
      }
    }
  }
</style>
