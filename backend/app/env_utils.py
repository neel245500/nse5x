from __future__ import annotations

import logging
from pathlib import Path

log = logging.getLogger(__name__)


def update_env_files(updates: dict[str, str], paths: list[Path] | None = None) -> bool:
    """Safely updates key=value pairs in .env files across root and backend directories."""
    if paths is None:
        current_file = Path(__file__).resolve()
        # app/env_utils.py -> backend/app -> backend -> root
        backend_dir = current_file.parent.parent
        root_dir = backend_dir.parent
        paths = [root_dir / ".env", backend_dir / ".env"]

    success = False
    for path in paths:
        try:
            content = path.read_text(encoding="utf-8") if path.exists() else ""
            lines = content.splitlines()
            remaining = dict(updates)
            new_lines = []
            for line in lines:
                s = line.strip()
                if s and not s.startswith("#") and "=" in s:
                    k, _ = s.split("=", 1)
                    k = k.strip()
                    if k in remaining:
                        new_lines.append(f"{k}={remaining.pop(k)}")
                        continue
                new_lines.append(line)
            for k, v in remaining.items():
                new_lines.append(f"{k}={v}")
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text("\n".join(new_lines) + "\n", encoding="utf-8")
            success = True
            log.info("Updated %s with keys: %s", path, list(updates.keys()))
        except Exception as e:
            log.warning("Failed to update %s: %s", path, e)
    return success
