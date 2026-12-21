import { API_BASE, request } from "./client";
import type { AssistantResponse, ExtractedApplication } from "../types";

export function extractFromJd(text: string): Promise<ExtractedApplication> {
    return request<ExtractedApplication>(`${API_BASE}/ai/extract`, {
        method: "POST",
        body: JSON.stringify({ text }),
    });
}

export function askAssistant(message: string): Promise<AssistantResponse> {
    return request<AssistantResponse>(`${API_BASE}/ai/assistant`, {
        method: "POST",
        body: JSON.stringify({ message }),
    });
}