<script lang="ts">
    import { type JobCreateRequest, type JobCreateResponse, JobTypeClass, type JobTypeName } from "@viz/api";
    import { untrack } from "svelte";
    import Banner from "#lib/components/ui/Banner.svelte";
    import Button from "#lib/components/ui/Button.svelte";
    import InputSelect from "#lib/components/ui/InputSelect.svelte";
    import InputText from "#lib/components/ui/InputText.svelte";
    import RadioGroup, { type RadioGroupOption } from "#lib/components/ui/RadioGroup.svelte";
    import TextArea from "#lib/components/ui/TextArea.svelte";
    import { capabilityLabel } from "#lib/jobs/utils.js";
    import { jobsService } from "#lib/services/jobs.svelte.js";
    import { copyToClipboard } from "#lib/utils/misc.js";

    interface Props {
        initialType?: JobTypeName;
    }

    let { initialType }: Props = $props();

    type TargetMode = "single" | "missing" | "all" | "selected";

    const formId = $props.id();

    const targetModeOptions: RadioGroupOption[] = [
        { value: "single", label: "Single Asset", description: "One existing asset UID" },
        { value: "missing", label: "Missing Outputs", description: "Assets without this worker’s output" },
        { value: "all", label: "All Assets", description: "Every asset in the library" },
        { value: "selected", label: "Selected UIDs", description: "Explicit list of asset UIDs" }
    ];

    let selectedType = $state<JobTypeName | "">(untrack(() => initialType ?? jobsService.types[0]?.type ?? ""));
    let targetMode = $state<TargetMode>("single");
    let singleUid = $state("");
    let selectedUidsText = $state("");
    let submitting = $state(false);
    let validationErrors = $state<string[]>([]);
    let result = $state<JobCreateResponse | null>(null);

    let workers = $derived(
        jobsService.types.toSorted((a, b) => {
            return a.type.localeCompare(b.type);
        })
    );
    let workerOptions = $derived([
        ...workers.map((item) => {
            return { value: item.type, label: `${item.display_name}` };
        })
    ]);
    let worker = $derived(jobsService.getJobType(selectedType));
    let isAssetWorker = $derived(worker?.class === JobTypeClass.Asset);
    let parsedUids = $derived.by(() => {
        return selectedUidsText
            .split(/[\s,]+/)
            .map((uid) => {
                return uid.trim();
            })
            .filter((uid) => {
                return uid !== "";
            });
    });
    let uniqueUids = $derived([...new Set(parsedUids)]);
    let duplicateCount = $derived(parsedUids.length - uniqueUids.length);

    let request = $derived.by<JobCreateRequest | null>(() => {
        if (!selectedType || !isAssetWorker) {
            return null;
        }

        if (targetMode === "single") {
            const uid = singleUid.trim();
            if (!uid) {
                return null;
            }

            return { type: selectedType, data: { image: { uid } } };
        }

        if (targetMode === "selected") {
            if (uniqueUids.length === 0) {
                return null;
            }

            return {
                type: selectedType,
                data: { selection: { mode: "selected", uids: uniqueUids } }
            };
        }

        return {
            type: selectedType,
            data: { selection: { mode: targetMode } }
        };
    });

    let preview = $derived(request ? JSON.stringify(request, null, 2) : "");

    function resetFeedback() {
        validationErrors = [];
        result = null;
    }

    function handleWorkerChange(value: string) {
        selectedType = value as JobTypeName | "";
        resetFeedback();
    }

    function handleModeChange(value: string) {
        targetMode = value as TargetMode;
        resetFeedback();
    }

    function validateRequest(): string[] {
        const errors: string[] = [];

        if (!worker) {
            errors.push("Select a registered worker before enqueueing.");
            return errors;
        }

        if (!worker.enabled) {
            errors.push(`${worker.display_name} is disabled.`);
        }

        if (!isAssetWorker) {
            errors.push("No validated payload form is available for this worker class.");
            return errors;
        }

        if (targetMode === "single" && singleUid.trim() === "") {
            errors.push("A target UID is required for a single asset job.");
        }

        if (targetMode === "selected" && uniqueUids.length === 0) {
            errors.push("At least one target UID is required for a selected asset job.");
        }

        return errors;
    }

    async function submit() {
        if (submitting) {
            return;
        }

        resetFeedback();
        const errors = validateRequest();

        if (errors.length > 0 || !request) {
            validationErrors = errors.length > 0 ? errors : ["The request could not be built from this form."];
            return;
        }

        submitting = true;
        result = await jobsService.createJob(request);
        submitting = false;
    }
