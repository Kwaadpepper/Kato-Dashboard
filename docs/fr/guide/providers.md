# Connecter vos Sources

Kato interroge vos outils de supervision côté serveur et diffuse les mises à jour en direct aux navigateurs. Vos clés API restent exclusivement sur le serveur.

---

## 1. Uptime Kuma

Kato s'appuie sur l'**API publique des Status Pages** (`/api/status-page/<slug>` et `/api/status-page/heartbeat/<slug>`). Aucune clé API n'est requise, et le fonctionnement est identique sur Uptime Kuma v2 et v3 tout en récupérant les groupes, la latence, l'uptime 24 h et les horodatages exacts des coupures.

1. Dans **Uptime Kuma**, ouvrez **Pages de statut → Nouvelle page de statut** (ex. slug `global`), ajoutez les sondes à afficher, puis publiez la page.
2. Configurez Kato :

```dotenv
UPTIME_KUMA_URL=https://kuma.votre-domaine.fr
UPTIME_KUMA_STATUS_PAGE=global
UPTIME_KUMA_POLL_INTERVAL=60000
```

> [!NOTE]
> Les URL des sondes ne sont exposées que si l'option **Afficher l'URL** est activée sur chaque sonde. L'API publique n'expose pas les messages d'erreur.

---

## 2. UptimeRobot

1. Dans **UptimeRobot**, ouvrez **Integrations & API → API** et copiez votre **Read-Only API Key**.
2. Configurez Kato :

```dotenv
UPTIMEROBOT_API_KEY=u123456-abcdef1234567890
UPTIMEROBOT_POLL_INTERVAL=30000
```

---

## 3. Mode Multi-Instances (`KATO_ADAPTERS`)

Pour regrouper plusieurs serveurs Uptime Kuma et comptes UptimeRobot sur un même écran, déclarez leurs alias dans `KATO_ADAPTERS`. Chaque source affiche sa propre pastille colorée (`KP`, `KL`, `RM`) sur chaque carte :

```dotenv
KATO_ADAPTERS=kuma_prod,kuma_lan,robot_main

# Instance 1 : Uptime Kuma Production -> Pastille "KP"
ADAPTER_KUMA_PROD_URL=https://kuma.prod.acme.fr
ADAPTER_KUMA_PROD_STATUS_PAGE=global

# Instance 2 : Uptime Kuma Réseau Interne -> Pastille "KL"
ADAPTER_KUMA_LAN_URL=http://192.168.1.50:3001
ADAPTER_KUMA_LAN_STATUS_PAGE=lan

# Instance 3 : UptimeRobot -> Pastille "RM"
ADAPTER_ROBOT_MAIN_API_KEY=u987654-secret
```

> [!TIP]
> Si l'alias contient `kuma` ou `robot`, Kato déduit automatiquement le type de source. Sinon, précisez `ADAPTER_<ALIAS>_TYPE=uptimekuma` ou `uptimerobot`.
