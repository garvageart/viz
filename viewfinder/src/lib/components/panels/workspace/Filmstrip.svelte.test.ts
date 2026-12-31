import { fireEvent, render, screen } from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Filmstrip from "#lib/components/panels/workspace/Filmstrip.svelte";
import MetadataPanel from "#lib/components/ui/panels/MetadataPanel.svelte";
import { createTestImageObject } from "#lib/data/test.js";
import { SelectionScopeNames, selectionManager } from "#lib/states/selection.svelte.js";

vi.mock("$app/state", () => ({
    page: { data: undefined, url: { pathname: "/" } }
}));

vi.mock("#lib/components/ui/ImageLightbox.svelte", () => ({
    default: () => ({})
}));

interface ObserverRecord {
    callback: ResizeObserverCallback;
    targets: Element[];
}

describe("Filmstrip", () => {
    describe("selection", () => {
        it("metadata updates when a filmstrip item is clicked", async () => {
            const scopeId = `${SelectionScopeNames.COLLECTION_PREFIX}colA`;
            selectionManager.setActive(scopeId);
            const scope = selectionManager.registerScope(scopeId);
            const a = createTestImageObject({ uid: "a", name: "Strip A" });
            const b = createTestImageObject({ uid: "b", name: "Strip B" });
            scope.setSource([a, b]);
            scope.select(scope.source[0]);

            render(MetadataPanel, {});
            render(Filmstrip, {});

            const metadata = document.querySelector(".metadata-editor");
            expect(metadata?.textContent).toContain("Strip A");

            await fireEvent.click(screen.getByLabelText("Select image Strip B"));

            expect(metadata?.textContent).toContain("Strip B");
            expect(metadata?.textContent).not.toContain("Strip A");
        });

        it("re-resolves the active scope when the active scope is removed (no stale cache)", async () => {
            const scopeId = `${SelectionScopeNames.COLLECTION_PREFIX}stale`;
            selectionManager.setActive(scopeId);
            const scope = selectionManager.registerScope(scopeId);
            const a = createTestImageObject({ uid: "a", name: "Stale A" });
            scope.setSource([a]);
            scope.select(scope.source[0]);

            render(MetadataPanel, {});

            expect(document.querySelector(".metadata-editor")?.textContent).toContain("Stale A");

            // Simulate the collections list page dropping the scope while it is
            // still the active one. The panel must fall back to the global scope
            // rather than keep rendering a removed scope's item.
            selectionManager.removeScope(scopeId);
            await tick();

            expect(document.querySelector(".metadata-editor")?.textContent).not.toContain("Stale A");
        });

        it("renders all multi-selected items with selected class and marks lead item as active", async () => {
            const scopeId = `${SelectionScopeNames.COLLECTION_PREFIX}colMulti`;
            selectionManager.setActive(scopeId);
            const scope = selectionManager.registerScope(scopeId);
            const img1 = createTestImageObject({ uid: "1", name: "Image 1" });
            const img2 = createTestImageObject({ uid: "2", name: "Image 2" });
            const img3 = createTestImageObject({ uid: "3", name: "Image 3" });
            scope.setSource([img1, img2, img3]);

            // Select all 3 items: select item1 first (sets anchor), then range to item3 (lead item)
            const [item1, _, item3] = scope.source;
            scope.select(item1);
            scope.selectRange(item3);

            const { container } = render(Filmstrip, {});

            const items = container.querySelectorAll<HTMLButtonElement>(".filmstrip-item");
            expect(items.length).toBe(3);

            for (const item of items) {
                expect(item.classList.contains("selected")).toBe(true);
                expect(item.getAttribute("aria-pressed")).toBe("true");
            }

            expect(items[0].classList.contains("active")).toBe(false);
            expect(items[1].classList.contains("active")).toBe(false);
            expect(items[2].classList.contains("active")).toBe(true);
        });

        it("updates selectionManager.focusedItem when a filmstrip item is clicked", async () => {
            const scopeId = `${SelectionScopeNames.COLLECTION_PREFIX}colSync`;
            selectionManager.setActive(scopeId);
            const scope = selectionManager.registerScope(scopeId);
            const imgA = createTestImageObject({ uid: "a", name: "Image A" });
            const imgB = createTestImageObject({ uid: "b", name: "Image B" });
            scope.setSource([imgA, imgB]);
            scope.select(imgA);

            expect(selectionManager.focusedItem?.uid).toBe("a");

            render(Filmstrip, {});
            await fireEvent.click(screen.getByLabelText("Select image Image B"));

            expect(selectionManager.focusedItem?.uid).toBe("b");
        });
    });

    describe("active item reveal", () => {
        const originalScrollIntoView = Element.prototype.scrollIntoView;
        let observers: ObserverRecord[] = [];

        beforeEach(() => {
            observers = [];
            vi.stubGlobal(
                "ResizeObserver",
                class {
                    private record: ObserverRecord;

                    constructor(callback: ResizeObserverCallback) {
                        this.record = { callback, targets: [] };
                        observers.push(this.record);
                    }

                    observe(target: Element) {
                        this.record.targets.push(target);
                    }

                    unobserve() {}

                    disconnect() {}
                }
            );
            Element.prototype.scrollIntoView = vi.fn();
        });

        afterEach(() => {
            vi.unstubAllGlobals();
            Element.prototype.scrollIntoView = originalScrollIntoView;
        });

        it("waits for a measured container before revealing the active item", async () => {
            const scopeId = `${SelectionScopeNames.COLLECTION_PREFIX}reveal`;
            selectionManager.setActive(scopeId);
            const scope = selectionManager.registerScope(scopeId);
            const images = [
                createTestImageObject({ uid: "a", name: "A" }),
                createTestImageObject({ uid: "b", name: "B" }),
                createTestImageObject({ uid: "c", name: "C" })
            ];
            scope.setSource(images);
            scope.select(images[2]);

            const { container } = render(Filmstrip, {});
            await tick();

            const items = container.querySelectorAll<HTMLButtonElement>(".filmstrip-item");
            expect(items.length).toBe(3);
            expect(Element.prototype.scrollIntoView).not.toHaveBeenCalled();

            const observer = observers.find((record) => {
                return record.targets.some((target) => target.classList.contains("filmstrip-container"));
            });
            expect(observer).toBeDefined();

            observer!.callback(
                [{ contentRect: { width: 800, height: 120 } } as ResizeObserverEntry],
                {} as ResizeObserver
            );
            await tick();

            expect(Element.prototype.scrollIntoView).toHaveBeenCalledTimes(1);
            expect(Element.prototype.scrollIntoView).toHaveBeenCalledWith({
                behavior: "instant",
                inline: "center",
                block: "nearest"
            });
        });
    });
});
