# design-check

Un skill pour Claude qui applique cinq règles de design simples quand il code une interface, puis les mesure sur la page rendue. Il se déclenche quand on crée ou modifie une page, et sait aussi passer en revue tous les projets d'un compte Vercel.

Deux interfaces peuvent avoir exactement les mêmes composants et l'une paraître bien plus soignée. Ces cinq règles expliquent une bonne part de l'écart.

| Règle | En bref |
|---|---|
| Rayons concentriques | rayon intérieur = rayon extérieur moins l'écart entre les bords |
| Grille de 4 | tous les espacements sont des multiples de 4 |
| Trois couches de profondeur | ombre ambiante, ombre de contact, liseré clair |
| Élévation en sombre | plus une surface est proche, plus elle est claire |
| 60-30-10 | dominante, secondaire, accent |

La charte du projet prime toujours sur ces règles.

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

Node 22 ou plus, et Chrome, Chromium, Edge ou Brave. Aucune dépendance. Lecture seule : il ouvre les pages dans un navigateur sans fenêtre, avec un profil vide, et ne clique sur rien.

```bash
node scripts/design-check.mjs http://localhost:3000
node scripts/design-check.mjs https://exemple.ch --pages 10 --width 390
node scripts/design-check.mjs https://exemple.ch --ignore profondeur,couleurs
node scripts/design-check.mjs --vercel --json
```

`--vercel` utilise la CLI `vercel` déjà connectée et parcourt tous ses teams. `CHROME_PATH` indique un Chrome installé ailleurs. Le code de sortie vaut 1 s'il reste un écart.

## Comment c'est mesuré

- **Rayons** : pour chaque élément visible posé dans le coin d'un parent arrondi, le rayon calculé est comparé au rayon attendu, à 2 px près. Un élément trop loin du coin (rayon attendu de 4 px ou moins) n'est pas jugé.
- **Espacements** : padding, marge et gap calculés. Les valeurs qui changent avec la largeur de la fenêtre sont fluides et ne comptent pas, ni les marges qui recentrent un point ou séparent deux mots animés. ✗ sous 80 % sur la grille, △ sous 95 %.
- **Profondeur** : couches de chaque `box-shadow`, bordure admise comme liseré. Les boutons et les champs ne comptent pas.
- **Élévation** : clarté de chaque surface sombre comparée à celle qui la porte, sans les sections pleine largeur, avec un second passage en `prefers-color-scheme: dark`.
- **Couleurs** : part de chaque couleur sur les captures, images masquées. Une deuxième couleur vive et large compte comme secondaire, pas comme accent. Simple repère.

Les widgets tiers connus (bandeaux cookies, cartes, messageries) sont écartés, et une page de connexion hébergée par un fournisseur d'identité n'est pas mesurée.

Limites : le script ne voit ni les pseudo-éléments, ni les états au survol, ni les menus fermés, ni ce qui est derrière une connexion. Il mesure des règles, il ne juge pas le goût.

## Test

```bash
node test/run.mjs
```

## Licence

MIT. Voir [`LICENSE`](LICENSE).
