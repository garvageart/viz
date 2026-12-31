import { jobsService } from "#lib/services/jobs.svelte.js";
import type { PageLoad } from "./$types";









export const load: PageLoad = async ({ params, parent }) => {
    await parent();

    const res = await jobsService.loadJob(params.uid);

    return { ...res };
};
