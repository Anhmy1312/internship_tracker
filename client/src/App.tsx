import { ApplicationForm } from "./components/ApplicationForm";
import { ApplicationList } from "./components/ApplicationList";
import { Filters } from "./components/Filters";
import { Pagination } from "./components/Pagination";
import { useEffect, useState } from "react";
import {
    createApplication,
    deleteApplication,
    getApplications,
    updateApplication,
} from "./api/applications";
import type {
    Application,
    ApplicationStatus,
    NewApplication,
    SortOption,
    StatusFilter,
} from "./types";

import { LoginPage } from "./components/LoginPage";
import { getMe } from "./api/auth";
import { ApiError } from "./api/client";
import { clearToken, getToken } from "./auth/token";
import type { User } from "./types";

import { useDebouncedValue } from "./hooks/useDebouncedValue";
import { PrepAssistant } from "./components/PrepAssistant";
import { LandingPage } from "./components/LandingPage";

const PAGE_SIZE = 5;

function App() {
    const [user, setUser] = useState<User | null>(null);
    const [route, setRoute] = useState<string>(() => window.location.hash);
    const [checkingAuth, setCheckingAuth] = useState<boolean>(() => Boolean(getToken()));
    const [applications, setApplications] = useState<Application[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
    const [sortBy, setSortBy] = useState<SortOption>("deadline");
    const [page, setPage] = useState(1);
    const [search, setSearch] = useState("");
    const [total, setTotal] = useState(0);
    const [totalPages, setTotalPages] = useState(1);
    const [refreshKey, setRefreshKey] = useState(0);
    const debouncedSearch = useDebouncedValue(search, 300);

    useEffect(() => {
        function handleHashChange() {
            setRoute(window.location.hash);
        }

        window.addEventListener("hashchange", handleHashChange);
        return () => window.removeEventListener("hashchange", handleHashChange);
    }, []);

    useEffect(() => {
        if (!getToken()) {
            return;
        }

        getMe()
            .then(setUser)
            .catch(() => clearToken())
            .finally(() => setCheckingAuth(false));
    }, []);

    useEffect(() => {
        if (!user) return;

        const controller = new AbortController();

        async function load() {
            setLoading(true);
            try {
                const data = await getApplications(
                    {
                        search: debouncedSearch.trim(),
                        status: statusFilter,
                        sort: sortBy,
                        page,
                        pageSize: PAGE_SIZE,
                    },
                    controller.signal,
                );

                setApplications(data.items);
                setTotal(data.total);
                setTotalPages(data.totalPages);
                setError(null);

                if (data.page !== page) {
                    setPage(data.page);
                }
            } catch (err) {
                if (err instanceof DOMException && err.name === "AbortError") {
                    return;
                }

                if (err instanceof ApiError && err.status === 401) {
                    clearToken();
                    setUser(null);
                    setApplications([]);
                    setTotal(0);
                    return;
                }

                setError("Could not load applications.");
            } finally {
                if (!controller.signal.aborted) {
                    setLoading(false);
                }
            }
        }

        load();

        return () => controller.abort();
    }, [user, debouncedSearch, statusFilter, sortBy, page, refreshKey]);

    function navigate(hash: string) {
        if (window.location.hash === hash) {
            setRoute(hash);
        } else {
            window.location.hash = hash;
        }
    }

    function handleAuthenticated(nextUser: User) {
        setUser(nextUser);
        navigate("#/");
    }

    function handleLogout() {
        clearToken();
        setUser(null);
        setApplications([]);
        setTotal(0);
        setTotalPages(1);
        navigate("#/");
    }

    function handleStatusFilter(next: StatusFilter) {
        setStatusFilter(next);
        setPage(1);
    }

    function handleSortChange(next: SortOption) {
        setSortBy(next);
        setPage(1);
    }

    function handleSearchChange(next: string) {
        setSearch(next);
        setPage(1);
    }

    function handleClearFilter() {
        setSearch("");
        setStatusFilter("all");
        setSortBy("deadline");
        setPage(1);
    }

    const hasActiveFilters =
        debouncedSearch.trim() !== "" || statusFilter !== "all";

    if (checkingAuth) {
        return <p className="loading">Checking session...</p>;
    }

    if (!user) {
        if (route === "#/login") {
            return <LoginPage onAuthenticated={handleAuthenticated} />;
        }

        return <LandingPage onSignIn={() => navigate("#/login")} />;
    }

    async function handleCreate(application: NewApplication): Promise<boolean> {
        setError(null);

        try {
            await createApplication(application);
            setPage(1);
            setRefreshKey((key) => key + 1);
            return true;
        } catch (err) {
            if (err instanceof ApiError && err.status === 401) {
                handleLogout();
                return false;
            }
            setError("Could not create application.");
            return false;
        }
    }
    async function handleStatusChange(id: string, status: ApplicationStatus): Promise<boolean> {
        setError(null);

        try {
            const updated = await updateApplication(id, { status });
            setApplications((previous) =>
                previous.map((application) =>
                    application.id === id ? updated : application,
                ),
            );
            setRefreshKey((key) => key + 1);
            return true;
        } catch (err) {
            if (err instanceof ApiError && err.status === 401) {
                handleLogout();
                return false;
            }
            setError("Could not update status.");
            return false;
        }
    }


    async function handleDelete(application: Application): Promise<boolean> {
        setError(null);

        try {
            await deleteApplication(application.id);
            setApplications((previous) =>
                previous.filter((item) => item.id !== application.id),
            );
            setRefreshKey((key) => key + 1);
            return true;
        } catch (err) {
            if (err instanceof ApiError && err.status === 401) {
                handleLogout();
                return false;
            }
            setError("Could not delete application.");
            return false;
        }
    }

    return (
        <>
            <header className="header">
                <h1>Internship Tracker</h1>
                <p>Keep every application, deadline, and next step in one place.</p>
                <div className="user-bar">
                    <span>Signed in as <strong>{user.name}</strong></span>
                    <button type="button" onClick={handleLogout}>Sign out</button>
                </div>
            </header>

            <main className="container">
                <PrepAssistant />
                <ApplicationForm onCreate={handleCreate} />

                <section className="card">
                    <Filters
                        status={statusFilter}
                        sortBy={sortBy}
                        search={search}
                        onStatusChange={handleStatusFilter}
                        onSortChange={handleSortChange}
                        onSearchChange={handleSearchChange}
                        onClear={handleClearFilter}
                    />

                    {error && <p className="error" role="alert">{error}</p>}
                    {loading && (
                        <p className="loading" role="status">
                            Loading applications...
                        </p>
                    )}

                    {!loading && !error && total === 0 && (
                        <div className="empty">
                            <p>
                                {hasActiveFilters
                                    ? "No applications match your search or filters."
                                    : "No applications yet. Add your first one."}
                            </p>

                            {hasActiveFilters && (
                                <button
                                    type="button"
                                    className="clear-all"
                                    onClick={handleClearFilter}
                                >
                                    Clear search and filters
                                </button>
                            )}
                        </div>
                    )}

                    {!loading && (
                        <ApplicationList
                            applications={applications}
                            onStatusChange={handleStatusChange}
                            onDelete={handleDelete}
                        />
                    )}

                    {!loading && !error && total > 0 && (
                        <Pagination
                            page={page}
                            totalPages={totalPages}
                            totalItems={total}
                            pageSize={PAGE_SIZE}
                            onPageChange={setPage}
                        />
                    )}
                </section>
            </main>
        </>
    );
}

export default App;