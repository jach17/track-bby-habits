class DomainError(Exception):
    """Error de regla de negocio; el mensaje es apto para mostrarse al usuario."""

    message = "Error de dominio."

    def __init__(self, message: str | None = None) -> None:
        super().__init__(message or self.message)
        self.message = message or self.message


class EmailAlreadyRegistered(DomainError):
    message = "Ya existe una cuenta con ese correo."


class WeakPassword(DomainError):
    message = "La contraseña debe tener al menos 8 caracteres."


class InvalidCredentials(DomainError):
    message = "Correo o contraseña incorrectos."


class InvalidToken(DomainError):
    message = "Sesión inválida o expirada."
