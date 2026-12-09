/**
 * Trames génériques du dossier d'exécution (DOE).
 *
 * Le document de référence Antalya sert de structure, pas de contenu : ces textes
 * ne citent ni client, ni marque, ni équipement particulier. Ils sont pré-remplis
 * à la création puis librement adaptés par l'administrateur avant remise.
 */

export const DEFAULT_OPERATIONS_GUIDE = `EXPLOITATION QUOTIDIENNE — CONSIGNES GÉNÉRIQUES

1. Supervision : vérifier chaque jour que les équipements sont alimentés, en ligne et que les voyants, journaux ou horodatages ne signalent pas d'anomalie.
2. Consultation : utiliser l'interface de supervision, l'enregistreur ou la centrale pour consulter les événements et enregistrements. Ne pas modifier les réglages sans consignation écrite.
3. Export de preuve : toute extraction (vidéo, journal, rapport ou sauvegarde) doit être consignée avec la date, le motif, l'opérateur et le destinataire. Les supports remis le sont contre accusé.
4. Comptes utilisateurs : les accès sont nominatifs. Ne jamais partager le compte administrateur ; utiliser un profil limité pour l'exploitation courante.
5. Anomalie : ne pas réinitialiser un équipement ni restaurer les réglages usine sans accord d'IT Vision. Consigner le symptôme, l'heure du constat et les photos éventuelles, puis contacter IT Vision au +221 77 413 34 40.
6. Confidentialité : le présent dossier contient des accès sensibles. Le conserver dans un espace réservé aux personnes habilitées par le client.`

export const DEFAULT_MAINTENANCE_GUIDE = `PRÉCONISATIONS DE MAINTENANCE — TRAME GÉNÉRIQUE

- Chaque mois, par l'exploitant : contrôle visuel des équipements, vérification de l'heure système, des témoins d'enregistrement ou de transmission, et signalement des dégradations visibles.
- Chaque trimestre, par un technicien : nettoyage adapté des équipements accessibles, vérification des fixations et connecteurs, contrôle de l'état des supports de stockage ou batteries, vérification des sauvegardes de configuration.
- Chaque année : test fonctionnel point par point, revue des accès utilisateurs, mise à jour des firmwares si nécessaire, vérification de la capacité de rétention ou d'autonomie et mise à jour du présent dossier.
- Après chaque modification : sauvegarder la configuration, consigner la date, l'opérateur et la nature du changement, puis remettre à jour les tableaux d'implantation, de câblage et d'accès concernés.

IT Vision peut réaliser ces opérations dans le cadre d'un contrat de maintenance ou d'une intervention ponctuelle.`

/** Libellé de système utilisé pour regrouper les produits du projet lors du pré-remplissage. */
export function fallbackSystemLabel(serviceType?: unknown): string {
  const label = typeof serviceType === 'string' ? serviceType.trim() : ''
  return label || 'Équipements installés'
}
