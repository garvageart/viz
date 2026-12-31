import {
    type JobCreateRequest,
    type JobCreateResponse,
    type JobListResponse,
    type JobStatsResponse,
    type JobType,
    type JobTypeConfigUpdate,
    type JobTypeName,
    type MessageResponse,
    type WSClient,
    type WorkerJob,
    cancelJob as cancelJobRequest,
    createJob as createJobRequest,
    createWSConnection,
    getJob,
    getJobStats,
    listJobTypes,
    listJobs,
    updateJobType as updateJobTypeRequest
} from "@viz/api";
import { SvelteMap } from "svelte/reactivity";
import type { JobListQuery } from "#lib/jobs/utils.js";
import { toasts } from "#lib/toast-notifcations/toasts.svelte.js";
import { sendVizAPIRequest } from "#lib/utils/http.js";

interface JobsInit {
    jobTypes: JobType[];
    stats: JobStatsResponse | null;
}

/**
 * Shared jobs API/WebSocket state. Pages read from this service and never
 * invent demo data: every value comes from /jobs* responses or WS events.
 */
class JobsService {
    types = $state<JobType[]>([]);
    stats = $state<JobStatsResponse | null>(null);
    list = $state<JobListResponse | null>(null);
    detailJob = $state<WorkerJob | null>(null);

    /** Realtime running/queued counts keyed by job type. */
    readonly liveCounts = new SvelteMap<string, { running: number; queued: number }>();
    /** Progress percentage per job UID, fed by job-progress WS events. */
    readonly progressByJob = new SvelteMap<string, number>();

    private wsClient: WSClient | null = null;
    private jobListQueryKey = "";
    private lastJobListQuery: JobListQuery | null = null;
    private watchedJobUid: string | null = null;

    /** Seed shared state from the layout load and start the jobs event stream. */
    init(data: JobsInit) {
        this.types = data.jobTypes;
        this.stats = data.stats;
        this.connect();
    }

    private connect() {
        if (this.wsClient) {
            return;
        }

        this.wsClient = createWSConnection(
            (event, data) => {
                this.handleEvent(event, data);
            },
            (event) => {
                console.warn("Jobs WebSocket error:", event);
            },
            () => {
                void this.refreshLive();
            },
            (code, reason) => {
                if (code !== 1000 && code !== 1001 && code !== 1005) {
                    toasts.add({
                        message: `Jobs event stream disconnected (${code}): ${reason}`,
                        type: "error"
                    });
                }
            }
        );
    }

    private handleEvent(event: string, data: unknown) {
        if (event === "connected") {
            void this.refreshLive();
            return;
        }

        if (event === "job-progress") {
            const payload = (data ?? {}) as Record<string, unknown>;
            if (typeof payload.uid === "string" && typeof payload.progress === "number") {
                this.progressByJob.set(payload.uid, payload.progress);
            }
            return;
        }

        if (
            event === "job-started" ||
            event === "job-completed" ||
            event === "job-failed" ||
            event === "job-cancelled"
        ) {
            void this.refreshLive();
            return;
        }

        if (event === "job-type-updated") {
            void this.refreshRegistry();
        }
    }

    getJobType(type: string | undefined): JobType | undefined {
        if (!type) {
            return undefined;
        }

        return this.types.find((jobType) => {
            return jobType.type === type;
        });
    }

    /** Live running count, or null when stats have not been loaded. */
    liveRunning(type: string): number | null {
        return this.stats?.live[type]?.running ?? null;
    }

    /** Live queued count, or null when stats have not been loaded. */
    liveQueued(type: string): number | null {
        return this.stats?.live[type]?.queued ?? null;
    }

    async refreshStats() {
        this.stats = await sendVizAPIRequest(getJobStats());
    }

    async fetchJobTypes() {
        const data = await sendVizAPIRequest(listJobTypes());
        this.types = data.items.toSorted((a, b) => {
            return a.type.localeCompare(b.type);
        });
    }

    async loadJobList(query: JobListQuery, force = false) {
        const key = JSON.stringify(query);
        this.lastJobListQuery = query;

        if (!force && key === this.jobListQueryKey && this.list) {
            return;
        }

        this.jobListQueryKey = key;
        this.list = await sendVizAPIRequest(
            listJobs({
                $type: query.type,
                status: query.status,
                limit: query.limit,
                page: query.page
            })
        );
    }

    watchJob(uid: string) {
        this.watchedJobUid = uid;
    }

    unwatchJob() {
        this.watchedJobUid = null;
    }

    async loadJob(uid: string): Promise<WorkerJob> {
        const job = await sendVizAPIRequest(getJob(uid));
        this.detailJob = job;
        return job;
    }

    async refreshLive() {
        const refreshJobList = this.lastJobListQuery
            ? this.loadJobList(this.lastJobListQuery, true)
            : Promise.resolve();
        const refreshDetail = this.watchedJobUid ? this.loadJob(this.watchedJobUid) : Promise.resolve();
        await Promise.all([this.refreshStats(), refreshJobList, refreshDetail]);
    }

    private async refreshRegistry() {
        await Promise.all([this.fetchJobTypes(), this.refreshStats()]);
    }

    async updateConfig(type: JobTypeName, patch: JobTypeConfigUpdate): Promise<JobType> {
        const updated = await sendVizAPIRequest(updateJobTypeRequest(type, patch));
        this.types = this.types.map((jobType) => {
            return jobType.type === updated.type ? updated : jobType;
        });
        return updated;
    }

    async createJob(request: JobCreateRequest): Promise<JobCreateResponse> {
        const created = await sendVizAPIRequest(createJobRequest(request));
        await this.refreshLive();
        return created;
    }

    async cancelJob(uid: string): Promise<MessageResponse> {
        const result = await sendVizAPIRequest(cancelJobRequest(uid));
        await this.refreshLive();
        return result;
    }
}

export const jobsService = new JobsService();
