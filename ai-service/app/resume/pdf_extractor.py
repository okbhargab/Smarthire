"""PDF text extraction using PyMuPDF (fitz) with scanned-PDF detection."""

from dataclasses import dataclass

import fitz  # PyMuPDF


class ResumeExtractionError(Exception):
    """Raised when an uploaded PDF cannot be read or contains no extractable text."""

    def __init__(self, message: str, error_code: str = "PDF_EXTRACTION_FAILED", status_code: int = 422):
        super().__init__(message)
        self.message = message
        self.error_code = error_code
        self.status_code = status_code


@dataclass
class ExtractedPdf:
    text: str
    page_count: int
    pages: list[dict[str, object]]


MIN_READABLE_CHARS = 40
MAX_PDF_PAGES = 15


def extract_text_from_pdf(pdf_bytes: bytes) -> ExtractedPdf:
    """Extracts reading-order text from PDF bytes; rejects encrypted or scanned/empty PDFs."""
    if not pdf_bytes:
        raise ResumeExtractionError("Uploaded PDF file is empty.", error_code="EMPTY_PDF")

    try:
        doc = fitz.open(stream=pdf_bytes, filetype="pdf")
    except Exception as exc:
        raise ResumeExtractionError(
            f"Could not open file as a valid PDF: {exc}",
            error_code="INVALID_PDF",
        ) from exc

    try:
        if doc.is_encrypted:
            raise ResumeExtractionError(
                "PDF is password-protected/encrypted. Please upload an unencrypted PDF.",
                error_code="ENCRYPTED_PDF",
            )

        page_count = len(doc)
        if page_count == 0:
            raise ResumeExtractionError("PDF contains zero pages.", error_code="EMPTY_PDF")
        if page_count > MAX_PDF_PAGES:
            raise ResumeExtractionError(
                f"Resume PDF has {page_count} pages (maximum supported is {MAX_PDF_PAGES}).",
                error_code="PDF_TOO_LONG",
            )

        pages: list[dict[str, object]] = []
        non_ws_chars = 0
        for idx in range(page_count):
            page_text = doc[idx].get_text("text", sort=True).strip()
            non_ws_chars += len("".join(page_text.split()))
            pages.append({"page": idx + 1, "text": page_text})

        if non_ws_chars < MIN_READABLE_CHARS:
            raise ResumeExtractionError(
                "No selectable text found in this PDF (it may be a scanned/image-only PDF). "
                "Please upload a text-based PDF or fill your profile manually.",
                error_code="SCANNED_OR_EMPTY_PDF",
            )

        full_text = "\n\n".join(
            f"--- Page {p['page']} ---\n{p['text']}" for p in pages if p["text"]
        )
        return ExtractedPdf(text=full_text, page_count=page_count, pages=pages)
    finally:
        doc.close()