/**
 * CurrentUserService - Manages current user state and refresh behavior.
 *
 * This service owns the reactive current-user state, refresh logic.
 * It replaces/works alongside the existing user state in states/index.svelte.ts.
 */
import { goto } from "$app/navigation";
import { Role, type User } from "@viz/api";
import { getCurrentUser, logout } from "@viz/api";
import { cookieMethods } from "#lib/utils/cookie.ts";
import { sendVizAPIRequest } from "#lib/utils/http.ts";

/**
 * CurrentUserService manages the current user's profile and account state.
 */
export class CurrentUserService {
    data = $state<User>();
    role = $state<Role>();
    readonly isAdmin = $derived(this.role === Role.Admin || this.role === Role.Superadmin);

    async fetchCurrentUser() {
        const result = await sendVizAPIRequest(getCurrentUser());

        this.data = result;
        this.role = this.data.role;
    }

    clearUser() {
        this.data = undefined;
        this.role = undefined;
    }

    logoutUser() {
        this.clearUser();
        logout();

        cookieMethods.delete("vizstate");
        goto("/auth/login");
    }
}
