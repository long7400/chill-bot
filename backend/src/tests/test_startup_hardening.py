from pathlib import Path


REPO_ROOT = Path(__file__).resolve().parents[3]


def test_server_launcher_source_contracts_are_hardened():
    launcher_src = Path("src/row_bot/launcher.py").read_text(encoding="utf-8")

    assert "Server launcher for the Row-Bot admin console" in launcher_src
    assert "pywebview" not in launcher_src
    assert "pystray" not in launcher_src
    assert "ROW_BOT_NATIVE" not in launcher_src
    assert "splash" not in launcher_src.lower()
    assert "_select_app_port" in launcher_src
    assert "_wait_for_server" in launcher_src
    assert "--no-open" in launcher_src
    assert "--reset-tasks-db" in launcher_src
    assert "--restore-data" in launcher_src


def test_desktop_packaging_files_are_removed():
    for path in (
        "installer",
        "build_linux_app.sh",
        "src/row_bot/update_handoff.py",
    ):
        assert not Path(path).exists()

    for workflow in (
        ".github/workflows/release.yml",
        ".github/workflows/notarize-check.yml",
        ".github/workflows/notarize-submit.yml",
        ".github/workflows/update-manifest.yml",
    ):
        assert not (REPO_ROOT / workflow).exists()


def test_ci_no_longer_validates_installer_scripts():
    ci_src = (REPO_ROOT / ".github/workflows/ci.yml").read_text(encoding="utf-8")

    assert "installer/build_linux_app.sh" not in ci_src
    assert "installer/install-linux.sh" not in ci_src
    assert "build_linux_app.sh" not in ci_src
