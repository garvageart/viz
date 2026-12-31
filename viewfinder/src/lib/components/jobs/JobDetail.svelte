<script lang="ts">
    import type { JobType, WorkerJob } from "@viz/api";
    import JobStatusBadge from "#lib/components/jobs/JobStatusBadge.svelte";
    import PayloadViewer from "#lib/components/jobs/PayloadViewer.svelte";
    import Banner from "#lib/components/ui/Banner.svelte";
    import Button from "#lib/components/ui/Button.svelte";
    import MaterialIcon from "#lib/components/ui/MaterialIcon.svelte";
    import Table, { type TableColumn } from "#lib/components/ui/Table.svelte";
    import { deriveJobTimings, extractTargetUid, formatDuration, formatTimestamp } from "#lib/jobs/utils.js";
    import { jobsService } from "#lib/services/jobs.svelte.js";
    import { copyToClipboard } from "#lib/utils/misc.js";

    interface Props {
        job: WorkerJob;
    }

    let { job }: Props = $props();

    let cancelError = $state<string | null>(null);
    let cancelMessage = $state<string | null>(null);

    let worker = $derived<JobType | undefined>(jobsService.getJobType(job.type));
    let targetUid = $derived(extractTargetUid(job));
    let reportedProgress = $derived.by(() => {
        const byJobUid = jobsService.progressByJob.get(job.uid);
        if (byJobUid !== undefined) {
            return byJobUid;
        }

        return targetUid ? jobsService.progressByJob.get(targetUid) : undefined;
    });

    let workerHref = $derived(`/admin/jobs/workers/${encodeURIComponent(job.type)}`);

    const identityColumns: TableColumn<WorkerJob>[] = [
        {
            key: "uid",
            header: "UUID",
            cell: jobUidCellSnippet
        },
        {
            key: "target",
            header: "Target",
            cell: targetCellSnippet
        },
        {
            key: "worker",
            header: "Worker",
            cell: workerCellSnippet
        },
        {
            key: "source",
            header: "Source",
            cell: sourceCellSnippet
        },
        {
            key: "attempts",
            header: "Attempts",
            cell: attemptsCellSnippet
        },
        {
            key: "progress",
            header: "Progress",
            cell: progressCellSnippet
        }
    ];

    const lifecycleColumns: TableColumn<WorkerJob>[] = [
        {
            key: "created_at",
            header: "Created",
            formatter: (row) => {
                return formatTimestamp(row.created_at);
            }
        },
        {
            key: "started_at",
            header: "Started",
            formatter: (row) => {
                return formatTimestamp(row.started_at);
            }
        },
        {
            key: "completed_at",
            header: "Completed",
            formatter: (row) => {
                return formatTimestamp(row.completed_at);
            }
        },
        {
            key: "queue",
            header: "Queue Delay",
            formatter: (row) => {
                return formatDuration(deriveJobTimings(row).queueMs);
            }
        },
        {
            key: "run",
            header: "Run Time",
            formatter: (row) => {
                return formatDuration(deriveJobTimings(row).runMs);
            }
        },
        {
            key: "total",
            header: "Total Time",
            formatter: (row) => {
                return formatDuration(deriveJobTimings(row).totalMs);
            }
        }
    ];
</script>

