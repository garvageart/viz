import { render } from "@testing-library/svelte";
import { tick } from "svelte";
import { beforeEach, describe, expect, it, vi } from "vitest";
import DragAndDropUpload from "#lib/components/ui/DragAndDropUpload.svelte";
import { dragCoordinator } from "#lib/drag-drop/coordinator.svelte.js";
import { uploadManager } from "#lib/upload/manager.svelte.js";

function createFileDragEvent(type: string, files: File[], init: DragEventInit = {}): DragEvent {
    const dataTransfer = init.dataTransfer ?? new DataTransfer();
    for (const file of files) {
        dataTransfer.items.add(file);
    }
    if (!init.dataTransfer) {
        Object.defineProperty(dataTransfer, "types", { value: ["Files"], configurable: true });
    }

    const event = new DragEvent(type, { bubbles: true, cancelable: true, ...init });
    Object.assign(event, { dataTransfer, ...init });
    return event;
}

describe("DragAndDropUpload", () => {
    beforeEach(() => {
        dragCoordinator.endDrag();
        vi.restoreAllMocks();
    });

    it("uploads files directly to the library when dropped on the overlay empty space", async () => {
        const uploaded = [{ uid: "img-1", status: "uploaded" as never }];
        const uploadSpy = vi.spyOn(uploadManager, "addFilesAndUpload").mockResolvedValue(uploaded);
        const onUploadSuccess = vi.fn();

        const { container } = render(DragAndDropUpload, {
            props: {
                showCollectionCreateBox: true,
                onUploadSuccess
            }
        });

        const file = new File(["image-bytes"], "photo.jpg", { type: "image/jpeg" });

        window.dispatchEvent(createFileDragEvent("dragenter", [file]));
        await tick();

        const layer = container.querySelector(".drag-upload-layer") as HTMLElement;
        const overlay = container.querySelector(".drop-overlay") as HTMLElement;
        expect(layer.classList.contains("visible")).toBe(true);

        const dragOverEvent = createFileDragEvent("dragover", [file]);
        overlay.dispatchEvent(dragOverEvent);
        expect(dragOverEvent.defaultPrevented).toBe(true);
        expect(dragOverEvent.dataTransfer?.dropEffect).toBe("copy");

        const dropEvent = createFileDragEvent("drop", [file]);
        overlay.dispatchEvent(dropEvent);
        await vi.waitFor(() => {
            expect(uploadSpy).toHaveBeenCalledTimes(1);
        });

        expect(uploadSpy).toHaveBeenCalledWith([file]);
        expect(onUploadSuccess).toHaveBeenCalledWith(uploaded);
        expect(layer.classList.contains("visible")).toBe(false);
    });

    it("keeps the overlay active after moving out of a collection box with null relatedTarget inside the viewport", async () => {
        const uploaded = [{ uid: "img-2", status: "uploaded" as never }];
        const uploadSpy = vi.spyOn(uploadManager, "addFilesAndUpload").mockResolvedValue(uploaded);
        const onUploadSuccess = vi.fn();

        const { container } = render(DragAndDropUpload, {
            props: {
                showCollectionCreateBox: true,
                onUploadSuccess
            }
        });

        const file = new File(["image-bytes"], "sunset.jpg", { type: "image/jpeg" });

        window.dispatchEvent(createFileDragEvent("dragenter", [file]));
        await tick();

        const layer = container.querySelector(".drag-upload-layer") as HTMLElement;
        const overlay = container.querySelector(".drop-overlay") as HTMLElement;
        const collectionBox = container.querySelector(".add-to-collection-box") as HTMLElement;

        collectionBox.dispatchEvent(createFileDragEvent("dragenter", [file]));
        collectionBox.dispatchEvent(
            createFileDragEvent("dragleave", [file], {
                relatedTarget: null,
                clientX: 100,
                clientY: 100
            })
        );
        await tick();

        expect(layer.classList.contains("visible")).toBe(true);

        overlay.dispatchEvent(createFileDragEvent("drop", [file]));
        await vi.waitFor(() => {
            expect(uploadSpy).toHaveBeenCalledTimes(1);
        });

        expect(onUploadSuccess).toHaveBeenCalledWith(uploaded);
    });

    it("hides the overlay when dragging leaves the viewport", async () => {
        const { container } = render(DragAndDropUpload, {
            props: {
                showCollectionCreateBox: true
            }
        });

        const file = new File(["image-bytes"], "photo.jpg", { type: "image/jpeg" });

        window.dispatchEvent(createFileDragEvent("dragenter", [file]));
        await tick();

        const layer = container.querySelector(".drag-upload-layer") as HTMLElement;
        expect(layer.classList.contains("visible")).toBe(true);

        layer.dispatchEvent(
            createFileDragEvent("dragleave", [file], {
                relatedTarget: null,
                clientX: 0,
                clientY: 0
            })
        );
        await tick();

        expect(layer.classList.contains("visible")).toBe(false);
    });
});
