<script lang="ts">
    import type { WorkerJobStatus } from "@viz/api";
    import Badge from "#lib/components/ui/Badge.svelte";
    import { statusPresentation } from "#lib/jobs/utils.js";

    interface Props {
        status: WorkerJobStatus;
        small?: boolean;
    }

    let { status, small = false }: Props = $props();
    let presentation = $derived(statusPresentation(status));
</script>

<Badge
    variant={presentation.variant}
    size={small ? "small" : "standard"}
    font="mono"
    iconName={presentation.iconName}
    iconSize="0.8rem"
>
    {presentation.label}
</Badge>
