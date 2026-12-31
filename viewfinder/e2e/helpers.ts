import { type APIRequestContext, type Locator, type Page } from "@playwright/test";
import {
    type CollectionListResponse,
    type Keyword,
    type KeywordListResponse,
    type User,
    defaults,
    deleteImagesBulk
} from "@viz/api";
import fs from "fs";
import path from "path";

/**
 * Configures the generated API client's base URL to match the Playwright test server.
 * Called once from auth.setup.ts before all tests run.
 */
export function configureApiClient() {
    defaults.baseUrl = `${getPlaywrightBaseURL()}/api`;
}

/**
 * Reads the cached user admin status from e2e/.auth/user_info.json saved during auth setup.
 */
export function isUserAdmin(): boolean {
    const userInfoPath = path.join(process.cwd(), "e2e/.auth/user_info.json");
    if (fs.existsSync(userInfoPath)) {
        try {
            const info = JSON.parse(fs.readFileSync(userInfoPath, "utf-8"));
            return !!info.isAdmin;
        } catch {
            return false;
        }
    }
    return false;
}

/**
 * Intercepts POST /api/images responses on a page and records uploaded image UIDs for teardown cleanup.
 */
export function trackUploadedImages(page: Page) {
    page.on("response", async (response) => {
        const isImagePost = response.url().includes("/api/images") && response.request().method() === "POST";
        if (!isImagePost) {
            return;
        }

        try {
            const json = (await response.json()) as { uid?: string };
            if (json?.uid) {
                recordTestImageUid(json.uid);
            }
        } catch {
            // Ignore non-JSON
        }
    });
}

/**
 * Intercepts POST /api/collections responses on a page and pushes created collection UIDs into target array.
 */
export function trackCreatedCollections(page: Page, targetArray: string[]) {
    page.on("response", async (response) => {
        const isCollectionPost = response.url().includes("/api/collections") && response.request().method() === "POST";
        if (!isCollectionPost) {
            return;
        }

        try {
            const json = (await response.json()) as { uid?: string };
            if (json?.uid && !targetArray.includes(json.uid)) {
                targetArray.push(json.uid);
            }
        } catch {
            // Ignore non-JSON
        }
    });
}

/**
 * Intercepts keyword creation responses on a page and pushes created keyword UIDs into target array.
 */
export function trackCreatedKeywords(page: Page, targetArray: string[]) {
    page.on("response", async (response) => {
        const url = response.url();
        const method = response.request().method();

        if (url.includes("/api/keyword") && method === "POST") {
            try {
                const json = (await response.json()) as { uid?: string };
                if (json?.uid && !targetArray.includes(json.uid)) {
                    targetArray.push(json.uid);
                }
            } catch {
                // Ignore non-JSON
            }
            return;
        }

        if (url.includes("/api/images") && (method === "PUT" || method === "POST")) {
            try {
                const json = (await response.json()) as { keywords?: Keyword[] };
                const keywords = json?.keywords ?? [];

                for (const kw of keywords) {
                    if (kw.uid && kw.name?.startsWith("E2E-") && !targetArray.includes(kw.uid)) {
                        targetArray.push(kw.uid);
                    }
                }
            } catch {
                // Ignore non-JSON
            }
        }
    });
}

function recordTestImageUid(uid: string) {
    const authDir = path.join(process.cwd(), "e2e/.auth");
    if (!fs.existsSync(authDir)) {
        fs.mkdirSync(authDir, { recursive: true });
    }
    const filePath = path.join(authDir, "test_images.json");
    let uids: string[] = [];
    if (fs.existsSync(filePath)) {
        try {
            uids = JSON.parse(fs.readFileSync(filePath, "utf-8"));
        } catch {
            uids = [];
        }
    }
    if (!uids.includes(uid)) {
        uids.push(uid);
        fs.writeFileSync(filePath, JSON.stringify(uids));
    }
}

/**
 * Returns the list of test-uploaded image UIDs saved during setup.
 */
export function getTestUploadedImageUids(): string[] {
    const filePath = path.join(process.cwd(), "e2e/.auth/test_images.json");
    if (fs.existsSync(filePath)) {
        try {
            return JSON.parse(fs.readFileSync(filePath, "utf-8"));
        } catch {
            return [];
        }
    }
    return [];
}

