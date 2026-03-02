# Doctolib Smart Sort

Extension Chrome MV3 qui trie localement les résultats Doctolib par prochaine disponibilité sur `https://www.doctolib.fr/search*`.

> Note: l’extension ne peut trier que les résultats déjà rendus dans le DOM. Avec la virtualisation, il faut scroller pour charger plus de cartes; le tri se réapplique automatiquement.

## Installation

1. Ouvrir `chrome://extensions`.
2. Activer le mode développeur.
3. Charger l’extension non empaquetée et sélectionner ce dossier.

## Usage

- Bouton en haut à droite : **Trier par disponibilité**.
- Toggle persistant entre sessions (stockage local).

### Debug

Le panneau debug (en bas à droite) est **désactivé par défaut**.

- Raccourci : **Ctrl+Shift+D** pour afficher/masquer le panneau.
- L’état est mémorisé via `chrome.storage.local` (`dl_sort_debug`).

Si le panneau reste visible alors que vous ne le voulez pas, appuyez sur **Ctrl+Shift+D** pour le désactiver (le flag est persistant).

## Validation manuelle (guideline)

1. Charger l’extension en mode développeur.
2. Aller sur `https://www.doctolib.fr/search` et lancer une recherche.
3. Vérifier que le bouton **Trier par disponibilité** est visible.
4. Comparer l’ordre des cartes avant/après activation du bouton.
5. Scroller pour déclencher le chargement de nouveaux résultats.
6. Vérifier que les nouveaux résultats sont triés si toggle ON.
7. Désactiver le toggle, scroller à nouveau : les nouveaux résultats ne doivent pas être triés.
8. Naviguer vers une autre recherche (SPA) sans reload complet.
9. Vérifier que le toggle persiste et que le tri se réapplique.

## Tests

```bash
npm install
npm run test
```

### Notes tests

- E2E Playwright utilise une page mock locale (`tests/e2e/doctolib-mock.html`).
- Les tests ne touchent pas Doctolib en production.

## Packaging Chrome Web Store

```bash
npm run pack
```

Sortie : `dist/doctolib-smart-sort.zip`.

## Publication (Chrome Web Store)

Checklist recommandée :

1. Mettre à jour `manifest.json` (version, description, icons) et préparer des captures.
2. Rédiger la politique de confidentialité (voir `PRIVACY.md`).
3. Vérifier que `node_modules/` n’est pas inclus dans le zip.
4. Générer le zip via `npm run pack`.
5. Créer la fiche dans le Chrome Web Store (description, permissions, privacy).

Voir aussi `store/listing.md` pour un texte prêt à copier/coller.
