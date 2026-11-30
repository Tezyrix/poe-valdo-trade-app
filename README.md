# PoE Map Price Checker

**Projet vibe-codé avec l’aide de l’IA · Vibe-coded with AI assistance**

[Français](#français) · [English](#english)

![PoE Map Price Checker showing the Covens map rankings, a 20 div budget, and estimated rewards](docs/screenshots/map-rankings.jpg)

## Français

### Le problème

Pour choisir une carte de Valdo dans **Path of Exile 1**, tu dois connaître son prix, estimer sa récompense et décider si ton build peut la terminer. PoE Map Price Checker réunit ces informations pour t’aider à repérer les cartes qui valent le coup pour ton budget et ton build.

### Pourquoi c’est difficile

La valeur d’un unique dépend parfois de son roll, de son niveau d’objet ou du fait qu’il soit encore non identifié. Le prix d’un unique comparable sert d’estimation pour la récompense foil. Les estimations évoluent et peuvent manquer pour des variantes peu échangées. L’application relie les cartes, les objets uniques et les prix de plusieurs sources. Elle garde les estimations en cache pour limiter les appels.

Les modificateurs d’une carte se cumulent. Une interdiction de bloquer ou de gagner des charges de flacon peut compter très différemment selon ton build. Certains objectifs conditionnent la récupération de la récompense. Un mod **Void** envoie ton personnage dans le Vide s’il meurt dans la carte.

### Fonctionnalités

- **Classement et filtres.** Compare le prix de la carte, la valeur estimée de la récompense, le profit et le rendement en cas de réussite. Trie par colonne et filtre par budget, difficulté, risque de la récompense ou nombre d’annonces.
- **Aperçus au survol.** Consulte les mods de la carte, le détail des points de difficulté ou l’illustration et les caractéristiques de la récompense.
- **Difficulté personnalisable.** Recherche les mods par texte ou par groupe. Ajuste leur poids ou masque les cartes qui les contiennent. Le classement se met à jour immédiatement. Les mods **Void** ont leur propre filtre et sont signalés en rouge.
- **Prix et sources.** Actualise les estimations de poe.ninja et, quand elles sont disponibles, les cotations des joyaux non identifiés de poe.watch. Survole la valeur d’une récompense pour voir la base de l’estimation. Le lien **Open Official Trade** ouvre le site officiel pour vérifier les annonces. [poe.ninja](https://poe.ninja/docs/api) · [poe.watch](https://docs.poe.watch/)

### Lancer en local

Avec Node.js 24, exécute `npm start`, puis ouvre l’application locale. Tu peux aussi télécharger et ouvrir `Valdo-Observatoire.html` pour consulter les prix enregistrés dans le fichier. [Application locale](http://127.0.0.1:3000/) · [Fichier HTML autonome](./Valdo-Observatoire.html)

## English

### The problem

To choose a Valdo map in **Path of Exile 1**, you need to know what it costs, estimate what its reward is worth, and decide whether your build can clear it. PoE Map Price Checker puts that information together so you can find maps that fit your budget and build.

### Why it’s difficult

A unique item’s price can depend on its roll, item level, or whether it is still unidentified. A comparable unique’s price serves as an estimate for the foil reward. Estimates change over time, and some variants have sparse market data. The app joins maps, unique items, and market prices from separate sources. It caches quotes to limit requests.

Map modifiers stack. Losing block or flask charge generation can affect builds very differently. Some maps require extra objectives before you can claim the reward. A **Void** modifier sends your character to the Void if you die in the map.

### Features

- **Rankings and filters.** Compare map cost, estimated reward value, profit, and return on investment on completion. Sort by column and filter by budget, difficulty, reward risk, or listing count.
- **Hover previews.** See the map’s modifiers, the difficulty breakdown, or the reward’s artwork and item stats.
- **Custom difficulty.** Search modifiers by text or group. Change their weights or hide maps that contain them. The rankings update immediately. **Void** modifiers have their own filter and appear in red.
- **Prices and sources.** Refresh poe.ninja estimates and available unidentified jewel quotes from poe.watch. Hover over a reward value to see its price basis. Use **Open Official Trade** to check listings on the official site. [poe.ninja](https://poe.ninja/docs/api) · [poe.watch](https://docs.poe.watch/)

### Run locally

With Node.js 24, run `npm start` and open the local app. You can also download and open `Valdo-Observatoire.html` to use the saved price snapshot. [Local app](http://127.0.0.1:3000/) · [Standalone HTML](./Valdo-Observatoire.html)
