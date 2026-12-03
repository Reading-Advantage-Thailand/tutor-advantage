/** Book from GET /v1/books. */
export type BookOption = {
  bookId: string;
  bookCode?: string;
  title?: string;
};

export function bookProgram(book: Pick<BookOption, "bookCode" | "title">, field: "bookCode" | "either" = "either") {
  const value = (field === "bookCode" ? book.bookCode : book.bookCode || book.title) || "";
  if (value.startsWith("Storytime ")) return "storytime";
  return value.startsWith("Primary ") ? "primary" : "reading";
}

export function isPrimaryBook(book: Pick<BookOption, "bookCode" | "title">, field: "bookCode" | "either" = "either") {
  return bookProgram(book, field) === "primary";
}

/** Book name for pickers: Primary titles drop their "(A1)" level suffix. */
export function bookDisplayLabel(book: { bookCode?: string | null; title?: string | null }): string {
  return String(book.bookCode || "").startsWith("Primary ")
    ? String(book.title || "").replace(/\s*\([A-C]\d\)$/i, "")
    : book.title || "";
}

/** Group only the books returned by the available-books endpoint. */
export function groupBooksByProgram<T extends BookOption>(books: T[], field: "bookCode" | "either" = "either") {
  return {
    reading: books.filter((book) => bookProgram(book, field) === "reading"),
    storytime: books.filter((book) => bookProgram(book, field) === "storytime"),
    primary: books.filter((book) => isPrimaryBook(book, field)),
  };
}
