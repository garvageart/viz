<script lang="ts">
    import { goto } from "$app/navigation";
    import {
        type Collection,
        type CollectionCreate,
        type ImageAsset,
        addCollectionImages,
        createCollection
    } from "@viz/api";
    import { lightboxManager } from "#lib/components/lightbox/lightbox-manager.svelte.js";
    import { dragCoordinator } from "#lib/drag-drop/coordinator.svelte.js";
    import { dropZone } from "#lib/drag-drop/directives.svelte.js";
    import { type ScopeId, SelectionScope } from "#lib/states/selection.svelte.js";
    import { toasts } from "#lib/toast-notifcations/toasts.svelte.js";
    import { ALL_SUPPORTED_IMAGES, SUPPORTED_IMAGE_TYPES, SUPPORTED_RAW_FILES } from "#lib/types/images.js";
    import { type ImageUploadSuccess, uploadManager } from "#lib/upload/manager.svelte.js";
    import { detectFolderName, extractFilesFromDataTransfer } from "#lib/utils/files.js";
    import CollectionModal from "../modals/CollectionModal.svelte";
    import CollectionSelectionModal from "../modals/CollectionSelectionModal.svelte";
    import ConfirmationModal from "../modals/ConfirmationModal.svelte";
    import Button from "./Button.svelte";
    import MaterialIcon from "./MaterialIcon.svelte";

    interface Props {
        scopeId?: ScopeId; // might be useful soon
        selectionScope?: SelectionScope<ImageAsset>;
        showCollectionCreateBox?: boolean;
        bypassConfirmation?: boolean;
        createCollectionFromSelected?: () => Promise<void>;
        onUploadSuccess?: (uploaded: ImageUploadSuccess[]) => void | Promise<void>;
    }

    let { showCollectionCreateBox, bypassConfirmation = false, selectionScope, onUploadSuccess }: Props = $props();

    let dropActive = $state(false);

    // Upload candidates
    let uploadCandidates = $state<File[]>([]);
    let suggestedCollectionName = $state("");

    async function processUploads(files: File[]) {
        toasts.add({
            type: "success",
            message: `Starting upload of ${files.length} file(s)...`
        });

        const uploadedImages = await uploadManager.addFilesAndUpload(files);

        if (uploadedImages.length > 0) {
            toasts.add({
                type: "success",
                message: `Successfully processed ${uploadedImages.length} file(s)`
            });

            try {
                if (onUploadSuccess) {
                    await onUploadSuccess(uploadedImages);
                }
            } catch (err) {
                console.error("onUploadSuccess handler failed:", err);
            }
        }

        return uploadedImages;
    }

    function openCreateCollectionModal(options: {
        initialData?: Partial<CollectionCreate>;
        buttonText?: string;
        onSuccess: (createData: CollectionCreate) => Promise<void> | void;
    }) {
        const collectionCreateData: CollectionCreate = {
            name: options.initialData?.name ?? "",
            description: options.initialData?.description || "",
            private: options.initialData?.private
        };

        lightboxManager.open(CollectionModal, {
            heading: "Create Collection",
            data: collectionCreateData,
            buttonText: options.buttonText || "Create",
            modalAction: async (newData) => {
                await options.onSuccess(newData);
            }
        });
    }

    function openCollectionSelectionModal(options: {
        imageUidsToAdd?: string[];
        onSelect: (collection: Collection, newImageUids: string[]) => Promise<void> | void;
    }) {
        lightboxManager.open(CollectionSelectionModal, {
            imageUidsToAdd: options.imageUidsToAdd || [],
            onSelect: async (collection: Collection, newImageUids: string[]) => {
                await options.onSelect(collection, newImageUids);
            }
        });
    }

    async function addUidsToCollection(
        collectionUid: string,
        uids: string[],
        collectionName?: string
    ): Promise<boolean> {
        const uniqueUids = [...new Set(uids.filter(Boolean))];
        if (uniqueUids.length === 0) {
            toasts.add({
                type: "info",
                message: "No images to add to collection"
            });

            return false;
        }

        try {
            const addRes = await addCollectionImages(collectionUid, { uids: uniqueUids });
            if (addRes.status === 200) {
                toasts.add({
                    type: "success",
                    title: collectionName,
                    message: `Added ${uniqueUids.length} image(s)`,
                    actions: [
                        {
                            label: "View Collection",
                            onClick: () => goto(`/collections/${collectionUid}`)
                        }
                    ]
                });

                return true;
            }

            toasts.add({
                type: "warning",
                message: `Failed to add images to collection (${addRes.status})`
            });

            return false;
        } catch (err) {
            console.error("Failed to add images to collection:", err);
            toasts.add({
                type: "error",
                message: `Failed to add images to collection: ${err}`
            });
            return false;
        }
    }

    async function createCollectionWithUids(createData: CollectionCreate, uids: string[]) {
        try {
            const createRes = await createCollection(createData);
            if (createRes.status !== 201) {
                toasts.add({
                    type: "error",
                    message: `Failed to create collection (${createRes.status})`
                });

                return;
            }

            lightboxManager.pop();
            await addUidsToCollection(createRes.data.uid, uids, createRes.data.name);
        } catch (err) {
            console.error("Failed to create collection:", err);
            toasts.add({
                type: "error",
                message: `Failed to create collection: ${err}`
            });
        }
    }

    async function uploadAndAddToCollection(
        files: File[],
        collectionUid: string,
        collectionName?: string
    ): Promise<boolean> {
        toasts.add({
            type: "success",
            title: collectionName,
            message: `Uploading ${files.length} file(s) to add...`
        });

        const uploadedImages = await uploadManager.addFilesAndUpload(files);

        if (uploadedImages.length === 0) {
            toasts.add({
                type: "error",
                message: "Upload failed, no images available to add to collection"
            });
            return false;
        }

        try {
            if (onUploadSuccess) {
                await onUploadSuccess(uploadedImages);
            }
        } catch (err) {
            console.error("onUploadSuccess handler failed:", err);
        }

        const uids: string[] = [...new Set(uploadedImages.map((img: ImageUploadSuccess) => img.uid).filter(Boolean))];

        if (uids.length === 0) {
            toasts.add({
                type: "warning",
                message: "No image UIDs found to add to collection"
            });
            return false;
        }

        return addUidsToCollection(collectionUid, uids, collectionName);
    }

    async function handleCreateCollectionWithFiles(createData: CollectionCreate, files: File[]) {
        try {
            const createRes = await createCollection(createData);
            if (createRes.status !== 201) {
                toasts.add({
                    type: "error",
                    message: `Failed to create collection (${createRes.status})`
                });
                return;
            }

            const collectionUid = createRes.data.uid;
            lightboxManager.pop();

            await uploadAndAddToCollection(files, collectionUid, createData.name);
        } catch (err) {
            console.error("Create collection with files failed:", err);
            toasts.add({
                type: "error",
                message: `Failed to create collection: ${err}`
            });
        }
    }

    function isSupportedFile(file: File): boolean {
        const supportedExtensions: readonly string[] = ALL_SUPPORTED_IMAGES;
        const mimeExt = file.type.split("/")[1] ?? "";
        const nameExt = file.name.split(".").pop()?.toLowerCase() ?? "";

        if (supportedExtensions.includes(mimeExt)) {
            return true;
        }

        return supportedExtensions.includes(nameExt);
    }

    function filterSupportedFiles(files: File[]): File[] {
        return files.filter(isSupportedFile);
    }

    async function extractDroppedFiles(
        files: File[],
        e: DragEvent
    ): Promise<{ files: File[]; folderName: string | null }> {
        const dt = e.dataTransfer;
        if (!dt) {
            return { files, folderName: null };
        }

        const folderName = detectFolderName(dt.items);
        if (!folderName && files.length > 0) {
            return { files, folderName: null };
        }

        try {
            const extracted = await extractFilesFromDataTransfer(dt);
            if (extracted.files.length > 0) {
                return extracted;
            }
        } catch (err) {
            console.warn("Failed to traverse dropped entries, falling back to DataTransfer.files:", err);
        }

        return { files, folderName };
    }

    async function handleFileDrop(files: File[], e: DragEvent) {
        const { files: extractedFiles, folderName } = await extractDroppedFiles(files, e);
        const validFiles = filterSupportedFiles(extractedFiles);
        if (validFiles.length === 0) {
            toasts.add({
                type: "info",
                message: "No supported image files found to upload"
            });
            return;
        }

        uploadCandidates = validFiles;
        suggestedCollectionName = folderName ?? "";

        if (!folderName || bypassConfirmation) {
            await processUploads(validFiles);
            uploadCandidates = [];
            return;
        }

        lightboxManager.open(ConfirmationModal, {
            heading: "Upload Options",
            children: uploadConfirmSnippet,
            actions: uploadConfirmActions
        });
    }

    async function handleConfirmUploadOnly(id: string) {
        lightboxManager.close(id);
        await processUploads(uploadCandidates);
        uploadCandidates = [];
    }

    function handleConfirmUploadCollection(id: string) {
        lightboxManager.close(id);

        openCreateCollectionModal({
            initialData: {
                name: suggestedCollectionName,
                description: ""
            },
            buttonText: "Create & Upload",
            onSuccess: (newData) => handleCollectionSubmit(newData)
        });
    }

    async function handleCollectionSubmit(data: CollectionCreate) {
        try {
            await handleCreateCollectionWithFiles(data, uploadCandidates);
        } finally {
            uploadCandidates = [];
        }
    }

    async function createCollectionFromSelected() {
        const items = selectionScope?.selectedItems ?? [];
        if (items.length === 0) {
            toasts.add({
                type: "info",
                message: "Select images first, or drag files here to upload"
            });
            return;
        }

        const uids = items.map((i) => i.uid);
        openCreateCollectionModal({
            initialData: {
                name: `New collection ${new Date().toLocaleString()}`,
                description: "Created from selected images"
            },
            buttonText: "Create",
            onSuccess: (newData) => createCollectionWithUids(newData, uids)
        });
    }

    async function handleDropCreateCollection(files: File[], e: DragEvent) {
        const { files: extractedFiles, folderName } = await extractDroppedFiles(files, e);
        const validFiles = filterSupportedFiles(extractedFiles);
        if (validFiles.length === 0) {
            toasts.add({
                type: "error",
                message: "No supported image files found to add to collection"
            });
            return;
        }

        openCreateCollectionModal({
            initialData: {
                name: folderName ?? "",
                description: "Created from dropped images"
            },
            buttonText: "Create & Upload",
            onSuccess: (newData) => handleCreateCollectionWithFiles(newData, validFiles)
        });
    }

    async function addSelectedToExistingCollection() {
        const items = selectionScope?.selectedItems ?? [];
        if (items.length === 0) {
            toasts.add({
                type: "info",
                message: "Select images first, or drag files here to add to an existing collection"
            });
            return;
        }

        const uids = items.map((i) => i.uid);
        openCollectionSelectionModal({
            imageUidsToAdd: uids,
            onSelect: async (collection, newImageUids) => {
                await addUidsToCollection(collection.uid, newImageUids, collection.name);
            }
        });
    }

    async function handleDropExistingCollection(files: File[], e: DragEvent) {
        const { files: extractedFiles } = await extractDroppedFiles(files, e);
        const validFiles = filterSupportedFiles(extractedFiles);
        if (validFiles.length === 0) {
            toasts.add({
                type: "error",
                message: "No supported image files found to add to collection"
            });
            return;
        }

        openCollectionSelectionModal({
            imageUidsToAdd: [],
            onSelect: async (collection) => {
                try {
                    await uploadAndAddToCollection(validFiles, collection.uid, collection.name);
                } catch (err) {
                    console.error("Add to existing collection upload error:", err);
                    toasts.add({
                        type: "error",
                        message: `Failed to upload images for collection: ${err}`
                    });
                }
            }
        });
    }

    function isExternalFileDrag(e: DragEvent): boolean {
        return !dragCoordinator.isDragging && Boolean(e.dataTransfer?.types.includes("Files"));
    }

    function isPointerInsideViewport(e: DragEvent): boolean {
        return e.clientX > 0 && e.clientX < window.innerWidth && e.clientY > 0 && e.clientY < window.innerHeight;
    }

    function handleWindowDragEnter(e: DragEvent) {
        if (isExternalFileDrag(e)) {
            dropActive = true;
        }
    }

    function handleWindowDragOver(e: DragEvent) {
        if (isExternalFileDrag(e)) {
            e.preventDefault();
            if (e.dataTransfer) {
                e.dataTransfer.dropEffect = "copy";
            }
            dropActive = true;
        }
    }

    function handleWindowDragLeave(e: DragEvent) {
        if (!dropActive) {
            return;
        }

        if (e.relatedTarget === null && !isPointerInsideViewport(e)) {
            dropActive = false;
        }
    }

    function handleWindowDrop() {
        dropActive = false;
    }

    function handleWindowDragEnd() {
        dropActive = false;
    }
