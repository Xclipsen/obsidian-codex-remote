# Codex Remote für Obsidian

Ein Obsidian-Plugin für Desktop und iPad. Die Oberfläche orientiert sich an der ruhigen Gestaltung von T3 Code; Codex läuft auf dem eigenen Server. Eine private Bridge verbindet das Plugin mit `codex app-server` und der dortigen ChatGPT-Anmeldung.

**Stand: Beta, Version 0.1.4.** Die Oberfläche ist auf Englisch. Modellwahl und Reasoning werden pro Gerät gespeichert; beim Modellwechsel wird die zuletzt gewählte Reasoning-Stufe dieses Modells wiederhergestellt. Über das Einstellungs-Symbol im Chat ist **Show usage** erreichbar: verbleibendes Kontingent als Prozentzahl und Balken sowie Reset-Zeitpunkte der vom angemeldeten Codex-Konto gemeldeten Limits. Verbindung und Chat wurden auf dem iPad bestätigt; die in 0.1.2 eingeführte Tastaturanpassung muss weiter am Gerät beurteilt werden.

Die Bridge wurde mit echtem Codex und ChatGPT-Anmeldung geprüft: Lesen, Änderungsvorschläge, Speichern, YOLO, Wiederholungen und Abbrechen funktionieren mit synthetischen Testnotizen. Die Browser-Vorschau verwendet ausschließlich Testnotizen und simulierte Antworten.

