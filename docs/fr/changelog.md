# Versions & Journal des changements

Kato Dashboard suit le [Versioning Sémantique (SemVer)](https://semver.org/lang/fr/). Chaque version taguée publie automatiquement les images Docker correspondantes sur GitHub Container Registry :

- **Dernière version stable** : `ghcr.io/kwaadpepper/kato-dashboard:latest`
- **Branche mineure figée** : `ghcr.io/kwaadpepper/kato-dashboard:1.6`
- **Version exacte figée** : `ghcr.io/kwaadpepper/kato-dashboard:1.6.0`

Retrouvez toutes les archives et notes sur [GitHub Releases](https://github.com/Kwaadpepper/kato-dashboard/releases) ou consultez le [Changelog technique complet (EN)](/changelog).

---

## v1.6.0 — 2026-11-29

### Nouveautés
- **Interface unifiée DaisyUI v5 & 3 thèmes cohérents** : les écrans `DetailModal`, `HelpModal`, `SettingsMenu`, `IncidentBar`, `LoginForm` et les pastilles de sources s'adaptent désormais intégralement aux thèmes **Dark**, **Light** et **AMOLED**.
- **Modales natives `<dialog>` accessibles** : confinement du focus, fermeture par `Échap` ou clic extérieur, restauration automatique du focus et blocage du scroll arrière-plan.
- **Protection de la connexion** : limitation du nombre de tentatives par IP (`10` essais / `15 min`, HTTP `429`) et vérification asynchrone des mots de passe.
- **Suivi des versions & Changelog** : ajout du fichier `CHANGELOG.md` (Keep a Changelog) et du sélecteur de version dans la documentation.

### Améliorations & Fiabilité 24/7
- **Stabilité mémoire longue durée** : plafonnement des caches, sessions et historique d'incidents côté serveur et côté navigateur (fenêtre glissante 24h / `1000` entrées).
- **Corrections réseau & sources** : cookie de session fonctionnel en HTTP LAN, mapping complet des statuts Uptime Kuma (`0/1/2/3`), reconnexion SSE avec backoff exponentiel et arrêt propre sur `401`, validation stricte des schémas d'URL (`http:`/`https:`).
- **Accessibilité & raccourcis** : les raccourcis clavier ignorent désormais `Ctrl`/`Cmd`/`Alt`, le changement de langue met à jour l'ensemble des composants, et le paramètre `?anonymize=1` n'altère plus les préférences sauvegardées.

## v1.5.0 — 2026-10-25
- Site de documentation bilingue VitePress (EN/FR), auto-détection des sources sans `KATO_ADAPTER`, mode Anonymisation (`?anonymize=1`) et healthcheck Docker.

## v1.4.0 — 2026-10-25
- Pastilles colorées multi-sources (`KP`, `KL`, `UR`) et nettoyage immédiat des sondes supprimées côté fournisseur.

## v1.3.0 — 2026-10-20
- Notifications bureau natives (`N`) et support Progressive Web App (PWA) installable.

## v1.2.1 — 2026-09-23
- Correction du service du favicon SVG en tant qu'asset statique.

## v1.2.0 — 2026-09-23
- Agrégation multi-instances (`KATO_ADAPTERS`), modèle `docker-compose.example.yml` et exécution Docker non-root (`node`).

## v1.1.0 — 2026-09-20
- Ajout de l'adaptateur Uptime Kuma, guide de contribution et modèles GitHub.

## v1.0.0 — 2026-09-20
- Première version de **Kato Dashboard** : grille zéro-scroll adaptative, tri intelligent des pannes, mode TV 24/7 (`?tv=1`), streaming temps réel SSE, inspecteur 24h, alertes audio, horloge et bandeau d'incidents configurables, interface bilingue EN/FR et image Docker GHCR.