</script>

<div class="enqueue-grid">
    <section class="panel" aria-labelledby={`${formId}-heading`}>
        <header>
            <div>
                <h2 id={`${formId}-heading`}>Job request</h2>
                <p>Payload shape is driven by the selected registered worker.</p>
            </div>
        </header>

        <form
            onsubmit={(event) => {
                event.preventDefault();
                void submit();
            }}
        >
            <div class="form-body">
                {#if validationErrors.length > 0}
                    <Banner variant="warning" title="Validation errors" message={validationErrors.join(" ")} />
                {/if}

                <InputSelect
                    label="Worker"
                    description={worker
                        ? `${worker.class} worker · ${worker.enabled ? "enabled" : "disabled"}`
                        : "Worker registry unavailable"}
                    value={selectedType}
                    options={workerOptions}
                    disabled={workers.length === 0}
                    onchange={handleWorkerChange}
                />

                {#if worker && !isAssetWorker}
                    <Banner
                        variant="warning"
                        title="Unsupported worker class"
                        message="The API does not expose a validated payload schema for system-class workers. No system job form is available."
                    />
                {:else if isAssetWorker}
                    <RadioGroup
                        label="Target mode"
                        options={targetModeOptions}
                        value={targetMode}
                        variant="card"
                        onchange={handleModeChange}
                    />

                    {#if targetMode === "single"}
                        <InputText
                            label="Target asset UID"
                            description="Creates exactly one job when accepted."
                            bind:value={singleUid}
                            oninput={resetFeedback}
                            autocomplete="off"
                            spellcheck="false"
                            placeholder="Asset UID"
                        />
                    {:else if targetMode === "selected"}
                        <TextArea
                            label="Asset UIDs"
                            description={`${uniqueUids.length} unique UID(s) · ${duplicateCount} duplicate(s) removed from the request · unknown UIDs are reported as skipped by the API.`}
                            rows={6}
                            resize="vertical"
                            bind:value={selectedUidsText}
                            oninput={resetFeedback}
                            spellcheck="false"
                            placeholder="One UID per line"
                        />
                    {:else}
                        <p class="mode-summary">
                            {targetMode === "all"
                                ? "The API resolves every asset when the request is accepted."
                                : "The API resolves assets missing this worker’s output when accepted."}
                        </p>
                    {/if}
                {/if}

                <div class="form-actions">
                    <Button
                        type="submit"
                        variant="primary"
                        size="small"
                        disabled={submitting || !worker || !isAssetWorker}
                    >
                        {submitting ? "Submitting..." : "Enqueue"}
                    </Button>
                </div>
            </div>
        </form>
    </section>

    <aside class="enqueue-side" aria-label="Request preview and response">
        <section class="panel" aria-labelledby={`${formId}-preview-heading`}>
            <header>
                <div>
                    <h2 id={`${formId}-preview-heading`}>Preview</h2>
                    <p>The exact body sent to POST /jobs.</p>
                </div>
                {#if preview}
                    <Button
                        iconName="content_copy"
                        size="mini"
                        variant="ghost"
                        title="Copy request preview"
                        aria-label="Copy request preview"
                        onclick={() => copyToClipboard(preview)}
                    />
                {/if}
            </header>
            <div class="panel-body">
                {#if preview}
                    <pre>{preview}</pre>
                {:else}
                    <p class="empty">Complete the worker and target fields to preview the request.</p>
                {/if}
            </div>
        </section>

        <section class="panel" aria-labelledby={`${formId}-response-heading`}>
            <header>
                <div>
                    <h2 id={`${formId}-response-heading`}>Response</h2>
                    <p>Acceptance is not execution completion.</p>
                </div>
            </header>
            <div class="panel-body">
                {#if result}
                    <Banner variant="success" title="Request accepted" message={result.message} />
                    <dl class="response-list">
                        <div class="response-row">
                            <dt>Count</dt>
                            <dd class="mono">{result.count}</dd>
                        </div>
                        <div class="response-row">
                            <dt>Skipped</dt>
                            <dd class="mono">{result.skipped}</dd>
                        </div>
                    </dl>
                    <p class="response-note">
                        Selection responses count targets resolved at acceptance; concrete jobs are created in the
                        background. Check the job list for resulting jobs.
                    </p>
                {:else}
                    <p class="empty">No request has been submitted.</p>
                {/if}
            </div>
        </section>

        {#if worker}
            <section class="panel" aria-labelledby={`${formId}-worker-heading`}>
                <header>
                    <div>
                        <h2 id={`${formId}-worker-heading`}>Selected Worker</h2>
                        <p>Read-only definition and capabilities.</p>
                    </div>
                </header>
                <dl class="response-list panel-body">
                    <div class="response-row">
                        <dt>Type</dt>
                        <dd class="mono">{worker.type}</dd>
                    </div>
                    <div class="response-row">
                        <dt>Class</dt>
                        <dd>{worker.class}</dd>
                    </div>
                    <div class="response-row">
                        <dt>Description</dt>
                        <dd>{worker.description}</dd>
                    </div>
                    <div class="response-row">
                        <dt>Batch size</dt>
                        <dd class="mono">{worker.batch_size ?? "—"}</dd>
                    </div>
                    <div class="response-row">
                        <dt>Timeout</dt>
                        <dd class="mono">{worker.timeout_ms === undefined ? "—" : `${worker.timeout_ms}ms`}</dd>
                    </div>
                    <div class="response-row">
                        <dt>Max retries</dt>
                        <dd class="mono">{worker.max_retries ?? "—"}</dd>
                    </div>
                    <div class="response-row">
                        <dt>Retry</dt>
                        <dd>{capabilityLabel(worker.supports_retry)}</dd>
                    </div>
                    <div class="response-row">
                        <dt>Cancel</dt>
                        <dd>{capabilityLabel(worker.supports_cancel)}</dd>
                    </div>
                </dl>
            </section>
        {/if}
    </aside>
</div>

<style lang="scss">
    .enqueue-grid {
        display: grid;
        grid-template-columns: minmax(0, 3fr) minmax(0, 1fr);
        gap: var(--viz-spacing-md);
        align-items: start;
    }

    .enqueue-side {
        display: flex;
        flex-direction: column;
        gap: var(--viz-spacing-md);
        min-width: 0;
    }

    .panel {
        border: var(--viz-border-thin);
        border-radius: var(--viz-border-radius-md);
        background: var(--viz-surface-card);
        min-width: 0;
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

    h2 {
        margin: 0;
        font-size: var(--viz-font-size-lg);
    }

    p {
        margin: var(--viz-spacing-xxs) 0 0;
        color: var(--viz-text-secondary);
        font-size: var(--viz-font-size-sm);
    }

    .form-body,
    .panel-body {
        display: flex;
        flex-direction: column;
        gap: var(--viz-spacing-sm);
        padding: var(--viz-padding-md);
    }

    .mode-summary {
        padding: var(--viz-padding-sm);
        border: var(--viz-border-thin);
        border-radius: var(--viz-border-radius-sm);
        background: var(--viz-surface-panel);
    }

    .form-actions {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: var(--viz-spacing-sm);
        padding-top: var(--viz-spacing-sm);
        border-top: var(--viz-border-thin);
    }

    pre {
        margin: 0;
        padding: var(--viz-padding-md);
        overflow-x: auto;
        color: var(--viz-text-primary);
        font-family: var(--viz-mono-font);
        font-size: var(--viz-font-size-sm);
        line-height: 1.5;
        white-space: pre;
    }

    .empty {
        margin: 0;
    }

    .response-list {
        display: flex;
        flex-direction: column;
        margin: 0;
    }

    .response-row {
        display: flex;
        align-items: flex-start;
        justify-content: space-between;
        gap: var(--viz-spacing-sm);
        padding: var(--viz-padding-xs) 0;
        border-bottom: var(--viz-border-thin);
        font-size: var(--viz-font-size-sm);
    }

    .response-row:last-child {
        border-bottom: none;
    }

    dt {
        color: var(--viz-text-secondary);
    }

    dd {
        margin: 0;
        color: var(--viz-text-primary);
        text-align: right;
        overflow-wrap: anywhere;
    }

    .mono {
        font-family: var(--viz-mono-font);
    }

    .response-note {
        color: var(--viz-text-muted);
    }

    @media (max-width: 75rem) {
        .enqueue-grid {
            grid-template-columns: minmax(0, 1fr);
        }
    }
</style>
