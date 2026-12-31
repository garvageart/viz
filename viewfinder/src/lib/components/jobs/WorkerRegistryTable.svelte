<script lang="ts">
    import { goto } from "$app/navigation";
    import type { JobType } from "@viz/api";
    import Dropdown from "#lib/components/context-menus/Dropdown.svelte";
    import Badge from "#lib/components/ui/Badge.svelte";
    import Table, { type TableColumn } from "#lib/components/ui/Table.svelte";
    import { DEFAULT_JOB_LIMIT, buildJobListHref, formatDuration } from "#lib/jobs/utils.js";
    import { jobsService } from "#lib/services/jobs.svelte.js";

    interface Props {
        selectedType?: string;
    }

    let { selectedType }: Props = $props();

    let workers = $derived(
        jobsService.types.toSorted((a, b) => {
            return a.type.localeCompare(b.type);
        })
    );

    function liveValue(value: number | null): string {
        return value === null ? "—" : String(value);
    }

    function policyValue(value: number | undefined, suffix = ""): string {
        return value === undefined ? "—" : `${value}${suffix}`;
    }

    const workerColumns: TableColumn<JobType>[] = [
        { key: "worker", header: "Type", minWidth: "18rem", overflow: "wrap", cell: workerCellSnippet },
        { key: "enabled", header: "Status", cell: statusCellSnippet },
        { key: "live", header: "Live", mono: true, cell: liveCellSnippet },
        { key: "concurrency", header: "Concurrency", mono: true, cell: concurrencyCellSnippet },
        { key: "timeout_ms", header: "Timeout", mono: true, cell: timeoutCellSnippet },
        { key: "max_retries", header: "Max Retries", mono: true, cell: retriesCellSnippet },
        { key: "batch_size", header: "Batch Size", mono: true, cell: batchCellSnippet }
    ];
</script>

{#snippet workerCellSnippet(worker: JobType)}
    <div class="worker-cell">
        <div class="worker-info">
            <div class="worker-title-row">
                <span class="worker-name">{worker.display_name}</span>
                {#if selectedType === worker.type}
                    <Badge variant="info" size="small" font="mono">Filtered</Badge>
                {/if}
            </div>
            <span class="description">{worker.description}</span>
        </div>
    </div>
{/snippet}

{#snippet statusCellSnippet(worker: JobType)}
    <Badge variant={worker.enabled ? "success" : "neutral"} size="small" font="mono">
        {worker.enabled ? "Enabled" : "Disabled"}
    </Badge>
{/snippet}

{#snippet liveCellSnippet(worker: JobType)}
    {@const running = jobsService.liveRunning(worker.type)}
    {@const queued = jobsService.liveQueued(worker.type)}
    <div class="stacked-cell">
        <span class="cell-primary">
            <Badge variant="info" size="small">
                {liveValue(running)}
            </Badge>
        </span>
        <span class="cell-secondary">
            Queue {liveValue(queued)}
        </span>
    </div>
{/snippet}

{#snippet concurrencyCellSnippet(worker: JobType)}
    <div class="stacked-cell">
        <Badge variant="info" size="small">
            {worker.concurrency.default}
        </Badge>
        <span class="cell-secondary">{worker.concurrency.current} / {worker.concurrency.max}</span>
    </div>
{/snippet}

{#snippet timeoutCellSnippet(worker: JobType)}
    <span class="mono">{formatDuration(worker.timeout_ms)}</span>
{/snippet}

{#snippet retriesCellSnippet(worker: JobType)}
    <span class="mono">{policyValue(worker.max_retries)}</span>
{/snippet}

{#snippet batchCellSnippet(worker: JobType)}
    <span class="mono">{policyValue(worker.batch_size)}</span>
{/snippet}

{#snippet workerActionsSnippet(worker: JobType)}
    <Dropdown
        title="Worker Actions"
        iconName="more_horiz"
        variant="ghost"
        hideTitle
        align="right"
        showSelectionIndicator={false}
        items={[
            {
                id: "configure",
                label: "Configure",
                iconName: "settings",
                action: () => {
                    void goto(`/admin/jobs/workers/${encodeURIComponent(worker.type)}`);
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
                            type: worker.type
                        })
                    );
                }
            }
        ]}
    />
{/snippet}

{#snippet registryToolbar()}
    <div class="registry-heading">
        <div class="heading-left">
            <h2 id="worker-registry-heading">Worker Registry</h2>
        </div>
    </div>
{/snippet}

{#snippet registryEmpty()}
    <div class="empty-state" role="status">
        No registered workers were returned by the API
    </div>
{/snippet}

<Table
    name="admin-jobs-worker-registry"
    data={workers}
    columns={workerColumns}
    rowActions={workerActionsSnippet}
    actionsHeader="Actions"
    toolbar={registryToolbar}
    emptyState={registryEmpty}
    density="compact"
    sortable={false}
    stickyHeader
/>

<style lang="scss">
    .registry-heading {
        display: flex;
        align-items: baseline;
        justify-content: space-between;
        flex-wrap: wrap;
        gap: var(--viz-spacing-sm);
        width: 100%;
    }

    .heading-left {
        display: flex;
        align-items: baseline;
        gap: var(--viz-spacing-sm);
    }

    h2 {
        margin: 0;
        font-size: var(--viz-font-size-lg);
    }

    .worker-cell {
        display: flex;
        align-items: flex-start;
        gap: var(--viz-spacing-sm);
        padding: var(--viz-spacing-sm) 0;
    }

    .worker-info {
        display: flex;
        flex-direction: column;
        gap: var(--viz-spacing-xxs);
        min-width: 0;
    }

    .worker-title-row {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: var(--viz-spacing-xs);
    }

    .worker-name {
        color: var(--viz-text-primary);
        font-weight: 600;
        font-size: var(--viz-font-size-lg);
    }

    .description {
        color: var(--viz-text-secondary);
        white-space: normal;
    }

    .stacked-cell {
        display: flex;
        flex-direction: column;
        gap: var(--viz-spacing-xs);
        white-space: nowrap;
    }

    .cell-primary {
        color: var(--viz-text-primary);
        font-weight: 600;
    }

    .cell-secondary {
        color: var(--viz-text-muted);
    }

    .empty-state {
        padding: var(--viz-padding-std);
        color: var(--viz-text-secondary);
    }
</style>
