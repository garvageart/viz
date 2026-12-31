import { goto } from "$app/navigation";
import {
    type Collection,
    type CollectionDetailResponse,
    type ImageAsset,
    type Keyword,
    addCollectionImages,
    batchUpdateImages,
    deleteCollectionImages,
    deleteImagesBulk,
    getAssetImagePath,
    getDownloadUrl,
    getFullImagePath,
    removeAssetsFromKeywords,
    signDownload,
    updateCollection
} from "@viz/api";
import { DateTime } from "luxon";
import { lightboxManager } from "#lib/components/lightbox/lightbox-manager.svelte.js";
import CollectionSelectionModal from "#lib/components/modals/CollectionSelectionModal.svelte";
import DeleteModal from "#lib/components/modals/DeleteModal.svelte";
import ExportPanel from "#lib/components/ui/panels/ExportPanel.svelte";
import { DownloadFile, DownloadState } from "#lib/download/asset.svelte.js";
import { processDownloadQueue, waitForDownloadCompletion } from "#lib/download/manager.svelte.js";
import { config, download } from "#lib/states/index.svelte.js";
import type { SelectionScope } from "#lib/states/selection.svelte.js";
import { toasts } from "#lib/toast-notifcations/toasts.svelte.js";
import { downloadToFilesystem } from "#lib/utils/files.js";
import { copyToClipboard } from "#lib/utils/misc.js";
import type { MenuItem } from "../types";

export interface ImageMenuOptions {
    onDelete?: (deletedUIDs: string[]) => void;
    onUpdate?: (updated: ImageAsset) => void;
    collection?: Collection | CollectionDetailResponse;
    keyword?: Keyword;
    includeAddToCollection?: boolean;
    onAddToCollection?: (collection: Collection, uids: string[]) => void;
    onRemoveFromKeyword?: (uids: string[]) => void;
}

/**
 * Opens modal to add selected images to a collection.
 */
export function openAddToCollectionModal(
    uids: string[],
    onSelect?: (collection: Collection, newImageUids: string[]) => void
) {
    if (uids.length === 0) {
        return;
    }

    const defaultHandler = async (collection: Collection, newImageUids: string[]) => {
        if (newImageUids.length === 0) {
            toasts.add({
                type: "info",
                message: "No new images to add."
            });
            return;
        }

        try {
            const res = await addCollectionImages(collection.uid, {
                uids: newImageUids
            });

            if (res.status === 200) {
                const message = `Added ${newImageUids.length} image(s) to collection **${collection.name}**`;
                toasts.add({
                    type: "success",
                    message,
                    actions: [
                        {
                            label: "Open Collection",
                            onClick: () => {
                                goto(`/collections/${collection.uid}`);
                            }
                        }
                    ]
                });
            } else {
                toasts.add({
                    type: "error",
                    message: res.data?.error || `Failed to add images to ${collection.name}`
                });
            }
        } catch (err) {
            toasts.add({
                type: "error",
                message: `Failed to add images: ${(err as Error).message}`
            });
        }
    };

    lightboxManager.open(CollectionSelectionModal, {
        imageUidsToAdd: uids,
        onSelect: onSelect || defaultHandler
    });
}

/**
 * Toggles the favourite state of all selected images.
 */
export async function toggleFavouriteImages(
    selectionScope: SelectionScope<ImageAsset>,
    onUpdate?: (updated: ImageAsset) => void
) {
    const itemsToUpdate = selectionScope.selectedItems;
    if (itemsToUpdate.length === 0) {
        return;
    }

    const allFavourited = itemsToUpdate.every((img) => {
        return img.favourited;
    });
    const setFavourited = !allFavourited;
    const uids = itemsToUpdate.map((img) => {
        return img.uid;
    });

    try {
        const res = await batchUpdateImages({
            uids,
            update: { favourited: setFavourited }
        });

        if (res.status === 200) {
            toasts.add({
                type: "success",
                message: `${setFavourited ? "Favourited" : "Unfavourited"} ${uids.length} image${uids.length === 1 ? "" : "s"}`
            });

            for (const img of itemsToUpdate) {
                img.favourited = setFavourited;
                if (onUpdate) {
                    onUpdate(img);
                }
            }
        }
    } catch (err) {
        toasts.add({
            type: "error",
            message: `${setFavourited ? "Favourite" : "Unfavourite"} failed: ${err}`
        });
    }
}

/**
 * Opens the Export modal for selected images.
 */
export function exportSelectedImages(selectionScope: SelectionScope<ImageAsset>) {
    const items = selectionScope.selectedItems;
    if (items.length === 0) {
        return;
    }
    lightboxManager.open(ExportPanel, { assets: items });
}

/**
 * Copies the full URL of a selected image to clipboard.
 */
export function copySelectedImageUrl(image: ImageAsset) {
    const path = getAssetImagePath(image, "original");
    if (!path) {
        toasts.add({
            type: "error",
            message: "Image URL not available"
        });
        return;
    }
    const url = `${location.origin}${path}`;
    copyToClipboard(url);
    toasts.add({
        type: "info",
        message: "Image URL copied to clipboard"
    });
}

