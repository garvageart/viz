import { getJobStats, listJobTypes } from "@viz/api";
import { jobsService } from "#lib/services/jobs.svelte.js";
import { sendVizAPIRequest } from "#lib/utils/http.js";
import type { LayoutLoad } from "./$types";

export const load: LayoutLoad = async () => {
    const [types, stats] = await Promise.all([sendVizAPIRequest(listJobTypes()), sendVizAPIRequest(getJobStats())]);

    jobsService.init({
        jobTypes: types.items.toSorted((a, b) => {
            return a.type.localeCompare(b.type);
        }),
        stats
    });

    return {};
};
