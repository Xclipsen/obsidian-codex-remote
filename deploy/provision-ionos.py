"""Provision the approved private bridge account and reuse the installed runtime.

Run as root on IONOS. Never prints keys or copies an existing Codex login.
"""
import os
import pwd
import secrets
import shutil
import subprocess
from pathlib import Path

if os.geteuid() != 0:
    raise SystemExit('Run as root on the target server.')

account = 'obsidian-codex'
app = Path('/opt/obsidian-codex-remote')
state = Path('/var/lib/obsidian-codex-remote')
node_source = Path('/root/.nvm/versions/node/v22.22.2/bin/node')
codex_source = Path('/root/.nvm/versions/node/v22.22.2/lib/node_modules/@openai/codex')
marker = app / '.managed-by-codex-remote'
if not node_source.is_file() or not (codex_source / 'bin/codex.js').is_file():
    raise SystemExit('Expected existing runtime not found; inspect before changing paths.')
if app.exists() and not marker.is_file():
    raise SystemExit('Application path already exists and is not managed by this installer.')

try:
    user = pwd.getpwnam(account)
    if user.pw_dir != str(state):
        raise SystemExit('Existing account has an unexpected home directory.')
except KeyError:
    subprocess.run(['useradd', '--system', '--user-group', '--home-dir', str(state),
                    '--no-create-home', '--shell', '/usr/sbin/nologin', account], check=True)
    user = pwd.getpwnam(account)

app.mkdir(mode=0o755, parents=True, exist_ok=True)
marker.touch(mode=0o644)
runtime = app / 'runtime'
(runtime / 'bin').mkdir(mode=0o755, parents=True, exist_ok=True)
if not (runtime / 'bin/node').exists():
    shutil.copy2(node_source, runtime / 'bin/node')
if not (runtime / 'codex').exists():
    shutil.copytree(codex_source, runtime / 'codex', symlinks=True)
if not (runtime / 'bin/codex').exists():
    (runtime / 'bin/codex').symlink_to('../codex/bin/codex.js')

for directory in [state, state / 'codex', state / 'state', state / 'test-vault']:
    directory.mkdir(mode=0o700, parents=True, exist_ok=True)
    os.chown(directory, user.pw_uid, user.pw_gid)
    os.chmod(directory, 0o700)

config = state / 'codex/config.toml'
if not config.exists():
    config.write_text('forced_login_method = "chatgpt"\ncli_auth_credentials_store = "file"\n')
    os.chmod(config, 0o600)
    os.chown(config, user.pw_uid, user.pw_gid)

token = state / 'bridge-token'
if not token.exists():
    fd = os.open(token, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(fd, 'w') as stream:
        stream.write(secrets.token_urlsafe(48) + '\n')
    os.chown(token, user.pw_uid, user.pw_gid)

fixture = state / 'test-vault/Verbindungstest.md'
if not fixture.exists():
    fixture.write_text('# Verbindungstest\n\nDies ist eine synthetische Testnotiz.\n\nTestwert: KIEFER-418\n')
    os.chmod(fixture, 0o600)
    os.chown(fixture, user.pw_uid, user.pw_gid)
print('Service account, isolated profile, private key file and synthetic test vault provisioned.')
print('Existing notes, root login and running services were not modified.')
