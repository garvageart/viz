import { type JobType, JobTypeName, type WorkerJob, WorkerJobStatus } from "@viz/api";
import { DateTime, Duration } from "luxon";
import type { MaterialSymbol } from "#lib/types/MaterialSymbol.js";

export const DEFAULT_JOB_LIMIT = 25;
export const JOB_LIMITS = [25, 50, 100, 200] as const;

export const JOB_STATUS_VALUES: WorkerJobStatus[] = Object.values(WorkerJobStatus);
export const JOB_TYPE_VALUES: JobTypeName[] = Object.values(JobTypeName);

export interface JobListQuery {
    type?: JobTypeName;
    status?: WorkerJobStatus;
    page: number;
    limit: number;
    q: string;
}

interface SearchParamsLike {
    get(name: string): string | null;
}

export interface JobTimings {
    queueMs: number | null;
    runMs: number | null;
    totalMs: number | null;
}

export function parseJobTypeName(value: string | null | undefined): JobTypeName | undefined {
    if (!value) {
        return undefined;
    }

    return JOB_TYPE_VALUES.find((type) => {
        return type === value;
    });
}

export function parseWorkerJobStatus(value: string | null | undefined): WorkerJobStatus | undefined {
    if (!value) {
        return undefined;
    }

    return JOB_STATUS_VALUES.find((status) => {
        return status === value;
    });
}

function parseIntParam(value: string | null, fallback: number, min: number, max = Infinity): number {
    if (!value) {
        return fallback;
    }

    const parsed = Number(value);
    if (!Number.isInteger(parsed) || parsed < min || parsed > max) {
        return fallback;
    }

    return parsed;
}

export function parseJobListQuery(url: { searchParams: SearchParamsLike }): JobListQuery {
    return {
        type: parseJobTypeName(url.searchParams.get("type")),
        status: parseWorkerJobStatus(url.searchParams.get("status")),
        page: parseIntParam(url.searchParams.get("page"), 0, 0),
        limit: parseIntParam(url.searchParams.get("limit"), DEFAULT_JOB_LIMIT, 1, 200),
        q: url.searchParams.get("q") ?? ""
    };
}

export function buildJobListSearch(query: JobListQuery): string {
    const params = new URLSearchParams();

    if (query.type) {
        params.set("type", query.type);
    }

    if (query.status) {
        params.set("status", query.status);
    }

    if (query.page > 0) {
        params.set("page", String(query.page));
    }

    if (query.limit !== DEFAULT_JOB_LIMIT) {
        params.set("limit", String(query.limit));
    }

    if (query.q && query.q?.trim() !== "") {
        params.set("q", query.q);
    }

    const search = params.toString();
    return search === "" ? "" : `?${search}`;
}

export function buildJobListHref(query: JobListQuery): string {
    return `/admin/jobs${buildJobListSearch(query)}`;
}

export function safeJobsHref(value: string | null | undefined): string {
    if (!value) {
        return "/admin/jobs";
    }

    try {
        const url = new URL(value, window.location.origin);
        if (url.origin !== window.location.origin || !url.pathname.startsWith("/admin/jobs")) {
            return "/admin/jobs";
        }

        return `${url.pathname}${url.search}`;
    } catch {
        return "/admin/jobs";
    }
}

export function getJobType(jobTypes: JobType[], type: string | undefined): JobType | undefined {
    if (!type) {
        return undefined;
    }

    return jobTypes.find((jobType) => {
        return jobType.type === type;
    });
}

// TODO: unncessary, remove
export function extractTargetUid(job: WorkerJob): string | undefined {
    return job.data?.image?.uid || undefined;
}

function parseJobDateTime(value: string | null | undefined): DateTime | null {
    if (!value) {
        return null;
    }

    const dt = DateTime.fromISO(value);
    if (!dt.isValid || dt.year <= 1970) {
        return null;
    }

    return dt;
}

export function formatTimestamp(value: string | null | undefined): string {
    const dt = parseJobDateTime(value);
    return dt ? dt.toLocaleString(DateTime.DATETIME_MED_WITH_SECONDS) : "—";
}

export function formatDuration(value: number | null | undefined): string {
    if (value === null || value === undefined) {
        return "—";
    }

    const ms = Math.max(0, value);
    if (ms < 1000) {
        return Duration.fromMillis(Math.round(ms)).toHuman({ unitDisplay: "narrow" });
    }

    if (ms < 60_000) {
        return Duration.fromMillis(Math.round(ms / 100) * 100)
            .shiftTo("seconds")
            .toHuman({ unitDisplay: "narrow" });
    }

    return Duration.fromMillis(Math.round(ms / 1000) * 1000)
        .shiftTo("minutes", "seconds")
        .toHuman({ unitDisplay: "narrow" });
}

function diffMs(start: DateTime | null, end: DateTime | null): number | null {
    if (!start || !end) {
        return null;
    }

    return Math.max(0, end.diff(start).as("milliseconds"));
}

export function deriveJobTimings(job: WorkerJob): JobTimings {
    const created = parseJobDateTime(job.created_at);
    const started = parseJobDateTime(job.started_at);
    const completed = parseJobDateTime(job.completed_at);

    return {
        queueMs: diffMs(created, started),
        runMs: diffMs(started, completed),
        totalMs: diffMs(created, completed)
    };
}

export function isActiveJobStatus(status: WorkerJobStatus): boolean {
    return (
        status === WorkerJobStatus.Queued ||
        status === WorkerJobStatus.Running ||
        status === WorkerJobStatus.CancelRequested
    );
}

interface StatusPresentation {
    label: string;
    variant: "neutral" | "info" | "warning" | "success" | "error";
    iconName: MaterialSymbol;
}

export function statusPresentation(status: WorkerJobStatus): StatusPresentation {
    switch (status) {
        case WorkerJobStatus.Queued:
            return { label: "Queued", variant: "info", iconName: "schedule" };
        case WorkerJobStatus.Running:
            return { label: "Running", variant: "info", iconName: "bolt" };
        case WorkerJobStatus.CancelRequested:
            return { label: "Cancel requested", variant: "warning", iconName: "pending" };
        case WorkerJobStatus.Completed:
            return { label: "Completed", variant: "success", iconName: "check_circle" };
        case WorkerJobStatus.Failed:
            return { label: "Failed", variant: "error", iconName: "error" };
        case WorkerJobStatus.Cancelled:
            return { label: "Cancelled", variant: "neutral", iconName: "cancel" };
        case WorkerJobStatus.Skipped:
            return { label: "Skipped", variant: "neutral", iconName: "remove" };
    }
}

export function capabilityLabel(value: boolean | undefined): string {
    if (value === undefined) {
        return "Unknown";
    }

    return value ? "Supported" : "Unsupported";
}
