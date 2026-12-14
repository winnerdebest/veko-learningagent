from datetime import datetime, timedelta, timezone
from unittest.mock import MagicMock, patch

import jwt
from cryptography.hazmat.primitives.asymmetric import rsa
from fastapi.testclient import TestClient

from app import auth as auth_module
from app.main import app


def _make_rsa_keypair():
    private_key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    public_key = private_key.public_key()
    return private_key, public_key


def _make_apple_token(private_key, sub: str, email: str | None = None, aud: str = "com.veko.studyapp") -> str:
    now = datetime.now(timezone.utc)
    payload = {
        "iss": "https://appleid.apple.com",
        "aud": aud,
        "sub": sub,
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(minutes=10)).timestamp()),
    }
    if email is not None:
        payload["email"] = email
    return jwt.encode(payload, private_key, algorithm="RS256", headers={"kid": "test-kid"})


def test_apple_sign_in_creates_and_reuses_user():
    priv, pub = _make_rsa_keypair()
    mock_jwk_client = MagicMock()
    mock_jwk_client.get_signing_key_from_jwt.return_value = MagicMock(key=pub)

    client = TestClient(app)
    sub = "001234.appletestuser.9999"
    first_token = _make_apple_token(priv, sub=sub, email="apple.student@privaterelay.appleid.com")

    with patch.object(auth_module, "_get_apple_jwk_client", return_value=mock_jwk_client):
        res1 = client.post(
            "/api/auth/apple",
            json={"identity_token": first_token, "full_name": "Ada Lovelace"},
        )
        assert res1.status_code == 200, res1.text
        data1 = res1.json()
        assert data1["token"]
        assert data1["user"]["email"] == "apple.student@privaterelay.appleid.com"
        assert data1["user"]["name"] == "Ada Lovelace"
        assert data1["user"]["is_guest"] is False

        # Subsequent Apple sign-in omits name and email; must resolve same user & keep name/email
        second_token = _make_apple_token(priv, sub=sub, email=None)
        res2 = client.post(
            "/api/auth/apple",
            json={"identity_token": second_token, "full_name": ""},
        )
        assert res2.status_code == 200, res2.text
        data2 = res2.json()
        assert data2["user"]["id"] == data1["user"]["id"]
        assert data2["user"]["name"] == "Ada Lovelace"
        assert data2["user"]["email"] == "apple.student@privaterelay.appleid.com"


def test_apple_sign_in_rejects_wrong_audience():
    priv, pub = _make_rsa_keypair()
    mock_jwk_client = MagicMock()
    mock_jwk_client.get_signing_key_from_jwt.return_value = MagicMock(key=pub)

    client = TestClient(app)
    bad_token = _make_apple_token(priv, sub="001234.wrongaud", aud="com.other.app")

    with patch.object(auth_module, "_get_apple_jwk_client", return_value=mock_jwk_client):
        res = client.post("/api/auth/apple", json={"identity_token": bad_token})
        assert res.status_code == 401
