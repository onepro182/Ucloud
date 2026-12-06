# Ucloud (Ping Cloud)

Ton propre cloud perso, pour le TELEPHONE: photos, vidéos, scans de documents envoyés vers ton serveur (PC Ubuntu), consultables comme Google Photos.
Règle de sécurité: **mode sauvegarde**. Le serveur n'a AUCUNE route de suppression: effacer sur le téléphone ne supprime jamais sur le serveur.
كل شي كيتسجل ف السيرفر، والمسح من التيليفون ما كيمسحش من السيرفر.

## État (v0.1)
- [x] Serveur Node (0 dépendance, Node >= 22.13): compte + mot de passe, upload (doublons évités par SHA-256), liste, lecture vidéo (Range), stockage disque + SQLite.
- [x] Interface web (marche sur téléphone, installable): galerie Tout/Photos/Vidéos/Docs, bouton + (envoi), bouton Scan (caméra -> Docs).
- [ ] App Android (Capacitor): envoi automatique des nouvelles photos/vidéos en arrière-plan, scanner de documents.
- [ ] Miniatures (ffmpeg/sharp), lien Google (OAuth), accès distant Tailscale, bases de données.
- Ancien setup Nextcloud/Jellyfin: dossier `legacy/`.

## Tester en ligne (gratuit, sans carte): GitHub Codespaces
1. Repo > Code > Codespaces > Create codespace on main (plan Free: 120 h-coeur/mois, 15 Go).
2. Le serveur démarre seul. Onglet PORTS > 8090. Clic droit > Port Visibility > Public pour l'ouvrir depuis ton téléphone.
3. Ouvrir l'URL, "Créer le compte" (le premier compte est libre, ensuite il faut UCLOUD_INVITE).
4. Arrêter le codespace après le test. Ne rien mettre de sensible.

## Installer le serveur sur ton PC Ubuntu (étape par étape)

1. Si l'ancien Ucloud tourne encore sur Windows, ferme-le (le téléphone passera tout seul au nouveau serveur).
2. Sur le PC Ubuntu, ouvre un terminal (Ctrl+Alt+T).
3. Installe curl (tape ton mot de passe de session quand demandé, rien ne s'affiche c'est normal):
```
sudo apt update && sudo apt install -y curl
```
4. Lance l'installation (aucun compte GitHub nécessaire):
```
curl -fsSL https://ucloud-dl.pages.dev/u/install-ubuntu.sh | sudo bash
```
(Sans curl: `wget -qO- https://ucloud-dl.pages.dev/u/install-ubuntu.sh | sudo bash`)
Attends 2-4 minutes. Ça finit par "Ucloud est installé" avec une adresse comme http://192.168.x.x:8090.
5. Vérifie sur le PC: ouvre Firefox et va sur http://localhost:8090, la page Ucloud s'affiche = ça marche.
   Test technique complet (optionnel):
```
cd /opt/ucloud/server && sudo -u ucloud node test.js
```
6. Téléphone: rien à faire. En 1 minute l'appli trouve le nouveau serveur toute seule et la synchro continue (à la maison en WiFi direct, dehors via le tunnel Cloudflare gratuit).
7. 24h/24: le serveur démarre tout seul quand le PC s'allume et le PC ne se met jamais en veille, même écran fermé. Garde juste le PC branché.
8. Photos déjà sauvegardées sur l'ancien serveur Windows: si tu as encore Windows, copie le dossier "Ucloud-data" (dossier utilisateur Windows) sur le PC Ubuntu et dis-le moi, je le mets en place. Sinon, dans l'appli: Paramètres > décoche "Camera" puis recoche-le, le téléphone renvoie tout au nouveau serveur. IMPORTANT: n'utilise pas "Libérer l'espace" avant que toutes les photos soient visibles sur le nouveau serveur.

Accès hors maison: tunnel Cloudflare gratuit (automatique), sinon Tailscale (gratuit): `sudo tailscale up`.
Même installation depuis le repo (s'il est public): `curl -fsSL https://raw.githubusercontent.com/onepro182/Ucloud/main/server/install-ubuntu.sh | sudo bash` ; repo privé: cloner puis `sudo bash server/install-ubuntu.sh`.
