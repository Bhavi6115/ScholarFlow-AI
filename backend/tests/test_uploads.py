import pytest
from fastapi.testclient import TestClient

from app.config import settings
from app.main import app


def make_pdf(text: str) -> bytes:
    stream = f"BT /F1 12 Tf 40 700 Td ({text}) Tj ET".encode()
    objects = [
        b"<< /Type /Catalog /Pages 2 0 R >>",
        b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R "
        b"/Resources << /Font << /F1 5 0 R >> >> >>",
        b"<< /Length %d >>\nstream\n%s\nendstream" % (len(stream), stream),
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    ]
    pdf, offsets = b"%PDF-1.4\n", []
    for number, body in enumerate(objects, 1):
        offsets.append(len(pdf))
        pdf += b"%d 0 obj\n%s\nendobj\n" % (number, body)
    xref = len(pdf)
    pdf += b"xref\n0 6\n0000000000 65535 f \n"
    pdf += b"".join(b"%010d 00000 n \n" % o for o in offsets)
    return pdf + b"trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF" % xref


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setattr(settings, "database_path", str(tmp_path / "test.db"))
    with TestClient(app) as test_client:
        yield test_client


def post(client, name, data):
    return client.post("/api/v1/uploads", files={"file": (name, data, "application/pdf")})


def test_valid_pdf_appears_in_library_and_can_be_deleted(client, tmp_path):
    data = make_pdf("A study of evidence grounded research agents and their evaluation methods")
    first = post(client, "paper.pdf", data)
    assert first.status_code == 201
    assert post(client, "paper.pdf", data).json()["duplicate"] is True
    library = client.get("/api/v1/papers").json()
    assert library["total"] == 1 and library["items"][0]["sources"] == ["uploaded"]
    client.delete(f"/api/v1/papers/{first.json()['paper_id']}")
    assert not list((tmp_path / "uploads").glob("*.pdf"))


@pytest.mark.parametrize("name,data,status", [
    ("notes.txt", b"hello", 415),
    ("broken.pdf", b"%PDF-1.4 garbage", 422),
    ("scan.pdf", make_pdf("x"), 422),
    ("big.pdf", b"%PDF-" + b"0" * (20 * 1024 * 1024), 413),
])
def test_rejected_files_leave_no_record(client, name, data, status):
    assert post(client, name, data).status_code == status
    assert client.get("/api/v1/papers").json()["total"] == 0