[Plugin herunterladen](https://github.com/Xclipsen/obsidian-codex-remote/releases/tag/0.1.4) · [Quellcode der Beta](https://github.com/Xclipsen/obsidian-codex-remote/tree/0.1.4)

## Was bereits funktioniert

- Chat mit fortlaufend aktualisierten Antworten, gespeicherten Unterhaltungen und Abbrechen einer Aufgabe.
- Aktuelle Notiz, einzelne Notizen oder einen Ordner mit bis zu 20 Notizen anhängen.
- Obsidian-Befehl „Auswahl mit Codex bearbeiten“ für markierten Text.
- Modell und Reasoning aus der Modellliste des angemeldeten Codex wählen; die Auswahl bleibt nach neuen Chats und Neustarts erhalten. Nicht mehr unterstützte Optionen fallen auf „Default“ zurück.
- **Einstellungs-Symbol → Show usage** zeigt das verbleibende Codex-Kontingent und nächste Reset-Zeitpunkte.
- Server-Werkzeuge zum Auflisten, Suchen und Lesen von Markdown-Notizen.
- Vorschläge für neue oder bestehende Notizen mit Änderungsvorschau, Übernehmen und Verwerfen.
- Umschalter **Review / YOLO** direkt im Eingabefeld. YOLO speichert Änderungen automatisch im lokalen Vault.
- Schutz gegen zwischenzeitliche Änderungen, einschließlich ungespeicherter Texte in offenen Editoren.
- Wiederaufnahme nach Verbindungsabbrüchen; wiederholtes Senden derselben Anfrage startet keinen zweiten Lauf.
- Verbindungsschlüssel im Obsidian-Schlüsselspeicher; Chatentwurf und ausstehende Bestätigungen bleiben gerätelokal.

## Wann landet etwas in meinem Vault?

Nach „Änderung prüfen → Im Vault speichern“ wird die Notiz direkt im lokalen Obsidian-Vault gespeichert. Remotely Save synchronisiert sie anschließend über die vorhandene WebDAV-Verbindung. Auf anderen Geräten erscheint die Änderung nach deren Synchronisierung.

Im **YOLO-Modus** entfällt diese einzelne Freigabe: Neue Anfragen autorisieren das automatische Speichern ihrer Notizänderungen auf diesem Gerät. Die Änderungen bleiben im Chat sichtbar. Bereits vorhandene Vorschläge aus dem Prüfmodus werden nicht nachträglich automatisch übernommen. Ausschalten von YOLO stoppt weitere automatische Übernahmen. Die Einstellung bleibt gerätelokal erhalten; beim ersten Start ist „Prüfen“ aktiv.

Automatisches Speichern benötigt das geöffnete Chatfenster auf dem ursprünglichen Gerät. Bei Hintergrundpause des iPads wartet die Änderung auf dessen Rückkehr. Der Server wartet bis zu 20 Sekunden auf die Speicherbestätigung und meldet danach gegebenenfalls „wartet auf Gerät“ an Codex. Konflikte bleiben zur manuellen Prüfung offen. YOLO betrifft die unterstützten Markdown-Operationen; Shell-Befehle, Löschen und Umbenennen gehören nicht zum Funktionsumfang.

Die Bridge schreibt **keine Änderungen in den Server-Vault**. Sie speichert Chatverläufe und Vorschläge in einem separaten Zustandsordner. Angehängte Notizinhalte vom iPad haben beim Lesen Vorrang vor einer eventuell älteren Serverkopie. Andere Notizen entsprechen dem letzten WebDAV-Sync.

## Lokal entwickeln und ansehen

Node.js ab Version 22, npm; für den optionalen Protokolltest eine installierte Codex CLI. Es gibt keine zusätzlichen produktiven npm-Abhängigkeiten. Obsidian, TypeScript und esbuild sind reine Entwicklungsabhängigkeiten.

```sh
npm ci
npm test
npm run typecheck
npm run build
npm run preview
```

Die Vorschau läuft unter `http://127.0.0.1:8790`. `PREVIEW_PORT` wählt einen anderen Port. Sie verwendet dieselbe Chatoberfläche und HTTP-Bridge wie das Plugin, aber einen simulierten Codex und künstliche Notizen. „Test: Notiz zwischenzeitlich ändern“ erlaubt eine manuelle Konfliktprüfung. Unter `http://127.0.0.1:8790/?mobile` verwendet die Vorschau die Touch-Oberfläche und die Tastaturereignisse der mobilen Ansicht. Vorschau beenden: Strg+C.

```sh
npm run smoke
```

Dieser Test startet den lokal installierten Codex mit einem leeren, isolierten Testprofil und prüft Initialisierung und Werkzeugdefinitionen. Er startet keinen Modellaufruf und greift nicht auf die persönliche Anmeldung oder echte Notizen zu. Geprüft mit Codex CLI 0.153.4.

## Plugin installieren

Obsidian ab Version 1.11.5. Der Build erzeugt:

```text
dist/main.js
dist/manifest.json
dist/styles.css
```

Für einen lokalen Desktop-Test diese drei Dateien nach `<Test-Vault>/.obsidian/plugins/codex-remote/` kopieren, Obsidian neu laden und „Codex Remote“ unter Community-Erweiterungen aktivieren. Das Projekt kopiert nichts automatisch in einen vorhandenen Vault.

### Auf dem iPad

Die Beta kann über [BRAT](https://github.com/TfTHacker/obsidian42-brat) installiert werden. Dafür wird ein eigener, eingerichteter Bridge-Server benötigt; dieses Repository stellt keinen öffentlichen Codex-Zugang bereit.

1. In Obsidian unter Community-Erweiterungen **BRAT** installieren und aktivieren.
2. In den BRAT-Einstellungen **Add Beta plugin** wählen und `https://github.com/Xclipsen/obsidian-codex-remote` eintragen. Als Version `0.1.3` bzw. die aktuelle Beta auswählen.
3. „Codex Remote“ aktivieren.
4. Tailscale auf dem iPad verbinden, sofern die Bridge wie vorgesehen im privaten Tailnet erreichbar ist.
5. Unter **Einstellungen → Codex Remote** die HTTPS-Adresse und den Verbindungsschlüssel eintragen; **Verbinden** wählen.
6. Den Befehl **Codex Remote: Chat öffnen** ausführen.

Für **Show usage** muss auch die Bridge mindestens auf Version 0.1.3 aktualisiert sein (`server/hub.mjs`, `server/http.mjs`, neue `server/usage.mjs`). Die Anzeige nutzt `account/rateLimits/read`, meldet nur tatsächlich vorhandene Zeitfenster und startet keine Modellanfrage. Nutzungsabfragen werden bis zu 15 Sekunden zwischengespeichert.

Der Schlüssel muss auf jedem Gerät separat eingetragen werden. Plugin-Code und Server müssen denselben Protokollstand verwenden. Ein Release benötigt `manifest.json`, `main.js` und `styles.css` als einzelne Assets; Manifest und `versions.json` bleiben zusätzlich im Repository.

## Bridge starten

Die Bridge lauscht ausschließlich auf `127.0.0.1`. Benötigt werden ein eigener unprivilegierter Dienstbenutzer, ein separates Codex-Profil mit ChatGPT-Anmeldung, ein Verbindungsschlüssel und ein HTTPS-Zugang. Die [Beispiele unter deploy/](deploy/README.md) dokumentieren die geprüfte Referenzinstallation; Pfade und Laufzeitversionen sind an den eigenen Server anzupassen.

Erforderliche Variablen:

| Variable | Bedeutung |
| --- | --- |
| `VAULT_PATH` | Vorhandener Markdown-Vault; für den Dienst nur lesbar |
| `STATE_DIR` | Privater Ordner für Chats, Vorschläge und leeres Arbeitsverzeichnis |
| `CODEX_HOME` | Separates Codex-Profil mit ChatGPT-Anmeldung, ohne fremde Skills oder MCP-Server |
| `BRIDGE_TOKEN_FILE` | Datei mit einem zufälligen Verbindungsschlüssel, mindestens 32 Zeichen |
| `CODEX_BIN` | Optional: Pfad zur Codex CLI, sonst `codex` |
| `PORT` | Optional: lokaler HTTP-Port, Standard 8789 |

Start nach Einrichtung dieser Werte mit `npm start`. Kein npm-Install ist zum Ausführen der Bridge erforderlich. `server/`, `shared/` und `package.json` genügen zusammen mit Node und Codex.

Die Bridge verweigert den Start als root. Codex-Anmeldungen vom Typ API-Key werden vor einem Modellaufruf abgelehnt. Die ChatGPT-Nutzung unterliegt weiterhin den Grenzen des eigenen Abos.

### Servereinrichtung

- Vorhandenen WebDAV-Vault als lesbaren Quellordner nutzen; Notizen und Sync-Konfiguration nicht verändern.
- Bridge unter einem eigenen Benutzer betreiben, mit beschränkten Dateirechten und schreibgeschütztem Vault.
- Dediziertes Codex-Profil anmelden; bestehende root-Anmeldung und laufende Dienste nicht verändern.
- Lokalen Port 8789 über einen zusätzlichen privaten Tailscale-HTTPS-Endpunkt zugänglich machen; bestehende Endpunkte beibehalten.
- Zunächst eine synthetische Notiz mit echtem Codex testen, danach die native iPad-Installation und den Remotely-Save-Rundlauf prüfen.

## Grenzen des Prototyps

- Einzelbenutzer-Dienst: Wer den Verbindungsschlüssel besitzt, kann alle Bridge-Chats und freigegebenen Markdown-Notizen lesen.
- Maximal 5000 Notizen, 256 KiB pro Notiz, 20 Anhänge und 20 offene Vorschläge pro Chat; höchstens zwei gleichzeitige Aufgaben.
- Die Suche ist eine einfache Textsuche. PDFs, Bilder, semantische Indizes, Löschen und Umbenennen sind nicht implementiert.
- Fortschritt wird per HTTP-Polling übertragen. Wenn iPadOS die App schlafen legt, läuft eine gestartete Aufgabe auf dem Server weiter; nach dem Öffnen wird der Verlauf nachgeladen.
- Der Server speichert Chattexte und gelesene/angehängte Inhalte im privaten Zustandsordner bzw. Codex-Profil. Das ist kein verschlüsselter Datenspeicher.
- Shell- und Schreibwerkzeuge werden deaktiviert, Codex verwendet den Read-only-Sandboxmodus. Diese Anwendungseinstellungen ersetzen keine Betriebssystem-Isolation; das Dienstkonto und die Dateirechte sind vor dem Einsatz noch einzurichten und zu prüfen.
- Die dynamischen Codex-Werkzeuge nutzen das experimentelle App-Server-Protokoll. Ein Codex-Update kann Anpassungen erfordern.
- Noch offen: Bestätigung der neuen Oberfläche und Tastaturanimation auf dem iPad, Hintergrundwechsel und WebDAV-Rundlauf mit dem installierten Plugin.

## Aufbau und Quellen

`plugin/` enthält Oberfläche und Obsidian-Anbindung, `server/` die private Bridge, `shared/` Pfadregeln und Typen. `tests/` enthält Integrationstests mit simuliertem Codex; `preview/` die Browser-Testumgebung.

Die Oberfläche ist eine eigenständige Implementierung, gestalterisch angelehnt an [T3 Code](https://github.com/pingdotgg/t3code). Technische Referenzen: [Codex App Server](https://developers.openai.com/codex/app-server), [Obsidian API](https://github.com/obsidianmd/obsidian-api) und [BRAT](https://github.com/TfTHacker/obsidian42-brat).
