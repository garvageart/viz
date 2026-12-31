<script lang="ts">
    import { goto } from "$app/navigation";
    import { type JobType, type WorkerJob, WorkerJobStatus } from "@viz/api";
    import { DateTime } from "luxon";
    import Dropdown from "#lib/components/context-menus/Dropdown.svelte";
    import Button from "#lib/components/ui/Button.svelte";
    import IconBadge from "#lib/components/ui/IconBadge.svelte";
    import InputSelect from "#lib/components/ui/InputSelect.svelte";
    import SearchInput from "#lib/components/ui/SearchInput.svelte";
    import Table, { type TableColumn } from "#lib/components/ui/Table.svelte";
    import type { MenuItem } from "#lib/context-menu/types.js";
    import {
        JOB_LIMITS,
        JOB_STATUS_VALUES,
        type JobListQuery,
        deriveJobTimings,
        extractTargetUid,
        formatDuration,
        formatTimestamp,
        parseWorkerJobStatus,
        statusPresentation
    } from "#lib/jobs/utils.js";
    import { jobsService } from "#lib/services/jobs.svelte.js";
    import type { MaterialSymbol } from "#lib/types/MaterialSymbol.js";
    import { copyToClipboard } from "#lib/utils/misc.js";

    interface Props {
        query: JobListQuery;
        onQueryChange: (patch: Partial<JobListQuery>) => void;
    }

    let { query, onQueryChange }: Props = $props();
    let searchDraft = $derived(query.q);

    let workers = $derived(
        jobsService.types.toSorted((a, b) => {
            return a.type.localeCompare(b.type);
        })
    );

    let jobList = $derived(jobsService.list);
    let visibleJobs = $derived.by(() => {
        const jobs = (jobList?.items ?? []).toSorted((a, b) => {
            return DateTime.fromISO(b.created_at).toMillis() - DateTime.fromISO(a.created_at).toMillis();
        });

        const needle = query.q?.trim().toLowerCase();
        if (!needle) {
            return jobs;
        }

        return jobs.filter((job) => {
            const targetUid = extractTargetUid(job) ?? "";
            return [job.uid, job.type, job.status, job.source, targetUid].some((value) => {
                return value.toLowerCase().includes(needle);
            });
        });
    });

    let workerOptions = $derived([
        { value: "", label: "All Workers" },
        ...workers.map((worker) => {
            return { value: worker.type, label: worker.display_name };
        })
    ]);
    let statusOptions = [
        { value: "", label: "All Statuses" },
        ...JOB_STATUS_VALUES.map((status) => {
            return { value: status, label: statusPresentation(status).label };
        })
    ];
    let limitOptions = JOB_LIMITS.map((limit) => {
        return { value: String(limit), label: String(limit) };
    });

    const quickStatusFilters: { label: string; value: WorkerJobStatus | undefined; iconName: MaterialSymbol }[] = [
        { label: "All", value: undefined, iconName: "list" },
        { label: "Completed", value: WorkerJobStatus.Completed, iconName: "check_circle" },
        { label: "Failed", value: WorkerJobStatus.Failed, iconName: "error" },
        { label: "Running", value: WorkerJobStatus.Running, iconName: "play_circle" },
        { label: "Queued", value: WorkerJobStatus.Queued, iconName: "schedule" }
    ];

    let pageCount = $derived(jobList ? Math.max(1, Math.ceil(jobList.total / jobList.limit)) : 1);
    let rangeStart = $derived(jobList && jobList.total > 0 ? jobList.page * jobList.limit + 1 : 0);
    let rangeEnd = $derived(jobList ? Math.min((jobList.page + 1) * jobList.limit, jobList.total) : 0);

    const jobListColumns: TableColumn<WorkerJob>[] = [
        { key: "status", header: "Status", align: "center", width: "6rem", cell: statusCell },
        { key: "uid", header: "UUID", minWidth: "12rem", cell: jobUidCell },
        { key: "target", header: "Target", minWidth: "12rem", cell: targetUidCell },
        { key: "type", header: "Worker", cell: workerCell },
        { key: "source", header: "Source", cell: sourceCell },
        { key: "attempts", header: "Attempts", cell: attemptsCell },
        { key: "created_at", header: "Created", cell: createdCell },
        { key: "duration", header: "Duration", cell: durationCell }
    ];

    function detailHref(job: WorkerJob): string {
        return `/admin/jobs/${encodeURIComponent(job.uid)}`;
    }

    function workerHref(workerType: string): string {
        return `/admin/jobs/workers/${encodeURIComponent(workerType)}`;
    }

    function commitSearch() {
        onQueryChange({ q: searchDraft, page: 0 });
    }

    function clearSearch() {
        searchDraft = "";
        onQueryChange({ q: "", page: 0 });
    }

    function handleWorkerChange(value: string) {
        onQueryChange({ type: (value || undefined) as JobType["type"] | undefined, page: 0 });
    }

    function handleStatusChange(value: string) {
        onQueryChange({ status: parseWorkerJobStatus(value), page: 0 });
    }

    function handleLimitChange(value: string) {
        onQueryChange({ limit: Number(value), page: 0 });
    }

    function jobActionItems(job: WorkerJob, targetUid: string | undefined): MenuItem[] {
        const items: MenuItem[] = [
            {
                id: "detail",
                label: "Open Detail",
                iconName: "open_in_new",
                action: () => {
                    void goto(detailHref(job));
                }
            },
            {
                id: "copy-job",
                label: "Copy Job UUID",
                iconName: "content_copy",
                action: () => {
                    copyToClipboard(job.uid);
                }
            }
        ];

        if (targetUid) {
            items.push({
                id: "copy-target",
                label: "Copy Target UID",
                iconName: "content_copy",
                action: () => {
                    copyToClipboard(targetUid);
                }
            });
        }

        items.push({
            id: "worker",
            label: "Configure",
            iconName: "settings",
            action: () => {
                void goto(workerHref(job.type));
            }
        });

        return items;
    }
