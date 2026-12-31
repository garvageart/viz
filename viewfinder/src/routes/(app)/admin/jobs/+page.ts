import { parseJobListQuery } from "#lib/jobs/utils.js";
import { jobsService } from "#lib/services/jobs.svelte.js";
import type { PageLoad } from "./$types";

export const load: PageLoad = async ({ url }) => {
    await jobsService.loadJobList(parseJobListQuery(url));
    return {};
};
