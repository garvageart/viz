<script lang="ts">
    import EnqueueJobForm from "#lib/components/jobs/EnqueueJobForm.svelte";
    import JobsPageShell from "#lib/components/jobs/JobsPageShell.svelte";
    import type { PageData } from "./$types";

    let { data }: { data: PageData } = $props();
</script>

<JobsPageShell heading="Enqueue" description="Build a request against a registered worker">
    <EnqueueJobForm initialType={data.initialType} />
</JobsPageShell>
