<script lang="ts">
    import { WorkerJobStatus } from "@viz/api";
    import { DEFAULT_JOB_LIMIT, buildJobListHref } from "#lib/jobs/utils.js";
    import { jobsService } from "#lib/services/jobs.svelte.js";

    let summary = $derived.by(() => {
        const stats = jobsService.stats;
        if (!stats) {
            return {
                workerCount: jobsService.types.length,
                liveRunning: null,
                liveQueued: null,
                completed: null,
                failed: null,
                cancelled: null,
                skipped: null,
                processed: null,
                generatedAt: null
            };
        }

        let liveRunning = 0;
        let liveQueued = 0;
        for (const counts of Object.values(stats.live)) {
            liveRunning += counts.running;
            liveQueued += counts.queued;
        }

        let completed = 0;
        let failed = 0;
        let cancelled = 0;
        let skipped = 0;

        for (const counts of Object.values(stats.type)) {
            completed += counts.completed;
            failed += counts.failed;
            cancelled += counts.cancelled;
            skipped += counts.skipped;
        }

        return {
            workerCount: jobsService.types.length,
            liveRunning,
            liveQueued,
            completed,
            failed,
            cancelled,
            skipped,
            processed: completed + failed + cancelled + skipped,
            generatedAt: stats.generated_at
        };
    });

    let failedHref = $derived(
        buildJobListHref({
            page: 0,
            limit: DEFAULT_JOB_LIMIT,
            q: "",
            status: WorkerJobStatus.Failed
        })
    );

    function count(value: number | null): string {
        return value === null ? "—" : value.toLocaleString();
    }
</script>

<section class="summary-strip" aria-label="Jobs Status Summary">
    <dl class="summary-values">
        <div class="summary-cell">
            <dt>Running</dt>
            <dd class="accent-info">{count(summary.liveRunning)}</dd>
        </div>
        <div class="summary-cell">
            <dt>Queued</dt>
            <dd>{count(summary.liveQueued)}</dd>
        </div>
        <div class="summary-cell">
            <dt>Completed</dt>
            <dd>{count(summary.completed)}</dd>
        </div>
        <div class="summary-cell">
            <dt>Failed</dt>
            <dd class="accent-error">
                <a class="failed-link" href={failedHref} aria-label="Show Failed Jobs">
                    {count(summary.failed)}
                </a>
            </dd>
        </div>
        <div class="summary-cell">
            <dt>Cancelled</dt>
            <dd>{count(summary.cancelled)}</dd>
        </div>
        <div class="summary-cell">
            <dt>Skipped</dt>
            <dd>{count(summary.skipped)}</dd>
        </div>
        <div class="summary-cell processed">
            <dt>Processed</dt>
            <dd>{count(summary.processed)}</dd>
        </div>
        <div class="summary-cell">
            <dt>Worker Types</dt>
            <dd>{summary.workerCount.toLocaleString()}</dd>
        </div>
    </dl>
</section>

<style lang="scss">
    .summary-strip {
        display: flex;
        flex-direction: column;
        border: var(--viz-border-thin);
        border-radius: var(--viz-border-radius-md);
        background: var(--viz-surface-card);
        overflow: hidden;
    }

    .summary-values {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(8.5rem, 1fr));
        margin: 0;
        min-width: 0;
    }

    .summary-cell {
        display: flex;
        flex-direction: column;
        gap: var(--viz-spacing-xs);
        padding: var(--viz-padding-md);
        border-right: var(--viz-border-thin);
        min-width: 0;
    }

    .summary-cell:last-child {
        border-right: none;
    }

    dt {
        color: var(--viz-text-muted);
        font-weight: 600;
        white-space: nowrap;
    }

    dd {
        margin: 0;
        color: var(--viz-text-primary);
        font-family: var(--viz-mono-font);
        font-size: var(--viz-font-size-2xl);
        font-weight: 700;
        overflow: hidden;
        text-overflow: ellipsis;
    }

    .accent-info {
        color: var(--viz-primary);
    }

    .accent-error {
        color: var(--viz-error-color);
    }

    .failed-link {
        color: inherit;
        text-decoration: none;
    }

    .failed-link:hover {
        text-decoration: underline;
        text-underline-offset: var(--viz-spacing-xxs);
    }

    @media (max-width: 60rem) {
        .summary-values {
            grid-template-columns: repeat(2, minmax(0, 1fr));
        }

        .summary-cell {
            border-bottom: var(--viz-border-thin);
        }

        .summary-cell:nth-child(2n) {
            border-right: none;
        }
    }
</style>
