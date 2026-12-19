import { API_BASE, request } from "./client";
import type { ExtractedApplication } from "../types";

export function extractFromJd(text: string): Promise<ExtractedApplication> {
    return request<ExtractedApplication>(`${API_BASE}/ai/extract`, {
        method: "POST",
        body: JSON.stringify({ text }),
    });
}