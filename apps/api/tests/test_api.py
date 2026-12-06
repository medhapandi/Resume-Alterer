from fastapi.testclient import TestClient
from app.main import app

client = TestClient(app)


def test_health():
    res = client.get("/api/v1/health")
    assert res.status_code == 200
    assert res.json()["status"] == "ok"


def test_metadata_only_sync_rejects_resume_text():
    reg = client.post(
        "/api/v1/auth/register",
        json={"email": "alex@example.com", "password": "strongpassword123"},
    )
    assert reg.status_code == 200
    token = reg.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    # Valid metadata-only record succeeds
    ok = client.post(
        "/api/v1/resumes",
        headers=headers,
        json={
            "local_doc_id": "doc-1",
            "display_name": "Alex Resume",
            "target_role": "Staff Engineer",
            "sha256_hash": "a" * 64,
        },
    )
    assert ok.status_code == 200

    # Attempting to send extracted_text or file_bytes is strictly rejected
    bad = client.post(
        "/api/v1/resumes",
        headers=headers,
        json={
            "local_doc_id": "doc-2",
            "display_name": "Alex Resume",
            "target_role": "Staff Engineer",
            "sha256_hash": "b" * 64,
            "extracted_text": "Sensitive resume content",
        },
    )
    assert bad.status_code == 422
