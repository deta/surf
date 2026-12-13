<script lang="ts">
  let count = $state(0)

  function handleClick() {
    console.log('Button clicked in Test overlay')
    count += 1
  }
</script>

<div class="wrapper">
  <h1>Test Overlay</h1>
  <button on:click={handleClick}>Click Me</button>
  <p>Button clicked {count} times</p>
</div>

<style lang="scss">
  .wrapper {
    padding: 20px;
    background-color: light-dark(
      var(--surface-elevated, #f9f4ea),
      var(--surface-elevated-dark, #2f2b26)
    );
    border-radius: 8px;
    border: 1px solid
      light-dark(var(--border-subtle, #d3cec5), var(--border-subtle-dark, rgba(94, 90, 83, 0.4)));
    box-shadow: 0 2px 10px
      light-dark(
        var(--shadow-soft, rgba(27, 23, 18, 0.1)),
        var(--shadow-soft-dark, rgba(27, 23, 18, 0.45))
      );
  }

  h1 {
    color: light-dark(var(--text-primary, #38342e), var(--text-primary-dark, #f4efe5));
  }

  button {
    padding: 10px 20px;
    background-color: light-dark(var(--brand-primary, #4d8ab2), var(--brand-primary-dark, #4982a5));
    color: light-dark(var(--text-primary, #ffffff), var(--text-primary-dark, #f4efe5));
    border: none;
    border-radius: 4px;
    cursor: pointer;

    &:hover {
      background-color: light-dark(
        color-mix(
          in srgb,
          var(--brand-primary, #4d8ab2) 80%,
          var(--on-app-background, #1b1712) 20%
        ),
        color-mix(
          in srgb,
          var(--brand-primary-dark, #4982a5) 85%,
          var(--on-app-background-dark, #f4efe5) 15%
        )
      );
    }
  }
</style>
