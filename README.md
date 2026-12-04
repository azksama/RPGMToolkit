# RPGM Toolkit

Mod intégré pour RPG Maker XP, VX, VX Ace, MV et MZ, éditeur WOLF pour Winlator et installateur Android **Rust + Tauri 2**, version **1.12.0**.

Dans **Toolbox → Paramètres → Raccourcis sous Toolbox**, cochez les menus à afficher directement dans le jeu. Les choix sont conservés par jeu. WOLF propose les sections disponibles dans son profil.

Dans l’installateur, **Diagnostic** ouvre le motif d’un refus. **Activité → Diagnostics d’installation** regroupe les problèmes récents. Le rapport copiable et son export texte contiennent l’étape, le moteur détecté et une cause technique. Le titre du jeu, le dossier et les messages système bruts sont exclus.

La version 1.12.0 accepte aussi les registres de scripts RGSS à colonnes supplémentaires et à identifiants personnalisés. Elle est disponible via **Réglages → Application → Vérifier**. Lors du test du 4 décembre 2026 sur émulateur, Google Play Protect a bloqué l’installation de l’APK après le téléchargement. [Release 1.12.0](https://github.com/azksama/RPGMToolkit/releases/tag/v1.12.0) · [Validation Android](android/VALIDATION.md).

Pour utiliser les raccourcis sur MV ou MZ dès la 1.11.1, choisissez **Réglages → Importer un ZIP du mod**, sélectionnez l’archive du mod 1.12.0, puis utilisez **Installer / mettre à jour** pour le jeu. [Télécharger le ZIP du mod](https://github.com/azksama/RPGMToolkit/releases/download/v1.12.0/RPGMToolkit-Mod-1.12.0.zip).

Le [guide WOLF](wolf/README.md) décrit le menu flottant, les profils d’objets/HP/stats et les formats pris en charge. Les dossiers RPG Maker peuvent contenir directement `js/` et `data/`, sans `www/`, ou se trouver dans des sous-dossiers comme `Data/`.

Recherche et édition de variables, alias anglais pour l’affichage, recherche et ajout d’objets, armes et armures. L’application Android détecte un jeu fourni en ZIP ou en dossier, installe le mod embarqué, permet sa mise à jour et sa désinstallation, avec sauvegardes et restauration.

La 1.10 ajoute le nouvel installateur mobile, une icône dédiée et les mises à jour automatiques via les [releases publiques](https://github.com/azksama/RPGMToolkit/releases/latest). Les modifications des jeux restent locales.

## Organisation

- `plugin/src/` : sources du mod JavaScript compatible MV/MZ.
- `plugin/RPGMToolkit.js` : mod compilé et prêt à installer.
- `plugin/rgss/` : variante Ruby RGSS1/2/3 et tests de simulation.
- `plugin/` : installateur Windows, démonstration et documentation d’utilisation.
- `android/` : application React/TypeScript, moteur Rust et accès Android SAF en Kotlin.
- `wolf/` : codec WOLF, pont de common events, interface Winlator et tests.
- `plugin/tests/` et `android/tests/` : tests du mod, installateur et régression du chargement MV/MZ.

## Développement

```sh
npm ci
npx playwright install chromium
npm run build:mod
npm test
```

`build:mod` reconstruit le plugin et synchronise sa copie embarquée dans l’application Android. Sous Windows avec PowerShell 7, `npm run test:installer` vérifie l’installation et la désinstallation sur des jeux factices.

```sh
cd android
npm ci
npm run build
cargo test --manifest-path src-tauri/Cargo.toml --lib --locked
```

La compilation de l’APK est décrite dans [android/README.md](android/README.md). Le keystore de signature et son mot de passe sont conservés hors du dépôt. Les archives, APK et caches de compilation sont également exclus.

## Utilisation et validation

Voir [le guide du mod](plugin/LIRE-MOI.md), [le guide Android](android/README.md), [le correctif 1.0.1](plugin/CORRECTIF-1.0.1.md) et [le rapport de validation](android/VALIDATION.md).

Après une mise à jour de l’APK, sélectionner le mod embarqué dans **Réglages**, puis les jeux et **Réinstaller / mettre à jour** pour actualiser le mod déjà installé. Fermer le jeu avant toute modification.

Les essais du chargement MV/MZ utilisent des fixtures ; l’installation Android a été vérifiée sur émulateur. La validation dans chaque jeu réel et dans JoiPlay reste distincte.

Licence MIT. Application indépendante de RPG Maker et de JoiPlay.

Après compilation du frontend Android, `npm run test:mobile` à la racine vérifie les formats mobiles et l’accessibilité. Voir [les versions](CHANGELOG.md).

Le [guide Toolbox](plugin/TOOLBOX.md) décrit les sous-menus, outils de jeu, traductions en parallèle et la mise à jour.

## Bibliothèque de jeux Android

Choisir **Dossiers de jeux** pour analyser un jeu ou un dossier parent. **Ajouter un dossier** ajoute une autre sélection Android à la liste, sans doublon. Les sous-dossiers sont parcourus jusqu’à 32 niveaux et 4 000 dossiers, avec 500 jeux maximum ; toute limite ou erreur de lecture est signalée.

Chaque jeu indique l’action prévue : installation, mise à jour, réparation, déjà à jour ou incompatibilité. La détection couvre XP, VX, VX Ace, MV 1.x, MZ 1.x et WOLF 2/3 avec fichiers accessibles. Les scripts RGSS, les registres JavaScript, les structures WOLF et les droits d’écriture sont contrôlés. Elle ne garantit pas l’absence de conflits avec tous les scripts tiers.

Sélectionner les jeux puis **Installer / mettre à jour**. Les jeux identiques au mod choisi sont laissés intacts. Les fichiers sont revérifiés avant écriture ; les sauvegardes de secours et la restauration sont indépendantes pour chaque jeu. Une erreur n’arrête pas les autres jeux. La désinstallation groupée est également disponible. Les ZIP restent traités un par un.

## Compatibilité 1.6

Voir [le guide RGSS](plugin/rgss/README.md) pour XP/VX/VX Ace. Les fichiers `plugins.js` acceptent les littéraux JavaScript usuels : clés sans guillemets, chaînes simples, commentaires et virgules finales. Le fichier n’est jamais exécuté pendant son analyse. Les expressions calculées restent refusées.

L’installateur PowerShell concerne MV/MZ. L’APK inclut les modules JavaScript, Ruby et WOLF et sélectionne automatiquement celui du moteur détecté. RPG Maker 2000/2003 ne sont pas pris en charge.

Le mode **Portrait plein écran** concerne MV/MZ. [Réglages du mode portrait](plugin/TOOLBOX.md#portrait-plein-écran--mvmz).
