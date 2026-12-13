<script lang="ts">
  import { Icon } from '@deta/icons'
  import { onMount } from 'svelte'
  import Button from '../Button/Button.svelte'
  import { writable } from 'svelte/store'

  export let onClick: () => void = () => {}

  // Store to track if browser is set as default
  const isDefault = writable(false)

  // Check if browser is already set as default
  onMount(async () => {
    try {
      const defaultStatus = await window.api.isDefaultBrowser()
      isDefault.set(defaultStatus)
    } catch (error) {
      console.error('Failed to check default browser status:', error)
    }
  })

  const handleSetAsDefault = async () => {
    try {
      // Call the system function to set as default browser
      await window.api.useAsDefaultBrowser()

      // Update the status
      isDefault.set(true)

      // Also call the onClick handler passed as prop
      onClick()
    } catch (error) {
      console.error('Failed to set as default browser:', error)
    }
  }
</script>

<div class="shadow-wrapper">
  <div class="default-browser-container">
    <div class="span flex flex-col">
      <span class="headline">
        {#if $isDefault}
          Nitorel Surf’ü varsayılan tarayıcın yaptığın için teşekkürler!
        {:else}
          Nitorel Surf’ü kullandıkça daha iyi hale gelir.
        {/if}
      </span>
      <span class="message">
        {#if $isDefault}
          Yeni özelliklere erken erişim ve yaşayabileceğin sorunlarda yardım için
          <a href="https://nitorel.com">nitorel.com</a> adresini takip et.
        {:else}
          <div class="flex flex-row gap-2">
            <Icon name="face" />
            Varsayılan tarayıcın yap.
          </div>
        {/if}
      </span>
    </div>
    <Button text={$isDefault ? 'Yaşasın!' : 'Varsayılan Yap'} onClick={handleSetAsDefault} />
  </div>
</div>

<style lang="scss">
  // @use '@deta/ui/styles/utils' as utils;
  .shadow-wrapper {
    filter: drop-shadow(0px 8px 10px rgba(34, 30, 25, 0.04))
      drop-shadow(0px 4px 6px rgba(34, 30, 25, 0.06))
      drop-shadow(0px 2px 4px rgba(34, 30, 25, 0.07))
      drop-shadow(0px 1px 2px rgba(34, 30, 25, 0.08));
  }

  .default-browser-container {
    display: flex;
    align-items: center;
    // @include utils.squircle($fill: rgb(247, 242, 232), $radius: 28px, $smooth: 0.33);

    --squircle-outline-color: rgba(34, 30, 25, 0.1);
    --squircle-outline-width: 1px;
    justify-content: space-between;
    width: 100%;
    padding: 20px 24px;
    margin: 8px 0;
    scroll-margin: 50px;

    // :global(.dark) & {
    //   @include utils.squircle($fill: rgba(93, 171, 220, 0.15), $radius: 16px, $smooth: 0.28);
    // }
  }

  .headline {
    font-size: 1.25rem;
    font-weight: 600;
    font-family: 'Gambarino-Display', sans-serif;
    color: rgb(79, 144, 186);
    letter-spacing: 0.01em;
    line-height: 1.3;
    margin-bottom: 4px;

    // @include utils.font-smoothing;

    :global(.dark) & {
      color: #fdfbf7;
    }
  }

  .message {
    font-size: 0.95rem;
    font-weight: 500;
    font-family: 'Inter', sans-serif;
    color: #7b7770;
    line-height: 1.4;
    padding-right: 4rem;

    // @include utils.font-smoothing;

    :global(.dark) & {
      color: #ded9d0;
    }
  }
</style>
