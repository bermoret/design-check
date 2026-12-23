# design-check

Un skill pour Claude qui applique onze règles de design quand il code une interface, puis les mesure sur la page rendue. Il se déclenche quand on crée ou modifie une page, sait lire une app derrière une connexion, et passe en revue tous les projets d'un compte Vercel.

Deux interfaces peuvent avoir exactement les mêmes composants et l'une paraître bien plus soignée. Ces règles expliquent une bonne part de l'écart, et attrapent les défauts qu'on ne voit qu'en passant la souris ou en réduisant la fenêtre.

| Règle | En bref |
|---|---|
| Rayons concentriques | rayon intérieur = rayon extérieur moins l'écart entre les bords |
| Grille de 4 | tous les espacements sont des multiples de 4 |
| Trois couches de profondeur | ombre ambiante, ombre de contact, liseré clair |
| Élévation en sombre | plus une surface est proche, plus elle est claire |
| 60-30-10 | dominante, secondaire, accent |
| Contraste | texte à 4,5 pour 1, 3 pour 1 s'il est grand, en clair et en sombre |
| Typographie | échelle courte, rien sous 12 px, lignes de 45 à 75 signes, `…` `’` et espaces insécables |
| Cohérence | peu de rayons, d'ombres et de couleurs de texte différents |
| Débordement | aucune page ne défile de côté, à aucune largeur |
| Images | ni déformées, ni agrandies au-delà de leur taille |
| États | une surface opaque ne devient pas translucide au survol |

La charte du projet prime toujours sur ces règles. Le détail est dans [`references/regles.md`](references/regles.md).

## Installation

**Claude Code** : clone le dépôt dans ton dossier de skills.

```bash
git clone https://github.com/bermoret/design-check ~/.claude/skills/design-check
```

**Claude (application)** : zippe le dossier et ajoute-le comme skill.

Claude décide d'utiliser un skill d'après sa description. Pour un déclenchement plus systématique, ajoute à ton `CLAUDE.md` :

```
Toute page, tout composant ou style créé ou modifié passe par le skill design-check avant livraison.
```

## Utilisation du script

Node 22 ou plus, et Chrome, Chromium, Edge ou Brave (le Chromium de Playwright est trouvé seul). Aucune dépendance. Lecture seule : il ouvre les pages dans un navigateur sans fenêtre, avec un profil vide, et ne clique sur rien.

```bash
node scripts/design-check.mjs http://localhost:3000
node scripts/design-check.mjs https://exemple.ch --pages 10 --width 1440,390
node scripts/design-check.mjs http://localhost:3000 --routes /clients,/factures/12 --captures captures
node scripts/design-check.mjs http://localhost:3000 --cookie-fichier cookies.txt
node scripts/design-check.mjs https://exemple.ch --ignore profondeur,couleurs
node scripts/design-check.mjs --vercel --json
```

| Option | Effet |
|---|---|
| `--pages N` | pages lues par site, en suivant les liens (5 par défaut) |
| `--routes /a,/b` | pages à lire d'abord, que les liens les montrent ou non |
| `--width 1440,390` | une ou plusieurs largeurs ; sous 500 px, émulation de téléphone |
| `--cookie nom=valeur` | cookie de session d'un environnement de dev, répétable |
| `--cookie-fichier f` | les mêmes, un par ligne, ou un `cookies.txt` de curl |
| `--captures dossier` | une capture par page, largeur et thème |
| `--ignore a,b` | règles que la charte du projet écarte |
| `--json` | sortie complète en JSON |
| `--vercel` | tous les projets de la CLI `vercel` connectée, dans tous ses teams |

`CHROME_PATH` indique un Chrome installé ailleurs. Le code de sortie vaut 1 s'il reste un écart.

Un cookie de session donne accès au compte : passe-le pour un environnement local ou de test, jamais pour la production, et ne l'écris dans aucun fichier suivi par git.

## Comment c'est mesuré

- **Rayons** : pour chaque élément visible posé dans le coin d'un parent arrondi, le rayon calculé est comparé au rayon attendu, à 2 px près. Un élément trop loin du coin (rayon attendu de 4 px ou moins) n'est pas jugé.
- **Espacements** : padding, marge et gap calculés. Les valeurs qui changent avec la largeur de la fenêtre sont fluides et ne comptent pas, ni les marges qui recentrent un point ou séparent deux mots animés. ✗ sous 80 % sur la grille, △ sous 95 %.
- **Profondeur** : couches de chaque `box-shadow`, bordure admise comme liseré. Les boutons et les champs ne comptent pas.
- **Élévation** : clarté de chaque surface sombre comparée à celle qui la porte, sans les sections pleine largeur. Le thème sombre est lu par `prefers-color-scheme`, sinon par la classe `dark` ou `data-theme="dark"` posée sur `<html>`.
- **Couleurs** : part de chaque couleur sur les captures, images masquées. Une deuxième couleur vive et large compte comme secondaire, pas comme accent. Simple repère.
- **Contraste** : rapport WCAG entre chaque texte et la première surface opaque derrière lui, en traversant les fonds translucides. Un texte dont le fond est une image, un dégradé ou une surface qui n'est pas son parent est compté « à juger », pas en écart.
- **Typographie** : tailles, graisses et familles réellement rendues, interligne et longueur des lignes des paragraphes, signes typographiques dans le texte visible.
- **Cohérence** : nombre de rayons, d'ombres et de couleurs de texte différents.
- **Débordement** : largeur défilable du document et de chaque boîte, élément qui dépasse nommé avec son écart ; texte coupé sans points de suspension.
- **Images** : proportions affichées comparées à celles du fichier, taille affichée comparée à la taille réelle multipliée par la densité de l'écran.
- **États** : les feuilles de style sont lues pour chaque règle `:hover`, `:focus-visible`, `:focus-within` ou `:active` qui change un fond, y compris en CSS imbriqué et dans `:has()`. La couleur de l'état est calculée sans survoler la page, puis comparée à ce que la surface recouvre.

Les widgets tiers connus (bandeaux cookies, cartes, messageries) sont écartés, et une page de connexion hébergée par un fournisseur d'identité n'est pas mesurée.

Limites : le script ne voit ni les pseudo-éléments, ni les menus fermés, ni un état posé par JavaScript. Il mesure des règles, il ne juge pas le goût.

## Test

```bash
node test/run.mjs
```

Le test monte trois pages (une juste, une fausse, une carte translucide au survol) et vérifie le verdict de chaque règle. Les scénarios d'usage du skill sont dans [`evals/evals.json`](evals/evals.json).

## Licence

MIT. Voir [`LICENSE`](LICENSE).
