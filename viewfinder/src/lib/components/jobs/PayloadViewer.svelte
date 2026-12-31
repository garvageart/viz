<script lang="ts">
    import Button from "#lib/components/ui/Button.svelte";
    import { copyToClipboard } from "#lib/utils/misc.js";

    interface Props {
        value: unknown;
    }

    let { value }: Props = $props();

    let formatted = $derived.by(() => {
        if (value === null || value === undefined) {
            return "";
        }

        try {
            return JSON.stringify(value, null, 2);
        } catch {
            return String(value);
        }
    });
</script>

<section class="payload-viewer" aria-labelledby="payload-heading">
    <header>
        <h2 id="payload-heading">Payload</h2>
        {#if formatted}
            <Button
                iconName="content_copy"
                size="small"
                variant="ghost"
                title={`Copy Payload`}
                aria-label={`Copy Payload`}
                onclick={() => copyToClipboard(formatted)}
            />
        {/if}
    </header>

    {#if formatted}
        <pre>{formatted}</pre>
    {:else}
        <span class="empty">No payload was recorded for this job.</span>
    {/if}
</section>

<style lang="scss">
    .payload-viewer {
        border: var(--viz-border-thin);
        border-radius: var(--viz-border-radius-md);
        background-color: var(--viz-surface-panel);
        overflow: auto;
    }

    header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: var(--viz-spacing-sm);
        background: var(--viz-surface-card);
        padding: var(--viz-padding-sm) var(--viz-padding-md);
        border-bottom: var(--viz-border-thin);
    }

    h2 {
        margin: 0;
        font-size: var(--viz-font-size-lg);
    }

    pre {
        margin: 0;
        padding: var(--viz-padding-md);
        color: var(--viz-text-primary);
        font-family: var(--viz-mono-font);
        font-size: var(--viz-font-size-sm);
        line-height: 1.5;
        white-space: pre;
    }

    .empty {
        margin: 0;
        padding: var(--viz-padding-std);
        color: var(--viz-text-secondary);
        font-size: var(--viz-font-size-sm);
    }
</style>
