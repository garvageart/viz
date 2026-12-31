<script lang="ts">
    import { goto } from "$app/navigation";
    import { WorkerJobStatus } from "@viz/api";
    import { onDestroy } from "svelte";
    import Dropdown from "#lib/components/context-menus/Dropdown.svelte";
    import JobDetail from "#lib/components/jobs/JobDetail.svelte";
    import JobsPageShell from "#lib/components/jobs/JobsPageShell.svelte";
    import Banner from "#lib/components/ui/Banner.svelte";
    import type { MenuItem } from "#lib/context-menu/types.ts";
    import { DEFAULT_JOB_LIMIT, buildJobListHref } from "#lib/jobs/utils.ts";
    import { jobsService } from "#lib/services/jobs.svelte.js";
    import type { PageData } from "./$types";

    let { data }: { data: PageData } = $props();

    let workerHref = $derived(`/admin/jobs/workers/${encodeURIComponent(data.type)}`);
    let dropdownActions: MenuItem[] = [
        {
            id: "configure",
            label: "Configure",
            iconName: "settings",
            action: () => {
                void goto(workerHref);
            }
        },
        {
            id: "jobs",
            label: "View Jobs",
            iconName: "list",
            action: () => {
                void goto(
                    buildJobListHref({
                        page: 0,
                        limit: DEFAULT_JOB_LIMIT,
                        q: "",
                        type: data.type
                    })
                );
            }
        }
    ];

    $effect(() => {
        if (data.status === WorkerJobStatus.Running) {
            dropdownActions.unshift(
                {
                    id: "cancel",
                    label: "Cancel",
                    iconName: "pending",
                    action: async () => {
                        void (await jobsService.cancelJob(data.uid));
                    }
                },
                {
                    separator: true,
                    id: "separator"
                }
            );
        }
    });

    onDestroy(() => {
        jobsService.unwatchJob();
    });
</script>

<JobsPageShell heading="Detail" description={data.uid}>
    {#if !jobsService.detailJob}
        <div class="state-panel">
            <Banner variant="error" title="Job unavailable" message="The API returned no job for this UID." />
        </div>
    {:else}
        <JobDetail job={jobsService.detailJob} />
    {/if}

    {#snippet headerActions()}
        <Dropdown
            title="Worker Actions"
            iconName="more_horiz"
            variant="ghost"
            hideTitle
            align="right"
            showSelectionIndicator={false}
            items={dropdownActions}
        />
    {/snippet}
</JobsPageShell>

<style lang="scss">
    .state-panel {
        display: flex;
        flex-direction: column;
        align-items: flex-start;
        gap: var(--viz-spacing-sm);
    }
</style>