</script>

<svelte:window
    ondragenter={handleWindowDragEnter}
    ondragover={handleWindowDragOver}
    ondragleave={handleWindowDragLeave}
    ondrop={handleWindowDrop}
    ondragend={handleWindowDragEnd}
/>

{#snippet uploadConfirmSnippet()}
    <span>
        You dropped folder <strong>{suggestedCollectionName}</strong> containing {uploadCandidates.length} file(s). How would
        you like to upload them?
    </span>
{/snippet}

{#snippet uploadConfirmActions({ id }: { id: string })}
    <Button variant="secondary" onclick={() => handleConfirmUploadOnly(id)}><span>Upload Individually</span></Button>
    <Button variant="primary" onclick={() => handleConfirmUploadCollection(id)}>
        <span>Create Collection & Upload</span>
    </Button>
{/snippet}

<div
    class={["drag-upload-layer", { visible: dropActive }]}
    use:dropZone={{
        disabled: dragCoordinator.isDragging,
        files: {
            onDrop: async (files, e) => {
                dropActive = false;
                await handleFileDrop(files, e);
            }
        },
        onDragLeave: (e) => {
            if (e.relatedTarget === null && isPointerInsideViewport(e)) {
                return;
            }
            dropActive = false;
        }
    }}
>
    <div class="drop-overlay">
        <div class="drop-overlay-content">
            <MaterialIcon iconName="upload" class="upload-icon" />
            <span class="title-text">Drop files to upload</span>
            <span class="sub-text">Supports images, RAW files, and folders</span>

            <div class="supported-formats">
                {#each SUPPORTED_IMAGE_TYPES.filter((v, i, a) => a.indexOf(v) === i) as ext (ext)}
                    <span class="format-badge">{ext.toUpperCase()}</span>
                {/each}
                {#if SUPPORTED_RAW_FILES.length > 0}
                    <span class="format-badge">RAW</span>
                {/if}
            </div>

            {#if showCollectionCreateBox}
                <div class="collection-boxes-container">
                    <div
                        class="add-to-collection-box"
                        role="button"
                        tabindex="0"
                        title="New Collection — drop images here or press Enter to create from selected images"
                        aria-label="New Collection — drop images here or press Enter to create from selected images"
                        onclick={async () => {
                            await createCollectionFromSelected?.();
                        }}
                        onkeydown={async (e: KeyboardEvent) => {
                            if (e.key === "Enter" || e.key === " ") {
                                e.preventDefault();
                                await createCollectionFromSelected?.();
                            }
                        }}
                        use:dropZone={{
                            files: {
                                onDrop: async (files, e) => {
                                    dropActive = false;
                                    await handleDropCreateCollection(files, e);
                                }
                            }
                        }}
                    >
                        <MaterialIcon iconName="library_add" class="collection-icon" />
                        <span>New Collection</span>
                    </div>

                    <div
                        class="add-to-collection-box"
                        role="button"
                        tabindex="0"
                        aria-label="Existing Collection — drop images here to add to an existing collection"
                        onclick={async () => {
                            await addSelectedToExistingCollection();
                        }}
                        onkeydown={async (e: KeyboardEvent) => {
                            if (e.key === "Enter" || e.key === " ") {
                                e.preventDefault();
                                await addSelectedToExistingCollection();
                            }
                        }}
                        use:dropZone={{
                            files: {
                                onDrop: async (files, e) => {
                                    dropActive = false;
                                    await handleDropExistingCollection(files, e);
                                }
                            }
                        }}
                    >
                        <MaterialIcon iconName="collections_bookmark" class="collection-icon" />
                        <span>Existing Collection</span>
                    </div>
                </div>
            {/if}
        </div>
    </div>
</div>

<style lang="scss">
    .drag-upload-layer {
        position: fixed;
        inset: 0;
        pointer-events: none;
        z-index: var(--viz-z-dropzone);

        &.visible {
            pointer-events: auto;

            > .drop-overlay {
                display: flex;
                pointer-events: auto;
            }
        }
    }

    .drop-overlay {
        box-sizing: border-box;
        position: fixed;
        height: 100%;
        width: 100%;
        inset: 0;
        z-index: var(--viz-z-dropzone);
        color: var(--viz-text-primary);
        background: color-mix(in srgb, var(--viz-surface-panel) 90%, transparent);
        backdrop-filter: blur(6px);
        border: none;
        display: none;
        align-items: center;
        justify-content: center;
        pointer-events: none;
        padding: var(--viz-spacing-xxl);
    }

    .drop-overlay-content {
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        pointer-events: auto;
        border: 1px solid var(--viz-border-subtle);
        border-radius: var(--viz-border-radius-lg);
        padding: 3rem 4rem;
        background: color-mix(in srgb, var(--viz-primary) 3%, var(--viz-surface-card));
        box-shadow: 0 12px 40px rgba(0, 0, 0, 0.2);
        max-width: 36rem;
        width: 100%;
    }

    :global(.upload-icon) {
        font-size: 5rem;
        margin-bottom: var(--viz-spacing-md);
        color: var(--viz-text-primary);
    }

    .title-text {
        font-size: var(--viz-font-size-4xl);
        font-weight: 600;
        margin: 0 0 var(--viz-spacing-xs) 0;
        color: var(--viz-text-primary);
    }

    .sub-text {
        font-size: var(--viz-font-size-xl);
        margin: 0;
        color: var(--viz-text-secondary);
    }

    .supported-formats {
        display: flex;
        gap: var(--viz-spacing-sm);
        margin-top: var(--viz-spacing-md);
        justify-content: center;
        flex-wrap: wrap;
    }

    .format-badge {
        font-family: var(--viz-mono-font);
        font-size: var(--viz-font-size-std);
        background: var(--viz-surface-panel);
        color: var(--viz-text-primary);
        padding: var(--viz-spacing-xxs) var(--viz-spacing-sm);
        border-radius: var(--viz-border-radius-sm);
        border: 1px solid var(--viz-border-subtle);
    }

    :global(.collection-icon) {
        font-size: 1.8rem;
        margin-bottom: var(--viz-spacing-xxs);
        color: var(--viz-text-primary);
    }

    .collection-boxes-container {
        display: flex;
        gap: var(--viz-spacing-md);
        width: 100%;
        margin-top: var(--viz-spacing-xl);

        @media (max-width: 480px) {
            flex-direction: column;
        }
    }

    .add-to-collection-box {
        flex: 1;
        pointer-events: auto;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        width: 100%;
        padding: var(--viz-spacing-std) var(--viz-spacing-sm);
        background-color: var(--viz-surface-panel);
        border: 1px solid var(--viz-border-subtle);
        color: var(--viz-text-primary);
        border-radius: var(--viz-border-radius-md);
        gap: var(--viz-spacing-xxs);
        font-weight: 600;
        cursor: pointer;
        box-sizing: border-box;

        &:focus-visible {
            outline: 3px solid var(--viz-primary);
            outline-offset: 2px;
        }

        &:hover,
        &:global(.drop-active) {
            border-color: var(--viz-border-subtle);
            background-color: color-mix(in srgb, var(--viz-primary) 10%, var(--viz-surface-panel));
        }
    }
</style>
