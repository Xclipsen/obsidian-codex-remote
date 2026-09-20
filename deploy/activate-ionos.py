"""Switch the validated service from the synthetic vault to its configured real vault."""
import subprocess
import shutil
from datetime import datetime, timezone
from pathlib import Path

override=Path('/run/systemd/system/obsidian-codex-remote.service.d/10-smoke.conf')
if not override.exists():
    raise SystemExit('Expected temporary test override not found; inspect before activation.')
backups=Path('/root/obsidian-codex-remote-backups')
backups.mkdir(mode=0o700, exist_ok=True)
destination=backups/('smoke-override-'+datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%SZ')+'.conf')
shutil.copy2(override,destination)
assert destination.read_bytes()==override.read_bytes()
override.rename(override.with_suffix('.conf.completed'))
subprocess.run(['systemctl','daemon-reload'],check=True)
subprocess.run(['systemctl','enable','obsidian-codex-remote.service'],check=True)
subprocess.run(['systemctl','restart','obsidian-codex-remote.service'],check=True)
subprocess.run(['systemctl','is-active','obsidian-codex-remote.service'],check=True)
print('Production configuration activated; temporary test configuration archived.')
