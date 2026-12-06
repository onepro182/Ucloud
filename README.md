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

## Sur ton PC Ubuntu (1 commande: `curl -fsSL https://raw.githubusercontent.com/onepro182/Ucloud/main/server/install-ubuntu.sh -o i.sh && sudo bash i.sh`, repo privé: cloner puis `sudo bash server/install-ubuntu.sh`) / à la main
```
sudo apt install -y git curl && curl -fsSL https://deb.nodesource.com/setup_22.x | sudo bash - && sudo apt install -y nodejs
git clone https://github.com/onepro182/Ucloud.git && cd Ucloud/server
UCLOUD_DATA=/srv/ucloud node server.js     # http://IP-DU-PC:8090
```
Accès hors maison: Tailscale (gratuit). Test: `cd server && node test.js`.