/**
 * Returns the base URL used by the Playwright test server.
 */
export function getPlaywrightBaseURL(): string {
    return process.env.PLAYWRIGHT_TEST_BASE_URL || `http://localhost:${process.env.PLAYWRIGHT_PREVIEW ? 7778 : 7777}`;
}

/**
 * Returns the saved admin auth state path used by the e2e setup project.
 */
export function getAdminAuthPath(): string {
    return path.join(process.cwd(), "e2e/.auth/user.json");
}

/**
 * Permanently deletes a user. The admin delete endpoint soft deletes by default.
 */
export async function forceDeleteUser(request: APIRequestContext, uid: string): Promise<void> {
    const response = await request.delete(`/api/admin/users/${uid}`, {
        data: { force: true }
    });

    if (!response.ok() && response.status() !== 404) {
        throw new Error(`Failed to force delete user ${uid}: ${response.status()} ${response.statusText()}`);
    }
}

/**
 * Force deletes superadmins created by the setup-token security test, including
 * leftovers from runs where cleanup could not authenticate as the e2e admin.
 */
export async function cleanupSecurityTestUsers(request: APIRequestContext): Promise<void> {
    const response = await request.get("/api/admin/users");
    if (!response.ok()) {
        throw new Error(`Failed to list users for cleanup: ${response.status()} ${response.statusText()}`);
    }

    const users = (await response.json()) as User[];
    const meResponse = await request.get("/api/users/me");
    const me = meResponse.ok() ? ((await meResponse.json()) as User) : null;

    for (const user of users) {
        const isSecurityTestUser = user.name === "SecurityTest" || user.email.startsWith("security_test_");
        if (!isSecurityTestUser || user.uid === me?.uid) {
            continue;
        }

        console.log(`Cleaning up leftover E2E security test user: ${user.email} (${user.uid})`);
        await forceDeleteUser(request, user.uid);
    }
}

/**
 * Cleans up any test-created collections from the database.
 * Destroys all collections starting with the "E2E-" prefix.
 */
export async function cleanupTestCollections(request: APIRequestContext) {
    const response = await request.get("/api/collections?limit=100");
    if (!response.ok()) {
        throw new Error(`Failed to list collections for cleanup: ${response.status()} ${response.statusText()}`);
    }

    const body = (await response.json()) as CollectionListResponse;
    const collections = body.items || [];

    for (const collection of collections) {
        if (!collection.name.startsWith("E2E-")) {
            continue;
        }

        console.log(`Cleaning up leftover E2E collection: ${collection.name} (${collection.uid})`);
        const deleteRes = await request.delete(`/api/collections/${collection.uid}`);

        if (!deleteRes.ok() && deleteRes.status() !== 404) {
            throw new Error(
                `Failed to delete collection ${collection.name} (${collection.uid}): ${deleteRes.status()} ${deleteRes.statusText()}`
            );
        }
    }
}

/**
 * Cleans up specific test-created collections by their UIDs.
 */
export async function cleanupSpecificCollections(request: APIRequestContext, uids: string[]) {
    if (!uids || uids.length === 0) {
        return;
    }

    for (const uid of uids) {
        const res = await request.delete(`/api/collections/${uid}`);
        if (!res.ok() && res.status() !== 404) {
            throw new Error(`Failed to delete collection ${uid}: ${res.status()} ${res.statusText()}`);
        }
    }
}

/**
 * Cleans up specific test-created keywords by their UIDs.
 */
export async function cleanupSpecificKeywords(request: APIRequestContext, uids: string[]) {
    if (!uids || uids.length === 0) {
        return;
    }

    // Delete in reverse order so child keywords are deleted before their parents
    for (let i = uids.length - 1; i >= 0; i--) {
        const uid = uids[i];
        const res = await request.delete(`/api/keyword/${uid}`);

        if (!res.ok() && res.status() !== 404) {
            throw new Error(`Failed to delete keyword ${uid}: ${res.status()} ${res.statusText()}`);
        }
    }
}

/**
 * Cleans up any test-created keywords from the database.
 * Destroys all keywords starting with the "E2E-" prefix.
 */