/**
 * Downloads selected images (single direct download or bulk ZIP).
 */
export async function downloadSelectedImages(selectionScope: SelectionScope<ImageAsset>) {
    const items = selectionScope.selectedItems;
    if (items.length === 0) {
        return;
    }

    try {
        if (items.length === 1) {
            toasts.add({
                type: "info",
                message: "Starting download..."
            });

            const img = items[0];
            const signRes = await signDownload({
                uids: [img.uid],
                expires_in: 300,
                allow_download: true,
                allow_embed: false,
                show_metadata: true
            });

            if (signRes.status !== 200) {
                throw new Error(signRes.data?.error ?? "Failed to sign download request");
            }

            const rawUrl = getAssetImagePath(img, "original") || getFullImagePath(img.image_paths.original);
            const downloadUrl = new URL(rawUrl, window.location.origin);
            downloadUrl.searchParams.set("download", "1");
            downloadUrl.searchParams.set("embed_metadata", "true");
            downloadUrl.searchParams.set("token", signRes.data.uid);
            const filename = img.image_metadata.file_name ?? `${img.name || img.uid}.jpg`;

            const task = new DownloadFile(downloadUrl.toString(), filename, "GET");
            download.files.push(task);
            download.stats.total += 1;

            processDownloadQueue();
            await waitForDownloadCompletion([task]);

            if (task.state === DownloadState.DOWNLOADED && task.data) {
                await downloadToFilesystem(task.filename, task.data);
            }
        } else {
            toasts.add({
                type: "info",
                message: `Zipping ${items.length} images for download`
            });

            const uids = items.map((img) => {
                return img.uid;
            });
            const signRes = await signDownload({
                uids,
                expires_in: 300,
                allow_download: true,
                allow_embed: false,
                show_metadata: true
            });

            if (signRes.status !== 200) {
                throw new Error(signRes.data?.error ?? "Failed to sign download request");
            }

            const token = signRes.data.uid;
            const zipName = `${config.data?.download?.zip_export_name}-${DateTime.now().toFormat("yyyyLLdd_HHmmss")}.zip`;
            const url = getDownloadUrl(token);
            const task = new DownloadFile(url, zipName, "POST", { uids });

            download.files.push(task);
            download.stats.total += 1;

            processDownloadQueue();
            await waitForDownloadCompletion([task]);

            if (task.state === DownloadState.DOWNLOADED && task.data) {
                await downloadToFilesystem(zipName, task.data);
                toasts.add({
                    title: zipName,
                    message: `Successfully downloaded ZIP file`,
                    type: "success"
                });
            } else if (task.state === DownloadState.ERROR) {
                throw new Error("ZIP download encountered an error");
            }
        }
    } catch (e) {
        toasts.add({
            type: "error",
            message: `Error downloading: ${(e as Error).message}`
        });
    }
}

/**
 * Removes selected images from a collection.
 */
export async function removeImagesFromCollection(
    collection: Collection | CollectionDetailResponse,
    selectionScope: SelectionScope<ImageAsset>,
    onDelete?: (deletedUIDs: string[]) => void
) {
    const items = selectionScope.selectedItems;
    if (items.length === 0) {
        return;
    }
    const uids = items.map((i) => {
        return i.uid;
    });
    try {
        const res = await deleteCollectionImages(collection.uid, {
            uids
        });
        if (res.status === 200) {
            toasts.add({
                type: "success",
                title: collection.name,
                message: `Removed ${uids.length} images`
            });
            if (onDelete) {
                onDelete(uids);
            }
            selectionScope.clear();
        }
    } catch (err) {
        toasts.add({
            type: "error",
            message: `Remove failed: ${err}`
        });
    }
}

/**
 * Removes selected images from a keyword.
 */
export async function removeImagesFromKeyword(
    keyword: Keyword,
    selectionScope: SelectionScope<ImageAsset>,
    onDelete?: (deletedUIDs: string[]) => void
) {
    const items = selectionScope.selectedItems;
    if (items.length === 0) {
        return;
    }

    const uids = items.map((i) => {
        return i.uid;
    });

    try {
        const res = await removeAssetsFromKeywords({
            keyword_uids: [keyword.uid],
            asset_uids: uids
        });

        if (res.status === 204) {
            toasts.add({
                type: "success",
                title: keyword.name,
                message: `Removed ${uids.length} image(s)`
            });

            if (onDelete) {
                onDelete(uids);
            }

            selectionScope.clear();
        } else {
            toasts.add({
                type: "error",
                message: res.data?.error || "Failed to remove images from keyword"
            });
        }
    } catch (err) {
        toasts.add({
            type: "error",
            message: `Remove failed: ${err}`
        });
    }
}

/**
 * Sets an image as the thumbnail for a collection.
 */