{#snippet jobUidCellSnippet(row: WorkerJob)}
    <div class="identifier">
        <span class="mono">{row.uid}</span>
    </div>
{/snippet}

{#snippet workerCellSnippet(row: WorkerJob)}
    <div class="worker-cell">
        <a href={workerHref} class="text-link">{worker?.display_name ?? row.type}</a>
        <span class="mono muted">{row.type}</span>
    </div>
{/snippet}

{#snippet sourceCellSnippet(row: WorkerJob)}
    {row.source}
{/snippet}

{#snippet targetCellSnippet()}
    {#if targetUid}
        <div class="identifier">
            <span class="mono">{targetUid}</span>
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
        <span class="muted">—</span>
    {/if}
{/snippet}

{#snippet attemptsCellSnippet(row: WorkerJob)}
    <span class="mono">
        {row.attempts ?? "—"}{#if row.max_attempts !== undefined}<span class="muted"> / {row.max_attempts}</span>{/if}
    </span>
{/snippet}

{#snippet progressCellSnippet()}
    <span class="mono">
        {reportedProgress === undefined ? "None" : `${reportedProgress}%`}
    </span>
{/snippet}

<div class="detail-grid">
    <div class="detail-main" aria-label="Job actions and worker context">
        <PayloadViewer value={job.data} />
    </div>
    <div class="detail-side">
        <section class="panel identity-panel" aria-labelledby="job-identity-heading">
            <header>
                <div>
                    <h2 id="job-identity-heading">Details</h2>
                    <p>Identity and current lifecycle state from the jobs API.</p>
                </div>
                <JobStatusBadge status={job.status} />
            </header>

            <Table
                data={[job]}
                columns={identityColumns}
                density="compact"
                sortable={false}
                hoverable={false}
                bordered={false}
                columnLines
            />
        </section>

        <section class="panel" aria-labelledby="job-error-heading">
            <header>
                <div>
                    <h2 id="job-error-heading">Diagnostics</h2>
                    <p>Structured error data returned for this job.</p>
                </div>
            </header>

            {#if cancelError}
                <div class="panel-body">
                    <Banner variant="error" title="Cancellation failed" message={cancelError} />
                </div>
            {/if}

            {#if cancelMessage}
                <div class="panel-body">
                    <Banner variant="success" title="Cancellation requested" message={cancelMessage} />
                </div>
            {/if}

            <div class="panel-body">
                {#if job.error}
                    <Banner variant="error" title={job.error.code} message={job.error.message} />
                    <p class="error-meta">
                        Retryable:
                        <span class="mono"
                            >{job.error.retryable === undefined ? "unknown" : String(job.error.retryable)}</span
                        >
                    </p>
                {:else}
                    <p class="empty">No structured error is recorded for this job.</p>
                {/if}
            </div>
        </section>

        <section class="panel" aria-labelledby="job-timeline-heading">
            <header>
                <div>
                    <div class="heading-title">
                        <MaterialIcon iconName="history" />
                        <h2 id="job-timeline-heading">Lifecycle</h2>
                    </div>
                    <p>API timestamps and durations derived from them.</p>
                </div>
            </header>

            <Table
                data={[job]}
                columns={lifecycleColumns}
                density="compact"
                sortable={false}
                hoverable={false}
                bordered={false}
                columnLines
            />
        </section>
    </div>
</div>

<style lang="scss">
    .detail-grid {
        display: flex;
        flex-direction: row;
        gap: var(--viz-spacing-md);
        position: relative;
    }

    .detail-main,
    .detail-side {
        display: flex;
        flex-direction: column;
        gap: var(--viz-spacing-md);
    }

    .detail-main {
        flex: 1 1 0;
    }

    .detail-side {
        position: sticky;
        top: var(--viz-spacing-md);
        align-self: flex-start;
    }

    .panel {
        border: var(--viz-border-thin);
        border-radius: var(--viz-border-radius-md);
        background: var(--viz-surface-card);
    }

    header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        flex-wrap: wrap;
        gap: var(--viz-spacing-sm);
        padding: var(--viz-padding-sm) var(--viz-padding-md);
        border-bottom: var(--viz-border-thin);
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

    p {
        margin: var(--viz-spacing-xxs) 0 0;
        color: var(--viz-text-secondary);
    }

    .panel-body {
        padding: var(--viz-padding-md);
        background-color: var(--viz-surface-panel);
    }

    .identifier {
        display: flex;
        align-items: center;
        gap: var(--viz-spacing-xxs);
        font-family: var(--viz-mono-font);
    }

    .worker-cell {
        display: flex;
        flex-direction: column;
        align-items: flex-start;
        gap: var(--viz-spacing-xxs);
    }

    .mono {
        font-family: var(--viz-mono-font);
    }

    .muted {
        color: var(--viz-text-muted);
    }

    .text-link {
        font-weight: 600;

        &:hover {
            text-decoration: underline;
        }
    }

    .empty {
        margin: 0;
    }

    .error-meta {
        margin-top: var(--viz-spacing-sm);
    }

    @media (max-width: 72rem) {
        .detail-grid {
            grid-template-columns: minmax(0, 1fr);
        }
    }
</style>
