export const STATUSES = [
    "wishlist",
    "applied",
    "interview",
    "offer",
    "rejected",
] as const;

export type ApplicationStatus = (typeof STATUSES)[number];

export interface Application {
    id: string;
    company: string;
    role: string;
    jdUrl: string;
    location: string;
    remote: boolean;
    deadline: string;
    status: ApplicationStatus;
    notes: string;
}

export interface User {
    id: string;
    email: string;
    name: string;
}

export interface AuthResponse {
    token: string;
    user: User;
}

export interface ApplicationQuery {
    search?: string;
    status?: StatusFilter;
    sort?: SortOption;
    page?: number;
    pageSize?: number;
}

export interface ApplicationPage {
    items: Application[];
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
}

export interface ExtractedApplication {
    company: string;
    role: string;
    location: string;
    deadline: string;
    skills: string[];
}

export interface AssistantToolUse {
    name: string;
    error: boolean;
}

export interface AssistantResponse {
    answer: string;
    tools: AssistantToolUse[];
}
export type NewApplication = Omit<Application, "id">;

export type StatusFilter = ApplicationStatus | "all";
export type SortOption = "deadline" | "company";