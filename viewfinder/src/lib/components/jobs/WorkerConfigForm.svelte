<script lang="ts">
    import type { JobType, JobTypeConfigUpdate, JobTypeName } from "@viz/api";
    import { untrack } from "svelte";
    import Badge from "#lib/components/ui/Badge.svelte";
    import Banner from "#lib/components/ui/Banner.svelte";
    import Button from "#lib/components/ui/Button.svelte";
    import Checkbox from "#lib/components/ui/Checkbox.svelte";
    import InputNumber from "#lib/components/ui/InputNumber.svelte";
    import {
        DEFAULT_JOB_LIMIT,
        type JobListQuery,
        buildJobListHref,
        capabilityLabel,
    } from "#lib/jobs/utils.js";
    import { jobsService } from "#lib/services/jobs.svelte.js";

    interface Props {
        jobType: JobType;
    }

    let { jobType }: Props = $props();

    const formId = $props.id();
    type SaveState = "idle" | "dirty" | "saving" | "saved" | "failed";

    interface ConfigForm {
        enabled: boolean;
        current: number | undefined;
        max: number | undefined;
        batchSize: number | undefined;
        timeoutMs: number | undefined;
        maxRetries: number | undefined;
    }

    function toForm(source: JobType): ConfigForm {
        return {
            enabled: source.enabled,
            current: source.concurrency.current,
            max: source.concurrency.max,
            batchSize: source.batch_size,
            timeoutMs: source.timeout_ms,
            maxRetries: source.max_retries
        };
    }

    function cloneForm(source: ConfigForm): ConfigForm {
        return { ...source };
    }

    let applied = $state<ConfigForm>(untrack(() => toForm(jobType)));
    let form = $state<ConfigForm>(untrack(() => toForm(jobType)));
    let saveState = $state<SaveState>("idle");
    let saveError = $state<string | null>(null);
    let validationErrors = $state<string[]>([]);

    let jobListQuery: JobListQuery = $derived({
        page: 0,
        limit: DEFAULT_JOB_LIMIT,
        q: "",
        type: jobType.type as JobTypeName
    });

    let hasChanges = $derived(JSON.stringify(form) !== JSON.stringify(applied));
    let liveRunning = $derived(jobsService.liveRunning(jobType.type));
    let liveQueued = $derived(jobsService.liveQueued(jobType.type));
    let persistedCounts = $derived(jobsService.stats?.type[jobType.type]);

    function markDirty() {
        if (saveState !== "saving") {
            saveState = "dirty";
        }
        
        saveError = null;
        validationErrors = [];
    }

    function buildPatch(): { patch: JobTypeConfigUpdate; errors: string[] } {
        const patch: JobTypeConfigUpdate = {};
        const errors: string[] = [];

        if (form.enabled !== applied.enabled) {
            patch.enabled = form.enabled;
        }

        if (form.current !== applied.current) {
            if (form.current === undefined) {
                errors.push("Active concurrency cannot be cleared; the API does not support unsetting it.");
            } else if (!Number.isInteger(form.current) || form.current < 1 || form.current > 100) {
                errors.push("Active concurrency must be a whole number between 1 and 100.");
            } else {
                patch.concurrency = { ...patch.concurrency, current: form.current };
            }
        }

        if (form.max !== applied.max) {
            if (form.max === undefined) {
                errors.push("Concurrency ceiling cannot be cleared; the API does not support unsetting it.");
            } else if (!Number.isInteger(form.max) || form.max < 1 || form.max > 100) {
                errors.push("Concurrency ceiling must be a whole number between 1 and 100.");
            } else {
                patch.concurrency = { ...patch.concurrency, max: form.max };
            }
        }

        const resolvedCurrent = form.current ?? applied.current;
        const resolvedMax = form.max ?? applied.max;
        if (resolvedCurrent !== undefined && resolvedMax !== undefined && resolvedMax < resolvedCurrent) {
            errors.push("Concurrency ceiling must be greater than or equal to active concurrency.");
        }

        if (form.batchSize !== applied.batchSize) {
            if (form.batchSize === undefined) {
                errors.push("Batch size cannot be cleared; the API does not support unsetting it.");
            } else if (!Number.isInteger(form.batchSize) || form.batchSize < 1 || form.batchSize > 1000) {
                errors.push("Batch size must be a whole number between 1 and 1000.");
            } else {
                patch.batch_size = form.batchSize;
            }
        }

        if (form.timeoutMs !== applied.timeoutMs) {
            if (form.timeoutMs === undefined) {
                errors.push("Timeout cannot be cleared; the API does not support unsetting it.");
            } else if (!Number.isInteger(form.timeoutMs) || form.timeoutMs < 1) {
                errors.push("Timeout must be a positive whole number of milliseconds.");
            } else {
                patch.timeout_ms = form.timeoutMs;
            }
        }

        if (form.maxRetries !== applied.maxRetries) {
            if (form.maxRetries === undefined) {
                errors.push("Maximum retries cannot be cleared; the API does not support unsetting it.");
            } else if (!Number.isInteger(form.maxRetries) || form.maxRetries < 0 || form.maxRetries > 10) {
                errors.push("Maximum retries must be a whole number between 0 and 10.");
            } else {
                patch.max_retries = form.maxRetries;
            }
        }

        return { patch, errors };
    }

    function discard() {
        form = cloneForm(applied);
        saveState = "idle";
        saveError = null;
        validationErrors = [];
    }

    async function save() {
        if (!hasChanges || saveState === "saving") {
            return;
        }

        const { patch, errors } = buildPatch();
        validationErrors = errors;

        if (errors.length > 0) {
            saveState = "failed";
            saveError = "Resolve the validation errors before saving.";
            return;
        }

        if (Object.keys(patch).length === 0) {
            saveState = "idle";
            saveError = null;
            return;
        }

        saveState = "saving";
        saveError = null;
        const updated = await jobsService.updateConfig(jobType.type, patch);

        applied = toForm(updated ?? jobType);
        form = cloneForm(applied);
        saveState = "saved";
    }

    function liveLabel(value: number | null): string {
        return value === null ? "Unavailable" : String(value);
    }
