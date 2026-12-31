<script lang="ts">
    import JobsPageShell from "#lib/components/jobs/JobsPageShell.svelte";
    import WorkerConfigForm from "#lib/components/jobs/WorkerConfigForm.svelte";
    import Banner from "#lib/components/ui/Banner.svelte";
    import Button from "#lib/components/ui/Button.svelte";
    import type { PageData } from "./$types";

    let { data }: { data: PageData } = $props();

    let enqueueHref = $derived(data.name ? `/admin/jobs/new?type=${encodeURIComponent(data.name)}` : "/admin/jobs/new");
</script>

<JobsPageShell
    heading={data.type?.display_name ?? "Worker unavailable"}
    description={data.type ? `Worker configuration · ${data.type}` : "Unknown worker type"}
>
    {#snippet headerActions()}
        <Button href={enqueueHref} variant="outline" size="small" iconName="upload">Enqueue job</Button>
    {/snippet}

    {#if !data.type || !data.type}
        <div class="unavailable">
            <Banner
                variant="warning"
                title="Worker not registered"
                message="This job type is not present in the worker registry returned by the API."
            />
        </div>
    {:else}
        <WorkerConfigForm jobType={data.type} />
    {/if}
</JobsPageShell>

<style lang="scss">
    .unavailable {
        display: flex;
        flex-direction: column;
        align-items: flex-start;
        gap: var(--viz-spacing-sm);
    }
</style>
