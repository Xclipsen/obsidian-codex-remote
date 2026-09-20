# Referenzinstallation auf IONOS

Status am 20.09.2026: **nach Zustimmung eingerichtet und mit echtem Codex getestet**. Dienstkonto, isolierte ChatGPT-Anmeldung, Systemdienst und privater Tailscale-HTTPS-Endpunkt funktionieren. Prüfmodus, YOLO, doppelte Anfragen und Abbrechen wurden mit künstlichen Notizen geprüft. Der echte Vault ist im Dienst schreibgeschützt. Endpunkt und Zugangsschlüssel gehören zur privaten Installation und werden nicht veröffentlicht.

Die Dateien hier dokumentieren eine konkrete Linux-Installation. Insbesondere Laufzeitpfade und Vault-Pfad müssen vor Verwendung auf einem anderen Server angepasst werden. `provision-ionos.py` legt Konto, Laufzeitkopien und Zustandsordner an. `live-smoke.mjs` verlangt den künstlichen Test-Vault. `check-isolation.py` prüft die Dienstrechte. `activate-ionos.py` archiviert die temporäre Testkonfiguration und aktiviert den eigentlichen Dienst.

## Geprüfte Voraussetzungen

- SSH-Alias `ionos` erreichbar; Ubuntu mit systemd.
- Node 22.22.2 und Codex CLI 0.153.4 vorhanden, derzeit unter dem root-NVM-Profil.
- Vorhandene Codex-Anmeldung verwendet ChatGPT.
- WebDAV-Dienst aktiv; Vault unter `/srv/obsidian/MyNotes`.
- Bridge-Benutzer und Zielordner wurden eigens angelegt; die Bridge lauscht nur auf localhost:8789.
- Die Bridge ist über einen zusätzlichen privaten Tailscale-HTTPS-Endpunkt auf 8448 erreichbar.

## Durchgeführte Einrichtung

1. Dienstbenutzer `obsidian-codex` ohne interaktiven Login anlegen. Anwendung nach `/opt/obsidian-codex-remote` kopieren; root bleibt Eigentümer des Programmcodes.
2. Die vorhandenen Node-/Codex-Laufzeiten für diesen Dienst unter `runtime/` bereitstellen, ohne die Rechte von `/root` zu öffnen. Native Codex-Paketstruktur und Versionsgleichheit vor dem Start prüfen.
3. Privaten Zustandsordner `/var/lib/obsidian-codex-remote` anlegen, mit getrennten Unterordnern `codex/` und `state/`. Einen zufälligen Verbindungsschlüssel lokal auf dem Server erzeugen; keine Schlüssel in Git, Logs oder Chat ausgeben.
4. Das separate Codex-Profil als Dienstbenutzer per `codex login --device-auth` anmelden. Der Nutzer bestätigt den Anmeldevorgang im Browser. Die vorhandene root-Anmeldung wird nicht kopiert oder verändert. Grundlage: [offizielle OpenAI-Dokumentation](https://learn.chatgpt.com/docs/auth#login-on-headless-devices).
5. Anwendung zunächst mit einer eigenen Testnotiz außerhalb des echten Vaults ausführen. Einen echten Modellaufruf, Lesen, Vorschlag, Bestätigung und Abbrechen prüfen. Dabei die systemd-Einschränkungen und tatsächlichen Dateizugriffe überprüfen.
6. `obsidian-codex-remote.service` installieren und aktivieren. Die Dienstdatei bindet die Bridge an localhost:8789; der echte Vault wird im Dienst schreibgeschützt. Der separate Benutzer benötigt lediglich die bereits vorhandenen Leserechte; mögliche Ausnahmen werden vor einer Rechteänderung geprüft.
7. Vorhandene Tailscale-Serve-Konfiguration privat sichern und den zusätzlichen Endpunkt mit `tailscale serve --bg --https=8448 http://127.0.0.1:8789` einrichten. Keine öffentliche Freigabe per Funnel. Bestehende Endpunkte beibehalten.
8. HTTPS, Authentifizierung und Ablehnung eines falschen Schlüssels testen. Das Plugin erhält danach Serveradresse und Schlüssel auf dem Gerät.

## Danach: Installation auf dem iPad

Das fertige Paket liegt im [Release 0.1.0](https://github.com/Xclipsen/obsidian-codex-remote/releases/tag/0.1.0). BRAT kann die einzelnen Release-Dateien direkt installieren.

Anschließend BRAT auf dem iPad installieren, Projekt hinzufügen, Tailscale verbinden und die Bridge-Daten in Codex Remote eintragen. Erster Test: eine neue Testnotiz anhängen, im Prüfmodus bearbeiten, lokal speichern und den WebDAV-Sync prüfen. Danach denselben Ablauf mit YOLO und einen Hintergrund-/Wiederverbindungstest durchführen.

## Rücknahme

Bei Problemen nur den neuen Dienst stoppen/deaktivieren und ausschließlich den zusätzlichen Tailscale-HTTPS-Endpunkt 8448 ausschalten. Programmdateien und privater Zustand bleiben für die Diagnose erhalten. Keine Massenlöschung und kein Zurücksetzen der gesamten Tailscale-Konfiguration.

In der Referenzinstallation erfolgte die Einrichtung nach ausdrücklicher Zustimmung des Serverbesitzers. Die native iPad-Installation und der WebDAV-Rundlauf stehen noch aus.
