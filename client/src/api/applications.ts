import type {
    Application,
    ApplicationPage,
    ApplicationQuery,
    NewApplication,
} from "../types";

import { API_BASE, request } from "./client";

const API_URL = `${API_BASE}/applications`;

export function getApplications(
    query: ApplicationQuery = {},
    signal?: AbortSignal,
): Promise<ApplicationPage> {
    const params = new URLSearchParams();

    if (query.search) {
        params.set("search", query.search);
    }

    if (query.status && query.status !== "all") {
        params.set("status", query.status);
    }

    if (query.sort) {
        params.set("sort", query.sort);
    }

    if (query.page) {
        params.set("page", String(query.page));
    }

    if (query.pageSize) {
        params.set("pageSize", String(query.pageSize));
    }

    const suffix = params.toString();

    return request<ApplicationPage>(
        suffix ? `${API_URL}?${suffix}` : API_URL,
        { signal },
    );
}

export function createApplication(
    application: NewApplication,
): Promise<Application> {
    return request<Application>(API_URL, {
        method: "POST",
        body: JSON.stringify(application),
    });
}

export function updateApplication(
    id: string,
    patch: Partial<NewApplication>,
): Promise<Application> {
    return request<Application>(`${API_URL}/${encodeURIComponent(id)}`, {
        method: "PATCH",
        body: JSON.stringify(patch),
    });
}

export function deleteApplication(id: string): Promise<void> {
    return request<void>(`${API_URL}/${encodeURIComponent(id)}`, {
        method: "DELETE",
    });
}