# Doctolib Smart Sort

Extension Chrome MV3 qui trie localement les résultats Doctolib par prochaine disponibilité sur `https://www.doctolib.fr/search*`.

## Installation

1. Ouvrir `chrome://extensions`.
2. Activer le mode développeur.
3. Charger l’extension non empaquetée et sélectionner ce dossier.

## Usage

- Bouton en haut à droite : **Trier par disponibilité**.
- Toggle persistant entre sessions (stockage local).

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
