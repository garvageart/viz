import { parseJobTypeName } from "#lib/jobs/utils.js";
import type { PageLoad } from "./$types";

export const load: PageLoad = async ({ url, parent }) => {
    await parent();

    return {
        initialType: parseJobTypeName(url.searchParams.get("type"))
    };
};
