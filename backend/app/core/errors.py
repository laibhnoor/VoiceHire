class AppError(Exception):
    """Error with an HTTP status and a user-presentable message."""

    def __init__(self, message: str, status_code: int = 400, code: str = "error"):
        super().__init__(message)
        self.message = message
        self.status_code = status_code
        self.code = code


class LLMError(AppError):
    def __init__(self, message: str):
        super().__init__(message, 502, "llm_error")


class TranscriptionError(AppError):
    def __init__(self, message: str, status_code: int = 422, code: str = "transcription_error"):
        super().__init__(message, status_code, code)


class TTSError(Exception):
    pass
