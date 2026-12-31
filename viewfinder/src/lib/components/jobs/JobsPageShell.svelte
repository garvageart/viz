<script lang="ts">
    import type { Snippet } from "svelte";
    import AdminRouteShell from "#lib/components/admin/AdminRouteShell.svelte";

    interface Props {
        heading: string;
        description: string;
        headerActions?: Snippet;
        children: Snippet;
    }

    let { heading, description, headerActions, children }: Props = $props();
</script>

<AdminRouteShell {heading} {description}>
    {#snippet actions()}
        <div class="jobs-shell-actions">
            {#if headerActions}
                {@render headerActions()}
            {/if}
        </div>
    {/snippet}

    {@render children()}
</AdminRouteShell>

<style lang="scss">
    .jobs-shell-actions {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: var(--viz-spacing-sm);
    }
</style>
