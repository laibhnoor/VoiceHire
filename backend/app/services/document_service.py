"""Extract plain text from an uploaded job description / resume (txt, md, pdf). Text is only read, never executed."""
import io
import re

from app.core.errors import AppError

MAX_DOC_BYTES = 2 * 1024 * 1024
MAX_DOC_CHARS = 6000  # kept in sync with InterviewCreate.job_description
ALLOWED = {".txt", ".md", ".pdf"}


def clean_text(text: str) -> str:
    text = text.replace("\x00", " ")
    text = re.sub(r"[ \t\r\f\v]+", " ", text)
    text = re.sub(r"\n\s*\n\s*\n+", "\n\n", text)
    return text.strip()


def extract_text(data: bytes, filename: str) -> tuple[str, bool]:
    """Return (text, truncated)."""
    name = (filename or "").lower()
    ext = next((e for e in ALLOWED if name.endswith(e)), None)
    if not ext:
        raise AppError("Unsupported file type. Upload a .txt, .md or .pdf file.", 415, "unsupported_document")
    if not data:
        raise AppError("The file is empty.", 422, "empty_document")
    if len(data) > MAX_DOC_BYTES:
        raise AppError("The file is too large (max 2 MB).", 413, "document_too_large")

    if ext == ".pdf":
        try:
            from pypdf import PdfReader

            reader = PdfReader(io.BytesIO(data))
            if reader.is_encrypted:
                raise AppError("This PDF is password-protected.", 422, "encrypted_document")
            text = "\n".join((page.extract_text() or "") for page in reader.pages[:15])
        except AppError:
            raise
        except Exception as exc:
            raise AppError("Could not read this PDF. Try pasting the text instead.", 422, "unreadable_document") from exc
    else:
        try:
            text = data.decode("utf-8")
        except UnicodeDecodeError:
            text = data.decode("latin-1")

    text = clean_text(text)
    if len(text) < 20:
        raise AppError(
            "No readable text was found in the file (scanned PDFs are not supported). Try pasting the text instead.",
            422, "no_text_in_document",
        )
    return text[:MAX_DOC_CHARS], len(text) > MAX_DOC_CHARS
