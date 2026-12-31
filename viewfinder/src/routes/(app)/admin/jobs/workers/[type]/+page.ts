import { parseJobTypeName } from "#lib/jobs/utils.js";
import { jobsService } from "#lib/services/jobs.svelte.js";
import type { PageLoad } from "./$types";

export const load: PageLoad = async ({ params, parent }) => {
    await parent();

    const name = parseJobTypeName(params.type);

    return {
        name,
        type: jobsService.getJobType(name),
    };
};
