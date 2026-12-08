# Ucloud handover (2026-12-06)
- Repo: onepro182/Ucloud (private). server/ = Node server (0 deps, Node>=22.13), android-app/ = Capacitor APK (built by .github/workflows/android.yml, release "latest"), windows/ = Start/Stop launcher (PowerShell WinForms, UNTESTED on real Windows), shared/ = UI code copied into server/public and android-app/src (keep in sync), legacy/ = old Nextcloud compose.
- Downloads (Cloudflare Pages project `ucloud-dl`, account of Jamal, token in vault "Cloudflare API token"): /u/Ucloud.apk (APK v3), /u/Ucloud-PC.zip (Windows package), /version.json (bump `version` to trigger in-app update; APK constant VERSION in android-app/src/main.js), /server.json (served by function from KV namespace `ucloud-addr` id b9878554b0dc4d03a5c89a00532ba207, bound as ADDR), POST /set {key,url} (first key used is remembered, trust on first use; reset by deleting KV key `keyhash`).
- Deploy: `npx wrangler pages deploy <dir> --project-name ucloud-dl --branch main` with the folder containing functions/, u/, index.html, version.json (pages-ucloud-dl/ here has functions; add u/*.apk/zip).
- APK: server address chain = override > server.json > last > baked. v5 (2026-12-06): Android share target + STABLE SIGNING keystore + auto-sync toggle (Sync auto OUI/NON, default ON, whole gallery when no folder picked, checks every 60 s) + foreground service (UcloudSyncPlugin/Service, keeps sync alive in background) + camera permission request at login. Scanner = crop sliders + enhance, no auto edge detection. Thumbnails still TODO.
- Signing: APKs are signed with android-app/keystore/ucloud.keystore (PKCS12, alias ucloud, password ucloud123, committed in the private repo; workflow injects signingConfigs into app/build.gradle). Earlier APKs (v3 and older) used a random per-CI-run debug key: the first v4+ install REQUIRES uninstalling the old app once (login + folder picks are lost). After that, updates install normally.
- Hosting from the agent sandbox is NOT reliable (sandbox sleeps, processes die). Real host = Jamal's PC (Windows launcher or Ubuntu server/install-ubuntu.sh).
- GitHub tokens: only "GitHub RH_CONNECT token" / "GitHub GCM token" in the vault see this repo; workflow-file pushes need the RH token.

## v7 + v8 (6 dec 2026)
- v7 (ccdf086): server /api/health (no auth) + activity.log per upload; launcher publishes its LAN address (server.json lan) and shows "Dernier fichier recu"; app tries LAN before tunnel; upload fix (no more chunked multipart; file:// stripped).
- v8 (7f3d419, LIVE): Parametres page (sync auto toggle moved there, MAJ auto toggle, version number, "Verifier les mises a jour"); in-app update (download APK to cache + Android installer via native ApkInstallPlugin + FileProvider; browser fallback); sync status line now persistent + "Journal" screen (last 50 events with time + error, for screenshots); WRITE_EXTERNAL_STORAGE added to manifest (was the root cause of "photos don't sync" on his phone); done-set versioned (#2) + server replaces same name+taken item so corrupt v5 uploads heal on next sync.
- APK install requires the same keystore signature (committed android-app/keystore/ucloud.keystore, alias ucloud / ucloud123) - v4+ all signed with it, updates install cleanly.

## v9 (6 dec 2026, LIVE)
- UI redesign: bottom nav (Photos / Albums / Fichiers / Parametres), header with sync status chip, photo grid grouped by day, albums by month, FAB "+" (Envoyer / Scanner), settings page (sync toggle, per-folder sources, MAJ auto, journal, version, logout). src/app.js rewritten; shared with web UI.
- Gallery sync fix: the community Media plugin never implemented getMedias on Android ("not implemented" error). Replaced by native UcloudMediaPlugin (MediaStore query, own permission aliases). Auto-sync of enabled folders every 60s + foreground service.
- Server: replaces a same-name item when same date or the old file is a raw multipart body (heals corrupt v5 uploads on re-sync).
- version.json = 9.

## v10 (6 dec 2026, LIVE)
- Fast Parametres folder list: native listBuckets (single-column grouped count) + cached render; no more full MediaStore scan on open.
- Grid speed: app generates 320px JPEG thumbnails on the phone at sync time, server stores them (PUT /api/thumb-upload?id=) and serves GET /api/thumb/<id> (falls back to full file); /api/file + /api/thumb send cache headers. Done-set bumped (#4) so the gallery gets thumbnails on the next sync.
- Tabs render instantly from a local cache; no refetch per tab.
- CI fix: java imports + separate permission callback for listBuckets.
- version.json = 10.

## v11 (6 dec 2026, LIVE)
- Update-loop fix: v10's APK still carried VERSION=9 internally (constant not bumped), so version.json=10 re-prompted forever. Now the CI stamps android versionName from pages-ucloud-dl/version.json and the app reads the REAL installed version via the App plugin (getInfo) instead of a constant; the update prompt compares against that. Loop impossible even if a bump is forgotten.
- Grid fallback: if a thumbnail is missing (e.g. server not yet updated), the photo cell falls back to the full file instead of a broken icon.
- Deployed APK = release asset from commit d7f3d24 (the later cosmetic-only run's release step raced it; nothing functional missing).
- version.json = 11.

## v12 (6 dec 2026, LIVE)
- Photos/Albums tabs read the phone's MediaStore directly (content URIs via Capacitor bridge): instant grid, no server round-trip, works even for not-yet-synced photos. Cloud badge (☁) marks synced items. Web UI keeps the server-fed grid with /api/thumb.
- Sync: pauses when battery < 20% and not charging (auto runs), thumbnails to the server only for new uploads (not re-sync backlog), done-set shared in memory for badges.
- version.json = 12.

## v13 (6 dec 2026, built, superseded by v14 before deploy)
- Resume refresh: gallery cache refreshes when the app returns to foreground, so a photo just taken with the camera app appears without manual reload.
- Busy feedback: clearer sync-state line while the first big sync runs (~700 photos queue; new photos sit behind it). Explains "camera photo doesn't appear": backlog, not a bug. version.json = 13.

## v14 (6 dec 2026, commit in CI)
- "Liberer l'espace": after a photo is confirmed on the server, the app can delete the phone copy in one batch with the Android system confirmation dialog (MediaStore.createDeleteRequest). Server has NO delete endpoint by design: phone deletes never propagate, server copies stay.
- Native fix: Capacitor 9 has no startIntentSenderForResult helper; deleteMedia registers a StartIntentSenderForResult launcher in load() and resolves the PluginCall from the launcher callback.
- version.json = 14. PC zip update still pending: server-side thumb endpoints need the new Ucloud-PC.zip republished (rebuild from windows/ + server/).

## v15 (6 dec 2026, in CI)
- Sync sources widened: bucket list + media list now include MediaStore DOCUMENT type and Download/Documents files (MEDIA_TYPE_NONE in those dirs). Videos already synced; now Movies/video buckets and PDF/Office docs appear in "Dossiers synchronisés" and sync like photos.
- Android 11+: documents need all-files access. MANAGE_EXTERNAL_STORAGE added (sideloaded APK, Play policy n/a); settings shows "Autoriser l'accès aux documents" button (native hasAllFilesAccess/requestAllFilesAccess -> Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION) until granted.
- Local gallery/albums filter to image/video mime so PDFs don't render as broken thumbnails; docs land in the Fichiers tab once uploaded. Thumbs still images-only.
- version.json = 15.

## v16 (6 dec 2026, in CI)
- Download from server to phone: native saveToGallery (MediaStore insert: Images/Video/Downloads), main.js downloadNative (fetch -> cache -> save). Viewer gets "Enregistrer sur le telephone" button (photos, videos, docs).
- Multi-select: long-press a photo/file to enter selection mode, tap to select, "Telecharger (n)" bar downloads all selected.
- Photos tab now shows a "Sur le serveur seulement" section for items deleted from the phone (e.g. after Liberer l'espace) so they stay visible and downloadable.
- Web UI (server/public): download button in the viewer.
- version.json = 16.

## v17 (6 dec 2026, in CI)
- Sync resume fix. Root cause: the done-set was keyed to the server URL (doneFor = S), and the tunnel URL changes on every server restart + LAN vs 4G differ, so the done-set was wiped and sync restarted from zero. Now keyed by account token; plus sync cross-checks the server item list (name+date, /api/items?limit=10000) so anything already uploaded is skipped even after a reinstall.
- server.js: /api/items accepts a limit param (cap 10000).
- version.json = 17 (includes v16 download feature).

## PingSend (7 dec 2026)
- Jamal wanted to hand over PC folders without GitHub. Solution: portable exe PingSend.exe (Go, source in the task agent's workspace home: ~/pingsend-build/main.go) + private Cloudflare KV behind Worker "pingsend" (~/pingsend-build/worker.js, URL https://pingsend.sbmpr.workers.dev). Bearer key baked into both; a copy is in the workspace home file ~/.pingsend-key (chmod 600). Never commit the key (this repo is public at times).
- Download served from Pages: /u/PingSend.exe. IMPORTANT: /tmp/deploy rebuilds from pages-ucloud-dl/ drop it; always copy ~/PingSend.exe into /tmp/deploy/u/ before each Pages deploy.
- Free KV limits: 1 GB total, 1000 writes/day, 20 MB max per file (app skips bigger). Sync: sha256-compare every 60s, mirror delete.
- PingSend v2: in-app self-update. Checks https://ucloud-dl.pages.dev/u/pingsend-version.json at startup + every 10 min; if newer, downloads /u/PingSend.exe, swaps via rename (running exe can be renamed on Windows), restarts itself. Bump the manifest version + redeploy the exe to ship.

## PingSend v3 (7 déc 2026) — sécurité
- **Modèle à deux clés** : la clé intégrée dans l'exe public ne peut qu'envoyer des fichiers (PUT). Lire, lister et supprimer exigent une clé admin détenue uniquement par l'agent. L'ancienne clé partagée est révoquée.
- Limites : 20 Mo par fichier, ~300 envois/heure.
- Le client n'appelle plus le serveur pour lister/supprimer : il garde un état local (`pingsend-state.json`, sha par fichier) et envoie `_manifest.json` (liste des fichiers locaux) après chaque changement pour permettre le ménage côté admin.
- Conséquence : supprimer un fichier du dossier PC ne le supprime plus du stockage. Le ménage se fait côté admin à partir du manifeste.
- Vérifié en direct : ancienne clé rejetée partout (403), clé d'envoi = PUT seulement, clé admin = accès complet, 21 Mo refusé (413), cycle complet envoi/état/manifeste/skip OK. Aucun vrai fichier n'est jamais passé par le stockage avant ce correctif (seulement des fichiers de test, supprimés).
- Mise à jour intégrée conservée : les exe v2 se mettent à jour tout seuls vers v3 au démarrage.
- Liens inchangés : `ucloud-dl.pages.dev/u/PingSend.exe` et `PingSend.zip`, `pingsend-version.json` = 3.

## PingSend v4-v6 (7 déc 2026) — fiabilité + gros dossiers
- v4 : bug 500/error 1101 chez Jamal = le compteur KV de rate-limit écrivait sur la même clé à chaque envoi (>1 écriture/sec/clé = exception). Rate-limit désormais en mémoire (par isolate, ~300/h), plus d'écriture compteur. Correctif client : les envois échoués n'étaient plus réessayés (état local les marquait faits) ; l'état v4+ est versionné, l'ancien état est re-téléversé une fois.
- v5 : fichiers >20 Mo découpés en morceaux de 15 Mo (`__parts__/<sha>/<i>` + `__big__/<sha>/info`), reprise par morceau, recomposition côté admin via `pingsend-build/pull.py` (vérifié : sha identique). Plafond 300 Mo/fichier.
- v6 : dossiers ignorés par défaut (node_modules, .git, dist, build, release, cache, .vs, bin, obj, runtime, locales...) + binaires ignorés (.dll/.exe/.pak/.zip/.bin/.dat...), chaque catégorie affichée une ligne. Les builds Electron packagés remontent donc seulement leurs sources.
- Limites gratuites : 1 Go stockage KV, 1000 écritures/jour — un très gros premier sync peut s'étaler sur plus d'un cycle.

## Correctifs sécurité Gestion_financière (7 déc 2026)
Jamal a validé les 7 correctifs de l'audit. ZIP publié : ucloud-dl.pages.dev/u/GestionFin-fix.zip (+ LISEZ-MOI.txt, APPLIQUER_CORRECTIFS.bat).
- users-setup.php + diagnostic.php désactivés (stubs 403)
- auth_required() ajouté : root-files.php, archive.php, categories.php
- register réservé à l'admin (auth.php), backup import/export réservé à l'admin
- rate-limit login : 5 échecs = 15 min (fichier .login_attempts.json dans GF_DATA_DIR)
- change-password.html + action change_password ; flag must_change_password si admin/admin
- autobackup quotidien (api/autobackup.php + backup_lib.php partagé) -> Backups/, 14 conservés
- cookies session fixés avant session_start ; pas de php -l en sandbox : revue manuelle, Jamal teste

## Ucloud v18 (7 déc 2026)
- Téléchargements repris après interruption : l'app télécharge par morceaux de 4 Mo (Range, déjà supporté par le serveur) dans dl-<id>.part en cache ; une coupure reprend où ça s'est arrêté. Le .part est supprimé après enregistrement dans la galerie.
- Données serveur Ubuntu : /srv/ucloud (photos/vidéos dans /srv/ucloud/files, base dans /srv/ucloud). Taille : `du -sh /srv/ucloud`.

## Correctif v19b : comptes multi-utilisateurs (7 déc 2026)
- Bug : après le 1er compte, /api/register exigeait UCLOUD_INVITE, qui n'était défini nulle part → "registration closed" pour tout nouveau compte (et aucun client n'avait de champ code). C'est pour ça que l'utilisateur iPhone de Jamal ne pouvait pas entrer.
- Fix : le serveur génère et persiste un code dans DATA/invite.txt si UCLOUD_INVITE absent ; GET /api/invite (auth) le renvoie ; les clients (PWA, web, Android) ont un champ "Code d'invitation" à la création de compte et l'affichent dans Paramètres.
- Ucloud-PC.zip reconstruit ; le serveur doit être mis à jour une fois (même commande d'install) pour que les nouveaux comptes marchent.

## PingGCDP v1.0.0 + APK v19b (7 déc 2026)
- APK v19b (release "latest", sha df3ccd1) redéployé : l'auto-update Android propose verrou biométrique + suppression/albums + code d'invitation.
- PingGCDP : repo privé onepro182/PingGCDP (branche main), CI windows → release "latest" (PingGCDP-Setup-1.0.0.exe ~160 Mo + latest.yml). L'exe dépasse la limite Pages de 25 Mo et R2 n'est pas activé sur le compte → le worker Pages PROXY /u/pinggcdp/<fichier> vers les assets de la release GitHub privée (secret GH_TOKEN sur le projet Pages, listing release caché 5 min dans KV pg-rel). latest.yml caché no-store, exe max-age=3600.
- electron-updater pointe https://ucloud-dl.pages.dev/u/pinggcdp/ (publish.url dans package.json) : les maj auto passent par le même proxy. Page de téléchargement : /u/pinggcdp/ (index statique).
- Jamal n'a pas encore renvoyé app.asar (desktop-app.txt) — la coquille Electron est faite sans ; si l'asar arrive, comparer la disposition des données.

## Ucloud v20 : lecteur musique (7 déc 2026)
- Onglet 🎵 Musique dans l'app (Android + PWA) : lit les fichiers audio du dossier files/music du serveur (/srv/ucloud/files/music chez Jamal), groupés par sous-dossier, lecture en streaming avec barre lecteur (lecture/pause/suivant/précédent, enchaînement auto).
- server.js : GET /api/music (scan files/music, cache 30s) + GET /api/music-file/<path> (stream avec Range), MIME audio ajoutés. Mise à jour serveur requise (Ucloud-PC.zip reconstruit).
- Jellyfin reste sa solution bibliothèque ; le lecteur Ucloud est le complément simple dans son app.

## v21 (2026-12-07) - Music folders
- Music tab shows each server folder separately; tap a folder to see its tracks.

## v22 (2026-12-07) - Cassette player
- Music player now looks like a cassette deck: spinning reels while playing, tape-deck transport buttons (prev/play/next/stop), track name on the label.
- CSS in pages-ucloud-dl/app/index.html, server/public/index.html, android-app/www/index.html; paintPlayer in app.js (shared, copied to 3 places).
- Static preview: https://ucloud-dl.pages.dev/cassette-demo
- version.json = 22; APK built by CI (release `latest`).

## v23 (2026-12-07) - Update loop fix
- Bug: in-app update re-offered forever. Cause: CI never bumped Android versionCode (always 1) and the update dialog showed a hardcoded version.
- Fix: CI sets versionCode=1000+version and versionName=version (pages-ucloud-dl/version.json); update dialog shows the real installed version.
- version.json = 23. APK verified live (versionName 23).

## PingGCDP v1.0.3 (2026-12-07)
- Bug: installer shows "PingGCDP ne peut pas être fermé... Réessayer" forever. customInit kill used WMI path filter (misses processes whose path can't be queried, e.g. app run as admin).
- Fix: customInit uses taskkill /F /T by image name (PingGCDP.exe, mysqld.exe, php.exe) + wait. Workaround for Jamal: taskkill the 3 processes in PowerShell, or restart PC and install before opening PingGCDP.

## v24 (2026-12-07) - Video tab + IPTV
- New Vidéo tab: server video folders (/srv/ucloud/files/video, grouped by folder, streamed with Range) + IPTV: paste M3U playlist links, channels list, playback via hls.js; server /api/proxy handles CORS + m3u8 URL rewriting.
- Server: /api/videos + /api/video-file + /api/proxy.

## v25 (2026-12-07) - Audio no-sound fix
- Bug: no sound on files with spaces/accents/commas. Cause: server did not decodeURIComponent the music-file path -> 404. Fixed for music-file + video-file. Client shows an error toast on audio failure.
- Server update needed on Jamal's machine (rerun install-ubuntu.sh).

## PingGCDP v1.0.3 (2026-12-07)
- Installer kills leftover processes via taskkill /F /T by image name. Live on /u/pinggcdp/.

## v26 (2026-12-07) - Mechanical cassette buttons
- Deck buttons: Web Audio "clack" + press-down animation + navigator.vibrate on Android.
- APK build 0d216ad live. PWA live (version.json=26).

## v27 (2026-12-07) - Spotify search
- Musique tab: Spotify search box (worker /api/spotify-search, client-credentials token cached in KV; SPOTIFY_ID + SPOTIFY_SECRET as Pages secrets), 30s previews inline, "Spotify" deep link per track.

## v28 (2026-12-07) - Cassette player UX
- Stop clears the queue and closes the bar; bar only visible on the Musique tab.

## v29 (2026-12-07) - Server M3U playlists
- Vidéo tab lists .m3u/.m3u8 files from the server video folder; tap to browse channels and play (proxied when needed).
- NOTE: Spotify credentials first submitted were invalid (8-char Client ID); replacement vault link sent.

## PingGCDP v1.0.4 (2026-12-07)
- "cannot be closed" persisted through 1.0.3 -> added portable zip target (no installer). Download page /u/pinggcdp/ now offers installer + PingGCDP-portable.zip alias (worker resolves latest .zip asset).

## Tunnel watchdog (install-ubuntu.sh update)
Remote phone access uses the free cloudflared quick tunnel; tunnel.sh publishes the URL to /server.json. Failure mode seen: cloudflared stays alive but the tunnel goes dead (530), so the old `wait $CF` watchdog never noticed and the phone lost remote access while the URL in /server.json looked fresh. Fix: tunnel.sh now probes its own published URL every 60s; after 3 misses it kills cloudflared and the loop restarts with a fresh URL + republish. Ships with the same `install-ubuntu.sh` rerun (no version.json bump — server installer only, APK unchanged).

## v30 (7 dec 2026, live)
- Delete from the app: red trash button in the photo/video viewer (openServer in android-app/src/app.js) - confirm("... definitive.") then DELETE /api/file/<id> and reload. Multi-select delete (long-press) already existed.
- FIX: pages-ucloud-dl/app/app.js and server/public/app.js were stale copies of the ANDROID iife bundle (no exports) - the web PWA's `import { mountApp }` was broken. Both are now built with `npx esbuild src/app.js --bundle --minify --format=esm`. Rebuild both whenever src/app.js changes; android bundle stays `npm run bundle` (src/main.js).
- APK: CI run for sha 35c324c2, release `latest` asset 9165978 bytes deployed to /u/Ucloud.apk; version.json=30.

## PingGCDP v1.0.5 (7 dec 2026, live)
- "Cannot be closed" root cause: NSIS oneClick installer detected its own process (PingGCDP-Setup.exe) as the running app. Fix: installer renamed GF-Setup-<ver>.exe; publish glob fixed to dist/GF-Setup-*.exe (first CI run failed only on that glob).
- Release `latest` (sha c31bda06): GF-Setup-1.0.5.exe + PingGCDP-1.0.5-win.zip (portable). Proxied at /u/pinggcdp/PingGCDP-Setup.exe and /u/pinggcdp/PingGCDP-portable.zip - both verified 200.

## v31 (7 dec 2026, live)
- Jamal on v30 saw no delete: the v30 button was only in the SERVER viewer ("Sur le serveur seulement" / server albums); tapping a photo in the Photos gallery opens the LOCAL viewer which had no delete. v31: openLocal shows the red trash button when the photo is synced (matched to server item by name|taken); deletes the server copy. deleteItem() shared by both viewers. Multi-select delete (long-press) unchanged. version.json=31.

## v32 (7 dec 2026, live) - music delete + sound root cause found
- Sound bug root cause (Jamal's "Erreur lecture" on filenames with spaces/accents): his server was still running a pre-v25 server.js (no decodeURIComponent in /api/music-file). The installer zip had lost its server/ folder, so `install-ubuntu.sh` was dying at "ERREUR: dossier server introuvable" and his rerun never updated the server. Diagnosis path: /api/videos (v24) answered but music playback 404'd -> server predates v25 decode fix. Zip rebuilt with server/ prefix and verified live.
- Music delete: app has a red trash per track row (paintTracks in src/app.js) -> DELETE /api/music-file/<path> (new server route, path-guarded, logs to activity.log). Requires BOTH app v32 and server rerun.
- Verified locally end-to-end with Jamal's exact filenames (apostrophes, parens, spaces, underscores): GET 200 + Range 206 + DELETE 200.
- Repo rule: pages-ucloud-dl/u/install-ubuntu.sh and server/install-ubuntu.sh are the same file - keep them in sync; Ucloud-PC.zip is `zip -r` of server/ with server/ prefix.

## v33 (7 dec 2026, live)
- Jamal on v32 reported no delete button. Visual test (cloud browser + stubbed /app/test-ui.html) PROVED v32 renders: trash per music track row (.mdel) and trash in the photo viewer (.delb on server photos). Likely real-world gaps: local-photo server match (name+taken mismatch when uploads used a different taken) and no delete in the music PLAYER itself. v33: openLocal falls back to a unique name-only match; cassette player bar has a trash button (#pdel) for server tracks.
- Deploy gotcha hit: pages deploys must re-copy pages-ucloud-dl/* into /tmp/deploy AFTER every bundle rebuild - a stale bundle went live once and made a "fixed" feature look broken.
- APK: CI build 97787f2a, version.json=33.

## v34 (7 dec 2026, live)
- Jamal on "v33" still saw no delete button on his Xiaomi. Suspect: he reads the version from the update PROMPT ("Nouvelle version 33") while the old build keeps running. v34: the app header itself shows the version ("Ucloud v34" top-left, ctx.version passed from main.js INSTALLED) so what he runs is unambiguous; delete buttons are now text: "Supprimer" in the photo viewer, "Suppr." on music rows + the player bar.
- Verified live in the cloud browser against /app/test-ui.html (stub page, removed after): header v34, mdel x2, pdel, delb all render with text. APK assets/public/app.js grep-verified too.

## PingSend rollback fix (7 dec 2026, 19:00)
- Live pingsend-version.json had rolled back to 2 and /u/PingSend.exe to the pre-v6 build: pages-ucloud-dl/u/pingsend-version.json in the repo was a stale copy ({"version":2}) and ~/PingSend.exe was the old build; every Ucloud redeploy re-copied them over the live v6 files. Fixed: repo manifest=6, ~/PingSend.exe = v6 build (from ~/pingsend-build/PingSend.exe), deployed, verified live (manifest 6, exe 6446080). PingSend.zip already had v6 inside. RULE: after any PingSend release, update BOTH ~/PingSend.exe and pages-ucloud-dl/u/pingsend-version.json in the repo before the next deploy.
- Worker pingsend.sbmpr.workers.dev verified live: old shared key 403 everywhere, upload key PUT-only, no-auth 403. Probe file cleaned up with admin key.

## v35 (7 dec 2026, live) - SIGNING KEY ROTATED (security)
- Exposure: repo was PUBLIC with android-app/keystore/ucloud.keystore committed and passwords (ucloud123) in android.yml - anyone could sign fake "updates". Rotated: new keystore generated locally, stored ONLY as GitHub Actions secrets (KEYSTORE_B64 + KEYSTORE_PASSWORD), keystore removed from the repo tree, workflow decodes it at build time. Old key must be considered burned; history still contains it (repo going private stops new reads, rotation makes it useless anyway).
- v35 APK is signed with the NEW key: Android will REFUSE it as an update over old installs (signature mismatch) - one manual uninstall+reinstall required, then updates work again. Server data unaffected.

## v36 (2026-12-07, commit a2ea348)
- Problem: Jamal on v34 saw delete buttons but "rien ne supprime", music "Erreur lecture". Root cause: his server still runs OLD server.js (no /api/file DELETE for music-era paths, no decodeURIComponent). Remote probing impossible: old server gates ALL /api/* behind 401.
- server.js: SERVER_VERSION=2 + PUBLIC GET /api/version ({"version":2}) — version now checkable without auth.
- install-ubuntu.sh: self-test at end prints "SERVER VERSION: 2" (proof for Jamal to send photo); installs self-update: /opt/ucloud/selfupdate.sh + ucloud-selfupdate.timer (hourly + 3min after boot) pulls Ucloud-PC.zip when /u/server-version.json is newer, verifies, swaps server/, restarts ucloud. After this one manual rerun Jamal never runs a command again.
- pages: /u/server-version.json {"version":2} (bump with server changes).
- app v36 (APK md5 adb66e9c7847744da717f032d6526249): delete failures now show a real alert "Suppression impossible: ... - le serveur doit etre mis a jour." in all 3 delete handlers (viewer/local photo/music) instead of silent fail.
- Jamal answer: server CANNOT be updated from his phone (tunnel is HTTP-only to app port, no exec; SSH only on home wifi). One last manual installer run at home, then self-update takes over.
- RULE: bump SERVER_VERSION in server.js + /u/server-version.json together when server behavior changes.

## v37 (2026-12-08, commit dc0b888)
- Jamal request: iCloud-gallery-style multi-select in photos (share / delete / move to album).
- app.js: selection keys now prefixed (S: server, L: local); long-press works on LOCAL photos too (photos tab + album detail). Selection bar: Partager / Telecharger / Album / Supprimer / Annuler. Share: local URIs direct, server items downloaded to cache first. Delete: local via native deleteMedia (system confirm), server via DELETE API, failures get explicit alert. Album move: server items only (explains otherwise). Viewer: Share button added (local + server).
- main.js: downloadToCache() extracted (returns cache path); ctx gains shareNative, deleteLocal, downloadToCache.
- native/UcloudMediaPlugin.java: new shareFiles() PluginMethod (ACTION_SEND_MULTIPLE + FileProvider for cache files).
- NOTE: server-side delete/album still need Jamal's server update (his server predates v19). Share + local delete work TODAY.
- WORKSPACE RESET NOTE (2026-12-08): both boxes lost ~/Ucloud, tokens. Re-cloned; vault tokens now restored via `tools vault write-file` (GitHub RH_CONNECT token, Cloudflare API token both have sandbox_access).
