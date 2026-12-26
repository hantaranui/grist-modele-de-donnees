[Read this page in English](README.en.md)

# Modèle de données pour Grist

Ce widget affiche la structure d'un document Grist sous forme de schéma : les tables, leurs champs et les liaisons entre elles. Il s'adresse à toute personne qui utilise Grist, même sans savoir coder.

## Tester la démonstration

[Tester la démonstration](https://hantaranui.github.io/grist-modele-de-donnees/)

Vous n'avez pas besoin de compte Grist. La démonstration montre une bibliothèque fictive, et rien n'est enregistré.

![Schéma de la bibliothèque fictive, en thème clair : neuf tables en cartes, reliées par des traits bleus, avec la liste des tables à gauche.](images/schema.png)

## Ce qu'il fait

- **Tables en cartes** : chaque carte liste les champs de la table, avec une icône pour le type de chaque champ.
- **Liaisons** : des traits relient les tables qui se font référence.
- **Mode focus** : cliquez sur une table pour ne voir qu'elle et les tables qui lui sont liées.
- **Recherche** : tapez un mot, et les tables trouvées sont rassemblées à l'écran. La recherche porte sur les noms, les formules et les descriptions.
- **Export PDF** : téléchargez le focus en cours ou le modèle entier.
- **Santé du modèle** : ce panneau signale les points à vérifier, par exemple une référence vers une table supprimée ou une colonne vide.
- **Mode édition** : préparez des tables, des champs et des liaisons, puis validez pour les créer dans Grist.
- **Thèmes clair et sombre** : le widget suit le réglage de votre ordinateur ou de votre navigateur.

![Mode focus, en thème sombre : la table Exemplaires, en jaune au centre, est entourée des quatre tables qui lui sont liées.](images/focus.png)

![Recherche du mot « titre » : les quatre tables trouvées sont rassemblées, et leur champ Titre est surligné en jaune.](images/recherche.png)

## L'installer dans Grist

1. Ouvrez votre document Grist et ajoutez un widget personnalisé à une page.
2. Dans les réglages de ce widget, collez cette adresse : `https://hantaranui.github.io/grist-modele-de-donnees/`
3. Quand Grist vous le demande, autorisez l'accès complet au document.

Pourquoi l'accès complet ? Le widget en a besoin pour lire la structure de tout le document. En mode édition seulement, il sert aussi à créer des tables et des champs. Rien n'est créé avant votre validation.

Pour découvrir le mode édition, utilisez d'abord un document de test.

## Données et confidentialité

- Le widget lit la structure du document : tables, champs, types, formules et descriptions. Il ne lit pas le contenu de vos lignes.
- Il n'envoie rien à un serveur de l'autrice.
- La police de caractères est chargée depuis Google Fonts : votre navigateur contacte donc Google.
- La page du widget est hébergée par GitHub : votre navigateur contacte donc aussi GitHub.
- Dans Grist, le widget charge aussi un script depuis votre serveur Grist, pour communiquer avec le document.
- En mode édition, il lit aussi la liste des vues, pour y ajouter les champs créés.

## Limites connues

- Le widget est pensé pour un écran d'ordinateur.
- Les cartes et la barre latérale ne sont pas encore accessibles au clavier.
- Si vous modifiez la structure ailleurs dans Grist, rechargez le widget pour voir le changement.
- Le widget ne fonctionne pas en cadre intégré (iframe) dans une page web autre que Grist. Utilisez plutôt un lien.

## Développement

Il vous faut Node.js 18, 20, ou 22 et plus.

| Commande | Effet |
| --- | --- |
| `npm install` | Installe les outils du projet, la première fois. |
| `npm run dev` | Ouvre un serveur local sur <http://localhost:5181> et recompile à chaque modification. |
| `npm test` | Lance tous les tests une fois. |
| `npm run build` | Génère `widget.js`. |

`widget.js` est un fichier généré : ne le modifiez pas à la main. Modifiez `src/`, puis lancez `npm run build`.

- `index.html` : la page du widget.
- `src/` : le code source et les styles.
  - `src/app.js` démarre le widget ; `src/app/` contient une partie par fichier : affichage, zoom, focus, recherche, déplacement, mode édition, validation, PDF.
  - `src/data/` : lecture et écriture dans Grist, données de démonstration.
  - `src/render/` : affichage à l'écran et PDF.
- `tests/` : les tests.
- `images/` : les captures d'écran de cette page.

## Comment il a été fait

Hanta a conçu et piloté le projet ; le code a été écrit avec une IA (Claude Code).

## Licence

MIT
