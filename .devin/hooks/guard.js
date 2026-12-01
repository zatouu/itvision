#!/usr/bin/env node
/**
 * Garde-fou PreToolUse — harness de la squad.
 * Bloque les commandes destructrices avant exécution (exit 2 = blocage).
 * stdin : JSON { tool_input: { command } }
 */
let input = '';
process.stdin.on('data', (c) => (input += c)).on('end', () => {
  let cmd = '';
  try { cmd = JSON.parse(input).tool_input?.command || ''; } catch { process.exit(0); }

  const blocked = [
    { re: /rm\s+-rf\s+(?!\/tmp|node_modules\/\.cache)/, why: 'rm -rf destructeur — utilise des chemins précis' },
    { re: /git\s+push\s+.*(--force|-f\b)/, why: 'force-push interdit sans accord explicite de l\'utilisateur' },
    { re: /git\s+reset\s+--hard/, why: 'git reset --hard peut détruire du travail non commité' },
    { re: /git\s+clean\s+-[a-z]*f/, why: 'git clean -f supprime des fichiers non suivis' },
    { re: /DROP\s+(TABLE|DATABASE)/i, why: 'destruction de base de données' },
  ];
  for (const b of blocked) {
    if (b.re.test(cmd)) {
      process.stderr.write(`[harness] BLOQUÉ : ${b.why}\n`);
      process.exit(2);
    }
  }
  process.exit(0);
});