</script>

<div class="config-grid">
    <section class="config-panel" aria-labelledby={`${formId}-edit-heading`}>
        <header class="panel-header">
            <div>
                <h2 id={`${formId}-edit-heading`}>Configuration</h2>
                <p>Only fields changed from the stored configuration are sent.</p>
            </div>
            <Badge variant={applied.enabled ? "success" : "neutral"} size="small" font="mono">
                {applied.enabled ? "Enabled" : "Disabled"}
            </Badge>
        </header>

        {#if validationErrors.length > 0}
            <Banner variant="warning" title="Validation errors" message={validationErrors.join(" ")} />
        {/if}

        {#if saveError}
            <Banner variant="error" title="Save failed" message={saveError} />
        {/if}

        <form
            onsubmit={(event) => {
                event.preventDefault();
                void save();
            }}
        >
            <fieldset disabled={saveState === "saving"}>
                <legend class="sr-only">Worker configuration</legend>

                <Checkbox label="Worker enabled" bind:checked={form.enabled} onchange={markDirty} />

                <div class="field-grid">
                    <InputNumber
                        label="Active concurrency"
                        description="1–100 · active runtime workers"
                        min={1}
                        max={100}
                        step={1}
                        bind:value={form.current}
                        oninput={markDirty}
                    />
                    <InputNumber
                        label="Concurrency ceiling"
                        description="1–100 · must be at least active concurrency"
                        min={1}
                        max={100}
                        step={1}
                        bind:value={form.max}
                        oninput={markDirty}
                    />
                    <InputNumber
                        label="Batch size"
                        description={form.batchSize === undefined ? "Unset · 1–1000" : "1–1000 · enqueue batch limit"}
                        min={1}
                        max={1000}
                        step={1}
                        bind:value={form.batchSize}
                        oninput={markDirty}
                    />
                    <InputNumber
                        label="Timeout (ms)"
                        description="Positive milliseconds per job"
                        min={1}
                        step={1}
                        bind:value={form.timeoutMs}
                        oninput={markDirty}
                    />
                    <InputNumber
                        label="Maximum retries"
                        description="0–10 · zero is a valid stored value"
                        min={0}
                        max={10}
                        step={1}
                        bind:value={form.maxRetries}
                        oninput={markDirty}
                    />
                </div>
            </fieldset>

            <div class="form-actions">
                <Button type="submit" variant="primary" size="small" disabled={!hasChanges || saveState === "saving"}>
                    {saveState === "saving" ? "Saving…" : "Save changes"}
                </Button>
                <Button
                    type="button"
                    variant="outline"
                    size="small"
                    disabled={!hasChanges || saveState === "saving"}
                    onclick={discard}
                >
                    Discard
                </Button>
                <span class="save-state" role="status" aria-live="polite" data-state={saveState}>
                    {#if saveState === "saving"}
                        Saving configuration…
                    {:else if saveState === "saved"}
                        Saved
                    {:else if saveState === "failed"}
                        Save failed
                    {:else if saveState === "dirty"}
                        Unsaved changes
                    {:else}
                        No changes
                    {/if}
                </span>
            </div>
        </form>
    </section>

    <aside class="config-side" aria-label="Worker definition and activity">
        <section class="side-panel" aria-labelledby={`${formId}-definition-heading`}>
            <h2 id={`${formId}-definition-heading`}>Definition</h2>
            <dl>
                <div class="definition-row">
                    <dt>Type</dt>
                    <dd class="mono">{jobType.type}</dd>
                </div>
                <div class="definition-row">
                    <dt>Class</dt>
                    <dd>{jobType.class}</dd>
                </div>
                <div class="definition-row">
                    <dt>Baseline</dt>
                    <dd>
                        <Badge
                            variant="neutral"
                            size="small"
                            font="mono"
                            aria-label={`Baseline concurrency ${jobType.concurrency.default}`}
                        >
                            {jobType.concurrency.default}
                        </Badge>
                    </dd>
                </div>
                <div class="definition-row">
                    <dt>Retry</dt>
                    <dd>{capabilityLabel(jobType.supports_retry)}</dd>
                </div>
                <div class="definition-row">
                    <dt>Cancel</dt>
                    <dd>{capabilityLabel(jobType.supports_cancel)}</dd>
                </div>
            </dl>
            <p class="definition-description">{jobType.description}</p>
            <Button href={buildJobListHref(jobListQuery)} variant="outline" size="small" iconName="list">
                View filtered jobs
            </Button>
        </section>

        <section class="side-panel" aria-labelledby={`${formId}-activity-heading`}>
            <h2 id={`${formId}-activity-heading`}>Activity</h2>
            <dl>
                <div class="definition-row">
                    <dt>Live running</dt>
                    <dd class="mono">{liveLabel(liveRunning)}</dd>
                </div>
                <div class="definition-row">
                    <dt>Live queued</dt>
                    <dd class="mono">{liveLabel(liveQueued)}</dd>
                </div>
                <div class="definition-row">
                    <dt>Completed</dt>
                    <dd class="mono">{persistedCounts?.completed ?? "Unavailable"}</dd>
                </div>
                <div class="definition-row">
                    <dt>Failed</dt>
                    <dd class="mono">{persistedCounts?.failed ?? "Unavailable"}</dd>
                </div>
                <div class="definition-row">
                    <dt>Cancelled</dt>
                    <dd class="mono">{persistedCounts?.cancelled ?? "Unavailable"}</dd>
                </div>
                <div class="definition-row">
                    <dt>Skipped</dt>
                    <dd class="mono">{persistedCounts?.skipped ?? "Unavailable"}</dd>
                </div>
            </dl>
        </section>

        <section class="side-panel" aria-labelledby={`${formId}-limits-heading`}>
            <h2 id={`${formId}-limits-heading`}>API limits</h2>
            <p class="activity-note">
                The API applies partial patches and merges concurrency field by field. There is no reset endpoint;
                discard only restores this form.
            </p>
        </section>
    </aside>
</div>

<style lang="scss">
    .config-grid {
        display: grid;
        grid-template-columns: minmax(0, 2fr) minmax(0, 1fr);
        gap: var(--viz-spacing-md);
        align-items: start;
    }

    .config-panel,
    .side-panel {
        border: var(--viz-border-thin);
        border-radius: var(--viz-border-radius-md);
        background: var(--viz-surface-card);
    }

    .panel-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        flex-wrap: wrap;
        gap: var(--viz-spacing-sm);
        padding: var(--viz-padding-sm) var(--viz-padding-md);
        border-bottom: var(--viz-border-thin);
    }

    h2 {
        margin: 0;
        font-size: var(--viz-font-size-lg);
    }

    p {
        margin: var(--viz-spacing-xxs) 0 0;
        color: var(--viz-text-secondary);
        font-size: var(--viz-font-size-sm);
    }

    form {
        padding: var(--viz-padding-md);
    }

    fieldset {
        display: flex;
        flex-direction: column;
        gap: var(--viz-spacing-md);
        border: none;
        margin: 0;
        padding: 0;
        min-width: 0;
    }

    .field-grid {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: var(--viz-spacing-sm);
    }

    .form-actions {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: var(--viz-spacing-sm);
        margin-top: var(--viz-spacing-md);
        padding-top: var(--viz-spacing-md);
        border-top: var(--viz-border-thin);
    }

    .save-state {
        color: var(--viz-text-secondary);
        font-family: var(--viz-mono-font);
        font-size: var(--viz-font-size-sm);
    }

    .save-state[data-state="saved"] {
        color: var(--viz-success-color);
    }

    .save-state[data-state="failed"] {
        color: var(--viz-error-color);
    }

    .config-side {
        display: flex;
        flex-direction: column;
        gap: var(--viz-spacing-sm);
        min-width: 0;
    }

    .side-panel {
        padding: var(--viz-padding-md);
    }

    dl {
        display: flex;
        flex-direction: column;
        margin: var(--viz-spacing-sm) 0;
    }

    .definition-row {
        display: flex;
        justify-content: space-between;
        gap: var(--viz-spacing-sm);
        padding: var(--viz-padding-xs) 0;
        border-bottom: var(--viz-border-thin);
        font-size: var(--viz-font-size-sm);
    }

    .definition-row:last-child {
        border-bottom: none;
    }

    dt {
        color: var(--viz-text-secondary);
    }

    dd {
        margin: 0;
        color: var(--viz-text-primary);
        text-align: right;
    }

    .mono {
        font-family: var(--viz-mono-font);
    }

    .definition-description {
        margin-bottom: var(--viz-spacing-sm);
    }

    .activity-note {
        color: var(--viz-text-muted);
    }

    .sr-only {
        position: absolute;
        width: 1px;
        height: 1px;
        padding: 0;
        margin: -1px;
        overflow: hidden;
        clip: rect(0, 0, 0, 0);
        white-space: nowrap;
        border: 0;
    }

    @media (max-width: 70rem) {
        .config-grid {
            grid-template-columns: minmax(0, 1fr);
        }
    }
</style>
