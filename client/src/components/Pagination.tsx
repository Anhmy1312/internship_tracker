interface PaginationProps {
    page: number;
    totalPages: number;
    totalItems: number;
    pageSize: number;
    onPageChange: (page: number) => void;
}

type PageItem = number | "ellipsis";

function getPageItems(currentPage: number, totalPages: number): PageItem[] {
    if (totalPages <= 7) {
        return Array.from({ length: totalPages }, (_, index) => index + 1);
    }

    const pages = new Set<number>([1, totalPages, currentPage]);

    if (currentPage <= 3) {
        pages.add(2);
        pages.add(3);
        pages.add(4);
    } else if (currentPage >= totalPages - 2) {
        pages.add(totalPages - 1);
        pages.add(totalPages - 2);
        pages.add(totalPages - 3);
    } else {
        pages.add(currentPage - 1);
        pages.add(currentPage + 1);
    }

    const sortedPages = [...pages]
        .filter((item) => item >= 1 && item <= totalPages)
        .sort((a, b) => a - b);

    const items: PageItem[] = [];

    sortedPages.forEach((item, index) => {
        const previous = sortedPages[index - 1];

        if (previous !== undefined && item - previous > 1) {
            items.push("ellipsis");
        }

        items.push(item);
    });

    return items;
}

export function Pagination({
    page,
    totalPages,
    totalItems,
    pageSize,
    onPageChange,
}: PaginationProps) {
    const firstItem = totalItems === 0 ? 0 : (page - 1) * pageSize + 1;
    const lastItem = Math.min(page * pageSize, totalItems);
    const pageItems = getPageItems(page, totalPages);

    function goTo(nextPage: number) {
        if (nextPage < 1 || nextPage > totalPages || nextPage === page) {
            return;
        }

        onPageChange(nextPage);
    }

    return (
        <nav className="pagination" aria-label="Application pages">
            <p className="pagination-summary" aria-live="polite">
                Showing {firstItem}-{lastItem} of {totalItems}
            </p>

            {totalPages > 1 && (
                <div className="pagination-controls">
                    <button
                        type="button"
                        className="page-nav"
                        onClick={() => goTo(page - 1)}
                        disabled={page === 1}
                        aria-label="Previous page"
                    >
                        Previous
                    </button>

                    <div className="page-numbers">
                        {pageItems.map((item, index) =>
                            item === "ellipsis" ? (
                                <span
                                    key={`ellipsis-${index}`}
                                    className="page-ellipsis"
                                    aria-hidden="true"
                                >
                                    ...
                                </span>
                            ) : (
                                <button
                                    key={item}
                                    type="button"
                                    className="page-number"
                                    onClick={() => goTo(item)}
                                    disabled={item === page}
                                    aria-label={`Page ${item}`}
                                    aria-current={item === page ? "page" : undefined}
                                >
                                    {item}
                                </button>
                            ),
                        )}
                    </div>

                    <button
                        type="button"
                        className="page-nav"
                        onClick={() => goTo(page + 1)}
                        disabled={page === totalPages}
                        aria-label="Next page"
                    >
                        Next
                    </button>
                </div>
            )}
        </nav>
    );
}
