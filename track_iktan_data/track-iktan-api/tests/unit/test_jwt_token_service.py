from datetime import UTC, datetime, timedelta
from uuid import uuid4

import jwt
import pytest

from app.adapters.security.jwt_token_service import JwtTokenService
from app.domain.errors import InvalidToken
from app.domain.user import User

SECRET = "s" * 48


@pytest.fixture
def user() -> User:
    uid = uuid4()
    return User(
        id=uid, email="ana@example.com", password_hash="h", created_at=datetime.now(UTC), space_id=uid
    )


def service(**kw) -> JwtTokenService:
    return JwtTokenService(**{"secret": SECRET, "issuer": "track-iktan-api", "expires_minutes": 60, **kw})


def test_roundtrip_carries_user_identity(user):
    svc = service()
    token = svc.issue(user)

    claims = svc.verify(token.token)

    assert claims.user_id == user.id
    assert claims.email == user.email
    assert token.expires_in == 3600


def test_expired_token_is_rejected(user):
    past = service(clock=lambda: datetime.now(UTC) - timedelta(hours=2)).issue(user)
    with pytest.raises(InvalidToken):
        service().verify(past.token)


def test_token_signed_with_other_secret_is_rejected(user):
    forged = service(secret="o" * 48).issue(user)
    with pytest.raises(InvalidToken):
        service().verify(forged.token)


def test_tampered_payload_is_rejected(user):
    header, payload, signature = service().issue(user).token.split(".")
    other = service().issue(
        User(id=(o := uuid4()), email="x@x.com", password_hash="h", created_at=user.created_at, space_id=o)
    )
    tampered = ".".join([header, other.token.split(".")[1], signature])
    with pytest.raises(InvalidToken):
        service().verify(tampered)


def test_wrong_issuer_is_rejected(user):
    token = service(issuer="otra-app").issue(user)
    with pytest.raises(InvalidToken):
        service().verify(token.token)


def test_unsigned_token_is_rejected(user):
    now = datetime.now(UTC)
    unsigned = jwt.encode(
        {"sub": str(user.id), "iss": "track-iktan-api", "iat": now, "exp": now + timedelta(minutes=5)},
        key=None,
        algorithm="none",
    )
    with pytest.raises(InvalidToken):
        service().verify(unsigned)


def test_non_uuid_subject_is_rejected():
    now = datetime.now(UTC)
    token = jwt.encode(
        {"sub": "no-uuid", "iss": "track-iktan-api", "iat": now, "exp": now + timedelta(minutes=5)},
        SECRET,
        algorithm="HS256",
    )
    with pytest.raises(InvalidToken):
        service().verify(token)


def test_garbage_is_rejected():
    with pytest.raises(InvalidToken):
        service().verify("no.es.un.jwt")