export async function cleanupTestKeywords(request: APIRequestContext) {
    const response = await request.get("/api/keyword");
    if (!response.ok()) {
        throw new Error(`Failed to list keywords for cleanup: ${response.status()} ${response.statusText()}`);
    }

    const body = (await response.json()) as KeywordListResponse;
    const keywords = body.keywords || [];
    const e2eKeywords = keywords.filter((k) => k.name && k.name.startsWith("E2E-"));

    // Delete child keywords first (those with a parent), then parent/root keywords
    const children = e2eKeywords.filter((k) => !!k.parent);
    const roots = e2eKeywords.filter((k) => !k.parent);

    for (const kw of [...children, ...roots]) {
        if (!kw.uid) {
            continue;
        }

        console.log(`Cleaning up leftover E2E keyword: ${kw.name} (${kw.uid})`);
        const deleteRes = await request.delete(`/api/keyword/${kw.uid}`);

        if (!deleteRes.ok() && deleteRes.status() !== 404) {
            throw new Error(
                `Failed to delete keyword ${kw.name} (${kw.uid}): ${deleteRes.status()} ${deleteRes.statusText()}`
            );
        }
    }
}

/**
 * Reusable helper to simulate file drag-and-drop upload inside the browser page context.
 */
export async function performDragAndDrop(page: Page, fileBuffer: Buffer, fileName: string) {
    trackUploadedImages(page);

    await page.evaluate(
        ([base64Str, name]) => {
            const binStr = atob(base64Str);
            const arr = new Uint8Array(binStr.length);
            for (let i = 0; i < binStr.length; i++) {
                arr[i] = binStr.charCodeAt(i);
            }

            const file = new File([arr], name, { type: "image/jpeg" });
            const dt = new DataTransfer();
            dt.items.add(file);

            // Override webkitGetAsEntry on the DataTransferItem instance directly to avoid native browser engine sandbox validation errors
            const item = dt.items[0];
            if (item) {
                Object.defineProperty(item, "webkitGetAsEntry", {
                    value: () => null,
                    writable: true,
                    configurable: true
                });
                Object.defineProperty(item, "kind", {
                    value: "file",
                    writable: true,
                    configurable: true
                });
            }

            // Target Svelte-managed DOM node to ensure event delegation captures bubble path
            const target =
                document.querySelector(".drag-upload-layer") ||
                document.querySelector(".route-scroll, .tab-group-content") ||
                document.body;

            // Create and dispatch events synchronously on target with dataTransfer
            target.dispatchEvent(new DragEvent("dragenter", { bubbles: true, cancelable: true, dataTransfer: dt }));
            target.dispatchEvent(new DragEvent("dragover", { bubbles: true, cancelable: true, dataTransfer: dt }));
            target.dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: dt }));
        },
        [fileBuffer.toString("base64"), fileName]
    );
}

/**
 * Dispatches a synthetic DragEvent (dragenter, dragover, dragleave, drop)
 * to a target locator with a populated DataTransfer.
 */
export async function dispatchDrag(
    locator: Locator,
    type: "dragenter" | "dragover" | "dragleave" | "drop",
    mimeType: string,
    payload: unknown
) {
    await locator.evaluate(
        (target, { type, mimeType, payload }) => {
            const dt = new DataTransfer();
            dt.setData(mimeType, typeof payload === "string" ? payload : JSON.stringify(payload));

            const event = new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: dt });
            target.dispatchEvent(event);
        },
        { type, mimeType, payload }
    );
}

/**
 * Cleans up specific E2E photos by their exact UIDs.
 */
export async function cleanupTestPhotos(request: APIRequestContext, uids: string[]) {
    if (!uids || uids.length === 0) {
        return;
    }

    configureApiClient();

    // Extract session cookies from Playwright to authenticate native fetch calls
    const state = await request.storageState();
    const cookieHeader = state.cookies.map((c) => `${c.name}=${c.value}`).join("; ");

    const authOpts = {
        headers: { Cookie: cookieHeader }
    };

    console.log(`Cleaning up leftover E2E photos via SDK: ${uids.join(", ")}`);
    const deleteRes = await deleteImagesBulk({ uids, force: true }, authOpts);

    if (deleteRes.status < 200 || deleteRes.status >= 300) {
        throw new Error(`Failed to delete photos: status ${deleteRes.status}`);
    }
}
