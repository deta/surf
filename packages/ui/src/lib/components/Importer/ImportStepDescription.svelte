<script lang="ts">
  import type { BrowserTypeItem } from '@deta/types'
  import type { ImportStatus } from './ImporterV2.svelte'

  export let currentStepIdx: number = 0
  export let selectedBrowser: BrowserTypeItem | null = null
  export let importStatus: ImportStatus
  export let initialImport: boolean = false
</script>

{#if currentStepIdx === 0}
  <p>
    Nitorel Surf, kaldığın yerden devam edebilmen için eski tarayıcındaki geçmişi ve yer imlerini
    içe aktarabilir.
  </p>
  {#if initialImport}
    <p>Nitorel Surf’ten önce hangi tarayıcıyı kullanıyordun?</p>
  {/if}
{:else if currentStepIdx === 1}
  <p>{selectedBrowser?.name} tarayıcısından Nitorel Surf’e hangi verileri aktarmak istediğini seç.</p>
{:else if currentStepIdx === 2 && (importStatus === 'idle' || importStatus === 'importing')}
  <p>
    Verilerin {selectedBrowser?.name} tarayıcısından Nitorel Surf’e aktarılıyor. Bu birkaç saniye sürebilir.
  </p>
{:else if currentStepIdx === 2 && importStatus === 'done'}
  <p>{selectedBrowser?.name} verilerin Nitorel Surf’e başarıyla aktarıldı!</p>
{:else if currentStepIdx === 2 && importStatus === 'error'}
  <p>
    {selectedBrowser?.name} tarayıcısından içe aktarılamadı. Kurulu ve kapalı olduğundan emin olup
    tekrar dene.
  </p>
  <p>Sorun devam ederse bir kayıt aç: <a href="https://github.com/chaoticbrainst-stack/nitorel-surf/issues">GitHub</a></p>
{:else if currentStepIdx === 3}
  <p>
    İçe aktarılan verilerin artık Nitorel Surf’ün web’den kaydettiğin her şeyin merkezi olan Kitaplık’ta
    kayıtlı.
  </p>

  <p>İçe aktarılan verileri keşfetmek için Kitaplık’ı aç ya da kısayollardan birini kullan:</p>
{/if}

<style lang="scss">
  p {
    font-family: 'Inter', sans-serif;
    font-size: 1.25rem;
    line-height: 1.5;
    color: #6c6760;
    text-wrap: pretty;

    :global(.dark) & {
      color: #f2ede3;
    }
  }
</style>