export async function setCollectionThumbnail(collection: Collection | CollectionDetailResponse, asset: ImageAsset) {
    try {
        const res = await updateCollection(collection.uid, {
            thumbnail_uid: asset.uid
        });
        if (res.status === 200) {
            toasts.add({
                type: "success",
                title: res.data.name,
                message: "Collection thumbnail updated"
            });
        }
    } catch (err) {
        toasts.add({
            type: "error",
            message: `Update failed: ${err}`
        });
    }
}

/**
 * Opens delete confirmation modal and deletes selected images.
 */
export async function deleteSelectedImages(
    selectionScope: SelectionScope<ImageAsset>,
    onDelete?: (deletedUIDs: string[]) => void
) {
    const items = selectionScope.selectedItems;
    if (items.length === 0) {
        return;
    }
    const uids = items.map((i) => {
        return i.uid;
    });

    const action = await lightboxManager.open<any, "delete" | "permanent">(DeleteModal, {
        itemCount: items.length,
        itemName: items[0]?.name
    });

    if (action === undefined) {
        return;
    }

    try {
        const isPermanent = action === "permanent";
        const res = await deleteImagesBulk({ uids, force: isPermanent });
        if (res.status === 200) {
            toasts.add({
                type: "success",
                message: `${isPermanent ? "Permanently deleted" : "Moved to Trash"} ${uids.length} image${uids.length === 1 ? "" : "s"}`
            });
            if (onDelete) {
                onDelete(uids);
            }
            selectionScope.clear();
        }
    } catch (err) {
        toasts.add({
            type: "error",
            message: `Delete failed: ${err}`
        });
    }
}

/**
 * Builds the canonical image context/toolbar menu items.
 */
export function createImageMenu(
    selectionScope: SelectionScope<ImageAsset>,
    options: ImageMenuOptions = {}
): MenuItem[] {
    const {
        onDelete,
        onUpdate,
        collection,
        keyword,
        includeAddToCollection = true,
        onAddToCollection,
        onRemoveFromKeyword
    } = options;
    const items = selectionScope.selectedItems;
    const allFavourited =
        items.length > 0 &&
        items.every((img) => {
            return img.favourited;
        });

    const actionMenuItems: MenuItem[] = [];

    if (includeAddToCollection) {
        actionMenuItems.push({
            id: "act-add-to-collection",
            label: "Add to Collection",
            iconName: "collections_bookmark",
            disabled: selectionScope.size === 0,
            action: () => {
                openAddToCollectionModal(
                    items.map((img) => {
                        return img.uid;
                    }),
                    onAddToCollection
                );
            }
        });
    }

    actionMenuItems.push(
        {
            id: "act-toggle-favourite",
            label: allFavourited ? "Unfavourite" : "Favourite",
            iconName: allFavourited ? { iconName: "star", fill: true } : { iconName: "star", fill: false },
            disabled: selectionScope.size === 0,
            action: () => {
                return toggleFavouriteImages(selectionScope, onUpdate);
            }
        },
        {
            id: "act-export",
            label: "Export",
            iconName: "ios_share",
            disabled: selectionScope.size === 0,
            action: () => {
                exportSelectedImages(selectionScope);
            }
        },
        {
            id: "divider-1",
            separator: true
        },
        {
            id: "act-copy-path",
            label: "Copy URL",
            iconName: "content_copy",
            disabled: items.length !== 1,
            action: () => {
                if (items[0]) {
                    copySelectedImageUrl(items[0]);
                }
            }
        },
        {
            id: "act-download",
            label: items.length > 1 ? "Download as ZIP" : "Download Original",
            iconName: "download",
            disabled: selectionScope.size === 0,
            action: () => {
                return downloadSelectedImages(selectionScope);
            }
        },
        {
            id: "divider-2",
            separator: true
        }
    );

    if (collection) {
        actionMenuItems.push({
            id: "act-remove-from-collection",
            label: "Remove from Collection",
            iconName: "layers_clear",
            disabled: selectionScope.size === 0,
            action: () => {
                return removeImagesFromCollection(collection, selectionScope, onDelete);
            }
        });

        actionMenuItems.push({
            id: "act-set-as-thumbnail",
            label: "Set as Collection Thumbnail",
            iconName: "image",
            disabled: selectionScope.size !== 1,
            action: () => {
                const asset = selectionScope.selectedItems[0];
                if (asset) {
                    setCollectionThumbnail(collection, asset);
                }
            }
        });

        actionMenuItems.push({
            id: "divider-3",
            separator: true
        });
    }

    if (keyword) {
        actionMenuItems.push({
            id: "act-remove-from-keyword",
            label: "Remove from Keyword",
            iconName: "label_off",
            disabled: selectionScope.size === 0,
            action: () => {
                return removeImagesFromKeyword(keyword, selectionScope, onRemoveFromKeyword ?? onDelete);
            }
        });

        actionMenuItems.push({
            id: "divider-keyword",
            separator: true
        });
    }

    actionMenuItems.push({
        id: "act-delete",
        label: "Delete",
        iconName: "delete",
        disabled: selectionScope.size === 0,
        action: () => {
            return deleteSelectedImages(selectionScope, onDelete);
        }
    });

    return actionMenuItems;
}
