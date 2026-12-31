<script lang="ts">
    import { goto } from "$app/navigation";
    import { page } from "$app/state";
    import JobListTable from "#lib/components/jobs/JobListTable.svelte";
    import JobsPageShell from "#lib/components/jobs/JobsPageShell.svelte";
    import JobsSummaryStrip from "#lib/components/jobs/JobsSummaryStrip.svelte";
    import WorkerRegistryTable from "#lib/components/jobs/WorkerRegistryTable.svelte";
    import Button from "#lib/components/ui/Button.svelte";
    import { type JobListQuery, buildJobListHref, parseJobListQuery } from "#lib/jobs/utils.js";

    let query = $derived(parseJobListQuery(page.url));

    async function updateQuery(patch: Partial<JobListQuery>) {
        const next: JobListQuery = { ...query, ...patch };
        await goto(buildJobListHref(next));
    }
</script>

<JobsPageShell
    heading="Jobs"
    description="Monitor job execution, inspect failures, and configure workers"
>
    {#snippet headerActions()}
        <Button href="/admin/jobs/new" iconName="add" variant="primary" size="small">Enqueue</Button>
    {/snippet}

    <div class="jobs-dashboard">
        <JobsSummaryStrip />

        <WorkerRegistryTable selectedType={query.type} />

        <div class="dashboard-grid">
            <JobListTable {query} onQueryChange={updateQuery} />
        </div>
    </div>
</JobsPageShell>

<style lang="scss">
    .jobs-dashboard {
        display: flex;
        flex-direction: column;
        gap: var(--viz-spacing-md);
        min-width: 0;
    }

    .dashboard-grid {
        display: grid;
        grid-template-columns: minmax(0, 1fr);
        gap: var(--viz-spacing-md);
        align-items: start;
        min-width: 0;
    }
</style>