</script>

{#snippet statusCell(job: WorkerJob)}
    {@const presentation = statusPresentation(job.status)}
    {@const iconName = job.status === WorkerJobStatus.Completed ? "check" : presentation.iconName}
    <IconBadge
        {iconName}
        variant={presentation.variant}
        shape="circle"
        size="1rem"
        padding="0.35rem"
        role="img"
        aria-label={presentation.label}
    />
{/snippet}

{#snippet jobUidCell(job: WorkerJob)}
    <div class="identifier-cell">
        <a href={detailHref(job)} class="job-link" aria-label={`Open job detail ${job.uid}`}>{job.uid}</a>
    </div>
{/snippet}

{#snippet targetUidCell(job: WorkerJob)}
    {@const targetUid = extractTargetUid(job)}
    {#if targetUid}
        <div class="identifier-cell">
            <span>{targetUid}</span>
            <Button
                iconName="content_copy"
                size="mini"
                variant="ghost"
                title={`Copy target UID ${targetUid}`}
                aria-label={`Copy target UID ${targetUid}`}
                onclick={() => copyToClipboard(targetUid)}
            />
        </div>
    {:else}
        <span>—</span>
    {/if}
{/snippet}

{#snippet workerCell(job: WorkerJob)}
    <a href={workerHref(job.type)} class="worker-link">{job.type}</a>
{/snippet}

{#snippet sourceCell(job: WorkerJob)}
    {job.source}
{/snippet}

{#snippet attemptsCell(job: WorkerJob)}
    {job.attempts ?? "—"}{#if job.max_attempts !== undefined}<span>/{job.max_attempts}</span>{/if}
{/snippet}

{#snippet createdCell(job: WorkerJob)}
    {formatTimestamp(job.created_at)}
{/snippet}

{#snippet durationCell(job: WorkerJob)}
    {@const timings = deriveJobTimings(job)}
    {formatDuration(timings.totalMs ?? timings.runMs)}
{/snippet}

{#snippet jobListActions(job: WorkerJob)}
    {@const targetUid = extractTargetUid(job)}
    <Dropdown
        title="Job actions"
        iconName="more_horiz"
        variant="ghost"
        hideTitle
        align="right"
        showSelectionIndicator={false}
        items={jobActionItems(job, targetUid)}
    />
{/snippet}

{#snippet jobListToolbar()}
    <div class="job-list-toolbar">
        <div class="job-list-heading">
            <div class="heading-left">
                <div class="heading-title">
                    <h2 id="job-list-heading">Jobs</h2>
                </div>
                <span class="header-badge">
                    {#if !jobList}
                        Unavailable
                    {/if}
                </span>
            </div>
        </div>

        <div class="quick-filters" role="group" aria-label="Quick Status Filters">
            {#each quickStatusFilters as filter (filter.label)}
                <Button
                    type="button"
                    variant="secondary"
                    size="small"
                    class="status-pill {query.status === filter.value ? 'active' : ''}"
                    iconName={filter.iconName}
                    onclick={() => {
                        onQueryChange({ status: filter.value, page: 0 });
                    }}
                >
                    <span>{filter.label}</span>
                </Button>
            {/each}
        </div>

        <div class="filter-row">
            <InputSelect
                label="Worker"
                value={query.type ?? ""}
                options={workerOptions}
                onchange={handleWorkerChange}
            />
            <InputSelect
                label="Status"
                value={query.status ?? ""}
                options={statusOptions}
                onchange={handleStatusChange}
            />
            <InputSelect label="Rows" value={query.limit} options={limitOptions} onchange={handleLimitChange} />
            <div class="search-control">
                <span class="search-label">Filter Loaded Page</span>
                <div class="search-row">
                    <SearchInput
                        inputId="job-list-search"
                        placeholder="Search UID, worker, status, source…"
                        bind:value={searchDraft}
                        performSearch={commitSearch}
                    />
                    <Button size="small" variant="secondary" onclick={commitSearch}>Apply</Button>
                    {#if query.q}
                        <Button size="small" variant="ghost" onclick={clearSearch}>Clear</Button>
                    {/if}
                </div>
            </div>
        </div>
    </div>
{/snippet}

{#snippet jobListEmpty()}
    <div class="empty-state" role="status">
        {query.q ? "No jobs on this page match the search." : "No jobs match the current filters."}
    </div>
{/snippet}

{#snippet jobListFooter()}
    <div class="job-list-footer" aria-live="polite">
        <div class="range-text">
            {#if jobList}
                Showing {rangeStart}–{rangeEnd} of {jobList.total}
                {#if query.q}
                    · {visibleJobs.length} visible on this page
                {/if}
            {:else}
                No server total available
            {/if}
        </div>
        <div class="pagination">
            <Button
                size="small"
                iconName="chevron_left"
                variant="secondary"
                disabled={!jobList || query.page <= 0}
                onclick={() => {
                    onQueryChange({ page: Math.max(0, query.page - 1) });
                }}
            />
            <span class="page-indicator">
                <span class="label">Page</span>
                <span class="value"> {query.page + 1} / {pageCount} </span>
            </span>
            <Button
                size="small"
                iconName="chevron_right"
                variant="secondary"
                disabled={!jobList || query.page + 1 >= pageCount}
                onclick={() => {
                    onQueryChange({ page: query.page + 1 });
                }}
            />
        </div>
    </div>
{/snippet}

<Table
    name="admin-jobs-list"
    data={visibleJobs}
    columns={jobListColumns}
    actionsHeader="Actions"
    rowActions={jobListActions}
    toolbar={jobListToolbar}
    footer={jobListFooter}
    emptyState={jobListEmpty}
    density="compact"
    sortable={false}
/>

<style lang="scss">
    .job-list-toolbar {
        display: flex;
        flex-direction: column;
        gap: var(--viz-spacing-sm);
        width: 100%;
    }

    .filter-row {
        display: grid;
        grid-template-columns: repeat(4, minmax(0, 1fr));
        align-items: end;
        gap: var(--viz-spacing-sm);
        width: 100%;
    }

    .filter-row :global(.input-container) {
        width: 100%;
        min-width: 0;
    }

    .search-control {
        display: flex;
        flex-direction: column;
        gap: var(--viz-spacing-xs);
        width: 100%;
        min-width: 0;
    }

    .search-label {
        color: var(--viz-text-secondary);
        font-size: var(--viz-font-size-sm);
    }

    .search-row {
        display: flex;
        align-items: center;
        gap: var(--viz-spacing-xs);
    }

    .search-row :global(.search-input) {
        flex: 1 1 auto;
        width: 100%;
    }

    .search-row :global(button) {
        flex-shrink: 0;
    }

    .job-list-heading {
        display: flex;
        align-items: baseline;
        justify-content: space-between;
        flex-wrap: wrap;
        gap: var(--viz-spacing-sm);
    }

    .heading-left {
        display: flex;
        align-items: baseline;
        flex-wrap: wrap;
        gap: var(--viz-spacing-sm);
    }

    .heading-title {
        display: flex;
        align-items: center;
        gap: var(--viz-spacing-xs);
    }

    h2 {
        margin: 0;
        font-size: var(--viz-font-size-lg);
    }

    .header-badge {
        color: var(--viz-text-secondary);
        font-size: var(--viz-font-size-sm);
    }

    .quick-filters {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: var(--viz-spacing-sm);
    }

    .identifier-cell {
        display: flex;
        align-items: center;
        gap: var(--viz-spacing-xs);
    }

    .empty-state {
        padding: var(--viz-padding-std);
        color: var(--viz-text-secondary);
        font-size: var(--viz-font-size-sm);
    }

    .job-list-footer {
        display: flex;
        align-items: center;
        justify-content: space-between;
        flex-wrap: wrap;
        gap: var(--viz-spacing-sm);
        width: 100%;
        color: var(--viz-text-secondary);
    }

    .pagination {
        display: flex;
        align-items: center;
        gap: var(--viz-spacing-sm);
    }

    .page-indicator {
        display: flex;
        color: var(--viz-text-primary);
        white-space: nowrap;
        gap: var(--viz-spacing-sm);

        .value {
            font-weight: 600;
        }
    }

    @media (max-width: 56rem) {
        .filter-row {
            grid-template-columns: repeat(2, minmax(0, 1fr));
        }

        .search-control {
            grid-column: 1 / -1;
        }
    }

    @media (max-width: 32rem) {
        .filter-row {
            grid-template-columns: minmax(0, 1fr);
        }

        .search-control {
            grid-column: auto;
        }
    }
</style>
