"""Inspect the running service mount namespace without changing any vault files."""
import subprocess
import sys

phase = sys.argv[1] if len(sys.argv) > 1 else 'test'
if phase not in ('test', 'live'):
    raise SystemExit('Expected test or live')
pid = subprocess.check_output(['systemctl', 'show', 'obsidian-codex-remote.service',
                               '--property=MainPID', '--value'], text=True).strip()
code = '''import os,sys
from pathlib import Path
assert os.geteuid()!=0
assert os.statvfs('/opt/obsidian-codex-remote').f_flag & os.ST_RDONLY
assert not os.access('/root',os.R_OK)
assert os.access('/var/lib/obsidian-codex-remote/state',os.W_OK)
if sys.argv[1]=='test':
    try:
        list(Path('/srv/obsidian/MyNotes').iterdir())
    except (PermissionError,FileNotFoundError):
        pass
    else:
        raise SystemExit('Real vault must be inaccessible during test')
else:
    assert os.access('/srv/obsidian/MyNotes',os.R_OK)
    assert os.statvfs('/srv/obsidian/MyNotes').f_flag & os.ST_RDONLY
    assert not os.access('/srv/obsidian/MyNotes/.obsidian',os.R_OK)
print('PASS: unprivileged service, read-only application, private state, expected vault isolation')
'''
subprocess.run(['nsenter', '--target', pid, '--mount', '--', 'runuser', '-u',
                'obsidian-codex', '--', 'python3', '-c', code, phase], check=True)
