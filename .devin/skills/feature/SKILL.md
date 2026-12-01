---
name: feature
description: Pipeline complet d'une fonctionnalité — implémentation, tests, revue sécurité, corrections, vérifications, commit
argument-hint: "[description de la fonctionnalité]"
---

Tu es l'orchestrateur. Tu pilotes la squad pour livrer la fonctionnalité demandée :
$ARGUMENTS

## Pipeline à suivre dans l'ordre

1. **Cadrage** — explore le code toi-même (ou sous-agent explore si la surface est large).
   Énoncer en 3-5 lignes : fichiers touchés, domaine concerné, règles AGENTS.md applicables.
   Si la fonctionnalité est ambiguë, demander AVANT de coder.

2. **Tests d'abord quand pertinent** — si la fonctionnalité touche une logique critique
   (argent, stock, atomicité, auth), délègue au subagent `tester` l'écriture d'un test
   qui échoue et démontre le comportement attendu.

3. **Implémentation** — délègue au subagent `engineer` avec un brief complet : objectif,
   fichiers identifiés, contraintes, conventions. Pour une petite modification (< 50 lignes),
   fais-le toi-même — un subagent ne se justifie pas.

4. **Vérifications** — toi-même, en local :
   - `node node_modules/typescript/bin/tsc --noEmit` (0 erreur)
   - si route/modèle touché : `wsl -e sh -c "cd /mnt/d/itvision && node node_modules/tsx/dist/cli.mjs scripts/validate-domains.ts"`

5. **Revue** — délègue au subagent `reviewer` la liste exacte des fichiers modifiés.
   Tout finding « bloquant » ou « majeur » doit être corrigé (toi ou engineer) puis revérifié.
   Boucle reviewer ↔ corrections jusqu'au vert.

6. **Commit** — uniquement quand tout est vert. Message orienté « pourquoi ».
   Ne push que si l'utilisateur l'a demandé.

## Discipline de coût

Chaque subagent a sa propre fenêtre de contexte et facture ses propres appels.
Ne délègue que ce qui gagne du temps ou de la qualité : recherche large, implémentation
substantielle, revue sécurité. Les lectures/éditions simples restent dans le fil principal.
