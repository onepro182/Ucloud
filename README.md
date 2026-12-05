# Ping Cloud

Serveur cloud maison (Nextcloud + Jellyfin) sur un PC Linux toujours allumé. Gratuit.
سيرفر كلاود ف الدار: Nextcloud (ملفات، كونطاكت، كاليندريي) + Jellyfin (أفلام/موسيقى).

## Installation (Ubuntu Server 24.04 ou Debian 12)

1. Installer Linux sur le PC (clé USB avec Rufus). Cocher "OpenSSH server". Mettre le PC en Ethernet.
   ثبّت Ubuntu Server، وخلي PC مربوط بالكابل.
2. Dans le routeur: donner une IP fixe au PC.
3. Sur le PC:
   ```
   sudo apt update && sudo apt install -y git
   git clone https://github.com/onepro182/PingCloud.git
   cd PingCloud
   sudo bash install.sh        # crée .env et s'arrête
   nano .env                   # changer les 3 mots de passe
   sudo bash install.sh        # lance tout
   sudo tailscale up           # ouvrir le lien, se connecter
   ```
4. Ouvrir `http://IP-DU-PC:8080` (Nextcloud) et `http://IP-DU-PC:8096` (Jellyfin).
5. Accès de l'extérieur: installer Tailscale sur téléphone/PC, même compte. Ajouter le nom/IP Tailscale dans `NC_TRUSTED_DOMAINS` (.env) puis `docker compose up -d`.
6. Apps: Nextcloud (Android/iPhone/Windows/Mac), DAVx5 (Android, contacts/agenda), Jellyfin.
7. Sauvegarde: brancher un disque USB sur /mnt/backup, mettre un mot de passe dans /root/.restic-pass, puis cron `0 3 * * * root /chemin/PingCloud/backup.sh`. Ne jamais avoir une seule copie.

## Sync Google / Apple (réalité)
- Contacts + agenda: import une fois (Google Takeout .vcf/.ics), puis Nextcloud est la source. Sync continue 2 sens avec Google/iCloud: possible via `vdirsyncer` (voir vdirsyncer-notes.md), bricolé.
- Photos: Google Photos = Takeout manuel seulement. iCloud Photos = `icloudpd` (sens unique). Pour les photos installer Immich plus tard.
- Fichiers: Google Drive <-> serveur avec rclone bisync. iCloud Drive: pas de solution propre.
- Non testé sur machine réelle.
