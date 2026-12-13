<!-- Loading indicator: the Nitorel Surf mascot bobbing on its wave (was Deta's paper plane). -->
<script lang="ts">
  import FaceAnimated from './animated/FaceAnimated.svelte'

  export let size: number | string = 32

  $: dim = typeof size === 'number' ? `${size}px` : size
</script>

<span
  class="nitorel-loader"
  style:width={dim}
  style:height={dim}
  role="status"
  aria-label="Yükleniyor"
>
  <FaceAnimated width="100%" height="100%" />
</span>

<style>
  .nitorel-loader {
    display: inline-flex;
    flex: none;
    color: var(--nt-ink, #1b1712);
  }
</style>
